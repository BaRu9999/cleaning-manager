"use client";

import { useState, useTransition } from "react";
import {
  MIN_SAMPLE_FOR_RECOMMENDATION,
  SIGNIFICANT_DIFF_PCT,
  type ItemTiming,
} from "@/lib/cleaning/time-analysis";
import { applyRecommendedEstimateAction } from "@/lib/data/time-analysis-actions";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { DefinitionNote } from "@/components/ui/DefinitionNote";

export function TimeAnalysisTable({ items }: { items: ItemTiming[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function apply(item: ItemTiming) {
    if (!item.masterId || !item.recommendedRange) return;
    const mid = Math.round((item.recommendedRange.min + item.recommendedRange.max) / 2);
    if (
      !confirm(
        `「${item.masterName}」の所要時間目安を ${item.currentEstimate ?? "未設定"}分 → ${mid}分 に変更します。よろしいですか？`,
      )
    ) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await applyRecommendedEstimateAction(item.masterId!, mid);
      if (!res.ok) setError(res.error);
      else window.location.reload();
    });
  }

  const columns: DataTableColumn<ItemTiming>[] = [
    { key: "name", header: "清掃項目", primary: true, render: (it) => it.masterName },
    { key: "count", header: "件数", className: "text-right tabular", render: (it) => it.count },
    {
      key: "current",
      header: "現在設定",
      className: "text-right tabular",
      render: (it) => (it.currentEstimate != null ? `${it.currentEstimate}分` : "—"),
    },
    {
      key: "avg",
      header: "平均実績",
      className: "text-right tabular",
      render: (it) => `${it.avgActual}分`,
    },
    {
      key: "median",
      header: "中央値",
      className: "text-right tabular",
      render: (it) => `${it.medianActual}分`,
    },
    {
      key: "diff",
      header: "差",
      className: "text-right tabular font-bold",
      render: (it) =>
        it.diffMinutes != null ? (
          <span className={it.diffMinutes > 0 ? "text-warning-fg" : "text-foreground"}>
            {it.diffMinutes > 0 ? <span aria-hidden>△ </span> : null}
            {it.diffMinutes > 0 ? "+" : ""}
            {it.diffMinutes}分
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "recommend",
      header: "推奨",
      render: (it) =>
        !it.sufficientSample ? (
          <Badge tone="neutral">実績不足</Badge>
        ) : it.recommendedRange ? (
          <Badge tone="high">
            <span aria-hidden>△</span>
            {`${it.recommendedRange.min}〜${it.recommendedRange.max}分`}
          </Badge>
        ) : (
          <Badge tone="done">
            <span aria-hidden>✓</span>
            現状で妥当
          </Badge>
        ),
    },
    {
      key: "actions",
      header: "操作",
      className: "text-right",
      render: (it) =>
        it.recommendedRange && it.masterId ? (
          <Button variant="secondary" disabled={pending} onClick={() => apply(it)}>
            推奨時間を適用
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-2">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <DataTable
        columns={columns}
        rows={items}
        rowKey={(it) => it.masterId ?? it.masterName}
        emptyMessage="この期間の完了実績がありません。"
        cardBreakpoint="lg"
      />
      <DefinitionNote>
        「実績不足」は完了実績が{MIN_SAMPLE_FOR_RECOMMENDATION}件未満の項目です。設定時間と実績中央値の差が{SIGNIFICANT_DIFF_PCT}%以上のときのみ推奨を表示します。
        差は「実績中央値 − 現在設定」です。件数の多い順に並べています。
      </DefinitionNote>
    </div>
  );
}
