import { test, expect } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_STATE = path.join(__dirname, ".auth", "admin.json");
const STAFF_STATE = path.join(__dirname, ".auth", "staff.json");

/**
 * Phase 4 §1 の同時操作対策（原子的更新）に加え、Phase 5 §8/§10 で
 * complete_cleaning_task RPC（supabase/migrations/0015_task_rpc_hardening.sql）に
 * 移行した後の回帰テスト。異なる2名のスタッフ（admin / staff、Phase 5 §11 の
 * 「同時操作のテストでは異なるスタッフアカウントを使用する」指示に対応）が
 * 同一タスクをほぼ同時に完了させようとした場合、片方のみが成功し、もう片方は
 * 競合として扱われ（完了処理が成立しない）、完了ログも新規に1件しか増えない
 * ことを検証する。
 *
 * 【Phase 5 での注意】 complete_cleaning_task は「同一操作者による完了の二重送信
 * （通信切断後の再送等）」を冪等に成功扱いにする（§10）。このテストが異なる2名の
 * アカウントを使うのは、この冪等化と「別人による競合」を取り違えないため
 * （同一アカウントの2タブで検証すると、2回目はRPCが「自分が既に完了済み」と
 * 判定して冪等成功を返すため、本来検証したい「別人との競合」にならない）。
 *
 * 判定は「成功側のみ /today へ遷移する」という安定した信号（URL）と、完了ログの
 * 件数差分を使う。失敗側に表示されるインラインの競合メッセージは、失敗直後に
 * router.refresh() で最新状態（＝もう done になったtask.status）を取り直す実装の
 * ため、CompleteFormが「完了済みです」表示へ切り替わり一瞬で消えてしまい得る。
 * そのため文言の可視性ではなく上記2つの確定的な事実のみをアサートする。
 *
 * 対象タスクは他のspecファイルが個別に操作しない「レジ周辺の清掃」を使うが、
 * one-tap-complete.spec.ts の一部テストは「.first()」で画面上の最初の『完了する』
 * ボタンを使うため、実行順によっては稀にこのタスクも巻き込まれ得る
 * （既存のテスト設計に由来する既知の制約。本テストはそれでも自己修復的
 * セットアップにより独立して成立する）。
 *
 * pc プロジェクトのみで実行する（4ビューポート分の並列実行が同一タスク行を
 * 取り合うと、本来この1テストが検証したい「2者間の競合」に3人目が紛れ込み、
 * アサーションが成立しなくなるため。視覚確認が目的ではないテストなので
 * ビューポートを変える意味も無い）。
 */
test.describe("同時操作の競合対策", () => {
  test("異なる2名のスタッフが同一タスクを同時に完了しても、片方のみ成功しログは重複しない", async ({
    browser,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "pc",
      "DB行の排他制御を検証するテストのため、ビューポート横断の並列実行による自己衝突を避けpcプロジェクトのみで実行する",
    );

    const contextA = await browser.newContext({ storageState: ADMIN_STATE });
    const contextB = await browser.newContext({ storageState: STAFF_STATE });
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      await pageA.goto("/today");
      const taskLink = pageA.locator('a[href^="/today/"]', { hasText: "レジ周辺の清掃" });
      await expect(taskLink).toBeVisible();
      const taskPath = await taskLink.getAttribute("href");
      expect(taskPath).toBeTruthy();
      const taskUrl = taskPath!;

      // 他のテスト・前回の実行で done/skipped のまま残っていても再実行できるよう、
      // pending へ戻す（自己修復的セットアップ。reopenTaskAction 自体の回帰ではない）
      await pageA.goto(taskUrl);
      // loading.tsx によるローディング表示の瞬間に isVisible() で判定すると
      // 誤って「無い」と判定されるため、waitFor で数秒リトライしてから判定する
      const reopenButton = pageA.getByRole("button", { name: /完了を取り消す|再開する/ });
      const needsReopen = await reopenButton
        .waitFor({ state: "visible", timeout: 3000 })
        .then(() => true)
        .catch(() => false);
      if (needsReopen) {
        await reopenButton.click();
        await expect(pageA.getByRole("button", { name: "完了する" })).toBeVisible({ timeout: 5000 });
      }

      await pageB.goto(taskUrl);
      await pageA.reload();
      const completeA = pageA.getByRole("button", { name: "完了する" });
      const completeB = pageB.getByRole("button", { name: "完了する" });
      await expect(completeA).toBeVisible();
      await expect(completeB).toBeVisible();

      // レース開始直前の完了ログ件数（以後の増分だけを見るため、過去の履歴件数は無視する）
      const beforeCount = await pageA.locator("li").filter({ hasText: "完了" }).count();

      // 二つの独立したブラウザコンテキストから、ほぼ同時に完了を送信する
      await Promise.all([completeA.click(), completeB.click()]);
      await pageA.waitForTimeout(2000);
      await pageB.waitForTimeout(2000);

      // 成功した側だけが CompleteForm の complete() 内の router.push("/today") で遷移する。
      // 失敗した側は taskUrl に留まる（router.refresh() で内容は変わるが URL は変わらない）。
      const aUrl = new URL(pageA.url());
      const bUrl = new URL(pageB.url());
      const aWon = aUrl.pathname === "/today";
      const bWon = bUrl.pathname === "/today";

      test.info().annotations.push({
        type: "result",
        description: `A: path=${aUrl.pathname} won=${aWon} / B: path=${bUrl.pathname} won=${bWon}`,
      });

      // ちょうど片方だけが /today へ遷移（＝完了成功）するはず（両方成功・両方失敗はいずれも異常）
      expect(
        aWon !== bWon,
        "原子的な更新が機能していれば、同時完了のうち片方だけが成功して/todayへ遷移するはず",
      ).toBe(true);

      // 完了ログ（action=complete）がレースの結果として1件だけ増えている（重複登録されていない）ことを確認
      const loserPage = aWon ? pageB : pageA;
      await loserPage.goto(taskUrl);
      const afterCount = await loserPage.locator("li").filter({ hasText: "完了" }).count();
      expect(afterCount - beforeCount, "同時完了によって新規に増えた完了ログはちょうど1件のはず").toBe(1);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
