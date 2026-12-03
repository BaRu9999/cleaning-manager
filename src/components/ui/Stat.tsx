import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { TONE_TEXT_CLASS, type Tone } from "@/lib/ui/tone";

export type { Tone };

/** KPI カード。数字を大きく1目で。 */
export function Stat({
  label,
  value,
  unit,
  sub,
  tone = "neutral",
  emphasis = false,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  tone?: Tone;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border bg-white p-3 shadow-sm",
        emphasis ? "border-slate-300" : "border-slate-200",
      )}
    >
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div
        className={cn(
          "tabular mt-1 font-bold leading-tight",
          emphasis ? "text-3xl" : "text-2xl",
          TONE_TEXT_CLASS[tone],
        )}
      >
        {value}
        {unit ? (
          <span className="ml-0.5 text-sm font-semibold text-slate-400">
            {unit}
          </span>
        ) : null}
      </div>
      {sub ? (
        <div className="tabular mt-1 text-xs text-slate-500">{sub}</div>
      ) : null}
    </div>
  );
}
