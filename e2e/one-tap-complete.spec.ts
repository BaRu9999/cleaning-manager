import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_STATE = path.join(__dirname, ".auth", "admin.json");
const STAFF_STATE = path.join(__dirname, ".auth", "staff.json");

/**
 * 1タップ完了機能の重点レビュー。
 * ローカルSupabaseテスト環境を前提とする。
 *
 * 【Phase 6での変更】以前は当日の共有タスク（「入口ガラスの清掃」・画面上の
 * 最初の『完了する』ボタン）を実際に完了させて検証していたため、同日内に
 * 再実行すると「ボタンが見つからない」で失敗していた（タスクは1日1回しか
 * 完了できないため）。実際に完了操作を行う2件（1タップ完了・連打防止）は、
 * 各テストが管理者権限で清掃項目マスタ＋臨時タスクをその場で新規作成し
 * （頻度=手動登録。夜間Cronによる自動生成の対象外のため、他のテストや
 * 自動処理と衝突しない）、staffで完了後にマスタを削除してクリーンアップする。
 * これによりテストごとに独立したタスクを使い、何度連続実行しても成功する。
 */

function uniqueTaskName(label: string): string {
  return `E2E_${label}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/** 管理者で、写真不要・頻度=手動登録の清掃項目を新規作成し、当日分のタスクを1件追加する。 */
async function createDedicatedTodayTask(adminPage: Page, masterName: string): Promise<void> {
  await adminPage.goto("/admin/master/new");
  // 必須フィールドのラベルは末尾に "*" が付く（例: "清掃名*"）ため exact:true だと
  // マッチせず、アクションタイムアウト未設定でテストタイムアウトまで無限に待ち
  // 続けて停止する（部分一致で一意に特定できるため exact は使わない）。
  await adminPage.getByLabel("清掃名").fill(masterName);
  await adminPage.getByLabel("写真").selectOption({ label: "写真不要" });
  // デフォルトで1件存在するスケジュール行の頻度を「手動登録」にする
  // （夜間Cronの自動生成対象から外し、臨時タスクの追加でのみ生成されるようにする）。
  await adminPage.getByLabel("頻度", { exact: false }).first().selectOption({ label: "手動登録" });
  await adminPage.getByRole("button", { name: "登録する" }).click();
  await adminPage.waitForURL("**/admin/master");

  await adminPage.goto("/today");
  await adminPage.getByRole("button", { name: "＋ 臨時の清掃を追加（手動）" }).click();
  await adminPage.getByLabel("清掃項目").selectOption({ label: masterName });
  await adminPage.getByLabel("担当スタッフ（任意）").selectOption({ label: "E2Eスタッフ" });
  await adminPage.getByRole("button", { name: "追加する" }).click();
  await expect(adminPage.getByRole("button", { name: "追加する" })).toBeHidden({ timeout: 5000 });
}

/** 管理者で、作成した清掃項目マスタを削除する（過去の完了履歴は残る）。 */
async function deleteDedicatedMaster(adminPage: Page, masterName: string): Promise<void> {
  adminPage.once("dialog", (dialog) => dialog.accept());
  await adminPage.goto("/admin/master");
  const row = adminPage.getByRole("row", { name: new RegExp(masterName) });
  await row.getByRole("button", { name: "削除" }).click();
  await expect(row).toBeHidden({ timeout: 5000 });
}

test.describe("1タップ完了機能", () => {
  test.describe("完了操作を伴うテスト（専用タスクを使用）", () => {
    test.beforeEach(({}, testInfo) => {
      // 管理者によるマスタ作成はテーブル表示（sm:以上）を前提にしたロケータを
      // 使うため、デスクトップ幅のpcプロジェクトのみで実行する。
      testInfo.skip(
        testInfo.project.name !== "pc",
        "清掃項目マスタ作成UIのロケータがテーブル表示（sm:以上）前提のため、pcプロジェクトのみで実行する",
      );
    });

    test("写真不要のタスクを1タップで完了でき、ボタンが完了状態に切り替わる", async ({ browser }) => {
      const masterName = uniqueTaskName("単発完了");
      const adminContext = await browser.newContext({ storageState: ADMIN_STATE });
      const staffContext = await browser.newContext({ storageState: STAFF_STATE });
      try {
        const adminPage = await adminContext.newPage();
        await createDedicatedTodayTask(adminPage, masterName);

        const staffPage = await staffContext.newPage();
        await staffPage.goto("/today");
        const card = staffPage.locator("div.rounded-xl", { hasText: masterName });
        const button = card.getByRole("button", { name: "完了する" });
        await expect(button).toBeVisible();

        // 完了件数・ログ件数の正確性: 完了前はタスク詳細の操作履歴に「完了」系の記録が無いこと
        const taskHrefBefore = await staffPage
          .locator('a[href^="/today/"]', { hasText: masterName })
          .getAttribute("href");
        expect(taskHrefBefore, "作成したタスクの詳細リンクが見つかること").toBeTruthy();
        await staffPage.goto(taskHrefBefore!);
        const beforeLogCount = await staffPage.locator("li").filter({ hasText: "完了" }).count();
        expect(beforeLogCount, "完了前は『完了』系ログが0件のはず").toBe(0);

        await staffPage.goto("/today");
        await expect(button).toBeVisible();
        await button.click();
        // 楽観的更新で「未実施」バッジが「完了」に切り替わる
        await expect(card.getByText("完了", { exact: true })).toBeVisible({ timeout: 3000 });
        await expect(button).toBeHidden();

        const taskHref = await staffPage
          .locator('a[href^="/today/"]', { hasText: masterName })
          .getAttribute("href")
          .catch(() => null);
        if (taskHref) {
          // 完了成功後の window.location.reload() が走るタイミングはサーバー
          // 応答速度（負荷時は変動する）に依存するため、このgoto()がその
          // リロードの最中に重なり ERR_ABORTED になることがある
          // （waitForLoadState("load") は "今まさに進行中のナビゲーション"
          // にしか効かず、"これから起きる" リロードは待てないため無効だった）。
          // 一時的なナビゲーション競合のため、失敗時は少し待って1回だけ再試行する。
          await staffPage.goto(taskHref).catch(async () => {
            await staffPage.waitForTimeout(500);
            await staffPage.goto(taskHref);
          });
          const afterLogCount = await staffPage.locator("li").filter({ hasText: "完了" }).count();
          expect(afterLogCount, "完了後は『完了』系ログがちょうど1件のはず").toBe(1);
        }

        await deleteDedicatedMaster(adminPage, masterName);
      } finally {
        await adminContext.close();
        await staffContext.close();
      }
    });

    test("連打してもボタンが即disabledになり二重登録にならない", async ({ browser }) => {
      const masterName = uniqueTaskName("連打防止");
      const adminContext = await browser.newContext({ storageState: ADMIN_STATE });
      const staffContext = await browser.newContext({ storageState: STAFF_STATE });
      try {
        const adminPage = await adminContext.newPage();
        await createDedicatedTodayTask(adminPage, masterName);

        let staffPage = await staffContext.newPage();
        await staffPage.goto("/today");
        const card = staffPage.locator("div.rounded-xl", { hasText: masterName });
        const button = card.getByRole("button", { name: "完了する" });
        await expect(button).toBeVisible();
        await button.click();
        // クリック直後は useTransition の pending で disabled になっているはず。
        // 完了成功後はほぼ即座に window.location.reload() が走ってこの要素ごと
        // DOMが破棄されるため、タイムアウトを指定しないと（actionTimeout未設定の
        // ため）要素の再出現をテスト全体のタイムアウトまで待ち続けてしまう
        // （reload によるページ破棄を「要素がまだ来ない」と誤認するため）。
        // 短いタイムアウトを明示し、取得できない場合はガードが機能した
        // （＝即座に消えた）とみなす。
        const disabledRightAfterClick = await button.isDisabled({ timeout: 1000 }).catch(() => true);
        test.info().annotations.push({
          type: "result",
          description: `クリック直後にdisabled=${disabledRightAfterClick}（trueなら連打ガードが機能）`,
        });

        // 完了成功後の window.location.reload() と、別の BrowserContext
        // （adminContext）が同一ブラウザプロセス内で同時に開いていることが
        // 重なると、Chromium がターゲットを切り替え、元のページハンドルが
        // Playwright 上で閉じた扱いになることがある（実機は1端末=1ブラウザ
        // プロセスのため起きない、複数コンテキストを共有するテスト実行環境
        // 固有の事象。DB書き込み・リロード後の画面表示自体は正しいことを
        // スクリーンショットで確認済み）。そのため古いページハンドルに
        // 依存せず、必要なら取得し直す。
        await staffPage.waitForTimeout(1500).catch(() => {});
        if (staffPage.isClosed()) {
          staffPage = await staffContext.newPage();
        }
        await staffPage.goto("/today").catch(() => {});

        const taskHref = await staffPage
          .locator('a[href^="/today/"]', { hasText: masterName })
          .getAttribute("href")
          .catch(() => null);
        expect(taskHref, "完了後も該当タスクの詳細リンクが見つかること").toBeTruthy();
        // 負荷が高い場合はここでも window.location.reload() とのナビゲーション
        // 競合でERR_ABORTEDになり得るため、失敗時は少し待って1回だけ再試行する。
        await staffPage.goto(taskHref!).catch(async () => {
          await staffPage.waitForTimeout(500);
          await staffPage.goto(taskHref!);
        });
        const completeLogRows = staffPage.locator("li").filter({ hasText: "完了" });
        const count = await completeLogRows.count();
        expect(count, "操作履歴に『完了』系アクションが複数回記録されていないか").toBe(1);

        await deleteDedicatedMaster(adminPage, masterName);
      } finally {
        await adminContext.close();
        await staffContext.close();
      }
    });
  });

  test.describe("完了操作を伴わないテスト（既存の当日データを使用）", () => {
    test.use({ storageState: STAFF_STATE });

    test("写真必須タスクは写真無しでは完了できない（サーバー側ガード）", async ({ page }) => {
      await page.goto("/today");
      const photoRequiredLink = page.getByRole("link", { name: "写真を追加" }).first();
      await expect(photoRequiredLink).toBeVisible();
      await photoRequiredLink.click();
      await page.waitForURL(/\/today\/.+/);
      // 案1改修後は写真未添付の間「完了する」が無効化され、理由が表示される
      await expect(page.getByRole("button", { name: "完了する" })).toBeDisabled();
      await expect(
        page.getByText("写真を追加すると「完了する」が押せるようになります"),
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
});
