import { test, expect } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 認証後の主要画面を全ビューポートでスクリーンショット取得する視覚レビュー用テスト。
 * ローカルSupabaseテスト環境（test-admin@cleaningmanager.local /
 * test-staff@cleaningmanager.local）を前提とする。globalSetup が
 * storageState を e2e/.auth/ に作成済み。
 */
const AUTH_DIR = path.join(__dirname, ".auth");

const ADMIN_SCREENS: { path: string; label: string }[] = [
  { path: "/admin", label: "admin-dashboard" },
  { path: "/today", label: "today" },
  { path: "/admin/calendar", label: "admin-calendar" },
  { path: "/admin/master", label: "admin-master" },
  { path: "/admin/areas", label: "admin-areas" },
  { path: "/admin/assignments", label: "admin-assignments" },
  { path: "/admin/shift-import", label: "admin-shift-import" },
  { path: "/admin/equipment-issues", label: "admin-equipment-issues" },
  { path: "/history", label: "history" },
  { path: "/admin/analysis", label: "admin-analysis" },
  { path: "/admin/analysis/time", label: "admin-analysis-time" },
  { path: "/admin/staff", label: "admin-staff" },
  { path: "/admin/settings", label: "admin-settings" },
  { path: "/admin/notifications", label: "admin-notifications" },
  { path: "/reports", label: "reports" },
  { path: "/profile", label: "profile" },
];

test.describe("管理者画面（全ビューポート・視覚レビュー用）", () => {
  test.use({ storageState: path.join(AUTH_DIR, "admin.json") });

  for (const { path: p, label } of ADMIN_SCREENS) {
    test(`admin: ${label} (${p})`, async ({ page }, testInfo) => {
      const errors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
      const res = await page.goto(p);
      expect(res?.status(), `${p} のHTTPステータス`).toBeLessThan(400);
      await page.waitForLoadState("networkidle");
      await page.screenshot({
        path: `e2e/screenshots/${testInfo.project.name}/${label}.png`,
        fullPage: true,
      });
      // ページ読み込み時点のコンソールエラーのみ対象（個別の軽微な警告は別途目視確認）
      expect(errors, `${p} のコンソールエラー: ${errors.join(" / ")}`).toEqual([]);
    });
  }

  test("admin: タスク詳細 (/today/[taskId])", async ({ page }, testInfo) => {
    await page.goto("/today");
    const firstTaskLink = page.locator('a[href^="/today/"]').first();
    await expect(firstTaskLink).toBeVisible({ timeout: 10_000 });
    await firstTaskLink.click();
    await page.waitForURL(/\/today\/.+/);
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}/today-task-detail.png`,
      fullPage: true,
    });
  });
});

test.describe("一般スタッフ画面（全ビューポート・視覚レビュー用）", () => {
  test.use({ storageState: path.join(AUTH_DIR, "staff.json") });

  test("staff: 今日の清掃", async ({ page }, testInfo) => {
    await page.goto("/today");
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}/staff-today.png`,
      fullPage: true,
    });
  });

  test("staff: 清掃履歴", async ({ page }, testInfo) => {
    await page.goto("/history");
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}/staff-history.png`,
      fullPage: true,
    });
  });

  test("staff: プロフィール", async ({ page }, testInfo) => {
    await page.goto("/profile");
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}/staff-profile.png`,
      fullPage: true,
    });
  });

  test("staff: タスク詳細", async ({ page }, testInfo) => {
    await page.goto("/today");
    const firstTaskLink = page.locator('a[href^="/today/"]').first();
    await expect(firstTaskLink).toBeVisible({ timeout: 10_000 });
    await firstTaskLink.click();
    await page.waitForURL(/\/today\/.+/);
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}/staff-today-task-detail.png`,
      fullPage: true,
    });
  });

  test("staff: 管理者専用画面にはアクセスできない（権限境界の確認）", async ({ page }) => {
    await page.goto("/admin");
    // requireAdmin() は管理者以外を /today へリダイレクトする想定
    await page.waitForURL(/\/today/, { timeout: 10_000 });
    expect(page.url()).not.toContain("/admin");
  });
});
