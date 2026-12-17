/**
 * 清掃詳細・写真登録画面（/today/[taskId]）の表示整形用の純関数（v2 Phase 2）。
 * 完了条件そのもの（写真必須時は写真1枚以上）は CompleteForm 側の既存判定を正とし、
 * ここでは文言・記号・トーンの組み立てだけを行う。
 */

import type { PhotoRequirement } from "@/config/constants";
import type { Tone } from "@/lib/ui/tone";

export interface PhotoRequirementView {
  /** バッジ表記（記号 + テキスト） */
  symbol: string;
  label: string;
  /** バッジ横に出す説明文 */
  description: string;
  tone: Tone;
}

/**
 * 写真の要否と登録枚数から、バッジ表示と説明文を返す。
 * photoCount=null は「枚数を見ない静的表示」（画面上部など、アップロードで更新されない場所用）。
 */
export function photoRequirementView(
  requirement: PhotoRequirement,
  photoCount: number | null,
): PhotoRequirementView {
  switch (requirement) {
    case "required":
      if (photoCount == null) {
        return {
          symbol: "!",
          label: "写真必須",
          description: "清掃後の写真を1枚以上登録すると完了できます。",
          tone: "warning",
        };
      }
      return photoCount > 0
        ? {
            symbol: "✓",
            label: "写真必須",
            description: `${photoCount}枚登録済みです。このまま完了できます。`,
            tone: "success",
          }
        : {
            symbol: "!",
            label: "写真必須",
            description: "清掃後の様子を1枚以上撮影してください。写真を追加するまで完了できません。",
            tone: "warning",
          };
    case "optional":
      return {
        symbol: "○",
        label: "写真任意",
        description: "必要に応じて撮影してください。写真がなくても完了できます。",
        tone: "info",
      };
    case "none":
      return {
        symbol: "−",
        label: "写真不要",
        description: "この清掃は写真の登録は不要です。",
        tone: "neutral",
      };
  }
}

/** 「2 / 4枚」のような枚数表示 */
export function photoCountLabel(count: number, max: number): string {
  return `${count} / ${max}枚`;
}

// 行頭の番号・箇条書き記号（「1.」「1)」「(1)」「①」「・」「-」等）。
// 数字は区切り記号が続く場合のみ番号とみなす（「10分つけ置き」の 10 を消さないため）。
const STEP_PREFIX = /^\s*(?:[(（]\d{1,2}[)）]\s*|\d{1,2}[.)．、）](?:\s+|(?=$))|[①-⑳]\s*|[・\-*●○■□→]\s*)/u;

/**
 * マスタの「方法」テキストを手順の配列に分ける（表示専用）。
 * 改行ごとに1手順とし、行頭の番号・記号は除く（画面側で番号を振り直すため）。
 * 1行しかない場合は配列長1（＝番号を付けず本文として表示する判断は呼び出し側）。
 */
export function splitMethodSteps(method: string | null | undefined): string[] {
  if (!method) return [];
  return method
    .split(/\r?\n/)
    .map((line) => line.replace(STEP_PREFIX, "").trim())
    .filter((line) => line.length > 0);
}

// ---------------------------------------------------------------------------
// 完了フォームの入力一時保存（入力消失防止。表示層のみ・端末内 sessionStorage）
// ---------------------------------------------------------------------------

export interface CompleteDraft {
  comment: string;
  minutes: string;
}

export function completeDraftKey(taskId: string): string {
  return `cm:complete-draft:${taskId}`;
}

/** 空の下書きは保存しない（null を返したら削除する） */
export function serializeCompleteDraft(draft: CompleteDraft): string | null {
  if (!draft.comment && !draft.minutes) return null;
  return JSON.stringify({ comment: draft.comment, minutes: draft.minutes });
}

/** 壊れた値・空の値は null（復元しない） */
export function parseCompleteDraft(raw: string | null | undefined): CompleteDraft | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object") return null;
    const o = v as Record<string, unknown>;
    const comment = typeof o.comment === "string" ? o.comment : "";
    const minutes = typeof o.minutes === "string" ? o.minutes : "";
    if (!comment && !minutes) return null;
    return { comment, minutes };
  } catch {
    return null;
  }
}
