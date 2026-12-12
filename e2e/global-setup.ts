import { chromium, type FullConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 認証後の画面を検証するための事前ログイン（admin/staff）。
 * ローカルSupabaseテスト環境（本番とは別インスタンス）に発行済みの
 * テストアカウントでログインし、storageState を e2e/.auth/ に保存する。
 * このファイル自体はテスト環境専用で、本番環境に対しては動作しない
 * （ローカルSupabaseが起動していない場合はログインに失敗しテストがスキップされる）。
 */
const ACCOUNTS = {
  admin: { email: "test-admin@cleaningmanager.local", password: "TestPass123!" },
  staff: { email: "test-staff@cleaningmanager.local", password: "TestPass123!" },
};

/**
 * ログイン試行の前に、実際に稼働中のサーバーの接続先を確認する。
 *
 * `webServer.command`（scripts/e2e/with-e2e-env.ts経由）が起動したサーバーだけでなく、
 * `reuseExistingServer: true` で再利用される既存のサーバー（本番ビルドE2E実行時に
 * 手動で起動したものを含む）も必ずこのチェックを通す。テストランナー自身の
 * 環境変数ではなく、稼働中プロセスの実際の環境変数を確認する唯一の方法のため
 * （本番ビルドE2E実行時に`.env.local`の本番Supabase URLが読み込まれ、実際に
 * 本番Authへログイン試行が送信された事故の再発防止）。
 * 診断エンドポイント自体が404（`E2E_DIAGNOSTICS`未設定、またはガードを通さず
 * 起動されたサーバー）の場合も安全側に倒して処理を中断する。
 */
async function assertSafeConnectionTarget(baseURL: string): Promise<void> {
  const res = await fetch(`${baseURL}/api/e2e-env-check`).catch(() => null);
  if (!res || !res.ok) {
    throw new Error(
      "E2E接続先診断エンドポイント（/api/e2e-env-check）が応答しませんでした。" +
        "サーバーが scripts/e2e/with-e2e-env.ts 経由で起動されていない可能性があります。" +
        "本番・Preview等への誤接続を防ぐため処理を中断します。",
    );
  }
  const body = (await res.json()) as { ok: boolean; reason: string | null; host: string };
  if (!body.ok) {
    throw new Error(
      `E2E接続先の検証に失敗しました: ${body.reason ?? "不明なエラー"}。処理を中断します。`,
    );
  }
  console.log(`✓ E2E接続先を確認しました（host: ${body.host}）。`);
}

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:3000";
  await assertSafeConnectionTarget(baseURL);

  const authDir = path.join(__dirname, ".auth");
  fs.mkdirSync(authDir, { recursive: true });

  const browser = await chromium.launch();
  for (const [role, { email, password }] of Object.entries(ACCOUNTS)) {
    const page = await browser.newPage();
    await page.goto(`${baseURL}/login`);
    await page.getByLabel("メールアドレス").fill(email);
    await page.getByLabel("パスワード").fill(password);
    await page.getByRole("button", { name: "ログイン" }).click();
    // staffは承認待み（active=false）だと /pending に留まる。それも含めて状態を保存する。
    await page.waitForURL(/\/(today|pending)/, { timeout: 15_000 });
    await page.context().storageState({ path: path.join(authDir, `${role}.json`) });
    await page.close();
  }
  await browser.close();
}
