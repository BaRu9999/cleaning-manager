import Link from "next/link";
import { dayOfWeek } from "@/lib/date/jst";
import type { StatTask } from "@/lib/cleaning/stats";
import {
  DAY_STATE_META,
  countDayStatuses,
  dayState,
  describeCounts,
} from "@/lib/cleaning/calendar-view";
import { WEEKDAY_LABELS } from "@/config/constants";
import { cn } from "@/lib/cn";
import { CalendarLegend, DAY_STATE_CELL_CLASS, DAY_STATE_TEXT_CLASS } from "./MonthCalendarGrid";

/**
 * 週表示（v2 Phase 2）。7日分を横並び（md以上）/ 縦並び（スマホ）で表示する。
 * データは既存 getStatTasks() の取得結果を日ごとに数えるだけ。
 */
export function WeekStrip({
  days,
  tasks,
  today,
  selectedDate,
  selectHrefBase,
}: {
  days: string[];
  tasks: StatTask[];
  today: string;
  selectedDate: string;
  /** `${selectHrefBase}${date}` が各日のリンク先 */
  selectHrefBase: string;
}) {
  const byDate = new Map<string, StatTask[]>();
  for (const t of tasks) {
    const arr = byDate.get(t.taskDate) ?? [];
    arr.push(t);
    byDate.set(t.taskDate, arr);
  }

  return (
    <div>
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-1.5 [&>*]:min-w-0 md:grid-cols-7">
        {days.map((date) => {
          const c = countDayStatuses(byDate.get(date) ?? []);
          const state = dayState(c);
          const meta = DAY_STATE_META[state];
          const wd = dayOfWeek(date);
          const isToday = date === today;
          const isSelected = date === selectedDate;
          return (
            <li key={date}>
              <Link
                href={`${selectHrefBase}${date}`}
                aria-current={isSelected ? "date" : undefined}
                aria-label={`${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日(${WEEKDAY_LABELS[wd]})${isToday ? "（今日）" : ""}: ${describeCounts(c)}`}
                className={cn(
                  "tap flex items-center justify-between gap-2 rounded-lg border p-2.5 md:min-h-32 md:flex-col md:items-stretch md:justify-start",
                  DAY_STATE_CELL_CLASS[state],
                  isToday && "ring-2 ring-muted",
                  isSelected && "outline outline-2 outline-offset-1 outline-primary-solid",
                )}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "tabular text-sm font-bold",
                      wd === 0 ? "text-danger-fg" : wd === 6 ? "text-info-fg" : "text-foreground",
                    )}
                  >
                    {Number(date.slice(5, 7))}/{Number(date.slice(8, 10))}({WEEKDAY_LABELS[wd]})
                  </span>
                  {isToday ? (
                    <span className="rounded bg-foreground px-1 text-xs font-bold text-white">今日</span>
                  ) : null}
                </div>
                {c.total > 0 ? (
                  <div className="text-right text-xs md:mt-1 md:space-y-0.5 md:text-left" aria-hidden>
                    <div className={cn("font-bold", DAY_STATE_TEXT_CLASS[state])}>
                      {meta.symbol} {meta.label}
                    </div>
                    <div className="tabular text-muted">
                      予定{c.total}・完了率{c.rate}%
                    </div>
                    <div className="tabular flex flex-wrap justify-end gap-x-1.5 md:justify-start">
                      <span className="text-success-fg">✓{c.done}</span>
                      {c.open > 0 ? <span className="font-bold text-warning-fg">○{c.open}</span> : null}
                      {c.overdue > 0 ? <span className="font-bold text-danger-fg">!{c.overdue}</span> : null}
                      {c.skipped > 0 ? <span className="text-muted">−{c.skipped}</span> : null}
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-muted md:mt-1">予定なし</span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
      <CalendarLegend className="mt-2" />
    </div>
  );
}
