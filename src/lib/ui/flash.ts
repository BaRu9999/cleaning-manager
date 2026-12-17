/**
 * フルリロード／フルナビゲーションを跨いで「成功トースト」を1回だけ表示するための
 * 一時メッセージ（sessionStorage）。
 *
 * 完了・開始アクションは window.location.reload()/assign() のフルナビゲーションで
 * 最新状態を表示する方式を維持する（router.refresh/push や revalidatePath は使わない）。
 * そのため成功トーストは、遷移直前に書き込み → 遷移後の画面で読み出して即削除する。
 * 業務処理（完了判定・DB）には関与しない純粋な表示用の仕組み。
 */

export const FLASH_STORAGE_KEY = "today-flash";

/** 古い（遷移失敗等で残った）フラッシュを表示しないための有効期限 */
export const FLASH_TTL_MS = 30_000;

export interface FlashMessage {
  kind: "complete";
  /** 表示する清掃名（任意） */
  name?: string;
  /** 書き込み時刻（epoch ms） */
  at: number;
}

export function encodeFlash(msg: FlashMessage): string {
  return JSON.stringify(msg);
}

/** 不正値・期限切れは null（表示しない） */
export function decodeFlash(raw: string | null, now: number): FlashMessage | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<FlashMessage>;
    if (v?.kind !== "complete" || typeof v.at !== "number") return null;
    if (now - v.at < 0 || now - v.at > FLASH_TTL_MS) return null;
    const name = typeof v.name === "string" && v.name.trim() ? v.name.trim().slice(0, 80) : undefined;
    return { kind: "complete", name, at: v.at };
  } catch {
    return null;
  }
}

export function flashText(msg: FlashMessage): string {
  return msg.name ? `「${msg.name}」を完了しました` : "清掃を完了しました";
}

/** 遷移直前に呼ぶ。保存に失敗しても業務処理には影響させない */
export function saveFlash(msg: Omit<FlashMessage, "at">): void {
  try {
    sessionStorage.setItem(FLASH_STORAGE_KEY, encodeFlash({ ...msg, at: Date.now() }));
  } catch {
    // sessionStorage が使えない環境ではトーストを出さないだけ
  }
}

/** 遷移後の画面で1回だけ読み出す（読み出したら削除） */
export function takeFlash(): FlashMessage | null {
  try {
    const raw = sessionStorage.getItem(FLASH_STORAGE_KEY);
    sessionStorage.removeItem(FLASH_STORAGE_KEY);
    return decodeFlash(raw, Date.now());
  } catch {
    return null;
  }
}
