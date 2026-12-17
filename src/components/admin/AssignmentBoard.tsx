"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { Lock, Unlock, Users, Wand2 } from "lucide-react";
import { PRIORITY_LABELS, type Priority, type TaskStatus } from "@/config/constants";
import { cn } from "@/lib/cn";
import { formatWorkload } from "@/lib/cleaning/workload";
import {
  UNASSIGNED_KEY,
  describeAssigneeChange,
  groupByAssignee,
  groupByPosition,
  loadBarPercent,
  type TaskGroup,
} from "@/lib/cleaning/assignment-view";
import { StatusBadge } from "@/components/ui/Badge";
import {
  runAutoAssignAction,
  setAssignmentLockAction,
  setTaskAssigneeAction,
} from "@/lib/data/assignment-actions";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Field";

export interface AssignmentTask {
  id: string;
  masterName: string;
  areaLabel: string | null;
  slotLabel: string;
  dueLabel: string | null;
  estimatedMinutes: number | null;
  priority: Priority;
  status: TaskStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  assignmentLocked: boolean;
  position: string | null;
}

interface StaffOption {
  id: string;
  name: string;
  /** 本日対応できるポジション（表示のみ） */
  positions?: string[];
}

type TaskPatch =
  | { type: "reassign"; taskId: string; assigneeId: string | null; assigneeName: string | null }
  | { type: "lock"; taskId: string; locked: boolean };

/** 保存前の変更内容（確認してから既存の保存処理 reassign() を呼ぶ） */
interface DraftChange {
  taskId: string;
  toId: string;
}

