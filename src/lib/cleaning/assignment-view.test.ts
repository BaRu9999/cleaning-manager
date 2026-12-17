import { describe, expect, it } from "vitest";
import {
  NO_POSITION_KEY,
  UNASSIGNED_KEY,
  describeAssigneeChange,
  groupByAssignee,
  groupByPosition,
  loadBarPercent,
  type BoardTask,
} from "./assignment-view";

const t = (
  id: string,
  assigneeId: string | null,
  minutes: number | null,
  position: string | null = null,
): BoardTask => ({
  id,
  assigneeId,
  assigneeName: assigneeId ? `名前${assigneeId}` : null,
  estimatedMinutes: minutes,
  position,
});

describe("groupByAssignee", () => {
  const staff = [
    { id: "a", name: "名前a", positions: ["ホール"] },
    { id: "b", name: "名前b" },
    { id: "c", name: "名前c" },
  ];

  it("未割当を先頭にし、担当者は合計分の多い順", () => {
    const groups = groupByAssignee([t("1", "a", 10), t("2", "b", 30), t("3", null, 5)], staff);
    expect(groups.map((g) => g.key)).toEqual([UNASSIGNED_KEY, "b", "a", "c"]);
  });

  it("出勤中で担当0件のスタッフも 0件で並ぶ", () => {
    const groups = groupByAssignee([t("1", "a", 10)], staff);
    const c = groups.find((g) => g.key === "c")!;
    expect(c.tasks).toHaveLength(0);
    expect(c.totalMinutes).toBe(0);
    expect(c.onShift).toBe(true);
  });

  it("未割当タスクが無ければ未割当グループは出さない", () => {
    expect(groupByAssignee([t("1", "a", 10)], staff).some((g) => g.key === UNASSIGNED_KEY)).toBe(false);
  });

  it("出勤一覧にいない担当者もグループ化し、出勤外として印を付ける", () => {
    const g = groupByAssignee([t("1", "z", 10)], staff).find((x) => x.key === "z")!;
    expect(g.onShift).toBe(false);
    expect(g.name).toBe("名前z");
  });

  it("合計分・pt は従来と同じ数え方（未設定は0）", () => {
    const g = groupByAssignee([t("1", "a", 10), t("2", "a", null), t("3", "a", 25)], staff).find(
      (x) => x.key === "a",
    )!;
    expect(g.totalMinutes).toBe(35);
    expect(g.totalPoints).toBe(2 + 0 + 5);
    expect(g.positions).toEqual(["ホール"]);
  });
});

describe("groupByPosition", () => {
  it("ポジションごとにまとめ、指定なしは末尾", () => {
    const groups = groupByPosition([t("1", null, 5), t("2", "a", 5, "キッチン"), t("3", "b", 5, "ホール")]);
    expect(groups.at(-1)!.key).toBe(NO_POSITION_KEY);
    expect(groups.at(-1)!.name).toBe("ポジション指定なし");
    expect(groups.map((g) => g.tasks.length)).toEqual([1, 1, 1]);
  });
});

describe("loadBarPercent", () => {
  it("最大値に対する割合", () => {
    expect(loadBarPercent(30, 60)).toBe(50);
    expect(loadBarPercent(60, 60)).toBe(100);
    expect(loadBarPercent(0, 60)).toBe(0);
    expect(loadBarPercent(10, 0)).toBe(0);
  });
});

describe("describeAssigneeChange", () => {
  it("変更前後を示す（未割当を含む）", () => {
    expect(describeAssigneeChange("床清掃", null, "山田")).toBe("「床清掃」の担当を 未割当 → 山田 に変更します。");
    expect(describeAssigneeChange("床清掃", "山田", null)).toContain("山田 → 未割当");
  });
});
