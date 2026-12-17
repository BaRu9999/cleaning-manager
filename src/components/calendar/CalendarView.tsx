"use client";

import { useState } from "react";
import Link from "next/link";
import { LayoutGrid, List } from "lucide-react";
import { dateRange, endOfMonth, formatShortJp } from "@/lib/date/jst";
import type { StatTask } from "@/lib/cleaning/stats";
import { DAY_STATE_META, countDayStatuses, dayState } from "@/lib/cleaning/calendar-view";
import { cn } from "@/lib/cn";
import { DAY_STATE_CELL_CLASS, DAY_STATE_TEXT_CLASS, MonthCalendarGrid } from "./MonthCalendarGrid";

/**
 * カレンダー/一覧の表示切替。`/admin/calendar` 用（データは同じ、表示形式だけ変える）。
 * 月単位のグリッドは一目で傾向を把握するのに向くが、日付が細かい数値で詰まるため、
 * 狭い画面や特定日をすぐ確認したい場合向けに縦の一覧表示も用意する。
 */
export function CalendarView({
  month,
  tasks,
  today,
  basePath,
  selectHrefBase,
  selectedDate,
}: {
  month: string;
  tasks: StatTask[];
  today: string;
  /** 日付セルのリンク先プレフィックス（例: "/admin/calendar"） */
  basePath: string;
  /** 指定時は日付のリンク先を `${selectHrefBase}${date}`（同じ画面で選択日を切替）にする */
  selectHrefBase?: string;
  selectedDate?: string;
}) {
  const [view, setView] = useState<"calendar" | "list">("calendar");

  return (
    <div>
      <div className="mb-2 flex justify-end gap-1" role="group" aria-label="表示形式">
        <ToggleButton active={view === "calendar"} onClick={() => setView("calendar")} icon={LayoutGrid} label="カレンダー" />
        <ToggleButton active={view === "list"} onClick={() => setView("list")} icon={List} label="一覧" />
      </div>
      {view === "calendar" ? (
        <MonthCalendarGrid
          month={month}
          tasks={tasks}
          today={today}
          basePath={basePath}
          selectHrefBase={selectHrefBase}
          selectedDate={selectedDate}
        />
      ) : (
        <DayList
          month={month}
          tasks={tasks}
          today={today}
          basePath={basePath}
          selectHrefBase={selectHrefBase}
          selectedDate={selectedDate}
        />
      )}
    </div>
  );
}

function ToggleButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof LayoutGrid;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex min-h-10 items-center gap-1 rounded-lg border px-3 text-sm font-bold",
        active ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-surface text-slate-700",
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
      {label}
    </button>
  );
}

function DayList({
  month,
  tasks,
  today,
  basePath,
  selectHrefBase,
  selectedDate,
}: {
  month: string;
  tasks: StatTask[];
  today: string;
  basePath: string;
  selectHrefBase?: string;
  selectedDate?: string;
}) {
  const byDate = new Map<string, StatTask[]>();
  for (const t of tasks) {
    const arr = byDate.get(t.taskDate) ?? [];
    arr.push(t);
    byDate.set(t.taskDate, arr);
  }
  const days = dateRange(`${month}-01`, endOfMonth(`${month}-01`));

  return (
    <ul className="space-y-1.5">
      {days.map((date) => {
        const c = countDayStatuses(byDate.get(date) ?? []);
        const state = dayState(c);
        const meta = DAY_STATE_META[state];
        const isToday = date === today;
        return (
          <li key={date}>
            <Link
              href={selectHrefBase ? `${selectHrefBase}${date}` : `${basePath}/${date}`}
              aria-current={date === selectedDate ? "date" : undefined}
              className={cn(
                "tap flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm",
                DAY_STATE_CELL_CLASS[state],
                isToday && "ring-2 ring-slate-500",
                date === selectedDate && "outline outline-2 outline-offset-1 outline-primary-solid",
              )}
            >
              <span className="font-bold text-slate-800">
                {formatShortJp(date)}
                {isToday ? <span className="ml-1 text-xs">（今日）</span> : null}
              </span>
              {c.total > 0 ? (
                <span className="tabular flex flex-wrap items-center justify-end gap-x-2 text-xs text-slate-700">
                  <span className={cn("font-bold", DAY_STATE_TEXT_CLASS[state])}>
                    {meta.symbol} {meta.label}
                  </span>
                  <span>予定{c.total}</span>
                  <span className="text-success-fg">✓完了{c.done}</span>
                  {c.overdue > 0 ? <span className="font-bold text-danger-fg">!超過{c.overdue}</span> : null}
                  {c.open > 0 ? <span className="font-bold text-warning-fg">○未実施{c.open}</span> : null}
                  <span>{c.rate}%</span>
                </span>
              ) : (
                <span className="text-xs text-muted">タスクなし</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
