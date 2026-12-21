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

export interface AutoReloadState {
  /** 直近の連続再試行回数 */
  count: number;
  /** 最後に自動再読み込みを予約した時刻（epoch ms） */
  lastAt: number;
}

/** 保存済み状態を読む。旧形式（時刻のみの数値文字列）も1回分として扱う。 */
export function parseAutoReloadState(raw: string | null): AutoReloadState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AutoReloadState>;
    if (typeof parsed.count === "number" && typeof parsed.lastAt === "number") {
      return { count: parsed.count, lastAt: parsed.lastAt };
    }
  } catch {
    // 旧形式へフォールバック
  }
  const legacy = Number(raw);
  if (!Number.isNaN(legacy) && legacy > 0) return { count: 1, lastAt: legacy };
  return null;
}

/**
 * チャンク系エラーは、デプロイ直後の陳腐化や一時的な通信失敗で
 * 1回目の再読み込み自体が失敗することがある（2026-12-18 本番報告:
 * 完了後に Load failed [chunk] のエラー画面が残った）。
 * 間隔を空けて最大3回まで再試行し、それでも駄目なら手動操作に委ねる。
 * チャンク系でないエラーは従来どおり1回だけ。
 * 最後の再試行から60秒以上経っていれば新しい事象として数え直す。
 * 正常表示が続いた場合は呼び出し側が状態を消去するため、
 * 数十秒間隔の連続完了でも復旧が止まらない。
 */
// 初回は即時（エラー画面をほぼ見せずに復旧する。2026-12-21 本番報告:
// デプロイ直後の初回完了でエラー画面が表示された）。2回目以降は間隔を空ける。
const CHUNK_RETRY_DELAYS_MS = [0, 2_000, 5_000];
const RETRY_WINDOW_MS = 60_000;

export function planAutoReload(
  error: unknown,
  state: AutoReloadState | null,
  now: number,
): { delayMs: number; nextState: AutoReloadState } | null {
  const fresh = !state || now - state.lastAt > RETRY_WINDOW_MS;
  const count = fresh ? 0 : state.count;
  const maxRetries = isChunkLoadError(error) ? CHUNK_RETRY_DELAYS_MS.length : 1;
  if (count >= maxRetries) return null;
  return {
    delayMs: CHUNK_RETRY_DELAYS_MS[count] ?? 0,
    nextState: { count: count + 1, lastAt: now },
  };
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
