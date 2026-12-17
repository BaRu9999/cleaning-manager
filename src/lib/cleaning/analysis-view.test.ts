import { describe, expect, it } from "vitest";
import {
  barPct,
  completionTone,
  formatMinutes,
  staffLoad,
  weekdayRows,
  withAnchors,
} from "./analysis-view";
import type { TimingRecord } from "./time-analysis";

describe("completionTone", () => {
  it("従来どおり 90/70 をしきい値にする", () => {
    expect(completionTone(100)).toBe("success");
    expect(completionTone(90)).toBe("success");
    expect(completionTone(89)).toBe("warning");
    expect(completionTone(70)).toBe("warning");
    expect(completionTone(69)).toBe("danger");
    expect(completionTone(0)).toBe("danger");
  });
});

describe("barPct", () => {
  it("0〜100 に丸める", () => {
    expect(barPct(5, 10)).toBe(50);
    expect(barPct(20, 10)).toBe(100);
    expect(barPct(-1, 10)).toBe(0);
    expect(barPct(3, 0)).toBe(0);
    expect(barPct(Number.NaN, 10)).toBe(0);
  });
});

describe("weekdayRows", () => {
  it("月曜始まりに並べ、未実施率を付ける（予定0は null）", () => {
    const rows = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      planned: weekday === 3 ? 0 : 10,
      missed: weekday,
    }));
    const out = weekdayRows(rows);
    expect(out.map((r) => r.label)).toEqual(["月", "火", "水", "木", "金", "土", "日"]);
    expect(out[0]).toMatchObject({ weekday: 1, missRate: 10 });
    expect(out.find((r) => r.weekday === 3)!.missRate).toBeNull();
    expect(out[6]).toMatchObject({ weekday: 0, missRate: 0 });
  });
});

describe("withAnchors", () => {
  it("連番のアンカーIDを付ける", () => {
    const rows = [
      { key: "厨房", label: "厨房", planned: 1, done: 1, missed: 0, rate: 100 },
      { key: "客席", label: "客席", planned: 1, done: 0, missed: 1, rate: 0 },
    ];
    expect(withAnchors(rows, "area").map((r) => r.anchorId)).toEqual(["area-1", "area-2"]);
  });
});

describe("staffLoad", () => {
  const rec = (assigneeId: string | null, name: string | null, actual: number): TimingRecord => ({
    masterId: "m",
    masterName: "x",
    assigneeId,
    assigneeName: name,
    estimatedMinutes: 10,
    actualMinutes: actual,
  });

  it("担当者ごとに件数・合計時間を出し、名前順（順位付けしない）で並べる", () => {
    const out = staffLoad([
      rec("u2", "いとう", 10),
      rec("u1", "あべ", 5),
      rec("u2", "いとう", 20),
      rec(null, null, 99),
    ]);
    expect(out).toEqual([
      { staffId: "u1", staffName: "あべ", count: 1, totalMinutes: 5 },
      { staffId: "u2", staffName: "いとう", count: 2, totalMinutes: 30 },
    ]);
  });

  it("空なら空配列", () => {
    expect(staffLoad([])).toEqual([]);
  });
});

describe("formatMinutes", () => {
  it("60分以上は時間表記", () => {
    expect(formatMinutes(45)).toBe("45分");
    expect(formatMinutes(60)).toBe("1時間");
    expect(formatMinutes(135)).toBe("2時間15分");
  });
});
