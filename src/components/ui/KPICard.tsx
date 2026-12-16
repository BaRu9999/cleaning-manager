import type { ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { TONE_TEXT_CLASS, type Tone } from "@/lib/ui/tone";

const ATTENTION_ACCENT: Record<Tone, string> = {
  neutral: "border-l-slate-400",
  info: "border-l-sky-500",
  success: "border-l-emerald-500",
  warning: "border-l-amber-500",
  danger: "border-l-red-500",
};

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
}) {
  const attention = priority === "attention";
  const card = (
    <div
      className={cn(
        "rounded-xl border bg-white p-3 shadow-sm",
        attention ? cn("border-l-4 border-slate-200", ATTENTION_ACCENT[tone]) : "border-slate-200",
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="text-xs font-semibold text-slate-500">{label}</div>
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
        {unit ? (
          <span className="ml-0.5 text-sm font-semibold text-slate-400">{unit}</span>
        ) : null}
      </div>
      {sub ? <div className="tabular mt-1 text-xs text-slate-500">{sub}</div> : null}
      {href ? <div className="mt-1 text-xs font-bold text-slate-500">確認する →</div> : null}
    </div>
  );
  if (!href) return card;
  return (
    <Link href={href} className="block rounded-xl" aria-label={`${label}を確認する`}>
      {card}
    </Link>
  );
}
