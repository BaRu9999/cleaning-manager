import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
  /** モバイルのカード表示で見出し（タイトル行）として使う列。未指定なら先頭列。 */
  primary?: boolean;
}

/**
 * 汎用テーブル。`sm:`以上は表、未満は自動でカード一覧に切り替わる
 * （横スクロールに頼っていた既存の表をモバイルでも読みやすくするため）。
 */
// 表⇔カードの切替幅（Tailwind は静的なクラス名が必要なため完全な文字列で持つ）
const TABLE_VISIBLE = { sm: "hidden sm:block", lg: "hidden lg:block" } as const;
const CARDS_VISIBLE = { sm: "space-y-2 sm:hidden", lg: "space-y-2 lg:hidden" } as const;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage = "データがありません",
  cardBreakpoint = "sm",
  renderCard,
  dense = false,
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyMessage?: string;
  /** この幅未満はカード表示（既定 sm）。列の多い表は lg を指定する */
  cardBreakpoint?: "sm" | "lg";
  /** カード表示の中身を独自に描画する場合に指定（未指定なら列定義から自動生成） */
  renderCard?: (row: T) => ReactNode;
  /** 管理一覧向けの高密度表示（セル余白を詰める） */
  dense?: boolean;
}) {
  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
        {emptyMessage}
      </p>
    );
  }

  const primaryCol = columns.find((c) => c.primary) ?? columns[0]!;
  const restCols = columns.filter((c) => c !== primaryCol);

  return (
    <>
      <div
        className={cn(
          "overflow-hidden rounded-xl border border-border bg-surface",
          TABLE_VISIBLE[cardBreakpoint],
        )}
      >
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-background text-left text-xs font-bold text-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn(dense ? "px-2.5 py-1.5" : "px-3 py-2", c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="hover:bg-background">
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(dense ? "px-2.5 py-1.5 align-top" : "px-3 py-2 align-top", c.className)}
                  >
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={CARDS_VISIBLE[cardBreakpoint]}>
        {rows.map((row) =>
          renderCard ? (
            <div key={rowKey(row)} className="rounded-xl border border-border bg-surface p-3">
              {renderCard(row)}
            </div>
          ) : (
            <div key={rowKey(row)} className="rounded-xl border border-border bg-surface p-3">
              <div className="font-bold text-foreground">{primaryCol.render(row)}</div>
              <dl className="mt-1.5 space-y-1 text-xs">
                {restCols.map((c) => (
                  <div key={c.key} className="flex items-baseline justify-between gap-2">
                    <dt className="shrink-0 text-muted">{c.header}</dt>
                    <dd className="min-w-0 text-right text-slate-700">{c.render(row)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ),
        )}
      </div>
    </>
  );
}
