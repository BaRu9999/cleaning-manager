/**
 * 清掃カレンダー（/admin/calendar）の表示整形用の純関数（v2 Phase 2）。
 * - 集計の母体は既存の getStatTasks()/getHistory() の取得結果。新しい指標は作らない。
 * - 完了率は既存 overallCompletion() と同じ定義（スキップを除いた予定に対する完了の割合）。
 * - 状態の区別は status 値をそのまま数えるだけ（期限超過 = overdue、未実施 = pending、実施中 = in_progress）。
 */

import { addDays, dateRange, dayOfWeek, endOfMonth, shiftMonth } from "@/lib/date/jst";
import type { TaskStatus } from "@/config/constants";
import type { Tone } from "@/lib/ui/tone";

export const CALENDAR_MODES = ["day", "week", "month"] as const;
export type CalendarMode = (typeof CALENDAR_MODES)[number];
export const CALENDAR_MODE_LABELS: Record<CalendarMode, string> = {
  day: "日",
  week: "週",
  month: "月",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

/** 実在する `YYYY-MM-DD` か（2026-02-31 などは不可） */
export function isValidDate(s: string | undefined | null): s is string {
  return !!s && DATE_RE.test(s) && addDays(s, 0) === s;
}

export interface CalendarParams {
  mode: CalendarMode;
  /** 選択日（詳細を表示する日・週/日表示の基準日） */
  date: string;
  /** 表示中の月 `YYYY-MM`（= date の月） */
  month: string;
}

/**
 * searchParams → 表示条件。
 * - `date` があればそれを優先。無ければ `month`（旧URL互換）の、今月なら今日・それ以外は1日。
 * - 何も無ければ今日。
 */
export function parseCalendarParams(
  sp: { view?: string; date?: string; month?: string },
  today: string,
): CalendarParams {
  const mode = (CALENDAR_MODES as readonly string[]).includes(sp.view ?? "")
    ? (sp.view as CalendarMode)
    : "month";
  let date = today;
  if (isValidDate(sp.date)) date = sp.date;
  else if (sp.month && MONTH_RE.test(sp.month) && isValidDate(`${sp.month}-01`)) {
    date = sp.month === today.slice(0, 7) ? today : `${sp.month}-01`;
  }
  return { mode, date, month: date.slice(0, 7) };
}

/** 日曜始まりの週（月間グリッドの曜日並びと揃える） */
export function weekDates(date: string): string[] {
  const start = addDays(date, -dayOfWeek(date));
  return dateRange(start, addDays(start, 6));
}

/** 前後へ移動したときの基準日 */
export function shiftAnchor(mode: CalendarMode, date: string, delta: number): string {
  switch (mode) {
    case "day":
      return addDays(date, delta);
    case "week":
      return addDays(date, delta * 7);
    case "month": {
      const ym = shiftMonth(date.slice(0, 7), delta);
      return `${ym}-01`;
    }
  }
}

/** モードと基準日から、取得すべき期間（両端含む） */
export function rangeFor(mode: CalendarMode, date: string): { from: string; to: string } {
  if (mode === "day") return { from: date, to: date };
  if (mode === "week") {
    const w = weekDates(date);
    return { from: w[0]!, to: w[w.length - 1]! };
  }
  const first = `${date.slice(0, 7)}-01`;
  return { from: first, to: endOfMonth(first) };
}

export function calendarHref(
  basePath: string,
  p: { mode: CalendarMode; date: string },
): string {
  return `${basePath}?view=${p.mode}&date=${p.date}`;
}

export interface DayStatusCounts {
  total: number;
  done: number;
  /** pending（未実施） */
  open: number;
  /** in_progress（実施中） */
  inProgress: number;
  overdue: number;
  skipped: number;
  /** スキップを除いた件数（既存 overallCompletion の planned と同じ） */
  planned: number;
  /** done / planned（%）。既存 overallCompletion の rate と同じ定義 */
  rate: number;
}

export function countDayStatuses(tasks: { status: TaskStatus }[]): DayStatusCounts {
  const c: DayStatusCounts = { total: 0, done: 0, open: 0, inProgress: 0, overdue: 0, skipped: 0, planned: 0, rate: 0 };
  for (const t of tasks) {
    c.total += 1;
    switch (t.status) {
      case "done":
        c.done += 1;
        break;
      case "overdue":
        c.overdue += 1;
        break;
      case "skipped":
        c.skipped += 1;
        break;
      case "pending":
        c.open += 1;
        break;
      case "in_progress":
        c.inProgress += 1;
        break;
    }
  }
  c.planned = c.total - c.skipped;
  c.rate = c.planned > 0 ? Math.round((c.done / c.planned) * 100) : 0;
  return c;
}

/** 日ごとの代表状態（セルの色・記号）。悪い方を優先 */
export type DayState = "empty" | "overdue" | "open" | "inProgress" | "done" | "settled" | "skipped";

export function dayState(c: DayStatusCounts): DayState {
  if (c.total === 0) return "empty";
  if (c.overdue > 0) return "overdue";
  if (c.open > 0) return "open";
  if (c.inProgress > 0) return "inProgress";
  if (c.planned === 0) return "skipped";
  if (c.skipped > 0) return "settled";
  return "done";
}

/** 状態の表示（色だけに頼らず記号 + テキストを併記する） */
export const DAY_STATE_META: Record<DayState, { symbol: string; label: string; tone: Tone }> = {
  empty: { symbol: "", label: "予定なし", tone: "neutral" },
  overdue: { symbol: "!", label: "期限超過あり", tone: "danger" },
  open: { symbol: "○", label: "未実施あり", tone: "warning" },
  inProgress: { symbol: "▶", label: "実施中あり", tone: "info" },
  done: { symbol: "✓", label: "すべて完了", tone: "success" },
  settled: { symbol: "✓", label: "対応済み（スキップ含む）", tone: "success" },
  skipped: { symbol: "−", label: "すべてスキップ", tone: "neutral" },
};

/** 件数の内訳を短い文で（読み上げ・title 用） */
export function describeCounts(c: DayStatusCounts): string {
  if (c.total === 0) return "予定なし";
  const parts = [`予定${c.total}件`, `完了${c.done}`];
  if (c.open > 0) parts.push(`未実施${c.open}`);
  if (c.inProgress > 0) parts.push(`実施中${c.inProgress}`);
  if (c.overdue > 0) parts.push(`期限超過${c.overdue}`);
  if (c.skipped > 0) parts.push(`スキップ${c.skipped}`);
  parts.push(`完了率${c.rate}%`);
  return parts.join("・");
}
