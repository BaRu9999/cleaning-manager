/**
 * 清掃項目マスタ一覧（/admin/master）の検索・絞り込み・並び替え（表示専用の純関数。v2 Phase 2）。
 * - 入力は既存の listMasters() の結果（取得済み配列）。DB への追加問い合わせはしない。
 * - 条件は URL の searchParams（GET フォーム）から受け取る。クライアント状態には依存しない。
 */

import {
  FREQUENCIES,
  PHOTO_REQUIREMENTS,
  PRIORITIES,
  type Frequency,
  type PhotoRequirement,
  type Priority,
} from "@/config/constants";
import type { CleaningMaster } from "@/lib/types/domain";

export const MASTER_SORTS = ["name", "area", "priority", "minutes", "updated"] as const;
export type MasterSort = (typeof MASTER_SORTS)[number];
export const MASTER_SORT_LABELS: Record<MasterSort, string> = {
  name: "名前順",
  area: "カテゴリー・エリア順",
  priority: "優先度の高い順",
  minutes: "目安時間の長い順",
  updated: "更新が新しい順",
};

export const MASTER_STATUS_FILTERS = ["all", "active", "inactive"] as const;
export type MasterStatusFilter = (typeof MASTER_STATUS_FILTERS)[number];
export const MASTER_STATUS_FILTER_LABELS: Record<MasterStatusFilter, string> = {
  all: "すべて",
  active: "有効のみ",
  inactive: "無効のみ",
};

/** カテゴリー・エリア未設定を表す値 */
export const UNSET = "none";

export interface MasterListQuery {
  q: string;
  /** カテゴリー ID / UNSET / ""(指定なし) */
  category: string;
  /** エリア ID / UNSET / ""(指定なし) */
  area: string;
  status: MasterStatusFilter;
  frequency: Frequency | "";
  photo: PhotoRequirement | "";
  priority: Priority | "";
  sort: MasterSort;
}

export const DEFAULT_MASTER_QUERY: MasterListQuery = {
  q: "",
  category: "",
  area: "",
  status: "all",
  frequency: "",
  photo: "",
  priority: "",
  sort: "name",
};

type RawParams = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

function oneOf<T extends string>(list: readonly T[], v: string, fallback: T | ""): T | "" {
  return (list as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** searchParams → 条件。未知の値は無視して既定値にする（URL 手入力・古いリンク対策） */
export function parseMasterListQuery(sp: RawParams): MasterListQuery {
  return {
    q: first(sp.q).slice(0, 100),
    category: first(sp.category).slice(0, 64),
    area: first(sp.area).slice(0, 64),
    status: (oneOf(MASTER_STATUS_FILTERS, first(sp.status), "all") || "all") as MasterStatusFilter,
    frequency: oneOf(FREQUENCIES, first(sp.frequency), ""),
    photo: oneOf(PHOTO_REQUIREMENTS, first(sp.photo), ""),
    priority: oneOf(PRIORITIES, first(sp.priority), ""),
    sort: (oneOf(MASTER_SORTS, first(sp.sort), "name") || "name") as MasterSort,
  };
}

function matchesKeyword(m: CleaningMaster, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return [m.name, m.categoryName, m.areaName, m.description, m.position, m.defaultAssigneeName]
    .filter((v): v is string => !!v)
    .some((v) => v.toLowerCase().includes(needle));
}

export function filterMasters(masters: CleaningMaster[], q: MasterListQuery): CleaningMaster[] {
  return masters.filter((m) => {
    if (!matchesKeyword(m, q.q)) return false;
    if (q.category) {
      if (q.category === UNSET ? m.categoryId != null : m.categoryId !== q.category) return false;
    }
    if (q.area) {
      if (q.area === UNSET ? m.areaId != null : m.areaId !== q.area) return false;
    }
    if (q.status === "active" && !m.active) return false;
    if (q.status === "inactive" && m.active) return false;
    if (q.frequency && !m.schedules.some((s) => s.frequency === q.frequency)) return false;
    if (q.photo && m.photoRequirement !== q.photo) return false;
    if (q.priority && m.priority !== q.priority) return false;
    return true;
  });
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, normal: 1, low: 2 };
const collator = new Intl.Collator("ja");

export function sortMasters(masters: CleaningMaster[], sort: MasterSort): CleaningMaster[] {
  const byName = (a: CleaningMaster, b: CleaningMaster) => collator.compare(a.name, b.name);
  const out = [...masters];
  switch (sort) {
    case "name":
      return out.sort(byName);
    case "area":
      return out.sort(
        (a, b) =>
          // 未分類は末尾
          Number(a.categoryName == null) - Number(b.categoryName == null) ||
          collator.compare(a.categoryName ?? "", b.categoryName ?? "") ||
          Number(a.areaName == null) - Number(b.areaName == null) ||
          collator.compare(a.areaName ?? "", b.areaName ?? "") ||
          byName(a, b),
      );
    case "priority":
      return out.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || byName(a, b));
    case "minutes":
      // 未設定は末尾
      return out.sort(
        (a, b) =>
          (b.estimatedMinutes ?? -1) - (a.estimatedMinutes ?? -1) || byName(a, b),
      );
    case "updated":
      return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byName(a, b));
  }
}

/** 既定値から変更されている絞り込み条件の数（並び替えは含めない） */
export function activeFilterCount(q: MasterListQuery): number {
  let n = 0;
  if (q.q) n++;
  if (q.category) n++;
  if (q.area) n++;
  if (q.status !== "all") n++;
  if (q.frequency) n++;
  if (q.photo) n++;
  if (q.priority) n++;
  return n;
}

/**
 * 条件 → クエリ文字列（既定値は省く）。`omit` に指定したキーは除外する
 * （絞り込みチップの「この条件だけ外す」リンク用）。先頭の "?" を含む。空なら ""。
 */
export function buildMasterListHref(
  basePath: string,
  q: MasterListQuery,
  omit: (keyof MasterListQuery)[] = [],
): string {
  const params = new URLSearchParams();
  for (const key of Object.keys(DEFAULT_MASTER_QUERY) as (keyof MasterListQuery)[]) {
    if (omit.includes(key)) continue;
    const v = q[key];
    if (v && v !== DEFAULT_MASTER_QUERY[key]) params.set(key, v);
  }
  const s = params.toString();
  return s ? `${basePath}?${s}` : basePath;
}

export interface Option {
  value: string;
  label: string;
}

/** 取得済みマスタからカテゴリー・エリアの選択肢を作る（追加取得なし） */
export function masterFilterOptions(masters: CleaningMaster[]): {
  categories: Option[];
  areas: Option[];
} {
  const cats = new Map<string, string>();
  const areas = new Map<string, string>();
  let hasNoCat = false;
  let hasNoArea = false;
  for (const m of masters) {
    if (m.categoryId) cats.set(m.categoryId, m.categoryName ?? "(名称なし)");
    else hasNoCat = true;
    if (m.areaId) {
      areas.set(m.areaId, (m.categoryName ? `${m.categoryName} / ` : "") + (m.areaName ?? "(名称なし)"));
    } else hasNoArea = true;
  }
  const toOptions = (map: Map<string, string>) =>
    [...map.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => collator.compare(a.label, b.label));
  return {
    categories: [...toOptions(cats), ...(hasNoCat ? [{ value: UNSET, label: "未分類" }] : [])],
    areas: [...toOptions(areas), ...(hasNoArea ? [{ value: UNSET, label: "エリア未設定" }] : [])],
  };
}
