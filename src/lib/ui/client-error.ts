/**
 * クライアント側例外の分類（表示・復旧専用、業務処理には関与しない）。
 *
 * デプロイ直後に古いタブから操作すると、旧JSが新ビルドのチャンクや
 * Server Action の再描画結果を読み込めず ChunkLoadError 系の例外になる
 * ことがある（2026-12-16 本番報告: 完了操作で Application error）。
 * その場合は画面を再読み込みすれば新ビルドで復旧できるため、
 * 「再読み込みで直る種類のエラーか」を判定する。
 */

const CHUNK_ERROR_PATTERNS = [
  /chunkloaderror/i,
  /loading chunk/i,
  /failed to load chunk/i,
  /loading css chunk/i,
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  // Server Action / RSC のビルド不一致で出ることがある文言
  /failed to find server action/i,
  /server action.*not found/i,
];

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name =
    typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : "";
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : typeof error === "object" && "message" in error
          ? String((error as { message?: unknown }).message ?? "")
          : "";
  const text = `${name} ${message}`;
  return CHUNK_ERROR_PATTERNS.some((p) => p.test(text));
}

/** 自動再読み込みの無限ループ防止キー（sessionStorage） */
export const AUTO_RELOAD_KEY = "client-error-auto-reloaded-at";

/**
 * 自動再読み込みしてよいか。
 * 直近（60秒以内）に既に自動再読み込み済みなら、同じ原因で
 * ループしないよう手動操作に委ねる。
 */
export function shouldAutoReload(
  error: unknown,
  lastReloadedAt: number | null,
  now: number,
): boolean {
  if (!isChunkLoadError(error)) return false;
  if (lastReloadedAt == null || Number.isNaN(lastReloadedAt)) return true;
  return now - lastReloadedAt > 60_000;
}
