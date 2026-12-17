import { cn } from "@/lib/cn";
import { TONE_BAR_CLASS, rateToTone } from "@/lib/ui/tone";

/** 本日の進捗など。0-100 の完了率を大きく見せる。 */
export function ProgressBar({
  done,
  total,
  className,
  label = "完了率",
}: {
  done: number;
  total: number;
  className?: string;
  /** スクリーンリーダー向けのバーの名前 */
  label?: string;
}) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const tone = TONE_BAR_CLASS[rateToTone(pct)];

  return (
    <div className={className}>
      <div className="flex items-end justify-between">
        <span className="tabular text-3xl font-bold text-foreground">
          {done}
          <span className="text-lg text-muted"> / {total}</span>
        </span>
        <span className="tabular text-2xl font-bold text-muted">{pct}%</span>
      </div>
      <div
        className="mt-2 h-3 w-full overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, pct)}
        aria-valuetext={`${total}件中${done}件完了（${pct}%）`}
      >
        <div
          className={cn("h-full rounded-full transition-all motion-reduce:transition-none", tone)}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
    </div>
  );
}

/** 場所別・スタッフ別などの横棒（ラベル + 値） */
export function MiniBar({
  label,
  value,
  max,
  suffix = "",
  tone = "bg-muted",
}: {
  label: string;
  value: number;
  max: number;
  suffix?: string;
  tone?: string;
}) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-24 shrink-0 truncate text-muted sm:w-28" title={label}>
        {label}
      </span>
      <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-background" aria-hidden>
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular w-14 shrink-0 text-right font-bold text-foreground">
        {value}
        {suffix}
      </span>
    </div>
  );
}
