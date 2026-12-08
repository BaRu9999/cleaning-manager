import { defineConfig, devices } from "@playwright/test";

/**
 * e2e/smoke.spec.ts（ログイン画面のみ）はどの環境でも動く。
 * e2e/authenticated.spec.ts はローカルSupabaseテスト環境
 * （本番の .env.local とは別インスタンス・別ポート）に発行済みのテスト
 * アカウントでのログインを前提とする（globalSetup で storageState を作成）。
 * ローカルSupabaseが起動していない場合、globalSetup 内のログインが失敗し
 * 該当テストはエラーになる（本番環境に対しては一切実行されない）。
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
    command: "npm run dev",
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
