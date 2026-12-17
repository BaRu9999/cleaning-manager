import { describe, expect, it } from "vitest";
import {
  buildHistoryHref,
  clearHistoryFiltersHref,
  groupAreasByCategory,
  historyFilterChips,
  parseHistoryQuery,
  pickThumbnailTaskIds,
} from "./history-view";

const defaults = { from: "2026-11-17", to: "2026-12-17" };

const options = {
  users: [{ id: "u1", name: "スタッフA" }],
  categories: [
    { id: "c1", name: "厨房" },
    { id: "c2", name: "客席" },
  ],
  areas: [
    { id: "a1", name: "シンク", categoryId: "c1" },
    { id: "a2", name: "テーブル", categoryId: "c2" },
    { id: "a3", name: "倉庫", categoryId: "c9" },
  ],
  masters: [{ id: "m1", name: "床清掃" }],
};

describe("parseHistoryQuery", () => {
  it("期間未指定なら既定値を使う", () => {
    const q = parseHistoryQuery({}, defaults);
    expect(q.from).toBe("2026-11-17");
    expect(q.to).toBe("2026-12-17");
    expect(q.status).toBe("");
  });

  it("配列値は先頭を使う", () => {
    const q = parseHistoryQuery({ status: ["done", "skipped"], q: "冷蔵庫" }, defaults);
    expect(q.status).toBe("done");
    expect(q.q).toBe("冷蔵庫");
  });
});

describe("buildHistoryHref", () => {
  it("空の値は省き、omit を除外する", () => {
    const q = parseHistoryQuery({ status: "done", masterId: "m1" }, defaults);
    expect(buildHistoryHref(q)).toBe(
      "/history?from=2026-11-17&to=2026-12-17&status=done&masterId=m1",
    );
    expect(buildHistoryHref(q, ["status"])).toBe(
      "/history?from=2026-11-17&to=2026-12-17&masterId=m1",
    );
  });

  it("全条件を外すと /history", () => {
    const q = parseHistoryQuery({}, defaults);
    expect(buildHistoryHref(q, ["from", "to"])).toBe("/history");
  });

  it("一括解除は期間だけ残す", () => {
    const q = parseHistoryQuery(
      { status: "done", completedById: "u1", areaId: "a1", q: "x" },
      defaults,
    );
    expect(clearHistoryFiltersHref(q)).toBe("/history?from=2026-11-17&to=2026-12-17");
  });
});

describe("historyFilterChips", () => {
  it("期間以外の指定中条件をラベル化する", () => {
    const q = parseHistoryQuery(
      { status: "not_done", completedById: "u1", categoryId: "c1", areaId: "a1", masterId: "m1", q: "床" },
      defaults,
    );
    const chips = historyFilterChips(q, options);
    expect(chips.map((c) => c.key)).toEqual([
      "status",
      "completedById",
      "categoryId",
      "areaId",
      "masterId",
      "q",
    ]);
    expect(chips[0]!.label).toContain("未実施");
    expect(chips[1]!.label).toBe("実施: スタッフA");
    expect(chips[3]!.label).toBe("場所: シンク");
  });

  it("未知のIDは（不明）と表示する", () => {
    const q = parseHistoryQuery({ masterId: "zzz" }, defaults);
    expect(historyFilterChips(q, options)[0]!.label).toBe("項目: （不明）");
  });

  it("条件がなければ空", () => {
    expect(historyFilterChips(parseHistoryQuery({}, defaults), options)).toEqual([]);
  });
});

describe("pickThumbnailTaskIds", () => {
  it("写真ありのタスクを上から上限件数まで選ぶ", () => {
    const tasks = [
      { id: "t1", photoCount: 0 },
      { id: "t2", photoCount: 2 },
      { id: "t3", photoCount: 1 },
      { id: "t4", photoCount: 3 },
    ];
    expect(pickThumbnailTaskIds(tasks, 2)).toEqual(["t2", "t3"]);
    expect(pickThumbnailTaskIds(tasks, 10)).toEqual(["t2", "t3", "t4"]);
    expect(pickThumbnailTaskIds(tasks, 0)).toEqual([]);
  });
});

describe("groupAreasByCategory", () => {
  it("カテゴリー順にまとめ、所属不明は「その他」に入れる", () => {
    const groups = groupAreasByCategory(options.categories, options.areas);
    expect(groups.map((g) => g.categoryName)).toEqual(["厨房", "客席", "その他"]);
    expect(groups[2]!.areas).toEqual([{ id: "a3", name: "倉庫" }]);
  });
});
