/**
 * 出勤・清掃割当画面（/admin/assignments）の表示整形用の純関数（v2 Phase 2）。
 * - 自動割当ロジック（assign.ts / run-auto-assign.ts）には一切関与しない。
 * - 件数・合計分・pt は従来の AssignmentBoard と同じ数え方（グループ内の全タスクを合算）。
 */

import { getWorkloadRank } from "@/lib/cleaning/workload";

export interface BoardTask {
  id: string;
  assigneeId: string | null;
  assigneeName: string | null;
  estimatedMinutes: number | null;
  position: string | null;
}

export interface BoardStaff {
  id: string;
  name: string;
  positions?: string[];
}

export const UNASSIGNED_KEY = "__unassigned__";
export const NO_POSITION_KEY = "__no_position__";

export interface TaskGroup<T> {
  key: string;
  name: string;
  tasks: T[];
  totalMinutes: number;
  totalPoints: number;
  /** 出勤（清掃対応可）スタッフとして一覧にいるか。担当グループのみ意味を持つ */
  onShift: boolean;
  positions: string[];
}

/**
 * クライアントコンポーネントで SSR とブラウザの両方から呼ばれるため、実行環境の ICU に
 * 依存する localeCompare ではなくコードポイント順で比較する（ハイドレーション不一致の防止）。
 */
function byCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function totals<T extends BoardTask>(tasks: T[]) {
  return {
    totalMinutes: tasks.reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0),
    totalPoints: tasks.reduce((s, t) => s + getWorkloadRank(t.estimatedMinutes).points, 0),
  };
}

/**
 * 担当者別グループ。
 * - 未割当は先頭（強調表示のため）。タスクが無ければ出さない。
 * - 出勤中で担当0件のスタッフも 0件として並べる（負荷の偏りを見落とさないため）。
 * - 担当者は合計分の多い順（従来と同じ）。
 */
export function groupByAssignee<T extends BoardTask>(tasks: T[], staff: BoardStaff[]): TaskGroup<T>[] {
  const staffById = new Map(staff.map((s) => [s.id, s]));
  const map = new Map<string, { name: string; tasks: T[] }>();
  for (const s of staff) map.set(s.id, { name: s.name, tasks: [] });
  for (const t of tasks) {
    const key = t.assigneeId ?? UNASSIGNED_KEY;
    const g = map.get(key) ?? { name: t.assigneeName ?? (key === UNASSIGNED_KEY ? "未割当" : "(不明)"), tasks: [] };
    g.tasks.push(t);
    map.set(key, g);
  }
  const groups = [...map.entries()]
    .filter(([key, g]) => key !== UNASSIGNED_KEY || g.tasks.length > 0)
    .map(([key, g]) => ({
      key,
      name: g.name,
      tasks: g.tasks,
      ...totals(g.tasks),
      onShift: staffById.has(key),
      positions: staffById.get(key)?.positions ?? [],
    }));
  return groups.sort((a, b) =>
    a.key === UNASSIGNED_KEY
      ? -1
      : b.key === UNASSIGNED_KEY
        ? 1
        : b.totalMinutes - a.totalMinutes || byCodePoint(a.name, b.name),
  );
}

/** ポジション別グループ（タスクに設定されたポジション。未設定は末尾） */
export function groupByPosition<T extends BoardTask>(tasks: T[]): TaskGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const t of tasks) {
    const key = t.position || NO_POSITION_KEY;
    const arr = map.get(key) ?? [];
    arr.push(t);
    map.set(key, arr);
  }
  return [...map.entries()]
    .map(([key, ts]) => ({
      key,
      name: key === NO_POSITION_KEY ? "ポジション指定なし" : key,
      tasks: ts,
      ...totals(ts),
      onShift: false,
      positions: [],
    }))
    .sort((a, b) =>
      a.key === NO_POSITION_KEY ? 1 : b.key === NO_POSITION_KEY ? -1 : byCodePoint(a.name, b.name),
    );
}

/** 負荷バーの幅（最大値に対する割合 %, 0〜100）。最大0なら0 */
export function loadBarPercent(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.min(100, Math.round((value / max) * 100));
}

/** 保存前確認の文言 */
export function describeAssigneeChange(
  taskName: string,
  fromName: string | null,
  toName: string | null,
): string {
  return `「${taskName}」の担当を ${fromName ?? "未割当"} → ${toName ?? "未割当"} に変更します。`;
}
