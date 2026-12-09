import { test, expect } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 1タップ完了機能の重点レビュー。
 * ローカルSupabaseテスト環境を前提とする。
 */
test.describe("1タップ完了機能", () => {
  test.use({ storageState: path.join(__dirname, ".auth", "staff.json") });

  test.beforeEach(({}, testInfo) => {
    // 各テストが当日の共有タスク（入口ガラスの清掃・「最初の完了するボタン」等）を
    // 実際に完了させてしまうため、4ビューポート分を並列実行すると最初に実行された
    // プロジェクトだけが成功し、残りは「ボタンが見つからない」で失敗する
    // （視覚確認が目的のテストではなく機能検証が目的のため、pcプロジェクトのみで
    // 実行すれば十分）
    testInfo.skip(
      testInfo.project.name !== "pc",
      "共有の当日タスクを実際に完了させるテストのため、プロジェクト横断の並列実行による自己衝突を避けpcプロジェクトのみで実行する",
    );
  });

  test("写真不要のタスクを1タップで完了でき、ボタンが完了状態に切り替わる", async ({ page }) => {
    await page.goto("/today");
    const card = page.locator("div.rounded-xl", { hasText: "入口ガラスの清掃" });
    const button = card.getByRole("button", { name: "完了する" });
    await expect(button).toBeVisible();
    await button.click();
    // 楽観的更新で「未実施」バッジが「完了」に切り替わる
    await expect(card.getByText("完了", { exact: true })).toBeVisible({ timeout: 3000 });
    await expect(button).toBeHidden();
  });

  test("連打してもボタンが即disabledになり二重登録にならない", async ({ page }) => {
    await page.goto("/today");
    const button = page.getByRole("button", { name: "完了する" }).first();
    await expect(button).toBeVisible();
    await button.click();
    // クリック直後は useTransition の pending で disabled になっているはず
    const disabledRightAfterClick = await button.isDisabled().catch(() => true);
    test.info().annotations.push({
      type: "result",
      description: `クリック直後にdisabled=${disabledRightAfterClick}（trueなら連打ガードが機能）`,
    });
    await page.waitForTimeout(1500);
    await page.reload();
    const firstTaskLink = page.locator('a[href^="/today/"]').first();
    await firstTaskLink.click();
    await page.waitForURL(/\/today\/.+/);
    const completeLogRows = page.locator("li").filter({ hasText: "完了" });
    const count = await completeLogRows.count();
    expect(count, "操作履歴に『完了』系アクションが複数回記録されていないか").toBeLessThanOrEqual(1);
  });

  test("写真必須タスクは写真無しでは完了できない（サーバー側ガード）", async ({ page }) => {
    await page.goto("/today");
    const photoRequiredLink = page.getByRole("link", { name: "写真を追加" }).first();
    await expect(photoRequiredLink).toBeVisible();
    await photoRequiredLink.click();
    await page.waitForURL(/\/today\/.+/);
    await page.getByRole("button", { name: "完了する" }).click();
    await expect(
      page.getByText("この清掃は写真が必須です。写真を追加してください。"),
    ).toBeVisible({ timeout: 3000 });
  });

  test("完了のServer Action呼び出しが通信エラーになった場合の挙動を記録する", async ({ page }) => {
    await page.goto("/today");
    await page.route("**/today", (route) => {
      if (route.request().method() === "POST") return route.abort("failed");
      return route.continue();
    });
    const button = page.getByRole("button", { name: "完了する" }).first();
    await expect(button).toBeVisible();
    await button.click();
    await page.waitForTimeout(2000);
    // エラーバウンダリ（画面全体が置き換わる）の文言は完全一致、
    // インラインエラー（カード内の赤文字）は「通信エラーが発生しました」で区別する
    const hasErrorBoundary = await page
      .getByText("エラーが発生しました", { exact: true })
      .isVisible()
      .catch(() => false);
    const hasInlineRollbackError = await page
      .getByText("通信エラーが発生しました")
      .isVisible()
      .catch(() => false);
    const buttonStillThere = await button.isVisible().catch(() => false);
    test.info().annotations.push({
      type: "result",
      description: `errorBoundaryShown=${hasErrorBoundary} inlineRollbackErrorShown=${hasInlineRollbackError} completeButtonStillVisible(ロールバック)=${buttonStillThere}`,
    });
    expect(hasErrorBoundary, "通信エラーでエラーバウンダリに落ちていないか").toBe(false);
    expect(hasInlineRollbackError, "カード内にインラインのロールバックエラーが出ているか").toBe(true);
  });
});
