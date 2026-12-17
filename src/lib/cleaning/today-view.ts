/**
 * 「今日の清掃」一覧の表示用純関数（案1 最小改修型）。
 * フィルタ判定と、時間帯グループ内での優先表示順だけを担う。
 * 業務処理（完了・開始・繰越等）には一切関与しない。
 */

import type { Priority, TaskStatus } from "@/config/constants";

export type TodayFilter = "all" | "mine" | "attention";

export interface TodayViewTask {
  status: TaskStatus;
  priority: Priority;
  assigneeId: string | null;
  dueAt: string | null;
  fixedTime: string | null;
}

const isOpen = (s: TaskStatus) =>
  s === "pending" || s === "in_progress" || s === "overdue";

/**
 * 要対応の定義: 期限超過、または優先度「高」で未完了のもの。
 * 既存データだけで判定でき、新しい集計は必要としない。
 */
export function isAttentionTask(t: TodayViewTask): boolean {
  if (t.status === "overdue") return true;
  return t.priority === "high" && isOpen(t.status);
}

export function filterTodayTasks<T extends TodayViewTask>(
  tasks: T[],
  filter: TodayFilter,
  myId: string,
): T[] {
  switch (filter) {
    case "mine":
      return tasks.filter((t) => t.assigneeId === myId);
    case "attention":
      return tasks.filter(isAttentionTask);
    case "all":
    default:
      return tasks;
  }
}

/** グループ内の表示順: 期限超過 → 実施中 → 未実施（優先度高が先）→ 完了 → スキップ */
const STATUS_RANK: Record<TaskStatus, number> = {
  overdue: 0,
  in_progress: 1,
  pending: 2,
  done: 3,
  skipped: 4,
};

function dueKey(t: TodayViewTask): string {
  // 想定外の型が来ても表示で例外にしない（防御的）
  const v = t.fixedTime ?? t.dueAt;
  return typeof v === "string" && v ? v : "99:99";
}

export function sortTodayTasks<T extends TodayViewTask>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const rank = (STATUS_RANK[a.status] ?? 99) - (STATUS_RANK[b.status] ?? 99);
    if (rank !== 0) return rank;
    if (a.priority !== b.priority) return a.priority === "high" ? -1 : 1;
    return dueKey(a).localeCompare(dueKey(b));
  });
}

/**
 * 優先キュー（v2）: 時間帯をまたいで「先にやるべき」要対応タスク（期限超過・優先度高の未完了）を
 * 一覧の先頭へ集め、残りは従来どおり時間帯グループで表示する。
 * 同じタスクを2か所に重複表示しない（queue と rest は排他）。
 * 判定は isAttentionTask と同じ定義のみを使い、新しい集計・指標は作らない。
 */
export function splitPriorityQueue<T extends TodayViewTask>(
  tasks: T[],
): { queue: T[]; rest: T[] } {
  const queue: T[] = [];
  const rest: T[] = [];
  for (const t of tasks) (isAttentionTask(t) ? queue : rest).push(t);
  return { queue: sortTodayTasks(queue), rest };
}

/** 完了・スキップ済み（折りたたみ対象）か */
export function isFinishedTask(t: { status: TaskStatus }): boolean {
  return t.status === "done" || t.status === "skipped";
}
