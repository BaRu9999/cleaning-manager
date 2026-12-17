import type { ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { TONE_ACCENT_CLASS, TONE_TEXT_CLASS, type Tone } from "@/lib/ui/tone";

/**
 * Stat の上位互換。priority="attention" で左に色付きの帯を付け、
 * 「対応が必要な異常値」を他の通常の数値より視覚的に目立たせる。
 * （ダッシュボードで全KPIが同じ重みで並び、異常値が埋もれる問題への対応）
 */
export function KPICard({
  label,
  value,
  unit,
  sub,
  tone = "neutral",
  priority = "normal",
  icon: Icon,
  href,
  compare,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  tone?: Tone;
  priority?: "normal" | "attention";
  icon?: LucideIcon;
  /** 指定するとカード全体が対象画面へのリンクになる（案1: 指標から直接移動） */
  href?: string;
  /** 2時点比較の表示（例: <DeltaText/>）。色だけに頼らず矢印・符号付きテキストで示すこと */
  compare?: ReactNode;
}) {
  const attention = priority === "attention";
  const card = (
    <div
      className={cn(
        "h-full rounded-xl border bg-surface p-3 shadow-sm transition-colors",
        attention ? cn("border-l-4 border-border", TONE_ACCENT_CLASS[tone]) : "border-border",
        href && "group-hover:border-slate-300",
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="text-xs font-semibold text-muted">{label}</div>
        {Icon ? <Icon className={cn("h-4 w-4 shrink-0", TONE_TEXT_CLASS[tone])} aria-hidden /> : null}
      </div>
      <div
        className={cn(
          "tabular mt-1 font-bold leading-tight",
          attention ? "text-3xl" : "text-2xl",
          TONE_TEXT_CLASS[tone],
        )}
      >
        {value}
        {unit ? <span className="ml-0.5 text-sm font-semibold text-muted">{unit}</span> : null}
      </div>
      {sub ? <div className="tabular mt-1 text-xs text-muted">{sub}</div> : null}
      {compare ? <div className="tabular mt-1 text-xs">{compare}</div> : null}
      {href ? <div className="mt-1 text-xs font-bold text-primary-fg">確認する →</div> : null}
    </div>
  );
  if (!href) return card;
  return (
    // aria-label で上書きすると数値が読み上げられないため、カード内テキストをそのまま名前にする
    <Link href={href} className="group block h-full rounded-xl">
      {card}
    </Link>
  );
}
