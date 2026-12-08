"use client";

import { useState } from "react";
import Link from "next/link";
import { LayoutGrid, List } from "lucide-react";
import { dateRange, endOfMonth } from "@/lib/date/jst";
import { overallCompletion, type StatTask } from "@/lib/cleaning/stats";
import { cn } from "@/lib/cn";
import { MonthCalendarGrid } from "./MonthCalendarGrid";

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
}: {
  month: string;
  tasks: StatTask[];
  today: string;
  /** 日付セルのリンク先プレフィックス（例: "/admin/calendar"） */
  basePath: string;
}) {
  const [view, setView] = useState<"calendar" | "list">("calendar");

  return (
    <div>
      <div className="mb-2 flex justify-end gap-1">
        <ToggleButton active={view === "calendar"} onClick={() => setView("calendar")} icon={LayoutGrid} label="カレンダー" />
        <ToggleButton active={view === "list"} onClick={() => setView("list")} icon={List} label="一覧" />
      </div>
      {view === "calendar" ? (
        <MonthCalendarGrid month={month} tasks={tasks} today={today} basePath={basePath} />
      ) : (
        <DayList month={month} tasks={tasks} today={today} basePath={basePath} />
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
      className={cn(
        "flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold",
        active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-600",
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </button>
  );
}

function DayList({
  month,
  tasks,
  today,
  basePath,
}: {
  month: string;
  tasks: StatTask[];
  today: string;
  basePath: string;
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
        const dTasks = byDate.get(date) ?? [];
        const c = overallCompletion(dTasks);
        const isToday = date === today;
        return (
          <li key={date}>
            <Link
              href={`${basePath}/${date}`}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border bg-white p-2.5 text-sm",
                isToday ? "border-slate-900" : "border-slate-200",
              )}
            >
              <span className="font-bold text-slate-700">{Number(date.slice(8, 10))}日</span>
              {dTasks.length > 0 ? (
                <span className="tabular text-xs text-slate-500">
                  予定{c.planned}・完了{c.done}
                  {c.missed > 0 ? <span className="font-bold text-red-600"> ・未{c.missed}</span> : null}
                </span>
              ) : (
                <span className="text-xs text-slate-300">タスクなし</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

