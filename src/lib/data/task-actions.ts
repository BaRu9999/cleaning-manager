"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { assertAdmin, assertAdminOrCleaningLeader, assertMember, ForbiddenError } from "@/lib/auth/guard";
import { addDays, jstDateString, jstDateTimeToInstant } from "@/lib/date/jst";
import { resolveDueTime } from "@/lib/cleaning/slots";
import { carryOverOneTask, resolveCarryOverChain } from "@/lib/cleaning/run-carry-over";
import { getStoreSettings } from "./settings";
import { SKIP_REASON_CODES, TIME_SLOTS } from "@/config/constants";
import type { LogAction, PhotoRequirement, Priority, TimeSlotKey } from "@/lib/types/domain";
import { fail, ok, toMessage, type ActionResult } from "./result";
import type { SupabaseClient } from "@supabase/supabase-js";

type DB = SupabaseClient;

interface TaskRow {
  id: string;
  status: string;
  was_overdue: boolean;
  master_id: string | null;
  master_name: string;
  photo_requirement: string;
  task_date: string;
  assignee_id: string | null;
  area_id: string | null;
  area_label: string | null;
  category_id: string | null;
  category_label: string | null;
  time_slot: string;
  fixed_time: string | null;
  due_at: string | null;
  position: string | null;
  priority: string;
  estimated_minutes: number | null;
  notes: string | null;
  origin_task_id: string | null;
}

const TASK_ROW_SELECT =
  "id, status, was_overdue, master_id, master_name, photo_requirement, task_date, " +
  "assignee_id, area_id, area_label, category_id, category_label, time_slot, fixed_time, " +
  "due_at, position, priority, estimated_minutes, notes, origin_task_id";

async function loadTask(supabase: DB, id: string): Promise<TaskRow | null> {
  const { data } = await supabase
    .from("cleaning_tasks")
    .select(TASK_ROW_SELECT)
    .eq("id", id)
    .maybeSingle();
  return (data as TaskRow | null) ?? null;
}

/** 他スタッフが先に処理していた場合に表示する共通メッセージ */
const CONFLICT_MESSAGE = "他のスタッフによってすでに処理されています。最新の状態を確認してください。";

/**
 * 状態条件付きの更新（楽観的ロック）。
 * `eq("id", ...).in("status", allowedStatuses)` を1回のSQL文に含めることで、
 * 「読み込み→判定→更新」の間に他の操作が割り込んでも、DB側が原子的に判定する
 * （Postgresの行ロックにより、先に commit した側だけが対象行にマッチする）。
 * 事前の読み込み結果（loadTask）だけで判定して無条件に更新する従来の方式は、
 * ほぼ同時刻の2操作がどちらも「まだ pending に見える」状態で更新してしまう
 * 競合を防げなかった。
 *
 * 戻り値が null の場合は「対象行が allowedStatuses のどれにも一致しなかった」
 * ことを意味する（他の操作が先に成立した、またはタスクが削除された等）。
 * この場合はログ登録や付随処理を一切行わず、呼び出し側は CONFLICT_MESSAGE を返すこと。
 */
async function updateTaskIfStatusIn(
  supabase: DB,
  taskId: string,
  allowedStatuses: string[],
  patch: Record<string, unknown>,
): Promise<TaskRow | null> {
  const { data, error } = await supabase
    .from("cleaning_tasks")
    .update(patch)
    .eq("id", taskId)
    .in("status", allowedStatuses)
    .select(TASK_ROW_SELECT)
    .maybeSingle();
  if (error) throw error;
  return (data as TaskRow | null) ?? null;
}

async function writeLog(
  supabase: DB,
  task: TaskRow,
  action: LogAction,
  statusAfter: string,
  actorId: string,
  extra: { comment?: string | null; actualMinutes?: number | null } = {},
): Promise<void> {
  await supabase.from("cleaning_logs").insert({
    task_id: task.id,
    master_id: task.master_id,
    master_name: task.master_name,
    task_date: task.task_date,
    action,
    status_after: statusAfter,
    actor_id: actorId,
    comment: extra.comment ?? null,
    actual_minutes: extra.actualMinutes ?? null,
  });
}

function revalidateTaskViews(taskId: string) {
  revalidatePath("/today");
  revalidatePath(`/today/${taskId}`);
  revalidatePath("/history");
  revalidatePath("/admin");
}

