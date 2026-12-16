"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assertAdmin, assertAdminOrCleaningLeader, assertMember, ForbiddenError } from "@/lib/auth/guard";
import { addDays, jstDateString, jstDateTimeToInstant } from "@/lib/date/jst";
import { resolveDueTime } from "@/lib/cleaning/slots";
import { carryOverOneTask } from "@/lib/cleaning/run-carry-over";
import { getStoreSettings } from "./settings";
import { SKIP_REASON_CODES, TIME_SLOTS } from "@/config/constants";
import type { PhotoRequirement, Priority, TimeSlotKey } from "@/lib/types/domain";
import { fail, ok, toMessage, type ActionResult } from "./result";

/**
 * 開始・完了・スキップ・再開・写真登録・写真削除は、いずれも
 * `supabase/migrations/0015_task_rpc_hardening.sql` の SECURITY DEFINER RPC を呼ぶ。
 * cleaning_tasks の直接 UPDATE・cleaning_photos の直接 INSERT/DELETE は
 * 管理者のみに制限済み（RLS）のため、一般メンバーの操作はこの RPC が唯一の経路になる。
 *
 * RPC側では以下を保証する:
 *   - 実行者（actor_id）・時刻は常に auth.uid() / now() から決定し、クライアントからの
 *     指定を受け付けない（実行者の偽装・任意の時刻指定を防ぐ）。
 *   - 対象行を `select ... for update` でロックしてから状態判定するため、
 *     同じタスクに対する開始・完了・スキップ・再開・写真削除の競合はDB側で直列化される
 *     （例: 写真必須タスクの完了と、その唯一の写真の削除が同時に来ても結果が壊れない）。
 *   - 同一操作者による完了の二重送信（通信切断後の再送等）は冪等に成功扱いにする一方、
 *     別の操作者による競合は明確にエラーとして返す。
 * 例外発生時のメッセージ（RAISE EXCEPTION の本文）はそのまま fail() の表示文言として使う。
 */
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
  started_at: string | null;
  started_by: string | null;
  completed_at: string | null;
  completed_by: string | null;
  comment: string | null;
  actual_minutes: number | null;
  skip_reason: string | null;
  skip_reason_code: string | null;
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
    await assertMember();
    const supabase = await createClient();
    const { error } = await supabase.rpc("start_cleaning_task", { p_task_id: taskId });
    // revalidatePath は呼ばない: Server Action 応答に RSC 再描画ペイロードが
    // 含まれ、Safari で応答取得が "Load failed" となり保存成功後でも
    // エラー画面になる事例が本番で確認された（2026-12-16）。
    // 対象ページは force-dynamic で、クライアントは成功後にフルリロード/
    // フルナビゲーションするため、キャッシュ無効化なしでも最新状態が表示される。
    if (error) return fail(error.message);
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
    await assertMember();
    const parsed = completeSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "入力エラー");
    const supabase = await createClient();

    const { error } = await supabase.rpc("complete_cleaning_task", {
      p_task_id: taskId,
      p_comment: parsed.data.comment || null,
      p_actual_minutes: parsed.data.actualMinutes ?? null,
    });
    // revalidatePath は呼ばない（startTaskAction と同じ理由）。
    if (error) return fail(error.message);
    // 繰越元タスクの遡及完了（origin_task_id チェーンを遡って done にする）は
    // complete_cleaning_task RPC 内で主タスクの完了と同一トランザクションで実行済み
    // （Phase 6、0016_phase6_hardening_additive.sql）。RPC を直接呼び出された場合や
    // 途中で通信が切断された場合でも取り残しが起きないよう、TypeScript 側では
    // 何もしない。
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
    const { data, error } = await supabase
      .rpc("skip_cleaning_task", {
        p_task_id: taskId,
        p_reason_code: reasonCode,
        p_note: note || null,
        p_carry_over: carryOver,
      })
      .single();
    if (error) {
      revalidateTaskViews(taskId);
      return fail(error.message);
    }
    const task = data as TaskRow;

    let carriedOver = false;
    let resultNote: string | undefined;

    // carry_over=true は skip_cleaning_task 内で carry_over_pending=true として
    // スキップと同一トランザクションで確定済み（Phase 6、0016）。ここから下の
    // 繰越タスク作成は「スキップは成立済み」という前提のベストエフォートの後続処理であり、
    // 失敗してもスキップ自体の成功は取り消さない。失敗時は carry_over_pending=true が
    // 残るため、夜間の自動繰越 Cron（runAutoCarryOver）が再試行する。
    if (carryOver) {
      const admin = createAdminClient();
      try {
        const nextDate = addDays(task.task_date, 1);
        const result = await carryOverOneTask(
          admin,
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
        await admin.from("cleaning_tasks").update({ carry_over_pending: false }).eq("id", task.id);
      } catch {
        // 繰越タスクの作成に失敗。スキップ自体は成功しているため失敗として返さず、
        // carry_over_pending=true のまま次回の自動繰越処理に委ねる。
        resultNote = "繰越の作成に失敗しました。自動的に再試行されますので、しばらくお待ちください。";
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
    await assertAdmin();
    const supabase = await createClient();
    const { error } = await supabase.rpc("reopen_cleaning_task", { p_task_id: taskId });
    revalidateTaskViews(taskId);
    if (error) return fail(error.message);
    return ok();
  } catch (e) {
    return fail(toMessage(e));
  }
}

// ---------------------------------------------------------------------------
// 写真の登録（アップロード自体はクライアントが Storage へ直接。ここは行の作成）
// 実ファイルの存在・所有者・パスの整合性・サイズ/形式は attach_cleaning_photo RPC が
// storage.objects を直接参照して検証する（クライアント指定の bytes は信用しない）。
// ---------------------------------------------------------------------------
const attachSchema = z.object({
  taskId: z.string().uuid(),
  storagePath: z.string().min(1).max(400),
});

export async function attachPhotoAction(input: {
  taskId: string;
  storagePath: string;
  bytes?: number | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    await assertMember();
    const parsed = attachSchema.safeParse(input);
    if (!parsed.success) return fail("写真情報が不正です");
    const supabase = await createClient();
    const { data, error } = await supabase
      .rpc("attach_cleaning_photo", {
        p_task_id: parsed.data.taskId,
        p_storage_path: parsed.data.storagePath,
      })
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
    const { data: storagePath, error } = await supabase
      .rpc("delete_cleaning_photo", { p_photo_id: photoId })
      .single();
    if (error) return fail(error.message);
    if (storagePath) {
      await supabase.storage.from("cleaning-photos").remove([String(storagePath)]);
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
