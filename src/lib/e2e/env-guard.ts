/**
 * E2E実行時の接続先検証（純関数・ネットワークアクセスなし）。
 *
 * 背景: 本番ビルド（`next build && next start`）に対してPlaywrightを実行した際、
 * `.env.local`（本番Supabase URL）が読み込まれ、実際に本番Authへログイン試行が
 * 送信された事故が発生した（`next build`/`next start`はdev用の`.env.development.local`
 * を読み込まないため）。手動での環境変数上書きは再発防止にならないため、
 * E2E実行前・サーバー起動前に機械的に拒否する仕組みとして切り出す。
 *
 * ネットワークに一切依存しないため、本番環境へ接続せずに
 * vitest（env-guard.test.ts）でこの拒否ロジック自体を検証できる。
 */

const LOCAL_SUPABASE_URL_PATTERN = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/;

/** E2EではローカルSupabase（127.0.0.1 / localhost）以外のURLを一切許可しない。 */
export function isLocalSupabaseUrl(url: string): boolean {
  return LOCAL_SUPABASE_URL_PATTERN.test(url.trim());
}

export type E2eEnvCheck = { ok: true } | { ok: false; reason: string };

/**
 * E2E用の環境変数を検証する。値そのもの（特にキー）は返却・ログ出力しない。
 * URL自体はNEXT_PUBLIC_接頭辞が示すとおり秘密情報ではないため、拒否理由に含めてよい。
 */
export function validateE2eEnv(env: Record<string, string | undefined>): E2eEnvCheck {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!url) {
    return { ok: false, reason: "NEXT_PUBLIC_SUPABASE_URLが設定されていません。" };
  }
  if (/\.supabase\.co/i.test(url)) {
    return {
      ok: false,
      reason:
        `本番またはPreviewのSupabase（${url}）を参照しています。E2Eはローカル` +
        `Supabase（127.0.0.1 / localhost）専用です。処理を中断します。`,
    };
  }
  if (!isLocalSupabaseUrl(url)) {
    return {
      ok: false,
      reason: `E2Eで許可されていない接続先です（${url}）。ローカルSupabaseのみ許可します。`,
    };
  }
  if (!env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) {
    return { ok: false, reason: "NEXT_PUBLIC_SUPABASE_ANON_KEYが設定されていません。" };
  }
  if (!env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return { ok: false, reason: "SUPABASE_SERVICE_ROLE_KEYが設定されていません。" };
  }
  return { ok: true };
}