// ---------------------------------------------------------------------------
// 清掃開始
// ---------------------------------------------------------------------------
export async function startTaskAction(taskId: string): Promise<ActionResult> {
  try {
    const me = await assertMember();
    const supabase = await createClient();
    const task = await loadTask(supabase, taskId);
    if (!task) return fail("タスクが見つかりません");
    if (task.status === "done") return fail("すでに完了しています");
    if (task.status === "skipped") return fail("スキップ済みです");
    if (task.status === "in_progress") return ok(); // 冪等

    const updated = await updateTaskIfStatusIn(supabase, taskId, ["pending", "overdue"], {
      status: "in_progress",
      started_at: new Date().toISOString(),
      started_by: me.id,
    });
    if (!updated) {
      // 事前チェック後、更新直前に他の操作（完了・スキップ・開始）が先に成立した
      revalidateTaskViews(taskId);
      return fail(CONFLICT_MESSAGE);
    }
    await writeLog(supabase, task, "start", "in_progress", me.id);
    revalidateTaskViews(taskId);
    return ok();
  } catch (e) {
    return fail(toMessage(e));
  }
}

// ---------------------------------------------------------------------------
// 完了
// ---------------------------------------------------------------------------
const completeSchema = z.object({
  comment: z.string().trim().max(2000).optional().default(""),
  actualMinutes: z.coerce.number().int().min(0).max(600).nullable().optional(),
});

export async function completeTaskAction(
  taskId: string,
  input: { comment?: string; actualMinutes?: number | null },
): Promise<ActionResult> {
  try {
    const me = await assertMember();
    const parsed = completeSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "入力エラー");
    const supabase = await createClient();
    const task = await loadTask(supabase, taskId);
    if (!task) return fail("タスクが見つかりません");
    if (task.status === "done") return fail("すでに完了しています");
    if (task.status === "skipped") return fail("スキップ済みです。先に再開してください。");

    // 写真必須チェック（サーバー側）
    if (task.photo_requirement === "required") {
      const { count } = await supabase
        .from("cleaning_photos")
        .select("id", { count: "exact", head: true })
        .eq("task_id", taskId);
      if (!count || count < 1) {
        return fail("この清掃は写真の登録が必須です。写真を1枚以上追加してください。");
      }
    }

    const completedAt = new Date().toISOString();
    const updated = await updateTaskIfStatusIn(
      supabase,
      taskId,
      ["pending", "overdue", "in_progress"],
      {
        status: "done",
        completed_at: completedAt,
        completed_by: me.id,
        comment: parsed.data.comment || null,
        actual_minutes: parsed.data.actualMinutes ?? null,
        was_overdue: task.was_overdue || task.status === "overdue",
      },
    );
    if (!updated) {
      // 写真チェックとこの更新の間に他のスタッフが先に完了・スキップ・再開していた。
      // ここでログ登録・繰越処理を行わないことで、完了記録とログの二重登録を防ぐ。
      revalidateTaskViews(taskId);
      return fail(CONFLICT_MESSAGE);
    }
    await writeLog(supabase, task, "complete", "done", me.id, {
      comment: parsed.data.comment || null,
      actualMinutes: parsed.data.actualMinutes ?? null,
    });
    // 週1回等の低頻度清掃が自動繰越（origin_task_id）を重ねた末に完了した場合、
    // 繰越元タスクも遡って完了扱いにする（集計でのダブルカウントを防ぐ）
    if (task.origin_task_id) {
      await resolveCarryOverChain(supabase, {
        originTaskId: task.origin_task_id,
        completedAt,
        completedById: me.id,
      });
    }
    revalidateTaskViews(taskId);
    return ok();
  } catch (e) {
    return fail(toMessage(e));
  }
}

// ---------------------------------------------------------------------------
// スキップ（管理者）
// ---------------------------------------------------------------------------
const skipSchema = z.object({
  reasonCode: z.enum(SKIP_REASON_CODES),
  note: z.string().trim().max(500).optional().default(""),
  carryOver: z.boolean().optional().default(false),
});

export interface SkipTaskInput {
  reasonCode: (typeof SKIP_REASON_CODES)[number];
  note?: string;
  /** 翌日に繰り越すか */
  carryOver?: boolean;
}

export interface SkipTaskResult {
  carriedOver: boolean;
  /** 通常スケジュールで翌日も自然に発生するため繰越タスクを作らなかった場合のメッセージ */
  note?: string;
}

/**
 * 実施不可として記録する。管理者、または本人が担当するタスクに限りスタッフ本人も実行できる。
 * carryOver=true の場合、翌日の通常スケジュールで同じ清掃が発生しない時に限り繰越タスクを作る
 * （二重発生の防止）。
 */
