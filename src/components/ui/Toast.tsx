"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { flashText, takeFlash } from "@/lib/ui/flash";

/** 自動で閉じるまでの時間（読み上げ・目視に十分な長さ） */
const AUTO_DISMISS_MS = 6000;

/**
 * 成功トースト（完了後のフルリロード／フルナビゲーションを跨いで1回だけ表示）。
 * - ライブリージョン（role=status / aria-live=polite）は常に DOM に置き、
 *   後から文言を差し込むことでスクリーンリーダーに確実に読み上げさせる。
 * - 完了は ✓ + テキスト + success 色で示す（操作色 primary は使わない）。
 * - 下部ナビ（モバイル）とセーフエリアに重ならない位置に出す。
 */
export function FlashToast() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const flash = takeFlash();
    if (flash) setMessage(flashText(flash));
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3 bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom)+0.75rem)] md:bottom-6"
    >
      {message ? (
        <div className="toast-in pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-2 rounded-lg border border-success-border bg-success-subtle px-3 py-2 text-sm font-bold text-success-fg shadow-lg">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 break-words">{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-success-fg hover:bg-surface/60"
            aria-label="通知を閉じる"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
