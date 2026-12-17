import { describe, expect, it } from "vitest";
import type { TaskStatus } from "@/config/constants";
import { overallCompletion, type StatTask } from "./stats";
import {
  calendarHref,
  countDayStatuses,
  dayState,
  describeCounts,
  isValidDate,
  parseCalendarParams,
  rangeFor,
  shiftAnchor,
  weekDates,
} from "./calendar-view";

const TODAY = "2026-12-17"; // 木曜

describe("parseCalendarParams", () => {
  it("未指定なら月表示・今日", () => {
    expect(parseCalendarParams({}, TODAY)).toEqual({ mode: "month", date: TODAY, month: "2026-12" });
  });

  it("view と date を受け取る", () => {
    expect(parseCalendarParams({ view: "week", date: "2026-11-03" }, TODAY)).toEqual({
      mode: "week",
      date: "2026-11-03",
      month: "2026-11",
    });
  });

  it("旧URL（month のみ）は、今月なら今日・他の月なら1日を選択日にする", () => {
    expect(parseCalendarParams({ month: "2026-12" }, TODAY).date).toBe(TODAY);
    expect(parseCalendarParams({ month: "2026-10" }, TODAY).date).toBe("2026-10-01");
  });

  it("不正な値は無視する", () => {
    expect(parseCalendarParams({ view: "year", date: "2026-02-31" }, TODAY)).toEqual({
      mode: "month",
      date: TODAY,
      month: "2026-12",
    });
    expect(parseCalendarParams({ month: "2026-13" }, TODAY).date).toBe(TODAY);
  });
});

describe("isValidDate", () => {
  it("実在する日付のみ true", () => {
    expect(isValidDate("2026-02-28")).toBe(true);
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2026-1-1")).toBe(false);
    expect(isValidDate(undefined)).toBe(false);
  });
});

describe("weekDates / rangeFor / shiftAnchor", () => {
  it("日曜始まりの7日間", () => {
    const w = weekDates(TODAY);
    expect(w).toHaveLength(7);
    expect(w[0]).toBe("2026-12-13");
    expect(w[6]).toBe("2026-12-19");
  });

  it("月・週・日の取得期間", () => {
    expect(rangeFor("month", TODAY)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(rangeFor("week", TODAY)).toEqual({ from: "2026-12-13", to: "2026-12-19" });
    expect(rangeFor("day", TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(rangeFor("month", "2028-02-10").to).toBe("2028-02-29");
  });

  it("前後移動（月は1日、年またぎ対応）", () => {
    expect(shiftAnchor("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftAnchor("week", TODAY, -1)).toBe("2026-12-10");
    expect(shiftAnchor("month", "2026-01-20", -1)).toBe("2025-12-01");
  });

  it("リンクURL", () => {
    expect(calendarHref("/admin/calendar", { mode: "week", date: TODAY })).toBe(
      "/admin/calendar?view=week&date=2026-12-17",
    );
  });
});

describe("countDayStatuses", () => {
  const tasks = (statuses: TaskStatus[]) => statuses.map((status) => ({ status }));

  it("状態ごとに数え、完了率は既存の overallCompletion と一致する", () => {
    const statuses: TaskStatus[] = ["done", "done", "pending", "in_progress", "overdue", "skipped"];
    const c = countDayStatuses(tasks(statuses));
    expect(c).toMatchObject({ total: 6, done: 2, open: 1, inProgress: 1, overdue: 1, skipped: 1, planned: 5 });
    const stat: StatTask[] = statuses.map((status) => ({
      taskDate: TODAY,
      status,
      masterId: null,
      masterName: "",
      areaLabel: null,
      categoryLabel: null,
      completedById: null,
      completedByName: null,
    }));
    const o = overallCompletion(stat);
    expect(c.rate).toBe(o.rate);
    expect(c.planned).toBe(o.planned);
  });

  it("空なら0件・0%", () => {
    expect(countDayStatuses([])).toMatchObject({ total: 0, planned: 0, rate: 0 });
  });
});

describe("dayState", () => {
  const c = (statuses: TaskStatus[]) => countDayStatuses(statuses.map((status) => ({ status })));

  it("悪い状態を優先する（期限超過 > 未実施 > 完了）", () => {
    expect(dayState(c([]))).toBe("empty");
    expect(dayState(c(["done", "overdue", "pending"]))).toBe("overdue");
    expect(dayState(c(["done", "pending"]))).toBe("open");
    expect(dayState(c(["done", "skipped"]))).toBe("settled");
    expect(dayState(c(["done"]))).toBe("done");
    expect(dayState(c(["in_progress"]))).toBe("inProgress");
    expect(dayState(c(["skipped"]))).toBe("skipped");
  });

  it("内訳の説明文", () => {
    expect(describeCounts(c(["done", "overdue"]))).toBe("予定2件・完了1・期限超過1・完了率50%");
    expect(describeCounts(c([]))).toBe("予定なし");
  });
});
