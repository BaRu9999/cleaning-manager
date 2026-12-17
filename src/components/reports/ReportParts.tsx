import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatShortJp } from "@/lib/date/jst";
import { overallCompletion, type Completion, type StatTask } from "@/lib/cleaning/stats";
import {
  DAY_STATE_META,
  countDayStatuses,
  dayState,
  type DayState,
} from "@/lib/cleaning/calendar-view";
import { TONE_BADGE_CLASS, rateToTone } from "@/lib/ui/tone";
import { Stat } from "@/components/ui/Stat";

const navLinkClass =
  "tap inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-bold text-foreground hover:bg-background";

/** 前・今・次の期間切替（フルナビゲーションのリンク） */
export function PeriodNav({
  prevHref,
  prevLabel,
  nextHref,
  nextLabel,
  currentHref,
  currentLabel,
}: {
  prevHref: string;
  prevLabel: string;
  nextHref: string;
  nextLabel: string;
  /** 表示中が当期でない場合のみ指定（当期へ戻るリンク） */
  currentHref?: string;
  currentLabel: string;
}) {
  return (
    <nav className="flex items-center justify-between gap-2" aria-label="対象期間の切替">
      <Link href={prevHref} className={navLinkClass}>
        <ChevronLeft className="h-4 w-4" aria-hidden />
        {prevLabel}
      </Link>
      {currentHref ? (
        <Link
          href={currentHref}
          className="tap inline-flex items-center px-2 text-sm font-bold text-primary-fg hover:underline"
        >
          {currentLabel}に戻る
        </Link>
      ) : (
        <span className="text-xs font-bold text-muted">{currentLabel}を表示中</span>
      )}
      <Link href={nextHref} className={navLinkClass}>
        {nextLabel}
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Link>
    </nav>
  );
}

/** 予定・完了・未実施・完了率の4指標（値は overallCompletion のまま） */
export function CompletionStats({ c }: { c: Completion }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Stat label="予定（スキップ除く）" value={c.planned} unit="件" />
      <Stat label="完了" value={c.done} unit="件" tone={c.done > 0 ? "success" : "neutral"} />
      <Stat
        label="未実施"
        value={c.missed}
        unit="件"
        tone={c.missed > 0 ? "warning" : "neutral"}
      />
      <Stat
        label="完了率"
        value={c.planned > 0 ? c.rate : "—"}
        unit={c.planned > 0 ? "%" : undefined}
        tone={c.planned > 0 ? rateToTone(c.rate) : "neutral"}
        emphasis
      />
    </div>
  );
}

/** PDF ダウンロード（API ルートへの通常リンク。操作なので primary 色） */
export function PdfDownloadLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="tap inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary-solid px-4 py-2.5 text-sm font-bold text-white hover:bg-primary-solid-hover sm:w-auto"
    >
      <Download className="h-4 w-4" aria-hidden />
      {children}
    </a>
  );
}

/** 日の状態バッジ（記号 + 文字 + 色）。分類はカレンダーと同じ calendar-view の dayState を使う */
export function DayStateBadge({ state, className }: { state: DayState; className?: string }) {
  const meta = DAY_STATE_META[state];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold",
        TONE_BADGE_CLASS[meta.tone],
        className,
      )}
    >
      {meta.symbol ? <span aria-hidden>{meta.symbol}</span> : null}
      {meta.label}
    </span>
  );
}

const LEGEND_ORDER: DayState[] = ["overdue", "open", "inProgress", "done", "settled", "skipped", "empty"];

/** 状態の凡例（週の日別一覧・月カレンダー共通） */
export function DayStateLegend() {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="日ごとの状態の凡例">
      {LEGEND_ORDER.map((s) => (
        <li key={s}>
          <DayStateBadge state={s} />
        </li>
      ))}
    </ul>
  );
}

/** 週の日別一覧（各日の詳細 /reports/[date] へのリンク） */
export function WeekDayList({
  dates,
  tasks,
  today,
}: {
  dates: string[];
  tasks: StatTask[];
  today: string;
}) {
  return (
    <ul className="space-y-1.5">
      {dates.map((date) => {
        const dayTasks = tasks.filter((t) => t.taskDate === date);
        const c = overallCompletion(dayTasks);
        const state = dayState(countDayStatuses(dayTasks));
        return (
          <li key={date}>
            <Link
              href={`/reports/${date}`}
              className={cn(
                "tap flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm hover:bg-background",
                date === today && "ring-2 ring-muted",
              )}
              aria-current={date === today ? "date" : undefined}
            >
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="tabular w-20 shrink-0 font-bold text-foreground">
                  {formatShortJp(date)}
                  {date === today ? <span className="sr-only">（今日）</span> : null}
                </span>
                <DayStateBadge state={state} />
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {c.planned > 0 ? (
                  <span className="tabular text-xs text-foreground">
                    予定{c.planned}・完了{c.done}
                    {c.missed > 0 ? `・未実施${c.missed}` : ""}
                  </span>
                ) : null}
                <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
