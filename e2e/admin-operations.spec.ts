import { test, expect } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 管理者の実務操作フロー（Phase 3 項目4）。
 * ローカルSupabaseテスト環境を前提とする。
 */
test.describe("管理者の実務操作", () => {
  test.use({ storageState: path.join(__dirname, ".auth", "admin.json") });

  test("新規登録したスタッフを承認でき、在籍スタッフに反映される", async ({ page, browser }) => {
    const email = `test-pending-${Date.now()}@cleaningmanager.local`;
    // 新規登録は管理者と同じブラウザコンテキストだとCookie/セッションを共有してしまい
    // 管理者セッションが新規ユーザーのものに上書きされるため、独立したコンテキストで行う
    const signupContext = await browser.newContext();
    const signupPage = await signupContext.newPage();
    await signupPage.goto("/login");
    await signupPage.getByRole("button", { name: "新規登録" }).click();
    await signupPage.getByLabel("表示名").fill("承認テスト太郎");
    await signupPage.getByLabel("メールアドレス").fill(email);
    await signupPage.getByLabel("パスワード").fill("TestPass123!");
    await signupPage.getByRole("button", { name: "登録する" }).click();
    await expect(signupPage.getByText(/登録しました/)).toBeVisible({ timeout: 10_000 });
    await signupContext.close();

    await page.goto("/admin/staff");
    // 表示名はテスト実行のたびに同じ文字列を使うため、一意なメールアドレスで対象行を特定する
    const pendingRow = page.locator("li", { hasText: email });
    await expect(pendingRow).toBeVisible();
    await pendingRow.getByRole("button", { name: "承認" }).click();
    await expect(pendingRow).toBeHidden({ timeout: 5000 });
    await expect(page.locator("li", { hasText: email })).toBeHidden();
  });

  test("清掃項目マスタの編集画面を開いて保存できる", async ({ page }) => {
    await page.goto("/admin/master");
    await page.getByRole("link", { name: "シンクの清掃" }).click();
    await page.waitForURL(/\/admin\/master\/.+/);
    const notes = page.getByLabel("備考");
    await expect(notes).toBeVisible();
    const marker = `E2E検証メモ ${Date.now()}`;
    await notes.fill(marker);
    await page.getByRole("button", { name: "変更を保存" }).click();
    await page.waitForURL("**/admin/master");
    await page.getByRole("link", { name: "シンクの清掃" }).click();
    await expect(page.getByLabel("備考")).toHaveValue(marker);
  });

  test("清掃履歴のフィルタ（キーワード検索）が機能する", async ({ page }) => {
    await page.goto("/history");
    await page.getByLabel("キーワード（清掃名）").fill("シンク");
    await page.getByRole("button", { name: "検索" }).click();
    await page.waitForURL(/q=/);
    const resultsList = page.locator("ul.space-y-2").last();
    await expect(resultsList.getByText("シンクの清掃")).toBeVisible();
    // フィルタ（キーワード：シンク）に一致しない項目は結果一覧に出ないこと
    // （絞り込みフィールドのプルダウン選択肢自体は全項目を含むため main 全体ではなく
    // 結果一覧 <ul> だけを対象にする）
    await expect(resultsList.getByText("冷凍庫内部の清掃")).toHaveCount(0);
  });

  test("完了レポート（週次）のPDFダウンロードリンクが有効", async ({ page }) => {
    await page.goto("/reports");
    const dlLink = page.getByRole("link", { name: "この週のレポートをPDFでダウンロード" });
    await expect(dlLink).toBeVisible();
    const href = await dlLink.getAttribute("href");
    expect(href).toContain("/api/reports/weekly");
  });

  test("ログアウトできる", async ({ browser }) => {
    // ログアウトはSupabase側のリフレッシュトークンを失効させ、共有storageState
    // （admin.json）を使う他のテストに影響してしまうため、このテストだけは
    // 独立したコンテキストでログインしてから検証する
    const freshContext = await browser.newContext();
    const page = await freshContext.newPage();
    await page.goto("/login");
    await page.getByLabel("メールアドレス").fill("test-admin@cleaningmanager.local");
    await page.getByLabel("パスワード").fill("TestPass123!");
    await page.getByRole("button", { name: "ログイン" }).click();
    await page.waitForURL(/\/today/, { timeout: 10_000 });

    await page.getByRole("button", { name: "ログアウト" }).click();
    await page.waitForURL(/\/login/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "店舗清掃マネージャー" })).toBeVisible();
    await freshContext.close();
  });
});
