import { Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Select, TextInput } from "@/components/ui/Field";
import {
  HISTORY_STATUS_OPTIONS,
  groupAreasByCategory,
  type HistoryFilterOptions,
  type HistoryQuery,
} from "@/lib/cleaning/history-view";

export type FilterOptions = HistoryFilterOptions;
export type FilterValues = HistoryQuery;

/**
 * 清掃履歴の絞り込み（v2 Phase 3）。
 * GET フォームで送信する（ブラウザのフルナビゲーション。クライアント状態・router に依存しない）。
 * searchParams のキー名は従来と同じ（from/to/status/completedById/categoryId/areaId/masterId/q）。
 */
export function HistoryFiltersBar({
  options,
  initial,
}: {
  options: FilterOptions;
  initial: FilterValues;
}) {
  const areaGroups = groupAreasByCategory(options.categories, options.areas);
  const detailCount = [
    initial.completedById,
    initial.categoryId,
    initial.areaId,
    initial.masterId,
  ].filter(Boolean).length;

  return (
    <form
      method="get"
      action="/history"
      role="search"
      aria-label="清掃履歴の絞り込み"
      className="rounded-xl border border-border bg-surface p-3 shadow-sm"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="キーワード（清掃名）">
          <TextInput
            type="search"
            name="q"
            defaultValue={initial.q}
            placeholder="例: 冷蔵庫"
            enterKeyHint="search"
          />
        </Field>
        <Field label="開始日">
          <TextInput type="date" name="from" defaultValue={initial.from} />
        </Field>
        <Field label="終了日">
          <TextInput type="date" name="to" defaultValue={initial.to} />
        </Field>
        <Field label="状態">
          <Select name="status" defaultValue={initial.status}>
            <option value="">すべて</option>
            {HISTORY_STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <details className="group mt-2" open={detailCount > 0}>
        <summary className="tap inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-sm font-bold text-primary-fg [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal className="h-4 w-4" aria-hidden />
          清掃項目・実施者・場所で絞り込む
          {detailCount > 0 ? (
            <span className="tabular ml-1 rounded-md bg-primary-subtle px-1.5 text-xs">
              {detailCount}件指定中
            </span>
          ) : null}
        </summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="清掃項目">
            <Select name="masterId" defaultValue={initial.masterId}>
              <option value="">すべて</option>
              {options.masters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="実施スタッフ（完了登録した人）">
            <Select name="completedById" defaultValue={initial.completedById}>
              <option value="">すべて</option>
              {options.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="カテゴリー">
            <Select name="categoryId" defaultValue={initial.categoryId}>
              <option value="">すべて</option>
              {options.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="清掃場所" hint="カテゴリーと異なる場所を選ぶと該当なしになります">
            <Select name="areaId" defaultValue={initial.areaId}>
              <option value="">すべて</option>
              {areaGroups.map((g) => (
                <optgroup key={g.categoryId || "other"} label={g.categoryName}>
                  {g.areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
        </div>
      </details>

      <div className="mt-3 flex gap-2">
        <a
          href="/history"
          className="tap inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-bold text-foreground hover:bg-background"
        >
          リセット
        </a>
        <Button type="submit" className="flex-1">
          <Search className="h-4 w-4" aria-hidden />
          検索
        </Button>
      </div>
    </form>
  );
}
