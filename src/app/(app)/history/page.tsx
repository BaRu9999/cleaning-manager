import { X } from "lucide-react";
import { requireMember } from "@/lib/auth/guard";
import { getHistory, getPhotosForTasks, type HistoryFilters } from "@/lib/data/tasks";
import { listAreas, listAssignableUsers, listCategories, listMasters } from "@/lib/data/masters";
import { addDays, jstDateString } from "@/lib/date/jst";
import { summarizeProgress } from "@/lib/cleaning/progress";
import {
  buildHistoryHref,
  clearHistoryFiltersHref,
  historyFilterChips,
  parseHistoryQuery,
  pickThumbnailTaskIds,
} from "@/lib/cleaning/history-view";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { HistoryFiltersBar } from "@/components/history/HistoryFiltersBar";
import { HistoryList } from "@/components/history/HistoryList";
import { DefinitionNote } from "@/components/ui/DefinitionNote";
import { Alert } from "@/components/ui/Alert";

export const dynamic = "force-dynamic";

type SP = Record<string, string | undefined>;

/** 取得件数の上限（既存どおり） */
const HISTORY_LIMIT = 400;
/** サムネイルを表示する写真ありタスクの上限（署名付きURLの発行を抑える。超過分は枚数のみ表示） */
const THUMBNAIL_TASK_LIMIT = 60;

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  await requireMember();
  const sp = await searchParams;

  const today = jstDateString();
  const from = sp.from || addDays(today, -30);
  const to = sp.to || today;

  const filters: HistoryFilters = {
    from,
    to,
    completedById: sp.completedById || undefined,
    areaId: sp.areaId || undefined,
    categoryId: sp.categoryId || undefined,
    masterId: sp.masterId || undefined,
    status: (sp.status as HistoryFilters["status"]) || undefined,
    q: sp.q || undefined,
    limit: HISTORY_LIMIT,
  };

  const [tasks, users, categories, areas, masters] = await Promise.all([
    getHistory(filters),
    listAssignableUsers(),
    listCategories({ includeInactive: true }),
    listAreas({ includeInactive: true }),
    listMasters({ includeInactive: true }),
  ]);

  // サムネイル: 既存の写真取得（RLS・署名付きURL発行は getPhotosForTasks のまま）を表示用に再利用
  const photosByTask = await getPhotosForTasks(pickThumbnailTaskIds(tasks, THUMBNAIL_TASK_LIMIT));

  const summary = summarizeProgress(tasks);
  const options = {
    users: users.map((u) => ({ id: u.id, name: u.displayName })),
    categories: categories.map((c) => ({ id: c.id, name: c.name })),
    areas: areas.map((a) => ({ id: a.id, name: a.name, categoryId: a.categoryId })),
    masters: masters.map((m) => ({ id: m.id, name: m.name })),
  };
  const query = parseHistoryQuery(sp, { from, to });
  // カテゴリーと場所の組み合わせが食い違うと意図せず該当なしになるため警告する（条件自体は変えない）
  const selectedArea = areas.find((a) => a.id === query.areaId);
  const areaCategoryMismatch =
    !!query.categoryId && !!selectedArea && selectedArea.categoryId !== query.categoryId;
  const chips = historyFilterChips(query, options);
  const reachedLimit = tasks.length >= HISTORY_LIMIT;

  return (
    <div className="space-y-3">
      <PageHeader
        title="清掃履歴"
        description="過去の清掃の実施状況・実施者・写真を確認できます。"
      />

      <HistoryFiltersBar options={options} initial={query} />

      {areaCategoryMismatch ? (
        <Alert tone="warning" title="カテゴリーと場所の組み合わせが一致していません">
          選択中の場所は別のカテゴリーに属するため、該当する履歴が表示されません。場所かカテゴリーの条件を外してください。
        </Alert>
      ) : null}

      {/* 件数・指定中の条件 */}
      <div className="space-y-2" aria-live="polite">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
          <span className="font-bold text-foreground">
            <span className="tabular">{tasks.length}</span> 件を表示
            {reachedLimit ? "（上限）" : ""}
          </span>
          <span className="tabular text-muted">
            {from} 〜 {to}
          </span>
          <span className="tabular text-muted">
            完了 {summary.done} ・ 未実施 {summary.pending + summary.overdue} ・ 実施中 {summary.inProgress} ・ スキップ {summary.skipped}
          </span>
        </div>
        {chips.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <a
                key={c.key}
                href={buildHistoryHref(query, [c.key])}
                className="inline-flex min-h-9 items-center gap-1 rounded-md border border-primary-border bg-primary-subtle px-2 text-xs font-bold text-primary-fg hover:underline"
                aria-label={`条件「${c.label}」を外す`}
              >
                {c.label}
                <X className="h-3.5 w-3.5" aria-hidden />
              </a>
            ))}
            <a
              href={clearHistoryFiltersHref(query)}
              className="inline-flex min-h-9 items-center rounded-md px-2 text-xs font-bold text-foreground underline"
            >
              条件をすべて解除（期間は維持）
            </a>
          </div>
        ) : null}
      </div>

      <DefinitionNote>
        件数は絞り込み条件に一致した表示件数（最大{HISTORY_LIMIT}件・予定日の新しい順）です。未実施は未実施・期限超過の合計で、実施中は含みません。スキップは別に数えます。
        写真のサムネイルは写真のある上位{THUMBNAIL_TASK_LIMIT}件に表示し、それ以降は枚数のみ表示します。
      </DefinitionNote>

      {tasks.length === 0 ? (
        <EmptyState
          title="該当する履歴がありません"
          description={
            chips.length > 0
              ? "条件を外すか、期間を広げて再検索してください。"
              : "この期間の清掃履歴はありません。期間を変えて再検索してください。"
          }
          action={
            chips.length > 0 ? (
              <a
                href={clearHistoryFiltersHref(query)}
                className="tap inline-flex items-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-bold text-foreground hover:bg-background"
              >
                条件をすべて解除
              </a>
            ) : undefined
          }
        />
      ) : (
        <HistoryList tasks={tasks} photosByTask={photosByTask} />
      )}
    </div>
  );
}
