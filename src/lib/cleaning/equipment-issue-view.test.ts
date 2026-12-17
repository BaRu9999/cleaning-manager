import { describe, expect, it } from "vitest";
import {
  ISSUE_STATUS_META,
  SEVERITY_META,
  countIssuesByStatus,
  sortIssuesForDisplay,
} from "./equipment-issue-view";
import type { EquipmentSeverity, EquipmentStatus } from "@/config/constants";

function issue(
  id: string,
  status: EquipmentStatus,
  severity: EquipmentSeverity,
  reportedAt: string,
  resolvedAt: string | null = null,
) {
  return { id, status, severity, reportedAt, resolvedAt };
}

describe("sortIssuesForDisplay", () => {
  it("未対応 → 対応中 → 対応済みの順", () => {
    const out = sortIssuesForDisplay([
      issue("r", "resolved", "critical", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"),
      issue("p", "in_progress", "low", "2026-12-01T00:00:00Z"),
      issue("o", "open", "low", "2026-12-10T00:00:00Z"),
    ]);
    expect(out.map((i) => i.id)).toEqual(["o", "p", "r"]);
  });

  it("未解決の中は重要度の高い順、同じなら報告の古い順", () => {
    const out = sortIssuesForDisplay([
      issue("low-old", "open", "low", "2026-12-01T00:00:00Z"),
      issue("high-new", "open", "high", "2026-12-10T00:00:00Z"),
      issue("high-old", "open", "high", "2026-12-05T00:00:00Z"),
      issue("crit", "open", "critical", "2026-12-15T00:00:00Z"),
    ]);
    expect(out.map((i) => i.id)).toEqual(["crit", "high-old", "high-new", "low-old"]);
  });

  it("対応済みは解決日時の新しい順", () => {
    const out = sortIssuesForDisplay([
      issue("a", "resolved", "low", "2026-12-01T00:00:00Z", "2026-12-03T00:00:00Z"),
      issue("b", "resolved", "low", "2026-12-01T00:00:00Z", "2026-12-09T00:00:00Z"),
      issue("c", "resolved", "low", "2026-12-05T00:00:00Z", null),
    ]);
    expect(out.map((i) => i.id)).toEqual(["b", "c", "a"]);
  });

  it("元の配列を変更しない", () => {
    const src = [
      issue("r", "resolved", "low", "2026-12-01T00:00:00Z"),
      issue("o", "open", "low", "2026-12-01T00:00:00Z"),
    ];
    sortIssuesForDisplay(src);
    expect(src.map((i) => i.id)).toEqual(["r", "o"]);
  });
});

describe("countIssuesByStatus", () => {
  it("状態ごとに数える", () => {
    expect(
      countIssuesByStatus([
        { status: "open" },
        { status: "open" },
        { status: "in_progress" },
        { status: "resolved" },
      ]),
    ).toEqual({ open: 2, in_progress: 1, resolved: 1 });
  });
});

describe("表示メタ", () => {
  it("状態はすべて記号と文字を持ち、トーンが異なる", () => {
    const metas = Object.values(ISSUE_STATUS_META);
    for (const m of metas) {
      expect(m.symbol).not.toBe("");
      expect(m.label).not.toBe("");
    }
    expect(new Set(metas.map((m) => m.tone)).size).toBe(3);
    expect(ISSUE_STATUS_META.resolved.label).toBe("対応済み");
  });

  it("重要度はすべて記号を持つ", () => {
    for (const m of Object.values(SEVERITY_META)) expect(m.symbol).not.toBe("");
  });
});
