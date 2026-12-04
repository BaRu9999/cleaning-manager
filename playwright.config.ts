import { defineConfig, devices } from "@playwright/test";

/**
 * スモークテスト用の最小構成。
 * 本番Supabaseに接続する .env.local を使う構成のため、ログイン後の画面は
 * テスト用の認証情報を発行していない限り対象にしない（ログイン不要の
 * 画面のみを確認する）。認証後の画面は実装時のコードレビューで確認済み。
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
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
      // WebKit バイナリは未導入のため、モバイル確認も Chromium + 390x844 の
      // ビューポートで行う（レイアウト確認が目的でエンジン差異の検証ではない）
      name: "mobile",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true },
    },
  ],
});
