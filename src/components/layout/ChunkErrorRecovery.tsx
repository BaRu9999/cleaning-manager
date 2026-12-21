"use client";

import { useEffect, useRef, useState } from "react";
import {
  attemptAutoReload,
  clearAutoReloadState,
  reloadWithFreshDocument,
} from "@/lib/ui/auto-reload";
import {
  decideBuildUpdateAction,
  type BuildCheckTrigger,
} from "@/lib/ui/build-version";
import { isChunkLoadError } from "@/lib/ui/client-error";

/**
 * Reactのエラーバウンダリに届かないチャンク読み込み失敗の受け皿と、
 * デプロイによるビルド切り替えの検知（表示・遷移層のみ）。
 *
 * 完了操作の遷移・再描画で動的importやスクリプト取得が失敗すると、
 * 例外がエラーバウンダリではなく window の error / unhandledrejection
 * として現れ、画面が古いまま固まることがある。その場合も
 * 最新HTMLへのフルナビゲーションで復旧する。
 *
 * あわせて、デプロイ前に開いていたタブが旧ビルドのまま操作して
 * 初回完了でエラー画面になる事象（2026-12-21 本番報告）を防ぐため、
 * 現在のデプロイIDを定期・復帰時に確認し、切り替わっていたら
 * 操作前に最新HTMLへ誘導する（build-version.ts 参照）。
 */
export function ChunkErrorRecovery() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const initialBuildIdRef = useRef<string | null>(null);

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

    // --- ビルド切り替え検知 ---
    let cancelled = false;
    const checkBuild = async (trigger: BuildCheckTrigger) => {
      try {
        const res = await fetch("/api/build-version", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { deploymentId?: unknown };
        const currentId =
          typeof data.deploymentId === "string" ? data.deploymentId : null;
        if (cancelled || !currentId) return;
        if (!initialBuildIdRef.current) {
          initialBuildIdRef.current = currentId;
          return;
        }
        const action = decideBuildUpdateAction(
          initialBuildIdRef.current,
          currentId,
          trigger,
        );
        if (action === "reload") reloadWithFreshDocument();
        else if (action === "banner") setUpdateAvailable(true);
      } catch {
        // 通信失敗時は次回の確認に委ねる（表示には影響しない）
      }
    };
    void checkBuild("mount");
    const interval = window.setInterval(() => {
      if (!document.hidden) void checkBuild("interval");
    }, 60_000);
    const onVisibility = () => {
      if (!document.hidden) void checkBuild("visible");
    };
    const onPageShow = (event: PageTransitionEvent) => {
      // BFCache から復帰したタブは旧ビルドのままのことがある
      if (event.persisted) void checkBuild("restore");
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      cancelled = true;
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onRejection);
      window.clearTimeout(stableTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  if (!updateAvailable) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-white shadow-lg"
    >
      <p className="flex-1 text-sm font-bold">
        アプリが更新されました。再読み込みすると最新版になります。
      </p>
      <button
        type="button"
        onClick={reloadWithFreshDocument}
        className="min-h-12 shrink-0 rounded-lg bg-white px-4 py-2 text-sm font-bold text-slate-900"
      >
        再読み込み
      </button>
    </div>
  );
}
