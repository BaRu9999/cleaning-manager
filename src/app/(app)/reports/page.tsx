import { requireReportViewer } from "@/lib/auth/guard";
import { getStatTasks } from "@/lib/data/stats-data";
import { addDays, jstDateString, shiftMonth } from "@/lib/date/jst";
import { overallCompletion } from "@/lib/cleaning/stats";
import { getMonthRange, getWeekRange, type ReportPeriod } from "@/lib/reports/period";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { COMPLETION_DEFINITION, DefinitionNote } from "@/components/ui/DefinitionNote";
import { MonthCalendarGrid } from "@/components/calendar/MonthCalendarGrid";
import { ReportTextBox } from "@/components/reports/ReportTextBox";
import {
  CompletionStats,
  DayStateLegend,
  PdfDownloadLink,
  PeriodNav,
  WeekDayList,
} from "@/components/reports/ReportParts";

function weekDates(week: ReportPeriod): string[] {
  const out: string[] = [];
  for (let d = week.from; d <= week.to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** /reports の対象期間クエリを組み立てる（指定しなかった側はそのまま保持） */
function reportsHref(opts: { week?: string; month?: string }): string {
  const params = new URLSearchParams();
  if (opts.week) params.set("week", opts.week);
  if (opts.month) params.set("month", opts.month);
  const qs = params.toString();
  return qs ? `/reports?${qs}` : "/reports";
}

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; month?: string }>;
}) {
  await requireReportViewer();
  const { week: weekRaw, month: monthRaw } = await searchParams;

  const today = jstDateString();
  const weekBase = weekRaw && /^\d{4}-\d{2}-\d{2}$/.test(weekRaw) ? weekRaw : today;
  const week = getWeekRange(weekBase);
  const monthParam =
    monthRaw && /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : today.slice(0, 7);
  const month = getMonthRange(`${monthParam}-01`);

  const isCurrentWeek = week.from === getWeekRange(today).from;
  const isCurrentMonth = monthParam === today.slice(0, 7);

  const [weekTasks, monthTasks] = await Promise.all([
    getStatTasks(week.from, week.to),
    getStatTasks(month.from, month.to),
  ]);
  const weekStats = overallCompletion(weekTasks);
  const monthStats = overallCompletion(monthTasks);

  return (
    <div className="space-y-4">
      <PageHeader
        title="完了レポート"
        description="週次・月次の完了実績を確認し、PDF・報告文で共有します。前週・前月に切り替えて過去分も出力できます。"
      />

      <Alert tone="info">
        PDFをダウンロードし、普段お使いのグループ（LINE・チャット等）に添付して共有してください。
      </Alert>

      <section aria-labelledby="report-definition" className="space-y-1.5 rounded-xl border border-border bg-surface p-3">
        <h2 id="report-definition" className="text-sm font-bold text-foreground">
          集計対象と計算方法
        </h2>
        <DefinitionNote>
          集計対象は各期間（両端の日を含む）に予定された清掃タスクです（スキップは予定から除外）。{COMPLETION_DEFINITION}
          「未実施」には当日・未来日のまだ実施していないタスクも含まれます。日ごとの状態は清掃カレンダーと同じ基準（期限超過 → 未実施 → 実施中の順に悪い方を表示）です。
        </DefinitionNote>
        <DayStateLegend />
      </section>

      <Card as="section">
        <CardHeader title="週次レポート" subtitle={`対象期間: ${week.label}`} />
        <CardBody className="space-y-3">
          <PeriodNav
            prevHref={reportsHref({ week: addDays(week.from, -7), month: monthRaw })}
            prevLabel="前週"
            nextHref={reportsHref({ week: addDays(week.from, 7), month: monthRaw })}
            nextLabel="翌週"
            currentHref={isCurrentWeek ? undefined : reportsHref({ month: monthRaw })}
            currentLabel="今週"
          />
          <CompletionStats c={weekStats} />
          <PdfDownloadLink href={`/api/reports/weekly?date=${week.from}`}>
            この週のレポートをPDFでダウンロード
          </PdfDownloadLink>
          <ReportTextBox periodType="week" period={{ from: week.from, to: week.to }} tasks={weekTasks} />
          <div>
            <h3 className="mb-1.5 text-sm font-bold text-foreground">日別の実施状況</h3>
            <WeekDayList dates={weekDates(week)} tasks={weekTasks} today={today} />
          </div>
        </CardBody>
      </Card>

      <Card as="section">
        <CardHeader title="月次レポート" subtitle={`対象期間: ${month.label}`} />
        <CardBody className="space-y-3">
          <PeriodNav
            prevHref={reportsHref({ week: weekRaw, month: shiftMonth(monthParam, -1) })}
            prevLabel="前月"
            nextHref={reportsHref({ week: weekRaw, month: shiftMonth(monthParam, 1) })}
            nextLabel="翌月"
            currentHref={isCurrentMonth ? undefined : reportsHref({ week: weekRaw })}
            currentLabel="今月"
          />
          <CompletionStats c={monthStats} />
          <PdfDownloadLink href={`/api/reports/monthly?date=${month.from}`}>
            この月のレポートをPDFでダウンロード
          </PdfDownloadLink>
          <ReportTextBox periodType="month" period={{ from: month.from, to: month.to }} tasks={monthTasks} />
          <div>
            <h3 className="mb-1.5 text-sm font-bold text-foreground">日別カレンダー</h3>
            <MonthCalendarGrid
              month={monthParam}
              tasks={monthTasks}
              today={today}
              basePath="/reports"
            />
          </div>
        </CardBody>
      </Card>

      <DefinitionNote>
        日付をタップすると、その日の清掃実施状況（完了・未実施・スキップ）とアップされた写真を確認できます。
        PDFには完了率、清掃が行き届いていない場所（完了率が低い順）、よく忘れられる清掃項目、曜日別の予定・未実施件数、スタッフ別の完了登録数が含まれます。
      </DefinitionNote>
    </div>
  );
}
