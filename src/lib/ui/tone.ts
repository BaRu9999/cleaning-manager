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

/** Badge（小さいピル）用の bg/text/border */
export const TONE_BADGE_CLASS: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
  info: "bg-sky-50 text-sky-700 border-sky-300",
  success: "bg-emerald-50 text-emerald-700 border-emerald-300",
  warning: "bg-amber-50 text-amber-800 border-amber-300",
  danger: "bg-red-50 text-red-700 border-red-300",
};

/** Alert（本文ブロック）用の bg/text/border */
export const TONE_ALERT_CLASS: Record<Tone, string> = {
  neutral: "border-slate-200 bg-slate-50 text-slate-900",
  info: "border-sky-200 bg-sky-50 text-sky-900",
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  warning: "border-amber-300 bg-amber-50 text-amber-900",
  danger: "border-red-300 bg-red-50 text-red-900",
};

/** Stat の大きい数字など、本文テキストの色だけを変える用途 */
export const TONE_TEXT_CLASS: Record<Tone, string> = {
  neutral: "text-slate-900",
  info: "text-sky-700",
  success: "text-emerald-600",
  warning: "text-amber-600",
  danger: "text-red-600",
};

/** ProgressBar/MiniBar の塗りつぶしバー用 */
export const TONE_BAR_CLASS: Record<Tone, string> = {
  neutral: "bg-slate-800",
  info: "bg-sky-500",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-red-500",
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
