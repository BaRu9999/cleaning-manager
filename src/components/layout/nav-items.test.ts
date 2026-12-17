import { describe, expect, it } from "vitest";
import {
  NAV_ITEMS,
  bottomTabsForRole,
  contentWidthFor,
  groupedNavItemsForRole,
  navItemsForRole,
} from "./nav-items";

const hrefs = (items: { href: string }[]) => items.map((i) => i.href);

describe("nav-items", () => {
  it("全15項目にアイコンが設定されている（アイコン未設定の項目が生まれる回帰を防ぐ）", () => {
    expect(NAV_ITEMS).toHaveLength(15);
    for (const item of NAV_ITEMS) {
      expect(item.icon).toBeDefined();
    }
  });

  it("admin は全15項目を見られる", () => {
    expect(navItemsForRole("admin")).toHaveLength(15);
  });

  it("一般スタッフは今日の清掃と履歴のみ", () => {
    expect(hrefs(navItemsForRole("staff", "staff"))).toEqual(["/today", "/history"]);
  });

  it("清掃リーダーは今日・履歴に加えてマスタ・レポートも見られる", () => {
    expect(hrefs(navItemsForRole("staff", "cleaning_leader"))).toEqual([
      "/today",
      "/history",
      "/admin/master",
      "/reports",
    ]);
  });

  it("admin の下部タブは今日/管理/項目/暦/履歴の5件（tab番号順）", () => {
    expect(hrefs(bottomTabsForRole("admin"))).toEqual([
      "/today",
      "/admin",
      "/admin/master",
      "/admin/calendar",
      "/history",
    ]);
  });

  it("清掃リーダーの下部タブは今日/項目/履歴の3件", () => {
    expect(hrefs(bottomTabsForRole("staff", "cleaning_leader"))).toEqual([
      "/today",
      "/admin/master",
      "/history",
    ]);
  });

  it("一般スタッフの下部タブは今日/履歴の2件", () => {
    expect(hrefs(bottomTabsForRole("staff", "staff"))).toEqual(["/today", "/history"]);
  });

  it("グループ化は NAV_GROUPS の順で、空グループは含まない", () => {
    const grouped = groupedNavItemsForRole("admin");
    expect(grouped.map((g) => g.group)).toEqual(["primary", "operations", "management", "reports"]);
    const total = grouped.reduce((sum, g) => sum + g.items.length, 0);
    expect(total).toBe(15);
  });

  it("本文幅: 一般スタッフはどの画面でも現場幅", () => {
    expect(contentWidthFor("/today", "staff", "staff")).toBe("field");
    expect(contentWidthFor("/history", "staff", "staff")).toBe("field");
    expect(contentWidthFor("/admin/master", "staff", "staff")).toBe("field");
  });

  it("本文幅: 管理者・清掃リーダーは現場画面のみ現場幅、管理画面は管理幅", () => {
    expect(contentWidthFor("/today", "admin")).toBe("field");
    expect(contentWidthFor("/today/abc", "admin")).toBe("field");
    expect(contentWidthFor("/profile", "admin")).toBe("field");
    expect(contentWidthFor("/admin", "admin")).toBe("admin");
    expect(contentWidthFor("/admin/analysis/time", "admin")).toBe("admin");
    expect(contentWidthFor("/reports", "admin")).toBe("admin");
    expect(contentWidthFor("/admin/master", "staff", "cleaning_leader")).toBe("admin");
    expect(contentWidthFor("/today", "staff", "cleaning_leader")).toBe("field");
    // 前方一致の誤判定（/todayX のような別パス）をしない
    expect(contentWidthFor("/todayx", "admin")).toBe("admin");
  });

  it("一般スタッフのグループ化は primary のみ", () => {
    const grouped = groupedNavItemsForRole("staff", "staff");
    expect(grouped.map((g) => g.group)).toEqual(["primary"]);
  });
});
