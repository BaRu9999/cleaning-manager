import { describe, expect, it } from "vitest";
import {
  filterTodayTasks,
  isAttentionTask,
  isFinishedTask,
  sortTodayTasks,
  type TodayViewTask,
} from "./today-view";

const task = (over: Partial<TodayViewTask>): TodayViewTask => ({
  status: "pending",
  priority: "normal",
  assigneeId: null,
  dueAt: null,
  fixedTime: null,
  ...over,
});

describe("isAttentionTask", () => {
  it("期限超過は要対応", () => {
    expect(isAttentionTask(task({ status: "overdue" }))).toBe(true);
  });
  it("優先度高で未完了は要対応、完了済みは対象外", () => {
    expect(isAttentionTask(task({ priority: "high" }))).toBe(true);
    expect(isAttentionTask(task({ priority: "high", status: "in_progress" }))).toBe(true);
    expect(isAttentionTask(task({ priority: "high", status: "done" }))).toBe(false);
    expect(isAttentionTask(task({ priority: "high", status: "skipped" }))).toBe(false);
  });
  it("通常優先度の未実施は要対応ではない", () => {
    expect(isAttentionTask(task({}))).toBe(false);
  });
});

describe("filterTodayTasks", () => {
  const tasks = [
    task({ assigneeId: "me" }),
    task({ assigneeId: "other", status: "overdue" }),
    task({ assigneeId: "me", priority: "high" }),
  ];
  it("all は全件", () => {
    expect(filterTodayTasks(tasks, "all", "me")).toHaveLength(3);
  });
  it("mine は自分の担当のみ", () => {
    expect(filterTodayTasks(tasks, "mine", "me")).toHaveLength(2);
  });
  it("attention は期限超過と優先度高のみ", () => {
    expect(filterTodayTasks(tasks, "attention", "me")).toHaveLength(2);
  });
});

describe("sortTodayTasks", () => {
  it("期限超過→実施中→未実施（優先度高先）→完了→スキップの順", () => {
    const sorted = sortTodayTasks([
      task({ status: "done" }),
      task({ status: "pending" }),
      task({ status: "skipped" }),
      task({ status: "pending", priority: "high" }),
      task({ status: "overdue" }),
      task({ status: "in_progress" }),
    ]);
    expect(sorted.map((t) => t.status)).toEqual([
      "overdue",
      "in_progress",
      "pending",
      "pending",
      "done",
      "skipped",
    ]);
    expect(sorted[2].priority).toBe("high");
  });
  it("同順位では期限の早い順、期限なしは最後", () => {
    const sorted = sortTodayTasks([
      task({}),
      task({ fixedTime: "15:00:00" }),
      task({ fixedTime: "09:00:00" }),
    ]);
    expect(sorted.map((t) => t.fixedTime)).toEqual(["09:00:00", "15:00:00", null]);
  });
  it("入力配列を変更しない", () => {
    const input = [task({ status: "done" }), task({ status: "overdue" })];
    sortTodayTasks(input);
    expect(input[0].status).toBe("done");
  });
});

describe("isFinishedTask", () => {
  it("完了とスキップのみ true", () => {
    expect(isFinishedTask(task({ status: "done" }))).toBe(true);
    expect(isFinishedTask(task({ status: "skipped" }))).toBe(true);
    expect(isFinishedTask(task({ status: "pending" }))).toBe(false);
    expect(isFinishedTask(task({ status: "overdue" }))).toBe(false);
  });
});

describe("想定外データへの防御（2026-12-16 完了時クライアント例外の回帰防止）", () => {
  it("未知のステータスでも並び替えで例外にならない", () => {
    const weird = task({ status: "unknown_status" as never });
    const sorted = sortTodayTasks([weird, task({ status: "pending" })]);
    expect(sorted[0].status).toBe("pending");
    expect(sorted).toHaveLength(2);
  });
  it("期限が文字列でなくても例外にならない", () => {
    const weird = task({ fixedTime: 123 as never, dueAt: null });
    expect(() => sortTodayTasks([weird, task({ fixedTime: "09:00:00" })])).not.toThrow();
  });
  it("未知のフィルタ値は全件表示にフォールバックする", () => {
    const tasks = [task({}), task({ status: "done" })];
    expect(filterTodayTasks(tasks, "bogus" as never, "me")).toHaveLength(2);
  });
});
