/**
 * 清掃履歴（/history）の表示専用ロジック（純関数。v2 Phase 3）。
 * - 取得条件（期間の既定値・上限400件・searchParams のキー名）は page.tsx の既存実装のまま。
 *   ここでは「表示用の条件チップ・解除リンク・サムネイル対象の選定」だけを扱う。
 * - DB への問い合わせはしない。
 */

import type { CleaningTask } from "@/lib/types/domain";

/** 履歴の searchParams キー（既存の HistoryFiltersBar と同じ名前を維持） */
export const HISTORY_PARAM_KEYS = [
  "from",
  "to",
  "status",
  "completedById",
  "categoryId",
  "areaId",
  "masterId",
  "q",
] as const;
export type HistoryParamKey = (typeof HISTORY_PARAM_KEYS)[number];
export type HistoryQuery = Record<HistoryParamKey, string>;

/** 状態フィルタの選択肢（値は既存 getHistory が解釈するものと同一） */
export const HISTORY_STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "done", label: "完了" },
  { value: "not_done", label: "未実施（未実施・期限超過・スキップ）" },
  { value: "overdue", label: "期限超過のみ" },
  { value: "skipped", label: "スキップのみ" },
];

type RawParams = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

/**
 * 画面表示用に searchParams を正規化する（期間の既定値は呼び出し側で決めたものを渡す）。
 * 取得条件そのものは page.tsx が従来どおり組み立てる。
 */
export function parseHistoryQuery(
  sp: RawParams,
  defaults: { from: string; to: string },
): HistoryQuery {
  return {
    from: first(sp.from) || defaults.from,
    to: first(sp.to) || defaults.to,
    status: first(sp.status),
    completedById: first(sp.completedById),
    categoryId: first(sp.categoryId),
    areaId: first(sp.areaId),
    masterId: first(sp.masterId),
    q: first(sp.q),
  };
}

/**
 * 条件 → /history の URL。`omit` に指定したキーは除外する（チップの「この条件だけ外す」用）。
 * 期間（from/to）は既定値でも明示して残す（外した場合はサーバー側の既定期間に戻る）。
 */
export function buildHistoryHref(q: HistoryQuery, omit: HistoryParamKey[] = []): string {
  const params = new URLSearchParams();
  for (const key of HISTORY_PARAM_KEYS) {
    if (omit.includes(key)) continue;
    const v = q[key];
    if (v) params.set(key, v);
  }
  const s = params.toString();
  return s ? `/history?${s}` : "/history";
}

export interface HistoryFilterOptions {
  users: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  areas: { id: string; name: string; categoryId: string }[];
  masters: { id: string; name: string }[];
}

export interface HistoryChip {
  key: HistoryParamKey;
  label: string;
}

/** 期間以外で指定中の絞り込み条件を「外せるチップ」に変換する */
export function historyFilterChips(q: HistoryQuery, options: HistoryFilterOptions): HistoryChip[] {
  const nameOf = (list: { id: string; name: string }[], id: string) =>
    list.find((o) => o.id === id)?.name ?? "（不明）";
  const out: HistoryChip[] = [];
  if (q.status) {
    const label = HISTORY_STATUS_OPTIONS.find((o) => o.value === q.status)?.label ?? q.status;
    out.push({ key: "status", label: `状態: ${label}` });
  }
  if (q.completedById) out.push({ key: "completedById", label: `実施: ${nameOf(options.users, q.completedById)}` });
  if (q.categoryId) out.push({ key: "categoryId", label: `カテゴリー: ${nameOf(options.categories, q.categoryId)}` });
  if (q.areaId) out.push({ key: "areaId", label: `場所: ${nameOf(options.areas, q.areaId)}` });
  if (q.masterId) out.push({ key: "masterId", label: `項目: ${nameOf(options.masters, q.masterId)}` });
  if (q.q) out.push({ key: "q", label: `キーワード: ${q.q}` });
  return out;
}

/** 期間を除く絞り込み条件をすべて外した URL（期間は維持） */
export function clearHistoryFiltersHref(q: HistoryQuery): string {
  return buildHistoryHref(q, ["status", "completedById", "categoryId", "areaId", "masterId", "q"]);
}

/**
 * サムネイルを表示するタスク ID（写真ありのものを上から最大 `limit` 件）。
 * 署名付きURLの発行件数を抑えるため上限を設ける。上限を超えた分は写真枚数だけを表示する。
 */
export function pickThumbnailTaskIds(
  tasks: Pick<CleaningTask, "id" | "photoCount">[],
  limit: number,
): string[] {
  const out: string[] = [];
  for (const t of tasks) {
    if (out.length >= limit) break;
    if (t.photoCount > 0) out.push(t.id);
  }
  return out;
}

/** カテゴリーごとにまとめたエリアの選択肢（optgroup 用。JS なしでも絞りやすくする） */
export function groupAreasByCategory(
  categories: { id: string; name: string }[],
  areas: { id: string; name: string; categoryId: string }[],
): { categoryId: string; categoryName: string; areas: { id: string; name: string }[] }[] {
  const out: { categoryId: string; categoryName: string; areas: { id: string; name: string }[] }[] = [];
  const known = new Set(categories.map((c) => c.id));
  for (const c of categories) {
    const list = areas.filter((a) => a.categoryId === c.id).map((a) => ({ id: a.id, name: a.name }));
    if (list.length > 0) out.push({ categoryId: c.id, categoryName: c.name, areas: list });
  }
  const orphans = areas.filter((a) => !known.has(a.categoryId)).map((a) => ({ id: a.id, name: a.name }));
  if (orphans.length > 0) out.push({ categoryId: "", categoryName: "その他", areas: orphans });
  return out;
}
