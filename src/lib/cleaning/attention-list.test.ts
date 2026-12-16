import { describe, expect, it } from "vitest";
import {
  attentionKinds,
  summarizeAttention,
  type AttentionTask,
} from "./attention-list";

function task(over: Partial<AttentionTask>): AttentionTask {
  return {
    id: "t1",
    masterName: "トイレ清掃",
    areaLabel: null,
    categoryLabel: null,
    status: "pending",
    priority: "normal",
    assigneeId: "u1",
    assigneeName: "担当者",
    dueAt: null,
    fixedTime: null,
    originTaskId: null,
    ...over,
  };
}

describe("attentionKinds", () => {
  it("期限超過は overdue", () => {
    expect(attentionKinds(task({ status: "overdue" }))).toEqual(["overdue"]);
  });

  it("優先度高の未完了は high（期限超過と重複表示しない）", () => {
    expect(attentionKinds(task({ priority: "high" }))).toEqual(["high"]);
    expect(attentionKinds(task({ status: "overdue", priority: "high" }))).toEqual([
      "overdue",
    ]);
  });

  it("未割当・繰越は理由として併記される", () => {
    expect(
      attentionKinds(task({ assigneeId: null, originTaskId: "origin1" })),
    ).toEqual(["unassigned", "carriedOver"]);
  });

  it("完了・スキップは要対応に載らない", () => {
    expect(attentionKinds(task({ status: "done", priority: "high" }))).toEqual([]);
    expect(attentionKinds(task({ status: "skipped", assigneeId: null }))).toEqual([]);
  });

  it("通常優先度・割当済みの未実施は載らない", () => {
    expect(attentionKinds(task({}))).toEqual([]);
  });
});

describe("summarizeAttention", () => {
  it("件数を理由別に数え、期限超過を先頭に並べる", () => {
    const tasks = [
      task({ id: "a", priority: "high" }),
      task({ id: "b", status: "overdue" }),
      task({ id: "c", assigneeId: null }),
      task({ id: "d", status: "done", priority: "high" }),
    ];
    const s = summarizeAttention(tasks);
    expect(s.total).toBe(3);
    expect(s.counts).toEqual({ overdue: 1, high: 1, unassigned: 1, carriedOver: 0 });
    expect(s.items[0].task.id).toBe("b");
  });

  it("要対応がなければ空", () => {
    const s = summarizeAttention([task({}), task({ status: "done" })]);
    expect(s.total).toBe(0);
    expect(s.items).toEqual([]);
  });
});
