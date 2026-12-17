import { AlertCircle, CheckCircle2, Circle, PlayCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ProgressSummary } from "@/lib/cleaning/progress";
import { ProgressBar } from "@/components/ui/ProgressBar";

/**
 * 状態別件数。色だけで区別しないよう、各セルにアイコン＋ラベルを必ず併記する。
 * 完了は ✓ + 「完了」 + success 色（操作色 primary とは別）。
 */
const CARDS: {
  key: keyof Pick<ProgressSummary, "pending" | "inProgress" | "done" | "overdue">;
  label: string;
  icon: LucideIcon;
  cls: string;
}[] = [
  { key: "overdue", label: "期限超過", icon: AlertCircle, cls: "border-danger-border bg-danger-subtle text-danger-fg" },
  { key: "pending", label: "未実施", icon: Circle, cls: "border-border bg-surface text-slate-700" },
  { key: "inProgress", label: "実施中", icon: PlayCircle, cls: "border-info-border bg-info-subtle text-info-fg" },
  { key: "done", label: "完了", icon: CheckCircle2, cls: "border-success-border bg-success-subtle text-success-fg" },
];

export function TodaySummary({
  summary,
  title = "本日の進捗",
}: {
  summary: ProgressSummary;
  title?: string;
}) {
  const remaining = summary.pending + summary.inProgress + summary.overdue;
  return (
    <section
      aria-label={title}
      className="rounded-xl border border-border bg-surface p-4 shadow-sm"
    >
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-700">{title}</h2>
        <span className="tabular text-xs font-bold text-muted">
          {remaining > 0
            ? `残り ${remaining} 件`
            : summary.planned > 0
              ? summary.skipped > 0
                ? "対応終了（スキップ含む）"
                : "すべて完了"
              : ""}
        </span>
      </div>
      <ProgressBar done={summary.done} total={summary.planned} label={title} />
      <ul className="mt-3 grid grid-cols-4 gap-2">
        {CARDS.map((c) => {
          const Icon = c.icon;
          return (
            <li
              key={c.key}
              className={cn("rounded-lg border px-1 py-2 text-center", c.cls)}
            >
              <div className="tabular text-2xl font-bold leading-none">{summary[c.key]}</div>
              <div className="mt-1 flex items-center justify-center gap-0.5 text-xs font-bold">
                <Icon className="h-3 w-3 shrink-0" aria-hidden />
                {c.label}
              </div>
            </li>
          );
        })}
      </ul>
      {summary.skipped > 0 ? (
        <div className="mt-2 text-right text-xs text-muted">スキップ {summary.skipped} 件</div>
      ) : null}
    </section>
  );
}
