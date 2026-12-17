/**
 * アプリ全体で共有するセマンティックな色調（Badge/Stat/Alert/ProgressBar の配色の単一入口）。
 * 従来は Badge/Stat/ProgressBar がそれぞれ独自の配色マップを持っていたため、
 * 同じ意味（成功・警告・危険・進行中）でも微妙に異なる色が使われていた。
 * ここに定義した5種類のトーンだけを各コンポーネントが参照する。
 * コンポーネントの種類（バッジ/本文テキスト/アラート/バー）ごとに適切な濃さが異なるため、
 * テーブルはトーンごとではなく「用途ごと」に分けている（Tailwind はクラス名を静的に
 * 解析するため、色名を動的に組み立てることはできず、完全なクラス文字列で持つ必要がある）。
 */

import { AlertCircle, AlertTriangle, CheckCircle2, Info, type LucideIcon } from "lucide-react";
import type { TaskStatus } from "@/config/constants";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

// v2: 実際の色値は src/app/globals.css の @theme トークン（fg/solid/subtle/border の4段）に集約。
// ここでは「用途 → トークンクラス」の対応だけを持つ。

/** Badge（小さいピル）用の bg/text/border */
export const TONE_BADGE_CLASS: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700 border-border",
  info: "bg-info-subtle text-info-fg border-info-border",
  success: "bg-success-subtle text-success-fg border-success-border",
  warning: "bg-warning-subtle text-warning-fg border-warning-border",
  danger: "bg-danger-subtle text-danger-fg border-danger-border",
};

/** Alert（本文ブロック）用の bg/text/border */
export const TONE_ALERT_CLASS: Record<Tone, string> = {
  neutral: "border-border bg-background text-foreground",
  info: "border-info-border bg-info-subtle text-foreground [&_svg]:text-info-fg",
  success: "border-success-border bg-success-subtle text-foreground [&_svg]:text-success-fg",
  warning: "border-warning-border bg-warning-subtle text-foreground [&_svg]:text-warning-fg",
  danger: "border-danger-border bg-danger-subtle text-foreground [&_svg]:text-danger-fg",
};

/** Stat の大きい数字など、本文テキストの色だけを変える用途 */
export const TONE_TEXT_CLASS: Record<Tone, string> = {
  neutral: "text-foreground",
  info: "text-info-fg",
  success: "text-success-fg",
  warning: "text-warning-fg",
  danger: "text-danger-fg",
};

/** ProgressBar/MiniBar の塗りつぶしバー用（非テキスト要素。3:1 以上の solid を使う） */
export const TONE_BAR_CLASS: Record<Tone, string> = {
  neutral: "bg-slate-600",
  info: "bg-info-solid",
  success: "bg-success-solid",
  warning: "bg-warning-solid",
  danger: "bg-danger-solid",
};

/** 数値系カードの左アクセント帯（要対応の強調） */
export const TONE_ACCENT_CLASS: Record<Tone, string> = {
  neutral: "border-l-slate-400",
  info: "border-l-info-solid",
  success: "border-l-success-solid",
  warning: "border-l-warning-solid",
  danger: "border-l-danger-solid",
};

/** Alert等の見出しアイコン（トーンごとに1種類） */
export const TONE_ICON: Record<Tone, LucideIcon> = {
  neutral: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertCircle,
};

/** タスクの状態 → セマンティックトーン */
export function statusToTone(status: TaskStatus): Tone {
  switch (status) {
    case "done":
      return "success";
    case "overdue":
      return "danger";
    case "in_progress":
      return "info";
    case "pending":
    case "skipped":
      return "neutral";
  }
}

/** 完了率（%, 大きいほど良い）→ セマンティックトーン。しきい値は既存 ProgressBar の基準を維持。 */
export function rateToTone(pct: number): Tone {
  if (pct >= 100) return "success";
  if (pct >= 70) return "info";
  if (pct >= 40) return "warning";
  return "danger";
}