export async function skipTaskAction(
  taskId: string,
  input: SkipTaskInput,
): Promise<ActionResult<SkipTaskResult>> {
  try {
    const me = await assertMember();
    const parsed = skipSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "入力エラー");
    const { reasonCode, note, carryOver } = parsed.data;

    const supabase = await createClient();
    const task = await loadTask(supabase, taskId);
    if (!task) return fail("タスクが見つかりません");
    if (me.role !== "admin" && task.assignee_id !== me.id) {
      throw new ForbiddenError("自分の担当タスクのみ操作できます");
    }
    if (task.status === "done") return fail("すでに完了しています");
    if (task.status === "skipped") return fail("すでにスキップ済みです");

    const reasonLabel = SKIP_REASON_CODES.includes(reasonCode) ? reasonCode : "other";
    const fullReason = note ? `${reasonLabel}: ${note}` : reasonLabel;

    const updated = await updateTaskIfStatusIn(
      supabase,
      taskId,
      ["pending", "overdue", "in_progress"],
      { status: "skipped", skip_reason: fullReason, skip_reason_code: reasonCode },
    );
    if (!updated) {
      revalidateTaskViews(taskId);
      return fail(CONFLICT_MESSAGE);
    }
    await writeLog(supabase, task, "skip", "skipped", me.id, { comment: fullReason });

    let carriedOver = false;
    let resultNote: string | undefined;

    if (carryOver) {
      const nextDate = addDays(task.task_date, 1);
      const result = await carryOverOneTask(
        supabase,
        {
          id: task.id,
          masterId: task.master_id,
          masterName: task.master_name,
          areaId: task.area_id,
          areaLabel: task.area_label,
          categoryId: task.category_id,
          categoryLabel: task.category_label,
          timeSlot: task.time_slot as TimeSlotKey,
          fixedTime: task.fixed_time,
          dueAt: task.due_at,
          position: task.position,
          assigneeId: task.assignee_id,
          photoRequirement: task.photo_requirement as PhotoRequirement,
          priority: task.priority as Priority,
          estimatedMinutes: task.estimated_minutes,
          notes: task.notes,
        },
        nextDate,
        { actorId: me.id, comment: `前日（${task.task_date}）の実施不可により繰越` },
      );
      if (result.skippedNaturalRecur) {
        resultNote = "翌日も通常予定のため、繰越タスクは作成しませんでした。";
      } else {
        carriedOver = result.carried;
      }
    }

    revalidateTaskViews(taskId);
    return ok({ carriedOver, note: resultNote });
  } catch (e) {
    if (e instanceof ForbiddenError) return fail(e.message);
    return fail(toMessage(e));
  }
}

// ---------------------------------------------------------------------------
// 差戻し / 再開（管理者）: done/skipped → pending
// ---------------------------------------------------------------------------
export async function reopenTaskAction(taskId: string): Promise<ActionResult> {
  try {
    const me = await assertAdmin();
    const supabase = await createClient();
    const task = await loadTask(supabase, taskId);
    if (!task) return fail("タスクが見つかりません");
    if (task.status === "pending") return ok();

    const wasDone = task.status === "done";
    const updated = await updateTaskIfStatusIn(supabase, taskId, ["done", "skipped"], {
      status: "pending",
      completed_at: null,
      completed_by: null,
      skip_reason: null,
    });
    if (!updated) {
      // 事前チェック後、再開前に別の操作で状態が変わっていた
      // （例: 管理者Aが完了取消を押す間に管理者Bも同じ操作をした等）
      revalidateTaskViews(taskId);
      return fail(CONFLICT_MESSAGE);
    }
    await writeLog(
      supabase,
      task,
      wasDone ? "uncomplete" : "reopen",
      "pending",
      me.id,
    );
    revalidateTaskViews(taskId);
    return ok();
  } catch (e) {
    return fail(toMessage(e));
  }
}

// ---------------------------------------------------------------------------
// 写真の登録（アップロード自体はクライアントが Storage へ直接。ここは行の作成）
// ---------------------------------------------------------------------------
const attachSchema = z.object({
  taskId: z.string().uuid(),
  storagePath: z.string().min(1).max(400),
  bytes: z.number().int().min(0).max(20_000_000).nullable().optional(),
});

