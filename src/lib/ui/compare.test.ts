import { describe, expect, it } from "vitest";
import { compareRate, formatPoints } from "./compare";

describe("compareRate（2時点比較）", () => {
  it("差分ポイントと方向を返す", () => {
    expect(compareRate({ planned: 10, rate: 90 }, { planned: 10, rate: 80 })).toEqual({
      points: 10,
      direction: "up",
    });
    expect(compareRate({ planned: 10, rate: 70 }, { planned: 8, rate: 75 })).toEqual({
      points: -5,
      direction: "down",
    });
    expect(compareRate({ planned: 1, rate: 100 }, { planned: 1, rate: 100 })).toEqual({
      points: 0,
      direction: "flat",
    });
  });

  it("どちらかの予定が0件なら比較不能（0%との比較で誤った改善表示をしない）", () => {
    expect(compareRate({ planned: 10, rate: 90 }, { planned: 0, rate: 0 })).toEqual({
      points: null,
      direction: null,
    });
    expect(compareRate({ planned: 0, rate: 0 }, { planned: 5, rate: 60 }).points).toBeNull();
  });
});

describe("formatPoints", () => {
  it("符号付きで表示する", () => {
    expect(formatPoints(5)).toBe("+5pt");
    expect(formatPoints(-3)).toBe("−3pt");
    expect(formatPoints(0)).toBe("±0pt");
  });
});
