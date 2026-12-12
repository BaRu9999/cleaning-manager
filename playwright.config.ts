import { defineConfig, devices } from "@playwright/test";

/**
 * e2e/smoke.spec.ts（ログイン画面のみ）はどの環境でも動く。
 * e2e/authenticated.spec.ts はローカルSupabaseテスト環境
 * （本番の .env.local とは別インスタンス・別ポート）に発行済みのテスト
 * アカウントでのログインを前提とする（globalSetup で storageState を作成）。
 * ローカルSupabaseが起動していない場合、globalSetup 内のログインが失敗し
 * 該当テストはエラーになる（本番環境に対しては一切実行されない）。
 *
 * サーバーは必ず scripts/e2e/with-e2e-env.ts 経由で起動する（`.env.e2e.local`
 * のみを読み込み、ローカルSupabase以外への接続先なら起動前に拒否する）。
 * `reuseExistingServer: true` で既存サーバーを再利用する場合も、
 * globalSetup が診断エンドポイント（/api/_e2e/env-check）で実際の接続先を
 * 別途検証するため、このガードを経由せず起動されたサーバーは拒否される
 * （本番ビルドE2E実行時に本番Supabaseへ誤接続した事故の再発防止）。
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://localhost:3000",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npx tsx scripts/e2e/with-e2e-env.ts -- npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    {
      name: "pc",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "tablet",
      use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 }, isMobile: true },
    },
    {
      // WebKit バイナリは未導入のため、モバイル確認も Chromium + ビューポートのみ変更で行う
      // （レイアウト確認が目的でエンジン差異の検証ではないため）
      name: "mobile",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true },
    },
    {
      name: "mobile-small",
      use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 667 }, isMobile: true },
    },
  ],
});
