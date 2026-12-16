import type { ReactNode } from "react";

/**
 * 集計定義の注記（案1 第2フェーズで共通化）。
 * 数値の分母・対象範囲を画面上でも確認できるようにするための表示専用部品。
 */
export function DefinitionNote({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-relaxed text-slate-500">{children}</p>;
}

/** 全画面で共通の集計定義文（stats.ts の定義と一致させること） */
export const COMPLETION_DEFINITION =
  "完了率の分母はスキップを除く予定件数、分子は完了件数です。未実施は未実施・期限超過の合計で、実施中は含みません。スキップは未実施に数えません。";
