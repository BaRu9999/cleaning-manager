import { ChevronRight } from "lucide-react";
import { PHOTO_REQUIREMENT_LABELS } from "@/config/constants";
import type { CleaningMaster } from "@/lib/types/domain";
import { formatWorkload } from "@/lib/cleaning/workload";
import { formatInstantJst } from "@/lib/date/jst";

/**
 * 清掃項目マスタ一覧の行内詳細パネル（v2 Phase 1: マスタ1画面で検証可能な範囲のみ）。
 * - 一覧取得済みのデータだけを表示する（追加取得・新規画面遷移・JS なし）。
 * - ネイティブ <details> を使うため、キーボード操作・読み上げ（展開状態）に標準で対応する。
 * - 編集は従来どおり清掃項目名リンク（/admin/master/[id]）から行う。
 */
export function MasterDetailPanel({
  master,
  frequencyText,
  slotTexts,
}: {
  master: CleaningMaster;
  /** 一覧で使っている実施頻度の説明文（同じ文言を再利用する） */
  frequencyText: string;
  /** 時間帯・期限の表示文言（スケジュールごと） */
  slotTexts: string[];
}) {
  const rows: { label: string; value: string | null }[] = [
    { label: "実施頻度", value: frequencyText },
    { label: "時間帯", value: slotTexts.length ? slotTexts.join(" / ") : null },
    { label: "写真", value: PHOTO_REQUIREMENT_LABELS[master.photoRequirement] },
    { label: "目安時間", value: master.estimatedMinutes != null ? formatWorkload(master.estimatedMinutes) : null },
    {
      label: "担当",
      value:
        (master.position || "指定なし") +
        (master.defaultAssigneeName ? `（既定: ${master.defaultAssigneeName}）` : ""),
    },
    { label: "説明", value: master.description },
    { label: "手順", value: master.method },
    { label: "道具・洗剤", value: master.supplies },
    { label: "備考", value: master.notes },
    { label: "最終更新", value: formatInstantJst(master.updatedAt) },
  ];

  return (
    <details className="group mt-1 max-w-xl">
      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-0.5 rounded-md text-xs font-bold text-primary-fg hover:underline [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="h-3.5 w-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none"
          aria-hidden
        />
        詳細を表示
      </summary>
      <dl className="mt-1 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 rounded-lg border border-border bg-background p-3 text-xs">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt className="font-bold text-muted">{r.label}</dt>
            <dd className="whitespace-pre-wrap break-words text-slate-800">{r.value || "—"}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
