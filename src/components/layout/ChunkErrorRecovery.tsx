"use client";

import { useEffect } from "react";
import { attemptAutoReload, clearAutoReloadState } from "@/lib/ui/auto-reload";
import { isChunkLoadError } from "@/lib/ui/client-error";

/**
 * Reactのエラーバウンダリに届かないチャンク読み込み失敗の受け皿。
 *
 * 完了操作の遷移・再描画で動的importやスクリプト取得が失敗すると、
 * 例外がエラーバウンダリではなく window の error / unhandledrejection
 * として現れ、画面が古いまま固まることがある。その場合も
 * 最新HTMLへのフルナビゲーションで復旧する（表示・遷移層のみ）。
 */
export function ChunkErrorRecovery() {
  useEffect(() => {
    // 復旧用に付けたキャッシュ回避パラメータをURLから除去する
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("_r")) {
        url.searchParams.delete("_r");
        window.history.replaceState(null, "", url.toString());
      }
    } catch {
      // URL操作に失敗しても表示には影響しない
    }

    const onError = (event: ErrorEvent) => {
      const target = event.target as HTMLElement | null;
      const src =
        target && (target.tagName === "SCRIPT" || target.tagName === "LINK")
          ? (target as HTMLScriptElement).src || (target as HTMLLinkElement).href
          : "";
      if (src && src.includes("/_next/static/")) {
        attemptAutoReload(new Error(`Loading chunk failed: ${src}`));
        return;
      }
      if (event.error && isChunkLoadError(event.error)) {
        attemptAutoReload(event.error);
      }
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadError(event.reason)) {
        attemptAutoReload(event.reason);
      }
    };

    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onRejection);
    // 正常表示が続いたら再試行予算を戻す（連続完了でも復旧できるように）
    const stableTimer = window.setTimeout(clearAutoReloadState, 15_000);
    return () => {
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onRejection);
      window.clearTimeout(stableTimer);
    };
  }, []);

  return null;
}
