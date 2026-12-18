import { describe, expect, it } from "vitest";
import {
  errorDiagnostic,
  isChunkLoadError,
  parseAutoReloadState,
  planAutoReload,
} from "./client-error";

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

describe("planAutoReload", () => {
  const chunkError = new Error("Loading chunk 1 failed");
  const loadFailed = new TypeError("Load failed");

  it("初回は自動再読み込みする", () => {
    const plan = planAutoReload(chunkError, null, 1_000_000);
    expect(plan?.delayMs).toBe(800);
    expect(plan?.nextState).toEqual({ count: 1, lastAt: 1_000_000 });
  });

  it("Safari の Load failed もチャンク系として再試行する", () => {
    expect(planAutoReload(loadFailed, { count: 1, lastAt: 1_000_000 }, 1_001_000)?.delayMs).toBe(2_000);
  });

  it("チャンク系は間隔を空けて最大3回まで再試行する", () => {
    expect(planAutoReload(chunkError, { count: 2, lastAt: 1_000_000 }, 1_003_000)?.delayMs).toBe(5_000);
    expect(planAutoReload(chunkError, { count: 3, lastAt: 1_000_000 }, 1_010_000)).toBeNull();
  });

  it("最後の再試行から60秒過ぎれば新しい事象として数え直す", () => {
    const plan = planAutoReload(chunkError, { count: 3, lastAt: 1_000_000 }, 1_061_000);
    expect(plan?.nextState.count).toBe(1);
  });

  it("チャンク系でないエラーは1回だけ自動再読み込みする", () => {
    expect(planAutoReload(new Error("boom"), null, 1_000_000)).not.toBeNull();
    expect(
      planAutoReload(new Error("boom"), { count: 1, lastAt: 1_000_000 }, 1_010_000),
    ).toBeNull();
  });
});

describe("parseAutoReloadState", () => {
  it("JSON形式と旧形式（時刻のみ）を読む", () => {
    expect(parseAutoReloadState('{"count":2,"lastAt":123}')).toEqual({ count: 2, lastAt: 123 });
    expect(parseAutoReloadState("123")).toEqual({ count: 1, lastAt: 123 });
    expect(parseAutoReloadState(null)).toBeNull();
    expect(parseAutoReloadState("invalid")).toBeNull();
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
