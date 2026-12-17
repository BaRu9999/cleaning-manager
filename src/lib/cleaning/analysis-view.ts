/**
 * 分析画面（/admin/analysis, /admin/analysis/time）の表示整形（純関数。v2 Phase 3）。
 * - 集計そのものは stats.ts / time-analysis.ts の既存関数の結果を使う。日別推移など新しい集計は作らない。
 * - ここで行うのはバー幅・色（トーン）・並び順・リンク先など「見せ方」の整形だけ。
 */

import { WEEKDAY_LABELS } from "@/config/constants";
import type { GroupRow } from "./stats";
import type { TimingRecord } from "./time-analysis";
import type { Tone } from "@/lib/ui/tone";

/** 分析画面の完了率の色分け（従来の画面と同じしきい値: 90%以上 / 70%以上 / それ未満） */
export function completionTone(rate: number): Tone {
  if (rate >= 90) return "success";
  if (rate >= 70) return "warning";
  return "danger";
}

/** トーン → 色だけに頼らないための記号 */
export const TONE_SYMBOL: Record<Tone, string> = {
  success: "✓",
  warning: "△",
  danger: "!",
  info: "▶",
  neutral: "－",
};

/** 完了率のトーンの文字ラベル */
export const COMPLETION_TONE_LABEL: Partial<Record<Tone, string>> = {
  success: "良好",
  warning: "注意",
  danger: "要改善",
};

/** 0〜100 に丸めたバー幅（%）。max<=0 は 0 */
export function barPct(value: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round((value / max) * 100)));
}

export interface WeekdayRow {
  weekday: number;
  label: string;
  planned: number;
  missed: number;
  /** 未実施件数 / 予定件数（%）。予定0件は null（表示しない） */
  missRate: number | null;
}

/**
 * missedByWeekday() の結果を表示用に整形（月曜始まりに並べ替え、曜日ラベルと未実施率を付ける）。
 * 未実施率は既存の未実施率ランキングと同じ定義（未実施 / スキップを除く予定）。
 */
export function weekdayRows(
  rows: { weekday: number; planned: number; missed: number }[],
): WeekdayRow[] {
  const order = [1, 2, 3, 4, 5, 6, 0];
  return order
    .map((w) => rows.find((r) => r.weekday === w))
    .filter((r): r is { weekday: number; planned: number; missed: number } => !!r)
    .map((r) => ({
      ...r,
      label: WEEKDAY_LABELS[r.weekday] ?? String(r.weekday),
      missRate: r.planned > 0 ? Math.round((r.missed / r.planned) * 100) : null,
    }));
}

/** 場所別などの行に、グラフ ⇔ 詳細表のアンカー ID を付ける（ラベルは日本語のため連番で採番） */
export function withAnchors<T extends GroupRow>(rows: T[], prefix: string): (T & { anchorId: string })[] {
  return rows.map((r, i) => ({ ...r, anchorId: `${prefix}-${i + 1}` }));
}

export interface StaffLoad {
  staffId: string;
  staffName: string;
  /** 完了件数（実績時間の記録があるもの） */
  count: number;
  /** 実績時間の合計（分） */
  totalMinutes: number;
}

const collator = new Intl.Collator("ja");

/**
 * スタッフ別の作業負荷（担当として完了した件数・実績時間の合計）。
 * 心理的安全性のため「速い/遅い」の順位付けはせず、名前順で並べる。
 * 担当者未設定の記録は除外する（analyzeStaffTiming と同じ）。
 */
export function staffLoad(records: TimingRecord[]): StaffLoad[] {
  const acc = new Map<string, StaffLoad>();
  for (const r of records) {
    if (!r.assigneeId) continue;
    const row = acc.get(r.assigneeId) ?? {
      staffId: r.assigneeId,
      staffName: r.assigneeName ?? "(不明)",
      count: 0,
      totalMinutes: 0,
    };
    row.count += 1;
    row.totalMinutes += r.actualMinutes;
    acc.set(r.assigneeId, row);
  }
  return [...acc.values()].sort((a, b) => collator.compare(a.staffName, b.staffName));
}

/** 分 → 「X時間Y分」 */
export function formatMinutes(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h}時間` : `${h}時間${rest}分`;
}
