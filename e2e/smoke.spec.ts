import { test, expect } from "@playwright/test";

/**
 * ログイン不要の範囲のみを対象にしたスモークテスト。
 * 本番Supabaseに接続する .env.local 環境のため、認証が必要な画面（/today,
 * /admin 配下等）はテスト用アカウントを発行していない現状では対象外とし、
 * 実装時のコードレビューで確認済み（詳細は完了報告を参照）。
 */
test("ログイン画面が表示される（リデザイン後のAppShell適用対象外ページの健全性チェック）", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Clean Ops" })).toBeVisible();
  await expect(page.getByText("清掃管理システム｜店舗の定期清掃を『いつ・どこを・誰が』で管理")).toBeVisible();

  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-login.png`, fullPage: true });

  expect(errors, `コンソールエラー: ${errors.join(" / ")}`).toEqual([]);
});
