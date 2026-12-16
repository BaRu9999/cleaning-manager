import { describe, expect, it } from "vitest";
import { errorDiagnostic, isChunkLoadError, shouldAutoReload } from "./client-error";

describe("isChunkLoadError", () => {
  it("ChunkLoadError を検出する", () => {
    const e = new Error("Loading chunk 123 failed.");
    e.name = "ChunkLoadError";
    expect(isChunkLoadError(e)).toBe(true);
  });

  it("動的import失敗を検出する", () => {
    expect(
      isChunkLoadError(
        new Error("Failed to fetch dynamically imported module: https://example.com/chunk.js"),
      ),
    ).toBe(true);
  });

  it("Server Action 不一致を検出する", () => {
    expect(isChunkLoadError(new Error("Failed to find Server Action"))).toBe(true);
  });

  it("Safari の Load failed をネットワーク系として検出する", () => {
    const e = new TypeError("Load failed");
    expect(isChunkLoadError(e)).toBe(true);
    expect(errorDiagnostic(e)).toBe("TypeError: Load failed [chunk]");
  });

  it("通常のエラーは検出しない", () => {
    expect(isChunkLoadError(new Error("通信エラーが発生しました"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe("shouldAutoReload", () => {
  const chunkError = new Error("Loading chunk 1 failed");

  it("初回は自動再読み込みする", () => {
    expect(shouldAutoReload(chunkError, null, 1_000_000)).toBe(true);
  });

  it("15秒以内の再発ではループ防止のため自動再読み込みしない", () => {
    expect(shouldAutoReload(chunkError, 1_000_000, 1_010_000)).toBe(false);
  });

  it("15秒を過ぎていれば再度自動再読み込みする（連続完了でも復旧）", () => {
    expect(shouldAutoReload(chunkError, 1_000_000, 1_016_000)).toBe(true);
  });

  it("チャンク系でないエラーも初回は自動再読み込みする（完了後再描画エラー対策）", () => {
    expect(shouldAutoReload(new Error("boom"), null, 1_000_000)).toBe(true);
  });

  it("チャンク系でないエラーも15秒以内の再発では自動再読み込みしない", () => {
    expect(shouldAutoReload(new Error("boom"), 1_000_000, 1_010_000)).toBe(false);
  });
});

describe("errorDiagnostic", () => {
  it("名前・メッセージ・digest・種別を含む", () => {
    const e = new Error("Loading chunk 1 failed") as Error & { digest?: string };
    e.name = "ChunkLoadError";
    e.digest = "abc123";
    expect(errorDiagnostic(e)).toBe(
      "ChunkLoadError: Loading chunk 1 failed digest=abc123 [chunk]",
    );
  });

  it("digest無し・通常エラー", () => {
    expect(errorDiagnostic(new Error("boom"))).toBe("Error: boom [other]");
    expect(errorDiagnostic(null)).toBe("unknown error");
  });
});
