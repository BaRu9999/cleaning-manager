import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { barPct } from "@/lib/cleaning/analysis-view";
import { TONE_BAR_CLASS, TONE_TEXT_CLASS, type Tone } from "@/lib/ui/tone";

/**
 * 分析画面の軽量可視化部品（v2 Phase 3）。外部ライブラリを使わず div の幅だけで描く。
 * 値は必ず数値テキストでも併記し、バーは装飾（aria-hidden）として扱う。
 */

/** 対象期間の切替（リンク。フルナビゲーション） */
export function RangeTabs({
  ranges,
  current,
  hrefOf,
}: {
  ranges: number[];
  current: number;
  hrefOf: (days: number) => string;
}) {
  return (
    <nav aria-label="対象期間" className="flex flex-wrap gap-1.5">
      {ranges.map((d) => {
        const active = d === current;
        return (
          <Link
            key={d}
            href={hrefOf(d)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "tap inline-flex min-w-16 items-center justify-center rounded-lg border px-3 text-sm font-bold",
              active
                ? "border-primary-solid bg-primary-solid text-white"
                : "border-border bg-surface text-foreground hover:bg-background",
            )}
          >
            直近{d}日
          </Link>
        );
      })}
    </nav>
  );
}

/** 対象期間の明示（見出し直下に置く） */
export function PeriodBanner({ from, to, children }: { from: string; to: string; children?: ReactNode }) {
  return (
    <p className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground">
      <span className="font-bold">対象期間: </span>
      <span className="tabular">
        {from} 〜 {to}
      </span>
      {children ? <span className="text-muted">（{children}）</span> : null}
    </p>
  );
}

/** 横棒（ラベル + バー + 値）。href を渡すと行全体が詳細へのリンクになる */
export function HBar({
  label,
  value,
  max,
  valueText,
  tone = "neutral",
  symbol,
  href,
  sub,
}: {
  label: string;
  value: number;
  max: number;
  valueText: string;
  tone?: Tone;
  /** 色だけに頼らないための記号（✓ / △ / ! など） */
  symbol?: string;
  href?: string;
  sub?: ReactNode;
}) {
  const body = (
    <div className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-2 text-sm sm:grid-cols-[minmax(0,10rem)_1fr_auto]">
      <span className="truncate text-foreground" title={label}>
        {label}
      </span>
      <span className="h-2.5 overflow-hidden rounded-full bg-border/50" aria-hidden>
        <span
          className={cn("block h-full rounded-full", TONE_BAR_CLASS[tone])}
          style={{ width: `${barPct(value, max)}%` }}
        />
      </span>
      <span className={cn("tabular min-w-16 text-right font-bold", TONE_TEXT_CLASS[tone])}>
        {symbol ? <span aria-hidden className="mr-0.5">{symbol}</span> : null}
        {valueText}
      </span>
      {sub ? <span className="col-span-3 -mt-1 text-xs text-muted">{sub}</span> : null}
    </div>
  );
  if (!href) return <div className="py-1">{body}</div>;
  return (
    <Link href={href} className="block rounded-md px-1 py-1.5 hover:bg-background">
      {body}
    </Link>
  );
}

/** 予定 vs 実績（完了・未実施・その他）の積み上げバー */
export function PlannedVsDoneBar({
  planned,
  done,
  missed,
}: {
  planned: number;
  done: number;
  missed: number;
}) {
  const donePct = barPct(done, planned);
  const missedPct = Math.min(100 - donePct, barPct(missed, planned));
  return (
    <span className="flex h-2.5 w-full overflow-hidden rounded-full bg-border/50" aria-hidden>
      <span className={cn("block h-full", TONE_BAR_CLASS.success)} style={{ width: `${donePct}%` }} />
      <span className={cn("block h-full", TONE_BAR_CLASS.danger)} style={{ width: `${missedPct}%` }} />
    </span>
  );
}

/** 予定 vs 実績バーの凡例 */
export function PlannedVsDoneLegend() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label="バーの凡例">
      <li className="flex items-center gap-1">
        <span className={cn("inline-block h-2.5 w-4 rounded-sm", TONE_BAR_CLASS.success)} aria-hidden />
        ✓ 完了
      </li>
      <li className="flex items-center gap-1">
        <span className={cn("inline-block h-2.5 w-4 rounded-sm", TONE_BAR_CLASS.danger)} aria-hidden />
        ! 未実施
      </li>
      <li className="flex items-center gap-1">
        <span className="inline-block h-2.5 w-4 rounded-sm bg-border/50 ring-1 ring-inset ring-border" aria-hidden />
        その他（実施中）
      </li>
    </ul>
  );
}
