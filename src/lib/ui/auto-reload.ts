import {
  AUTO_RELOAD_KEY,
  parseAutoReloadState,
  planAutoReload,
} from "./client-error";

/**
 * チャンク読み込み失敗などからの自動復旧（表示・遷移層のみ）。
 *
 * 単なる location.reload() では、古いHTMLや失敗したチャンクURLを
 * ブラウザキャッシュから再利用して同じ失敗を繰り返すことがある
 * （2026-12-18 本番報告: 完了後に Load failed [chunk] 画面が残った）。
 * クエリに一意な値を付けたフルナビゲーションで最新HTMLを取り直す。
 * 付与したパラメータは正常表示後に ChunkErrorRecovery がURLから除去する。
 */
export function reloadWithFreshDocument(): void {
  const url = new URL(window.location.href);
  url.searchParams.set("_r", String(Date.now()));
  window.location.replace(url.toString());
}

/**
 * 自動再読み込みを計画し、許可されれば遅延後に実行する。
 * 実行を予約したら true（呼び出し側はエラー画面に「再読み込み中」を出せる）。
 */
export function attemptAutoReload(error: unknown): boolean {
  try {
    const state = parseAutoReloadState(sessionStorage.getItem(AUTO_RELOAD_KEY));
    const plan = planAutoReload(error, state, Date.now());
    if (!plan) return false;
    sessionStorage.setItem(AUTO_RELOAD_KEY, JSON.stringify(plan.nextState));
    window.setTimeout(reloadWithFreshDocument, plan.delayMs);
    return true;
  } catch {
    // sessionStorage が使えない環境では手動再読み込みに委ねる
    return false;
  }
}

/** 正常表示が続いたら再試行予算をリセットする（連続完了でも復旧できるように）。 */
export function clearAutoReloadState(): void {
  try {
    sessionStorage.removeItem(AUTO_RELOAD_KEY);
  } catch {
    // 失敗しても表示には影響しない
  }
}
