"use client";

import { useEffect } from "react";
import { AUTO_RELOAD_KEY, errorDiagnostic, shouldAutoReload } from "@/lib/ui/client-error";

/**
 * ルートレイアウト配下で捕まえられなかったクライアント例外の最終受け皿。
 * 従来は Next.js 既定の英語 "Application error" 画面になり、
 * スタッフが復旧方法を判断できなかった。
 *
 * デプロイ直後の旧タブ操作で起きるチャンク読み込み失敗は
 * 再読み込みで新ビルドに切り替わって復旧するため、1回だけ自動で
 * 再読み込みする（ループ防止付き）。それ以外は手動再読み込みを案内する。
 */
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
    try {
      const last = Number(sessionStorage.getItem(AUTO_RELOAD_KEY));
      if (shouldAutoReload(error, Number.isNaN(last) || last === 0 ? null : last, Date.now())) {
        sessionStorage.setItem(AUTO_RELOAD_KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // sessionStorage が使えない環境では手動再読み込みに委ねる
    }
  }, [error]);

  return (
    <html lang="ja">
      <body>
        <div
          role="alert"
          style={{
            margin: "0 auto",
            maxWidth: 448,
            padding: "64px 16px",
            textAlign: "center",
            fontFamily: "sans-serif",
          }}
        >
          <p style={{ fontSize: 18, fontWeight: 700, color: "#1e293b" }}>
            画面を表示できませんでした
          </p>
          <p style={{ marginTop: 8, fontSize: 14, color: "#64748b" }}>
            アプリが更新された直後の場合は、再読み込みで直ることがあります。
            入力済みの内容は保存されていない場合があります。完了操作の直後であれば、
            再読み込み後にタスクの状態を確認してください。
          </p>
          <p
            style={{
              marginTop: 12,
              fontSize: 11,
              color: "#94a3b8",
              wordBreak: "break-all",
              userSelect: "all",
            }}
          >
            {errorDiagnostic(error)}
          </p>
          <p style={{ marginTop: 4, fontSize: 11, color: "#94a3b8" }}>
            再読み込みしても直らない場合は、この文言を管理者へ送ってください。
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 16,
              minHeight: 48,
              borderRadius: 8,
              border: "none",
              background: "#0f172a",
              color: "#fff",
              padding: "8px 16px",
              fontSize: 14,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            再読み込み
          </button>
        </div>
      </body>
    </html>
  );
}
