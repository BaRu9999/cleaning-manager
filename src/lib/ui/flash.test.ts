import { describe, expect, it } from "vitest";
import { FLASH_TTL_MS, decodeFlash, encodeFlash, flashText } from "./flash";

describe("flash（成功トーストの受け渡し）", () => {
  const now = 1_700_000_000_000;

  it("エンコードしたものをデコードできる", () => {
    const raw = encodeFlash({ kind: "complete", name: "入口ガラス", at: now });
    expect(decodeFlash(raw, now + 1000)).toEqual({ kind: "complete", name: "入口ガラス", at: now });
  });

  it("空・不正JSON・想定外の種類は null", () => {
    expect(decodeFlash(null, now)).toBeNull();
    expect(decodeFlash("", now)).toBeNull();
    expect(decodeFlash("{broken", now)).toBeNull();
    expect(decodeFlash(JSON.stringify({ kind: "other", at: now }), now)).toBeNull();
    expect(decodeFlash(JSON.stringify({ kind: "complete" }), now)).toBeNull();
  });

  it("期限切れ・未来時刻のものは表示しない", () => {
    const raw = encodeFlash({ kind: "complete", at: now });
    expect(decodeFlash(raw, now + FLASH_TTL_MS + 1)).toBeNull();
    expect(decodeFlash(raw, now - 1)).toBeNull();
    expect(decodeFlash(raw, now + FLASH_TTL_MS)).not.toBeNull();
  });

  it("名前は空白なら省略、長すぎる場合は切り詰める", () => {
    expect(decodeFlash(encodeFlash({ kind: "complete", name: "  ", at: now }), now)?.name).toBeUndefined();
    expect(
      decodeFlash(encodeFlash({ kind: "complete", name: "あ".repeat(200), at: now }), now)?.name,
    ).toHaveLength(80);
  });

  it("表示文言", () => {
    expect(flashText({ kind: "complete", name: "床清掃", at: now })).toBe("「床清掃」を完了しました");
    expect(flashText({ kind: "complete", at: now })).toBe("清掃を完了しました");
  });
});
