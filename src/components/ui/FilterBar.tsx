"use client";

import type { ReactNode } from "react";
import { RotateCcw, Search } from "lucide-react";
import { Button } from "./Button";

/**
 * フィルタ用の汎用シェル（カード＋Fieldのグリッド＋クリア/検索）。
 * フィルタ項目自体はページ固有のまま children で渡す（過度な抽象化を避ける）。
 */
export function FilterBar({
  children,
  onApply,
  onClear,
  applyLabel = "検索",
  clearLabel = "クリア",
}: {
  children: ReactNode;
  onApply: () => void;
  onClear: () => void;
  applyLabel?: string;
  clearLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
      <div className="mt-3 flex gap-2">
        <Button variant="secondary" onClick={onClear}>
          <RotateCcw className="h-4 w-4" aria-hidden />
          {clearLabel}
        </Button>
        <Button className="flex-1" onClick={onApply}>
          <Search className="h-4 w-4" aria-hidden />
          {applyLabel}
        </Button>
      </div>
    </div>
  );
}
