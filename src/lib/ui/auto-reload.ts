import { decideBuildUpdateAction } from "./build-version";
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

/**
 * このタブが読み込んだビルドID（HTML埋め込み値。ChunkErrorRecovery が登録する）。
 * マウント後にAPIで取得した値を初期値にすると、古いタブでも
 * 「現在の値＝初期値」になって切り替えを見逃すため、埋め込み値を使う。
 */
let loadedBuildId: string | null = null;

export function registerLoadedBuildId(id: string | null): void {
  if (id) loadedBuildId = id;
}

export function getLoadedBuildId(): string | null {
  return loadedBuildId;
}

const BUILD_RELOAD_GUARD_KEY = "build-update-reloaded-for";

/**
 * ビルド切り替えを理由に最新HTMLへ切り替える。
 * 同じ切り替え先で既に一度切り替えたのにまだIDが食い違う場合は、
 * 無限再読み込みを避けるため切り替えず false を返す（バナー案内に委ねる）。
 */
export function reloadForBuildUpdate(targetId: string): boolean {
  try {
    if (sessionStorage.getItem(BUILD_RELOAD_GUARD_KEY) === targetId) {
      return false;
    }
    sessionStorage.setItem(BUILD_RELOAD_GUARD_KEY, targetId);
  } catch {
    // storage が使えなくても切り替え自体は行う
  }
  reloadWithFreshDocument();
  return true;
}

/** 現在配信中のビルドIDを取得する。失敗・タイムアウト時は null。 */
export async function fetchCurrentBuildId(
  timeoutMs = 1_500,
): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("/api/build-version", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { deploymentId?: unknown };
      return typeof data.deploymentId === "string" ? data.deploymentId : null;
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/**
 * 完了・開始の送信直前チェック。
 *
 * 表示中にデプロイが切り替わったタブはバナー案内のみで操作できてしまい、
 * 旧ビルドのまま Server Action を送ってエラー画面になる事例が再発した
 * （2026-12-21 23:01 本番報告、PR #16 デプロイ後）。
 * 送信直前に現在のビルドを確認し、切り替わっていたら送信せず
 * 最新HTMLへ切り替えて false を返す（呼び出し側は送信を中止する。
 * 入力下書きは sessionStorage から復元され、再操作で完了できる）。
 *
 * 確認自体が通信失敗した場合は、完了操作を止めないよう true を返す
 * （その場合の例外は従来の自動復旧が受け止める）。
 */
export async function ensureCurrentBuildBeforeAction(): Promise<boolean> {
  if (!loadedBuildId) return true;
  const currentId = await fetchCurrentBuildId();
  if (!currentId) return true;
  const action = decideBuildUpdateAction(
    loadedBuildId,
    currentId,
    "pre-submit",
  );
  if (action !== "reload") return true;
  // ループ防止で切り替えられなかった場合は送信を続行する
  return !reloadForBuildUpdate(currentId);
}
