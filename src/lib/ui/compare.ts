/**
 * 2時点比較（v2 ダッシュボード）の表示用純関数。
 * 既存の overallCompletion() の結果（完了率 %）を2つ受け取り、差分（ポイント）を返すだけ。
 * 日別推移などの新しい集計は行わない。比較元の予定が0件なら比較不能（null）とする
 * （0% との比較を「大幅改善」と誤表示しないため）。
 */

export interface RatePoint {
  planned: number;
  rate: number;
}

export type DeltaDirection = "up" | "down" | "flat";

export interface RateDelta {
  /** current.rate - previous.rate（ポイント）。比較不能なら null */
  points: number | null;
  direction: DeltaDirection | null;
}

export function compareRate(current: RatePoint, previous: RatePoint): RateDelta {
  if (current.planned <= 0 || previous.planned <= 0) return { points: null, direction: null };
  const points = current.rate - previous.rate;
  return { points, direction: points > 0 ? "up" : points < 0 ? "down" : "flat" };
}

/** 符号付きの表示文字列（例: "+5pt" / "−3pt" / "±0pt"） */
export function formatPoints(points: number): string {
  if (points > 0) return `+${points}pt`;
  if (points < 0) return `−${Math.abs(points)}pt`;
  return "±0pt";
}
