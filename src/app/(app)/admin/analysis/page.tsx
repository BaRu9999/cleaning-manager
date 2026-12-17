import Link from "next/link";
import { Clock } from "lucide-react";
import { requireAdmin } from "@/lib/auth/guard";
import { getStatTasks } from "@/lib/data/stats-data";
import { addDays, jstDateString } from "@/lib/date/jst";
import {
  completionByArea,
  completionByCategory,
  missRanking,
  missedByWeekday,
  overallCompletion,
} from "@/lib/cleaning/stats";
import {
  COMPLETION_TONE_LABEL,
  TONE_SYMBOL,
  completionTone,
  weekdayRows,
  withAnchors,
} from "@/lib/cleaning/analysis-view";
import { TONE_TEXT_CLASS } from "@/lib/ui/tone";
import { cn } from "@/lib/cn";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { COMPLETION_DEFINITION, DefinitionNote } from "@/components/ui/DefinitionNote";
import { CompletionStats } from "@/components/reports/ReportParts";
import {
  HBar,
  PeriodBanner,
  PlannedVsDoneBar,
  PlannedVsDoneLegend,
  RangeTabs,
} from "@/components/admin/AnalysisParts";

export const dynamic = "force-dynamic";

const RANGES = [30, 60, 90, 180];
/** 概要グラフに出す場所の件数（全件は下の詳細表） */
const AREA_CHART_LIMIT = 8;

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  await requireAdmin();
  const { days: daysRaw } = await searchParams;
  const days = RANGES.includes(Number(daysRaw)) ? Number(daysRaw) : 90;

  const today = jstDateString();
  const from = addDays(today, -(days - 1));
  const tasks = await getStatTasks(from, today);

  const overall = overallCompletion(tasks);
  const ranking = missRanking(tasks, { minPlanned: 3 });
  const byArea = withAnchors(completionByArea(tasks), "area");
  const byCategory = completionByCategory(tasks);
  const weekdays = weekdayRows(missedByWeekday(tasks));
  const maxWeekdayMissed = Math.max(0, ...weekdays.map((w) => w.missed));
  const historyBase = `from=${from}&to=${today}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title="清掃漏れ分析"
        description="どの清掃・場所・曜日で漏れが起きやすいかを確認します。"
        action={
          <Link
            href="/admin/analysis/time"
            className="tap inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 text-sm font-bold text-foreground hover:bg-background"
          >
            <Clock className="h-4 w-4" aria-hidden />
            実績時間分析
          </Link>
        }
      />

      <RangeTabs ranges={RANGES} current={days} hrefOf={(d) => `/admin/analysis?days=${d}`} />
      <PeriodBanner from={from} to={today}>
        直近{days}日・今日を含む
      </PeriodBanner>

      {overall.planned === 0 ? (
        <EmptyState
          title={
            tasks.length === 0
              ? "この期間の清掃予定がありません"
              : "この期間はスキップのみで、集計対象の予定がありません"
          }
          description={
            tasks.length === 0
              ? "期間を広げるか、清掃タスクが生成されているか確認してください。"
              : "スキップは集計対象（予定件数）から除くため、完了率・未実施率は表示できません。期間を広げてください。"
          }
        />
      ) : (
        <>
          <CompletionStats c={overall} />

          <DefinitionNote>
            {COMPLETION_DEFINITION}
            未実施率は未実施件数をスキップを除く予定件数で割った値です。今日の分は実施前のタスクも未実施に数えます。ランキングから開く履歴にはスキップも含まれるため、件数が一致しない場合があります。
          </DefinitionNote>

          {/* 概要（グラフ）: 各行から下の詳細へ移動できる */}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 [&>*]:min-w-0 lg:grid-cols-2">
            <Card as="section">
              <CardHeader
                title="場所別 完了率"
                subtitle={`低い順・上位${Math.min(AREA_CHART_LIMIT, byArea.length)}件（タップで詳細表へ）`}
                action={
                  <a href="#area-detail" className="tap inline-flex items-center text-sm font-bold text-primary-fg hover:underline">
                    全件の詳細 ↓
                  </a>
                }
              />
              <CardBody className="space-y-0.5">
                {byArea.slice(0, AREA_CHART_LIMIT).map((a) => {
                  const tone = completionTone(a.rate);
                  return (
                    <HBar
                      key={a.key}
                      label={a.label}
                      value={a.rate}
                      max={100}
                      valueText={`${a.rate}%`}
                      tone={tone}
                      symbol={TONE_SYMBOL[tone]}
                      href={`#${a.anchorId}`}
                    />
                  );
                })}
              </CardBody>
            </Card>

            <Card as="section">
              <CardHeader title="曜日別 未実施件数" subtitle="月曜始まり・未実施率は曜日ごとの予定に対する割合" />
              <CardBody className="space-y-0.5">
                {maxWeekdayMissed === 0 ? (
                  <EmptyState compact title="この期間の未実施はありません" />
                ) : (
                  weekdays.map((w) => (
                    <HBar
                      key={w.weekday}
                      label={`${w.label}曜日`}
                      value={w.missed}
                      max={maxWeekdayMissed}
                      valueText={`${w.missed}件`}
                      tone={w.missed > 0 ? "warning" : "neutral"}
                      sub={
                        w.missRate != null
                          ? `予定 ${w.planned}件・未実施率 ${w.missRate}%`
                          : "予定なし"
                      }
                    />
                  ))
                )}
              </CardBody>
            </Card>
          </div>

          <Card as="section">
            <CardHeader
              title="未実施率ランキング（清掃項目別）"
              subtitle="よく忘れられている清掃。母数3件以上・未実施＝期限超過/未着手。タップで該当期間の履歴を表示"
            />
            <CardBody>
              {ranking.length === 0 ? (
                <EmptyState
                  compact
                  title="未実施の清掃はありません"
                  description="この期間は（母数3件以上の項目で）漏れが検出されませんでした。"
                />
              ) : (
                <ol className="divide-y divide-border">
                  {ranking.map((r, i) => (
                    <li key={r.masterId ?? r.masterName}>
                      <Link
                        href={
                          r.masterId
                            ? `/history?${historyBase}&masterId=${encodeURIComponent(r.masterId)}&status=not_done`
                            : `/history?${historyBase}&q=${encodeURIComponent(r.masterName)}&status=not_done`
                        }
                        className="flex items-center gap-3 rounded-md px-1 py-2 hover:bg-background"
                      >
                        <span className="tabular w-6 shrink-0 text-center text-base font-bold text-muted">
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-foreground">
                            {r.masterName}
                          </span>
                          <span className="mt-1 block h-2 w-full overflow-hidden rounded-full bg-border/50" aria-hidden>
                            <span
                              className="block h-full rounded-full bg-danger-solid"
                              style={{ width: `${Math.min(100, r.missRate)}%` }}
                            />
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="tabular block text-base font-bold text-danger-fg">
                            <span aria-hidden>! </span>
                            {r.missRate}%
                          </span>
                          <span className="tabular block text-xs text-muted">
                            未実施 {r.missed}/{r.planned}件
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </CardBody>
          </Card>

          <Card as="section">
            <CardHeader title="カテゴリー別 完了率" subtitle="低い順" />
            <CardBody className="space-y-0.5">
              {byCategory.map((c) => {
                const tone = completionTone(c.rate);
                return (
                  <HBar
                    key={c.key}
                    label={c.label}
                    value={c.rate}
                    max={100}
                    valueText={`${c.rate}%`}
                    tone={tone}
                    symbol={TONE_SYMBOL[tone]}
                    sub={`予定 ${c.planned}件・完了 ${c.done}件・未実施 ${c.missed}件`}
                  />
                );
              })}
            </CardBody>
          </Card>

          {/* 詳細: 場所別 予定 vs 実績 */}
          <Card as="section">
            <div id="area-detail" className="scroll-mt-20">
              <CardHeader title="場所別 予定と実績（詳細）" subtitle="完了率の低い順。予定はスキップを除く件数" />
            </div>
            <CardBody className="space-y-2">
              <PlannedVsDoneLegend />
              <div role="table" aria-label="場所別 予定と実績" className="divide-y divide-border text-sm">
                <div role="row" className="hidden grid-cols-[minmax(0,1fr)_4rem_4rem_4rem_5.5rem_minmax(0,12rem)] gap-2 py-1.5 text-xs font-bold text-muted sm:grid">
                  <span role="columnheader">場所</span>
                  <span role="columnheader" className="text-right">予定</span>
                  <span role="columnheader" className="text-right">完了</span>
                  <span role="columnheader" className="text-right">未実施</span>
                  <span role="columnheader" className="text-right">完了率</span>
                  <span role="columnheader">内訳</span>
                </div>
                {byArea.map((a) => {
                  const tone = completionTone(a.rate);
                  return (
                    <div
                      key={a.key}
                      id={a.anchorId}
                      role="row"
                      className="grid scroll-mt-20 grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 py-2 target:bg-warning-subtle sm:grid-cols-[minmax(0,1fr)_4rem_4rem_4rem_5.5rem_minmax(0,12rem)] sm:items-center"
                    >
                      <span role="cell" className="font-bold text-foreground">{a.label}</span>
                      <span role="cell" className="tabular hidden text-right sm:block">{a.planned}</span>
                      <span role="cell" className="tabular hidden text-right sm:block">{a.done}</span>
                      <span role="cell" className={cn("tabular hidden text-right sm:block", a.missed > 0 && "font-bold text-danger-fg")}>
                        {a.missed}
                      </span>
                      <span role="cell" className={cn("tabular text-right font-bold", TONE_TEXT_CLASS[tone])}>
                        <span aria-hidden>{TONE_SYMBOL[tone]} </span>
                        {a.rate}%
                        <span className="sr-only">（{COMPLETION_TONE_LABEL[tone]}）</span>
                      </span>
                      <span role="cell" className="col-span-2 sm:col-span-1">
                        <PlannedVsDoneBar planned={a.planned} done={a.done} missed={a.missed} />
                        <span className="tabular mt-0.5 block text-xs text-muted sm:hidden">
                          予定 {a.planned}・完了 {a.done}・未実施 {a.missed}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </CardBody>
          </Card>

          <DefinitionNote>
            色分け: ✓ 良好（完了率90%以上）／△ 注意（70%以上）／! 要改善（70%未満）。場所が未設定のタスクはカテゴリー名、どちらも無い場合は「未分類」に集計します。
          </DefinitionNote>
        </>
      )}
    </div>
  );
}
