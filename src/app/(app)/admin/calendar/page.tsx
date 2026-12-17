import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireAdmin } from "@/lib/auth/guard";
import { getStatTasks } from "@/lib/data/stats-data";
import { getHistory } from "@/lib/data/tasks";
import { getStoreSettings } from "@/lib/data/settings";
import { formatLongJp, formatMonthJp, formatShortJp, jstDateString } from "@/lib/date/jst";
import { overallCompletion, type StatTask } from "@/lib/cleaning/stats";
import {
  CALENDAR_MODES,
  CALENDAR_MODE_LABELS,
  calendarHref,
  countDayStatuses,
  parseCalendarParams,
  rangeFor,
  shiftAnchor,
  weekDates,
  type CalendarMode,
} from "@/lib/cleaning/calendar-view";
import { cn } from "@/lib/cn";
import { PageHeader } from "@/components/layout/PageHeader";
import { CalendarView } from "@/components/calendar/CalendarView";
import { CalendarDayPanel } from "@/components/calendar/CalendarDayPanel";
import { WeekStrip } from "@/components/calendar/WeekStrip";

export const dynamic = "force-dynamic";

const BASE = "/admin/calendar";

const PREV_LABEL: Record<CalendarMode, string> = { day: "前日", week: "前週", month: "前月" };
const NEXT_LABEL: Record<CalendarMode, string> = { day: "翌日", week: "翌週", month: "翌月" };

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; view?: string; date?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const today = jstDateString();
  const { mode, date, month } = parseCalendarParams(sp, today);
  const range = rangeFor(mode, date);

  // 既存のデータ取得関数のみを使用（期間タスク + 選択日の明細）
  const [rangeTasks, dayTasks, store] = await Promise.all([
    mode === "day" ? Promise.resolve([] as StatTask[]) : getStatTasks(range.from, range.to),
    getHistory({ from: date, to: date, limit: 2000 }),
    getStoreSettings(),
  ]);

  const summary = mode === "day" ? countDayStatuses(dayTasks) : overallCompletion(rangeTasks);
  const rangeLabel =
    mode === "month"
      ? formatMonthJp(month)
      : mode === "week"
        ? `${formatShortJp(range.from)} 〜 ${formatShortJp(range.to)}`
        : formatLongJp(date);
  const selectBase = (m: CalendarMode) => `${BASE}?view=${m}&date=`;

  return (
    <div className="space-y-4">
      {dayTasks.length >= 2000 ? (
        <p role="alert" className="rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-sm font-bold text-warning-fg">
          この日の清掃が2000件を超えるため、一部のみ表示しています。件数・完了率は表示分のみの集計です。
        </p>
      ) : null}
      <PageHeader
        title="清掃カレンダー"
        description={`${rangeLabel} ／ 予定 ${summary.planned}・完了 ${summary.done}（${summary.rate}%）`}
      />

      {/* 表示切替（日/週/月）と移動。いずれも通常のリンク（GET）で切り替える */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="表示単位" className="inline-flex rounded-lg border border-slate-300 bg-surface p-0.5">
          {CALENDAR_MODES.map((m) => (
            <Link
              key={m}
              href={calendarHref(BASE, { mode: m, date })}
              aria-current={m === mode ? "page" : undefined}
              className={cn(
                "flex min-h-10 min-w-14 items-center justify-center rounded-md px-3 text-sm font-bold",
                m === mode ? "bg-slate-800 text-white" : "text-slate-700 hover:bg-background",
              )}
            >
              {CALENDAR_MODE_LABELS[m]}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <Link
            href={calendarHref(BASE, { mode, date: shiftAnchor(mode, date, -1) })}
            className="tap inline-flex items-center gap-0.5 rounded-lg border border-slate-300 bg-surface px-3 text-sm font-bold text-slate-700"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
            {PREV_LABEL[mode]}
          </Link>
          <Link
            href={calendarHref(BASE, { mode, date: today })}
            aria-disabled={date === today}
            className={cn(
              "tap inline-flex items-center rounded-lg border px-3 text-sm font-bold",
              date === today
                ? "border-border bg-background text-muted"
                : "border-primary-solid bg-primary-subtle text-primary-fg",
            )}
          >
            今日へ
          </Link>
          <Link
            href={calendarHref(BASE, { mode, date: shiftAnchor(mode, date, 1) })}
            className="tap inline-flex items-center gap-0.5 rounded-lg border border-slate-300 bg-surface px-3 text-sm font-bold text-slate-700"
          >
            {NEXT_LABEL[mode]}
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>

      <h2 className="text-lg font-bold text-foreground">{rangeLabel}</h2>

      {mode === "month" ? (
        <CalendarView
          month={month}
          tasks={rangeTasks}
          today={today}
          basePath={BASE}
          selectHrefBase={selectBase("month")}
          selectedDate={date}
        />
      ) : null}

      {mode === "week" ? (
        <WeekStrip
          days={weekDates(date)}
          tasks={rangeTasks}
          today={today}
          selectedDate={date}
          selectHrefBase={selectBase("week")}
        />
      ) : null}

      <CalendarDayPanel
        date={date}
        today={today}
        tasks={dayTasks}
        timeSlots={store.timeSlots}
        compact={mode !== "day"}
      />

      <p className="text-xs text-muted">
        日付を選ぶと下にその日の清掃が表示されます。「詳細ページ」から従来の日別画面も開けます。未来日は生成前のため 0 件表示になります。
      </p>
    </div>
  );
}
