import { describe, expect, it } from "vitest";
import { decideBuildUpdateAction } from "./build-version";

describe("decideBuildUpdateAction", () => {
  it("同じビルドなら何もしない", () => {
    expect(decideBuildUpdateAction("dpl_a", "dpl_a", "interval")).toBe("none");
    expect(decideBuildUpdateAction("dpl_a", "dpl_a", "visible")).toBe("none");
  });

  it("どちらか不明なら何もしない（取得失敗で誤って再読み込みしない）", () => {
    expect(decideBuildUpdateAction(null, "dpl_b", "visible")).toBe("none");
    expect(decideBuildUpdateAction("dpl_a", null, "visible")).toBe("none");
  });

  it("表示中に切り替わったらバナー案内のみ（入力を消さない）", () => {
    expect(decideBuildUpdateAction("dpl_a", "dpl_b", "interval")).toBe("banner");
  });

  it("送信直前とマウント時は切り替わっていたら送信せず最新版へ移る", () => {
    expect(decideBuildUpdateAction("dpl_a", "dpl_b", "pre-submit")).toBe("reload");
    expect(decideBuildUpdateAction("dpl_a", "dpl_b", "mount")).toBe("reload");
    expect(decideBuildUpdateAction("dpl_a", "dpl_a", "pre-submit")).toBe("none");
  });

  it("隠れている間・BFCache復帰時に切り替わっていたら自動で切り替える", () => {
    expect(decideBuildUpdateAction("dpl_a", "dpl_b", "visible")).toBe("reload");
    expect(decideBuildUpdateAction("dpl_a", "dpl_b", "restore")).toBe("reload");
  });
});
