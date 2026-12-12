"use client";

import { useState, useTransition } from "react";
import { CircleSlash, RotateCcw } from "lucide-react";
import type { TaskStatus } from "@/config/constants";
import { reopenTaskAction } from "@/lib/data/task-actions";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SkipTaskForm } from "./SkipTaskForm";

export function AdminTaskControls({
  taskId,
  status,
}: {
  taskId: string;
  status: TaskStatus;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showSkip, setShowSkip] = useState(false);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fn();
        // router.refresh() はNext.jsのクライアントルーターが処理する前に画面上の
        // 他のプリフェッチトラフィックと競合し、表示だけ古いまま変わらなくなる
        // 事例が確認された。ブラウザのフルリロードで確実に最新状態を表示する
        // （失敗時も競合後の最新状態を見せるため。エラーメッセージを読めるよう
        // 少し待ってから）。
        if (!res.ok) {
          setError(res.error ?? "エラー");
          setTimeout(() => window.location.reload(), 1500);
          return;
        }
        window.location.reload();
      } catch {
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="mb-2 text-xs font-bold text-slate-500">管理者操作</p>
      <div className="flex flex-wrap gap-2">
        {status !== "skipped" && status !== "done" ? (
          <Button size="sm" variant="secondary" onClick={() => setShowSkip((v) => !v)}>
            <CircleSlash className="h-3.5 w-3.5" aria-hidden />
            実施不可
          </Button>
        ) : null}
        {status === "done" || status === "skipped" ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => run(() => reopenTaskAction(taskId))}
            disabled={pending}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            {status === "done" ? "完了を取り消す" : "再開する"}
          </Button>
        ) : null}
      </div>

      {showSkip ? (
        <div className="mt-2">
          <SkipTaskForm taskId={taskId} onDone={() => setShowSkip(false)} />
        </div>
      ) : null}

      {error ? (
        <Alert tone="danger" className="mt-2">
          {error}
        </Alert>
      ) : null}
    </div>
  );
}