export async function attachPhotoAction(input: {
  taskId: string;
  storagePath: string;
  bytes?: number | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const me = await assertMember();
    const parsed = attachSchema.safeParse(input);
    if (!parsed.success) return fail("写真情報が不正です");
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("cleaning_photos")
      .insert({
        task_id: parsed.data.taskId,
        storage_path: parsed.data.storagePath,
        uploaded_by: me.id,
        bytes: parsed.data.bytes ?? null,
      })
      .select("id")
      .single();
    if (error || !data) return fail(`写真の登録に失敗しました: ${error?.message ?? ""}`);
    revalidateTaskViews(parsed.data.taskId);
    return ok({ id: String((data as { id: string }).id) });
  } catch (e) {
    return fail(toMessage(e));
  }
}

export async function deletePhotoAction(
  photoId: string,
  taskId: string,
): Promise<ActionResult> {
  try {
    await assertMember();
    const supabase = await createClient();
    const { data: photo } = await supabase
      .from("cleaning_photos")
      .select("storage_path")
      .eq("id", photoId)
      .maybeSingle();
    const { error } = await supabase.from("cleaning_photos").delete().eq("id", photoId);
    if (error) return fail(error.message);
    if (photo?.storage_path) {
      await supabase.storage
        .from("cleaning-photos")
        .remove([String((photo as { storage_path: string }).storage_path)]);
    }
    revalidateTaskViews(taskId);
    return ok();
  } catch (e) {
    return fail(toMessage(e));
  }
}

// ---------------------------------------------------------------------------
// 手動タスク追加（管理者）
// ---------------------------------------------------------------------------
const manualSchema = z.object({
  masterId: z.string().uuid(),
  taskDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  timeSlot: z.enum(TIME_SLOTS).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
});

export async function createManualTaskAction(input: {
  masterId: string;
  taskDate?: string;
  timeSlot?: string;
  assigneeId?: string | null;
  dueTime?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const me = await assertAdminOrCleaningLeader();
    const parsed = manualSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "入力エラー");
    const supabase = await createClient();

    const { data: m } = await supabase
      .from("cleaning_master")
      .select(
        "id, name, area_id, category_id, position, default_assignee_id, photo_requirement, priority, estimated_minutes, notes, " +
          "area:cleaning_areas!area_id(name), category:cleaning_categories!category_id(name)",
      )
      .eq("id", parsed.data.masterId)
      .maybeSingle();
    if (!m) return fail("清掃項目が見つかりません");
    const master = m as unknown as Record<string, unknown>;

    const taskDate = parsed.data.taskDate ?? jstDateString();
    const timeSlot = parsed.data.timeSlot ?? "open_hours";
    const store = await getStoreSettings();
    const dueTime = resolveDueTime(
      { dueTime: parsed.data.dueTime ?? null, timeSlot: timeSlot as never },
      store.timeSlots,
    );
    const dueAt = dueTime
      ? jstDateTimeToInstant(taskDate, dueTime).toISOString()
      : null;

    const areaName =
      (Array.isArray(master.area) ? (master.area[0] as { name?: string }) : (master.area as { name?: string } | null))
        ?.name ?? null;
    const categoryName =
      (Array.isArray(master.category)
        ? (master.category[0] as { name?: string })
        : (master.category as { name?: string } | null))?.name ?? null;

    const { data, error } = await supabase
      .from("cleaning_tasks")
      .insert({
        master_id: master.id,
        schedule_id: null,
        task_date: taskDate,
        master_name: master.name,
        area_id: master.area_id,
        area_label: areaName,
        category_id: master.category_id,
        category_label: categoryName,
        time_slot: timeSlot,
        due_at: dueAt,
        position: master.position,
        assignee_id: parsed.data.assigneeId ?? master.default_assignee_id ?? null,
        photo_requirement: master.photo_requirement ?? "optional",
        priority: master.priority ?? "normal",
        estimated_minutes: master.estimated_minutes,
        notes: master.notes,
        status: "pending",
        source: "manual",
        created_by: me.id,
      })
      .select("id")
      .single();
    if (error || !data) return fail(`追加に失敗しました: ${error?.message ?? ""}`);

    const created = data as { id: string };
    await supabase.from("cleaning_logs").insert({
      task_id: created.id,
      master_id: String(master.id),
      master_name: String(master.name),
      task_date: taskDate,
      action: "generate",
      status_after: "pending",
      actor_id: me.id,
      comment: "手動追加",
    });
    revalidatePath("/today");
    revalidatePath("/admin");
    return ok({ id: String(created.id) });
  } catch (e) {
    return fail(toMessage(e));
  }
}
