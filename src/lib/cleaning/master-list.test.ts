import { describe, expect, it } from "vitest";
import type { CleaningMaster, CleaningSchedule } from "@/lib/types/domain";
import {
  DEFAULT_MASTER_QUERY,
  UNSET,
  activeFilterCount,
  buildMasterListHref,
  filterMasters,
  masterFilterOptions,
  parseMasterListQuery,
  sortMasters,
} from "./master-list";

function schedule(frequency: CleaningSchedule["frequency"]): CleaningSchedule {
  return {
    id: `s-${frequency}`,
    masterId: "m",
    frequency,
    weekdays: [],
    daysOfMonth: [],
    intervalDays: null,
    anchorDate: null,
    timeSlot: "closing",
    fixedTime: null,
    dueTime: null,
    active: true,
  };
}

function master(p: Partial<CleaningMaster> & { id: string; name: string }): CleaningMaster {
  return {
    areaId: null,
    areaName: null,
    categoryId: null,
    categoryName: null,
    description: null,
    method: null,
    supplies: null,
    estimatedMinutes: null,
    position: null,
    defaultAssigneeId: null,
    defaultAssigneeName: null,
    photoRequirement: "none",
    priority: "normal",
    notes: null,
    active: true,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    schedules: [],
    ...p,
  };
}

const masters: CleaningMaster[] = [
  master({
    id: "1",
    name: "シンクの清掃",
    categoryId: "c-k",
    categoryName: "キッチン",
    areaId: "a-sink",
    areaName: "シンク",
    photoRequirement: "required",
    priority: "high",
    estimatedMinutes: 10,
    schedules: [schedule("daily")],
    updatedAt: "2026-03-01T00:00:00Z",
  }),
  master({
    id: "2",
    name: "冷凍庫内部の清掃",
    categoryId: "c-k",
    categoryName: "キッチン",
    areaId: "a-frz",
    areaName: "冷凍庫",
    photoRequirement: "optional",
    estimatedMinutes: 30,
    schedules: [schedule("monthly")],
    updatedAt: "2026-02-01T00:00:00Z",
  }),
  master({
    id: "3",
    name: "客席テーブル拭き",
    categoryId: "c-h",
    categoryName: "ホール",
    active: false,
    priority: "low",
    schedules: [schedule("daily"), schedule("weekly")],
  }),
  master({ id: "4", name: "あいうえお清掃" }),
];

describe("parseMasterListQuery", () => {
  it("未指定なら既定値", () => {
    expect(parseMasterListQuery({})).toEqual(DEFAULT_MASTER_QUERY);
  });

  it("未知の値は無視する", () => {
    const q = parseMasterListQuery({ status: "x", frequency: "yearly", photo: "maybe", sort: "zzz" });
    expect(q.status).toBe("all");
    expect(q.frequency).toBe("");
    expect(q.photo).toBe("");
    expect(q.sort).toBe("name");
  });

  it("配列の場合は先頭を使い、前後の空白を除く", () => {
    expect(parseMasterListQuery({ q: ["  シンク ", "x"] }).q).toBe("シンク");
  });
});

describe("filterMasters", () => {
  const q = (p: Partial<typeof DEFAULT_MASTER_QUERY>) => ({ ...DEFAULT_MASTER_QUERY, ...p });

  it("キーワードは名前・カテゴリー・エリアに部分一致", () => {
    expect(filterMasters(masters, q({ q: "シンク" })).map((m) => m.id)).toEqual(["1"]);
    expect(filterMasters(masters, q({ q: "キッチン" })).map((m) => m.id)).toEqual(["1", "2"]);
  });

  it("カテゴリー・エリア（未設定含む）で絞り込む", () => {
    expect(filterMasters(masters, q({ category: "c-h" })).map((m) => m.id)).toEqual(["3"]);
    expect(filterMasters(masters, q({ category: UNSET })).map((m) => m.id)).toEqual(["4"]);
    expect(filterMasters(masters, q({ area: "a-frz" })).map((m) => m.id)).toEqual(["2"]);
    expect(filterMasters(masters, q({ area: UNSET })).map((m) => m.id)).toEqual(["3", "4"]);
  });

  it("有効/無効・頻度・写真要否・優先度で絞り込む", () => {
    expect(filterMasters(masters, q({ status: "inactive" })).map((m) => m.id)).toEqual(["3"]);
    expect(filterMasters(masters, q({ status: "active" })).map((m) => m.id)).toEqual(["1", "2", "4"]);
    expect(filterMasters(masters, q({ frequency: "weekly" })).map((m) => m.id)).toEqual(["3"]);
    expect(filterMasters(masters, q({ frequency: "daily" })).map((m) => m.id)).toEqual(["1", "3"]);
    expect(filterMasters(masters, q({ photo: "required" })).map((m) => m.id)).toEqual(["1"]);
    expect(filterMasters(masters, q({ priority: "low" })).map((m) => m.id)).toEqual(["3"]);
  });

  it("条件はAND", () => {
    expect(filterMasters(masters, q({ q: "清掃", photo: "optional" })).map((m) => m.id)).toEqual(["2"]);
  });
});

describe("sortMasters", () => {
  it("優先度の高い順", () => {
    expect(sortMasters(masters, "priority").map((m) => m.id)[0]).toBe("1");
    expect(sortMasters(masters, "priority").map((m) => m.id).at(-1)).toBe("3");
  });

  it("目安時間の長い順（未設定は末尾）", () => {
    expect(sortMasters(masters, "minutes").map((m) => m.id).slice(0, 2)).toEqual(["2", "1"]);
  });

  it("更新が新しい順", () => {
    expect(sortMasters(masters, "updated")[0]!.id).toBe("1");
  });

  it("カテゴリー順では未分類が末尾", () => {
    expect(sortMasters(masters, "area").at(-1)!.id).toBe("4");
  });

  it("元の配列を変更しない", () => {
    const before = masters.map((m) => m.id);
    sortMasters(masters, "minutes");
    expect(masters.map((m) => m.id)).toEqual(before);
  });
});

describe("activeFilterCount / buildMasterListHref", () => {
  it("既定値以外の条件だけ数える（並び替えは含めない）", () => {
    expect(activeFilterCount(DEFAULT_MASTER_QUERY)).toBe(0);
    expect(
      activeFilterCount({ ...DEFAULT_MASTER_QUERY, q: "a", status: "active", sort: "minutes" }),
    ).toBe(2);
  });

  it("既定値を省いたURLを作り、omit した条件を外せる", () => {
    const q = { ...DEFAULT_MASTER_QUERY, q: "シンク", photo: "required" as const, sort: "minutes" as const };
    expect(buildMasterListHref("/admin/master", DEFAULT_MASTER_QUERY)).toBe("/admin/master");
    const href = buildMasterListHref("/admin/master", q, ["photo"]);
    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("q")).toBe("シンク");
    expect(params.get("sort")).toBe("minutes");
    expect(params.has("photo")).toBe(false);
  });
});

describe("masterFilterOptions", () => {
  it("取得済みデータからカテゴリー・エリアの選択肢を作り、未設定を末尾に足す", () => {
    const o = masterFilterOptions(masters);
    expect(o.categories.map((c) => c.value)).toEqual(["c-k", "c-h", UNSET]);
    expect(o.areas.at(-1)).toEqual({ value: UNSET, label: "エリア未設定" });
    expect(o.areas.find((a) => a.value === "a-sink")?.label).toBe("キッチン / シンク");
  });
});
