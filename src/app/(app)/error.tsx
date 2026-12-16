"use client";

import { useEffect } from "react";
import Link from "next/link";
import { errorDiagnostic } from "@/lib/ui/client-error";

export default function AppError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center" role="alert">
      <p className="text-lg font-bold text-slate-800">画面を表示できませんでした</p>
      <p className="mt-2 break-words text-sm text-slate-500">
        {error.message || "通信状態を確認して、再読み込みしてください。入力済みの内容は保存されていない場合があります。"}
      </p>
      <p className="mt-2 break-all text-[11px] text-slate-400 [user-select:all]">
        {errorDiagnostic(error)}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        <button
          onClick={() => window.location.reload()}
          className="flex min-h-12 items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white"
        >
          再読み込み
        </button>
        <Link
          href="/today"
          className="flex min-h-12 items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700"
        >
          今日の清掃へ
        </Link>
      </div>
    </div>
  );
}
