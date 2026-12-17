import Link from "next/link";
import { dayOfWeek, daysInMonth } from "@/lib/date/jst";
import type { StatTask } from "@/lib/cleaning/stats";
import {
  DAY_STATE_META,
  countDayStatuses,
  dayState,
  describeCounts,
  type DayState,
} from "@/lib/cleaning/calendar-view";
import { WEEKDAY_LABELS } from "@/config/constants";
import { cn } from "@/lib/cn";

/** 日の状態 → セルの配色（色に加えて記号・テキストも必ず併記する） */
export const DAY_STATE_CELL_CLASS: Record<DayState, string> = {
  empty: "bg-surface border-border text-muted",
  overdue: "bg-danger-subtle border-danger-border",
  open: "bg-warning-subtle border-warning-border",
  inProgress: "bg-info-subtle border-info-border",
  settled: "bg-success-subtle border-success-border",
  done: "bg-success-subtle border-success-border",
  skipped: "bg-background border-border",
};

export const DAY_STATE_TEXT_CLASS: Record<DayState, string> = {
  empty: "text-muted",
  overdue: "text-danger-fg",
  open: "text-warning-fg",
  inProgress: "text-info-fg",
  settled: "text-success-fg",
  done: "text-success-fg",
  skipped: "text-muted",
};

/**
 * 月間カレンダーグリッド（`/admin/calendar` と `/reports` で共用）。
 * 日付セルのリンク先は `basePath`（例: "/admin/calendar"）+ 日付で組み立てる。
 * 以前は呼び出し側が関数 `dateHref` を渡す設計だったが、Server Component から
 * Client Component（CalendarView）へ関数props を渡すと
 * 「Functions cannot be passed directly to Client Components」エラーになるため、
 * シリアライズ可能な文字列propに変更した。
 *
 * v2 Phase 2: 状態（期限超過/未実施/完了）を色 + 記号 + テキストで示す。文字は 12px 以上。
 * `selectHrefBase` を渡すと、セルのリンク先が `${selectHrefBase}${date}`（同じ画面で選択日を切替）になる。
 */
export function MonthCalendarGrid({
  month,
  tasks,
  today,
  basePath,
  selectHrefBase,
  selectedDate,
}: {
  /** `YYYY-MM` */
  month: string;
  tasks: StatTask[];
  today: string;
  /** 日付セルのリンク先プレフィックス（例: "/admin/calendar" → `/admin/calendar/2026-12-05`） */
  basePath: string;
  /** 指定時はセルのリンク先を `${selectHrefBase}${date}` にする（例: "/admin/calendar?view=month&date="） */
  selectHrefBase?: string;
  /** 選択中の日（枠で強調） */
  selectedDate?: string;
}) {
  const first = `${month}-01`;
  const byDate = new Map<string, StatTask[]>();
  for (const t of tasks) {
    const arr = byDate.get(t.taskDate) ?? [];
    arr.push(t);
    byDate.set(t.taskDate, arr);
  }

  const total = daysInMonth(first);
  const leading = dayOfWeek(first); // 0=日
  const cells: (string | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center [&>*]:min-w-0 text-xs font-bold text-muted">
        {WEEKDAY_LABELS.map((w, i) => (
          <div key={w} className={cn(i === 0 && "text-danger-fg", i === 6 && "text-info-fg")}>
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 [&>*]:min-w-0">
        {cells.map((date, i) => {
          if (!date) return <div key={i} className="min-h-14 rounded-lg bg-transparent sm:min-h-20" />;
          const c = countDayStatuses(byDate.get(date) ?? []);
          const state = dayState(c);
          const meta = DAY_STATE_META[state];
          const isToday = date === today;
          const isSelected = date === selectedDate;
          const dayNum = Number(date.slice(8, 10));
          return (
            <Link
              key={date}
              href={selectHrefBase ? `${selectHrefBase}${date}` : `${basePath}/${date}`}
              aria-label={`${dayNum}日${isToday ? "（今日）" : ""}: ${describeCounts(c)}`}
              aria-current={isSelected ? "date" : undefined}
              title={describeCounts(c)}
              className={cn(
                "flex min-h-14 flex-col rounded-lg border p-1 text-left sm:min-h-20 sm:p-1.5",
                DAY_STATE_CELL_CLASS[state],
                isToday && "ring-2 ring-muted",
                isSelected && "outline outline-2 outline-offset-1 outline-primary-solid",
              )}
            >
              <div className="flex items-center justify-between gap-0.5">
                <span
                  className={cn(
                    "tabular text-xs font-bold",
                    isToday ? "rounded bg-foreground px-1 text-white" : "text-muted",
                  )}
                >
                  {dayNum}
                </span>
                {meta.symbol ? (
                  <span className={cn("text-xs font-bold", DAY_STATE_TEXT_CLASS[state])} aria-hidden>
                    {meta.symbol}
                  </span>
                ) : null}
              </div>
              {c.total > 0 ? (
                <div className="mt-auto leading-tight" aria-hidden>
                  <div className="tabular text-xs font-bold text-foreground sm:text-sm">{c.total}件</div>
                  {/* 内訳は幅に余裕のある sm 以上で表示（スマホは記号と件数、詳細は選択日欄） */}
                  <div className="hidden text-xs sm:block">
                    <span className="text-success-fg">✓{c.done}</span>
                    {c.overdue > 0 ? <span className="ml-1 font-bold text-danger-fg">!{c.overdue}</span> : null}
                    {c.open > 0 ? <span className="ml-1 font-bold text-warning-fg">○{c.open}</span> : null}
                  </div>
                </div>
              ) : null}
            </Link>
          );
        })}
      </div>
      <CalendarLegend className="mt-2" />
    </div>
  );
}

/** 凡例（記号 + テキスト + 色） */
export function CalendarLegend({ className }: { className?: string }) {
  const states: DayState[] = ["overdue", "open", "done", "skipped"];
  return (
    <ul className={cn("flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted", className)} aria-label="凡例">
      {states.map((s) => (
        <li key={s} className="flex items-center gap-1">
          <span
            className={cn(
              "inline-flex h-4 w-4 items-center justify-center rounded border text-xs font-bold",
              DAY_STATE_CELL_CLASS[s],
              DAY_STATE_TEXT_CLASS[s],
            )}
            aria-hidden
          >
            {DAY_STATE_META[s].symbol}
          </span>
          {DAY_STATE_META[s].label}
        </li>
      ))}
      <li className="flex items-center gap-1">
        <span className="inline-flex h-4 w-4 rounded border border-border ring-2 ring-muted" aria-hidden />
        今日
      </li>
    </ul>
  );
}
