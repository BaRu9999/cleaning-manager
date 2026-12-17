import { describe, expect, it } from "vitest";
import {
  completeDraftKey,
  parseCompleteDraft,
  photoCountLabel,
  photoRequirementView,
  serializeCompleteDraft,
  splitMethodSteps,
} from "./task-detail-view";

describe("photoRequirementView", () => {
  it("写真必須・未添付は警告トーンで完了不可を説明する", () => {
    const v = photoRequirementView("required", 0);
    expect(v.label).toBe("写真必須");
    expect(v.tone).toBe("warning");
    expect(v.description).toContain("完了できません");
  });

  it("写真必須・添付済みは枚数を示す", () => {
    const v = photoRequirementView("required", 2);
    expect(v.tone).toBe("success");
    expect(v.description).toContain("2枚");
  });

  it("枚数を見ない静的表示（null）でも写真必須を示す", () => {
    const v = photoRequirementView("required", null);
    expect(v.label).toBe("写真必須");
    expect(v.symbol).toBe("!");
  });

  it("任意・不要はそれぞれのラベルと記号を持つ（色だけに頼らない）", () => {
    expect(photoRequirementView("optional", 0).label).toBe("写真任意");
    expect(photoRequirementView("none", 0).label).toBe("写真不要");
    expect(photoRequirementView("optional", 0).symbol).not.toBe(photoRequirementView("none", 0).symbol);
  });
});

describe("photoCountLabel", () => {
  it("登録枚数と上限を表示する", () => {
    expect(photoCountLabel(1, 4)).toBe("1 / 4枚");
  });
});

describe("splitMethodSteps", () => {
  it("小数で始まる本文は番号とみなさない", () => {
    expect(splitMethodSteps("1.5リットルの水を使う\n10分つけ置き")).toEqual([
      "1.5リットルの水を使う",
      "10分つけ置き",
    ]);
  });

  it("改行ごとに分け、行頭の番号・記号を取り除く", () => {
    expect(splitMethodSteps("1. 電源を切る\n2) 洗剤を吹き付ける\n①拭き取る\n・乾拭き")).toEqual([
      "電源を切る",
      "洗剤を吹き付ける",
      "拭き取る",
      "乾拭き",
    ]);
  });

  it("空行は無視し、空入力は空配列", () => {
    expect(splitMethodSteps("A\n\n  \nB")).toEqual(["A", "B"]);
    expect(splitMethodSteps(null)).toEqual([]);
    expect(splitMethodSteps("")).toEqual([]);
  });

  it("番号のない1行はそのまま1手順", () => {
    expect(splitMethodSteps("アルコールで拭く")).toEqual(["アルコールで拭く"]);
  });

  it("本文の先頭にある数値（区切り記号なし）は消さない", () => {
    expect(splitMethodSteps("10分つけ置きする\n(2) すすぐ")).toEqual(["10分つけ置きする", "すすぐ"]);
  });
});

describe("完了フォームの下書き", () => {
  it("タスクごとに別のキーを使う", () => {
    expect(completeDraftKey("a")).not.toBe(completeDraftKey("b"));
  });

  it("保存→復元で同じ値に戻る", () => {
    const raw = serializeCompleteDraft({ comment: "排水口に詰まり", minutes: "15" });
    expect(parseCompleteDraft(raw)).toEqual({ comment: "排水口に詰まり", minutes: "15" });
  });

  it("空の下書きは保存しない・復元しない", () => {
    expect(serializeCompleteDraft({ comment: "", minutes: "" })).toBeNull();
    expect(parseCompleteDraft(JSON.stringify({ comment: "", minutes: "" }))).toBeNull();
  });

  it("壊れた値は無視する", () => {
    expect(parseCompleteDraft("{broken")).toBeNull();
    expect(parseCompleteDraft("123")).toBeNull();
    expect(parseCompleteDraft(null)).toBeNull();
  });
});
