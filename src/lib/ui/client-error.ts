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
  // Safari の fetch 失敗（RSC / Server Action 応答取得失敗、2026-12-16 本番診断文言）
  /load failed/i,
  /failed to fetch/i,
  /networkerror/i,
  /network request failed/i,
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
 * 2026-12-16 本番報告では、完了操作（保存自体は成功）後の再描画で
 * チャンク系に分類できないクライアント例外が発生し、再読み込みすると
 * 正しい状態が表示された。原因特定までの復旧策として、エラー種別を
 * 問わず1回だけ自動再読み込みする。
 * 直近（15秒以内）に既に自動再読み込み済みなら、同じ原因で
 * ループしないよう手動操作に委ねる。完了操作は数十秒間隔で連続し得るため、
 * 60秒では2件目の完了直後の復旧が止まってしまう（2026-12-16 本番）。
 */
export function shouldAutoReload(
  _error: unknown,
  lastReloadedAt: number | null,
  now: number,
): boolean {
  if (lastReloadedAt == null || Number.isNaN(lastReloadedAt)) return true;
  return now - lastReloadedAt > 15_000;
}

/**
 * 復旧画面に表示する診断情報（個人情報を含まない）。
 * スタッフがこの文言を管理者へ送ることで原因特定に使う。
 */
export function errorDiagnostic(
  error: (Error & { digest?: string }) | null | undefined,
): string {
  if (!error) return "unknown error";
  const name = error.name || "Error";
  const message = error.message || "(no message)";
  const digest = error.digest ? ` digest=${error.digest}` : "";
  const kind = isChunkLoadError(error) ? "chunk" : "other";
  return `${name}: ${message}${digest} [${kind}]`;
}
