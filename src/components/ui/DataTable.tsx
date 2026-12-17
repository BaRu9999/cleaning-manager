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
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage = "データがありません",
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyMessage?: string;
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
      <div className="hidden overflow-hidden rounded-xl border border-border bg-surface sm:block">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-background text-left text-xs font-bold text-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("px-3 py-2", c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="hover:bg-background">
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3 py-2 align-top", c.className)}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 sm:hidden">
        {rows.map((row) => (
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
        ))}
      </div>
    </>
  );
}