export function AssignmentBoard({
  date,
  tasks,
  staffOptions,
  presentCount,
}: {
  date: string;
  tasks: AssignmentTask[];
  /** 清掃対応可の出勤スタッフ（担当の選択肢） */
  staffOptions: StaffOption[];
  /** 出勤登録済みの人数（清掃対応可かどうかを問わない）。出勤確認の表示用 */
  presentCount?: number;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [view, setView] = useState<"staff" | "position">("staff");
  const [draft, setDraft] = useState<DraftChange | null>(null);
  // 担当変更・固定トグルはクリック直後に反映（失敗時は自動でtasksへ戻る＝ロールバック）
  const [optimisticTasks, applyPatch] = useOptimistic<AssignmentTask[], TaskPatch>(
    tasks,
    (state, patch) =>
      state.map((t) => {
        if (t.id !== patch.taskId) return t;
        return patch.type === "reassign"
          ? { ...t, assigneeId: patch.assigneeId, assigneeName: patch.assigneeName }
          : { ...t, assignmentLocked: patch.locked };
      }),
  );

  const staffGroups = useMemo(
    () => groupByAssignee(optimisticTasks, staffOptions),
    [optimisticTasks, staffOptions],
  );
  const positionGroups = useMemo(() => groupByPosition(optimisticTasks), [optimisticTasks]);
  const groups = view === "staff" ? staffGroups : positionGroups;

  const unassignedCount = optimisticTasks.filter((t) => !t.assigneeId).length;
  const assigneeGroups = staffGroups.filter((g) => g.key !== UNASSIGNED_KEY);
  const maxMinutes = Math.max(0, ...assigneeGroups.map((g) => g.totalMinutes));

  function confirmDraft() {
    if (!draft) return;
    const d = draft;
    setDraft(null);
    reassign(d.taskId, d.toId);
  }

  function autoAssign() {
    setError(null);
    setMsg(null);
    startTransition(async () => {
      try {
        const res = await runAutoAssignAction(date);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setMsg(`自動割当: ${res.data.assigned}件 割当（未割当 ${res.data.unassigned}件）`);
        // router.refresh()はプリフェッチ競合でハングする事例が確認されたため
        // 呼ばない。フルリロードで確実に最新状態を表示する
        // （件数メッセージを読めるよう少し待ってから）。
        setTimeout(() => window.location.reload(), 1200);
      } catch {
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  }

  function reassign(taskId: string, staffId: string) {
    setError(null);
    const assigneeName = staffId ? (staffOptions.find((s) => s.id === staffId)?.name ?? null) : null;
    startTransition(async () => {
      applyPatch({ type: "reassign", taskId, assigneeId: staffId || null, assigneeName });
      try {
        const res = await setTaskAssigneeAction(taskId, staffId || null);
        // router.refresh()はプリフェッチ競合でハングする事例が確認されたため
        // 呼ばない。フルリロードで確実に最新状態を表示する（失敗時も競合後の
        // 最新状態を見せるため。楽観的更新は自動でtasksへ戻り、エラー
        // メッセージを読めるよう少し待ってから）。
        if (!res.ok) {
          setError(res.error);
          setTimeout(() => window.location.reload(), 1500);
          return;
        }
        window.location.reload();
      } catch {
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  }

  function toggleLock(taskId: string, locked: boolean) {
    startTransition(async () => {
      applyPatch({ type: "lock", taskId, locked });
      try {
        const res = await setAssignmentLockAction(taskId, locked);
        // router.refresh()はプリフェッチ競合でハングする事例が確認されたため
        // 呼ばない。フルリロードで確実に最新状態を表示する（エラーメッセージを
        // 読めるよう失敗時は少し待ってから）。
        if (!res.ok) {
          setError(res.error);
          setTimeout(() => window.location.reload(), 1500);
          return;
        }
        window.location.reload();
      } catch {
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  }

  return (
    <Card>
      <CardHeader
        title="本日の清掃割当"
        subtitle="推定作業時間が均等になるよう自動配分します。手動で変更した担当は固定され、再割当しても保持されます。"
        action={
          <Button onClick={autoAssign} disabled={pending}>
            <Wand2 className="h-3.5 w-3.5" aria-hidden />
            {pending ? "割当中…" : "本日の清掃を自動割当"}
          </Button>
        }
      />
      <CardBody className="space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {msg ? <Alert tone="success">{msg}</Alert> : null}

        {/* 出勤確認（担当の選択肢は清掃対応可の出勤者のみ） */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <span className="inline-flex items-center gap-1 font-bold text-foreground">
            <Users className="h-4 w-4" aria-hidden />
            出勤確認
          </span>
          {presentCount != null ? (
            <span className="tabular">出勤 {presentCount}名</span>
          ) : null}
          <span className="tabular">清掃対応可 {staffOptions.length}名</span>
          <span className="tabular">清掃 {optimisticTasks.length}件</span>
        </div>
        {staffOptions.length === 0 ? (
          <Alert tone="warning" title="清掃対応可の出勤スタッフがいません">
            上の「本日の出勤スタッフ」で出勤者にチェックを入れ（必要なら「清掃対応可」も確認し）保存してください。担当は出勤者からのみ選べます。
          </Alert>
        ) : null}
        {unassignedCount > 0 ? (
          <Alert tone="warning" title={`未割当の清掃が ${unassignedCount}件 あります`}>
            「自動割当」を実行するか、下の「未割当」から担当を選んでください。
          </Alert>
        ) : optimisticTasks.length > 0 ? (
          <p className="text-sm font-bold text-success-fg">✓ すべての清掃に担当が割り当てられています</p>
        ) : null}

        {/* スタッフ別の負荷（既存データの件数・推定分のみ。バーは最大の人に対する割合） */}
        {assigneeGroups.length > 0 ? (
          <section aria-labelledby="load-heading" className="space-y-1.5">
            <h3 id="load-heading" className="text-sm font-bold text-slate-700">
              スタッフ別の負荷（推定作業時間）
            </h3>
            <ul className="space-y-1.5">
              {assigneeGroups.map((g) => {
                const pct = loadBarPercent(g.totalMinutes, maxMinutes);
                return (
                  <li key={g.key} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-2 text-sm">
                    <span className="truncate font-bold text-slate-800" title={g.name}>
                      {g.name}
                      {!g.onShift ? <span className="ml-1 text-xs font-normal text-warning-fg">（出勤外）</span> : null}
                    </span>
                    <span
                      className="h-3 overflow-hidden rounded-full bg-slate-100"
                      role="img"
                      aria-label={`${g.name}: ${g.tasks.length}件・${g.totalMinutes}分（最大の${pct}%）`}
                    >
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          g.tasks.length === 0 ? "bg-transparent" : "bg-slate-600",
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                    <span className="tabular w-28 text-right text-xs font-bold text-slate-700">
                      {g.tasks.length}件・{g.totalMinutes}分
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {/* 表示切替 */}
        <div className="flex gap-1" role="group" aria-label="グループの切替">
          {(
            [
              ["staff", "スタッフ別"],
              ["position", "ポジション別"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "tap rounded-lg border px-3 text-sm font-bold",
                view === v ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-surface text-slate-700",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {optimisticTasks.length === 0 ? (
          <p className="text-sm text-muted">本日の清掃タスクがありません。</p>
        ) : (
          groups.map((g) => (
            <GroupBlock
              key={g.key}
              group={g}
              view={view}
              staffOptions={staffOptions}
              pending={pending}
              draft={draft}
              onDraft={setDraft}
              onConfirm={confirmDraft}
              onToggleLock={toggleLock}
            />
          ))
        )}
      </CardBody>
    </Card>
  );
}

function GroupBlock({
  group: g,
  view,
  staffOptions,
  pending,
  draft,
  onDraft,
  onConfirm,
  onToggleLock,
}: {
  group: TaskGroup<AssignmentTask>;
  view: "staff" | "position";
  staffOptions: StaffOption[];
  pending: boolean;
  draft: DraftChange | null;
  onDraft: (d: DraftChange | null) => void;
  onConfirm: () => void;
  onToggleLock: (taskId: string, locked: boolean) => void;
}) {
  const isUnassigned = view === "staff" && g.key === UNASSIGNED_KEY;
  return (
    <section
      aria-label={g.name}
      className={cn(
        "rounded-lg border p-3",
        isUnassigned ? "border-2 border-warning-border bg-warning-subtle" : "border-border bg-surface",
      )}
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className={cn("text-sm font-bold", isUnassigned ? "text-warning-fg" : "text-slate-800")}>
          {isUnassigned ? "! 未割当" : g.name}
          {view === "staff" && g.positions.length > 0 ? (
            <span className="ml-1 text-xs font-normal text-slate-600">（{g.positions.join("・")}）</span>
          ) : null}
          {view === "staff" && !isUnassigned && !g.onShift ? (
            <span className="ml-1 text-xs font-normal text-warning-fg">出勤外の担当</span>
          ) : null}
        </h3>
        <span className="tabular text-xs font-bold text-slate-600">
          {g.tasks.length}件 ・ 合計{g.totalMinutes}分 ・ {g.totalPoints}pt
        </span>
      </div>
      {g.tasks.length === 0 ? (
        <p className="text-xs text-muted">担当している清掃はありません</p>
      ) : (
        <ul className="space-y-1.5">
          {g.tasks.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              showAssignee={view === "position"}
              staffOptions={staffOptions}
              pending={pending}
              draft={draft?.taskId === t.id ? draft : null}
              onDraft={onDraft}
              onConfirm={onConfirm}
              onToggleLock={onToggleLock}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function TaskRow({
  task: t,
  showAssignee,
  staffOptions,
  pending,
  draft,
  onDraft,
  onConfirm,
  onToggleLock,
}: {
  task: AssignmentTask;
  showAssignee: boolean;
  staffOptions: StaffOption[];
  pending: boolean;
  draft: DraftChange | null;
  onDraft: (d: DraftChange | null) => void;
  onConfirm: () => void;
  onToggleLock: (taskId: string, locked: boolean) => void;
}) {
  const locked = t.status === "done" || t.status === "in_progress";
  const selectId = `assignee-${t.id}`;
  const toName = draft ? (staffOptions.find((s) => s.id === draft.toId)?.name ?? null) : null;
  return (
    <li className="rounded-md bg-background px-2.5 py-2 text-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1">
            <span className="font-bold text-slate-800">{t.masterName}</span>
            {t.priority === "high" ? (
              <span className="rounded-md border border-warning-border bg-warning-subtle px-1.5 text-xs font-bold text-warning-fg">
                ▲ 優先度{PRIORITY_LABELS.high}
              </span>
            ) : null}
            {t.status !== "pending" ? <StatusBadge status={t.status} /> : null}
          </div>
          <div className="text-xs text-slate-600">
            {t.areaLabel ?? "—"} ・ {t.slotLabel}
            {t.dueLabel ? ` ・ 期限${t.dueLabel}` : ""} ・ {formatWorkload(t.estimatedMinutes)}
            {t.position ? ` ・ ${t.position}` : ""}
            {showAssignee ? ` ・ 担当: ${t.assigneeName ?? "未割当"}` : ""}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <label htmlFor={selectId} className="sr-only">
            {t.masterName}の担当
          </label>
          <Select
            id={selectId}
            value={draft ? draft.toId : (t.assigneeId ?? "")}
            disabled={pending || locked}
            onChange={(e) => {
              const toId = e.target.value;
              // 元の担当に戻したら変更なし（確認を閉じる）
              onDraft(toId === (t.assigneeId ?? "") ? null : { taskId: t.id, toId });
            }}
            className="tap min-w-[9rem] py-1.5 text-sm"
          >
            <option value="">未割当</option>
            {t.assigneeId && !staffOptions.some((s) => s.id === t.assigneeId) ? (
              <option value={t.assigneeId}>{t.assigneeName ?? "現在の担当"}（出勤外）</option>
            ) : null}
            {staffOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <button
            type="button"
            title={t.assignmentLocked ? "固定解除" : "固定する"}
            aria-pressed={t.assignmentLocked}
            onClick={() => onToggleLock(t.id, !t.assignmentLocked)}
            disabled={pending}
            className={cn(
              "tap flex items-center gap-1 rounded-md border px-2.5 text-xs font-bold",
              t.assignmentLocked
                ? "border-slate-800 bg-slate-800 text-white"
                : "border-slate-300 bg-surface text-slate-700",
            )}
          >
            {t.assignmentLocked ? (
              <Lock className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Unlock className="h-3.5 w-3.5" aria-hidden />
            )}
            {t.assignmentLocked ? "固定中" : "自動"}
          </button>
        </div>
      </div>
      {locked ? (
        <p className="mt-1 text-xs text-muted">
          {t.status === "done" ? "完了済み" : "実施中"}のため担当は変更できません
        </p>
      ) : null}
      {draft ? (
        <div
          role="group"
          aria-label="担当変更の確認"
          className="mt-2 rounded-md border border-primary-border bg-primary-subtle p-2"
        >
          <p className="text-sm text-foreground">
            {describeAssigneeChange(t.masterName, t.assigneeName, toName)}
            <span className="block text-xs text-slate-700">保存すると、この担当は固定され自動割当で上書きされません。</span>
          </p>
          <div className="mt-2 flex gap-2">
            <Button onClick={onConfirm} disabled={pending}>
              変更を保存
            </Button>
            <Button variant="secondary" onClick={() => onDraft(null)} disabled={pending}>
              取り消す
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
