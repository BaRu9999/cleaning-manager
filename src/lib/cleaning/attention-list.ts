/**
 * 管理ダッシュボード「要対応一覧」の表示用純関数（案1 第2フェーズ）。
 * 既存データ（本日のタスク＋設備異常件数）だけで判定し、新しい集計は行わない。
 * 要対応の定義は today-view.ts と共通: 期限超過、または優先度「高」で未完了。
 * これに加え、管理者向けに未割当・繰越も一覧へ含める（判定のみ、業務処理なし）。
 */

import type { Priority, TaskStatus } from "@/config/constants";
import { isAttentionTask, sortTodayTasks } from "./today-view";

export interface AttentionTask {
  id: string;
  masterName: string;
  areaLabel: string | null;
  categoryLabel: string | null;
  status: TaskStatus;
  priority: Priority;
  assigneeId: string | null;
  assigneeName: string | null;
  dueAt: string | null;
  fixedTime: string | null;
  originTaskId: string | null;
}

export type AttentionKind = "overdue" | "high" | "unassigned" | "carriedOver";

export const ATTENTION_KIND_LABEL: Record<AttentionKind, string> = {
  overdue: "期限超過",
  high: "優先度：高",
  unassigned: "未割当",
  carriedOver: "繰越",
};

const isOpen = (s: TaskStatus) =>
  s === "pending" || s === "in_progress" || s === "overdue";

/** タスクが要対応一覧に載る理由（複数可）。載らない場合は空配列。 */
export function attentionKinds(t: AttentionTask): AttentionKind[] {
  if (!isOpen(t.status)) return [];
  const kinds: AttentionKind[] = [];
  if (t.status === "overdue") kinds.push("overdue");
  else if (isAttentionTask(t)) kinds.push("high");
  if (!t.assigneeId) kinds.push("unassigned");
  if (t.originTaskId) kinds.push("carriedOver");
  return kinds;
}

export interface AttentionSummary<T extends AttentionTask> {
  /** 表示順（期限超過→実施中→未実施、優先度高が先）に並べた要対応タスク */
  items: { task: T; kinds: AttentionKind[] }[];
  counts: Record<AttentionKind, number>;
  total: number;
}

export function summarizeAttention<T extends AttentionTask>(
  tasks: T[],
): AttentionSummary<T> {
  const counts: Record<AttentionKind, number> = {
    overdue: 0,
    high: 0,
    unassigned: 0,
    carriedOver: 0,
  };
  const flagged = tasks
    .map((task) => ({ task, kinds: attentionKinds(task) }))
    .filter((x) => x.kinds.length > 0);
  for (const { kinds } of flagged) {
    for (const k of kinds) counts[k] += 1;
  }
  const order = new Map(sortTodayTasks(flagged.map((x) => x.task)).map((t, i) => [t.id, i]));
  const items = [...flagged].sort(
    (a, b) => (order.get(a.task.id) ?? 0) - (order.get(b.task.id) ?? 0),
  );
  return { items, counts, total: items.length };
}
