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

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:3000";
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
