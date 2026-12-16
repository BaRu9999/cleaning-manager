"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { Camera, Check, ChevronRight, Play } from "lucide-react";
import {
  PHOTO_REQUIREMENT_LABELS,
  type PhotoRequirement,
  type Priority,
  type TaskStatus,
} from "@/config/constants";
import { cn } from "@/lib/cn";
import { formatTimeJst } from "@/lib/date/jst";
import { STATUS_CARD_CLASS } from "@/lib/cleaning/status";
import { formatWorkload } from "@/lib/cleaning/workload";
import { isChunkLoadError } from "@/lib/ui/client-error";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import {
  completeTaskAction,
  startTaskAction,
} from "@/lib/data/task-actions";

export interface TaskCardData {
  id: string;
  masterName: string;
  areaLabel: string | null;
  categoryLabel: string | null;
  position: string | null;
  assigneeName: string | null;
  status: TaskStatus;
  dueAt: string | null;
  fixedTime: string | null;
  estimatedMinutes: number | null;
  priority: Priority;
  photoRequirement: PhotoRequirement;
  photoCount: number;
  completedAt: string | null;
  completedByName: string | null;
  originTaskId: string | null;
  fulfilledByTaskId: string | null;
}

export function TaskCard({ task }: { task: TaskCardData }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // クリック直後に画面へ即反映（失敗時は自動でtask.statusへ戻る＝ロールバック）。
  // 完了時刻・完了者名などサーバー生成の値は反映せず、refresh後の実データを待つ。
  const [optimisticStatus, setOptimisticStatus] = useOptimistic(task.status);

  const dueText = task.fixedTime
    ? `${task.fixedTime.slice(0, 5)}`
    : formatTimeJst(task.dueAt);
  const needsDetailToComplete =
    task.photoRequirement === "required" && task.photoCount < 1;

  function start() {
    setError(null);
    startTransition(async () => {
      setOptimisticStatus("in_progress");
      try {
        const res = await startTaskAction(task.id);
        // router.refresh() はNext.jsのクライアントルーターが処理する前に画面上の
        // 他のプリフェッチトラフィックと競合し、更新自体は成功するのに表示だけ
        // 古いまま変わらなくなる事例が確認された（MasterForm.tsxの保存時ハングと
        // 同じ原因）。ブラウザのフルリロードで確実に最新状態を表示する
        // （失敗時は他スタッフが先に処理した場合の競合表示を反映するため。
        // エラーメッセージを読めるよう少し待ってから）。
        if (!res.ok) {
          setError(res.error);
          setTimeout(() => window.location.reload(), 1500);
          return;
        }
        window.location.reload();
      } catch (e) {
        // デプロイ直後の旧タブでは新ビルドのチャンクを読めず例外になることがある。
        // その場合は再読み込みで新ビルドへ切り替えて復旧する。
        if (isChunkLoadError(e)) {
          window.location.reload();
          return;
        }
        // Server Action呼び出し自体の通信失敗（try/catchが無いとエラーバウンダリに
        // 画面ごと置き換わってしまうため、ここで捕まえてロールバックする）
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  }

  function completeQuick() {
    setError(null);
    startTransition(async () => {
      setOptimisticStatus("done");
      // completeTaskAction は pending/overdue からでも直接 done にできる
      // （サーバー側に in_progress 経由の必須条件は無い）ため、
      // 「開始」を経由せず1タップで完了できる。
      try {
        const res = await completeTaskAction(task.id, {});
        // router.refresh() はNext.jsのクライアントルーターが処理する前に画面上の
        // 他のプリフェッチトラフィックと競合し、完了自体は成功するのに表示だけ
        // 古いまま変わらなくなる事例が確認された。ブラウザのフルリロードで
        // 確実に最新状態を表示する（失敗時はエラーメッセージを読めるよう
        // 少し待ってから）。
        if (!res.ok) {
          setError(res.error);
          setTimeout(() => window.location.reload(), 1500);
          return;
        }
        window.location.reload();
      } catch (e) {
        if (isChunkLoadError(e)) {
          window.location.reload();
          return;
        }
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  }

  const canQuickComplete =
    (optimisticStatus === "pending" ||
      optimisticStatus === "overdue" ||
      optimisticStatus === "in_progress") &&
    !needsDetailToComplete;
  const needsPhotoLink =
    (optimisticStatus === "pending" ||
      optimisticStatus === "overdue" ||
      optimisticStatus === "in_progress") &&
    needsDetailToComplete;

  return (
    <div className={cn("rounded-xl border p-3 shadow-sm", STATUS_CARD_CLASS[optimisticStatus])}>
      <div className="flex items-start justify-between gap-2">
        <Link href={`/today/${task.id}`} className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-base font-bold text-slate-900">{task.masterName}</span>
            {task.priority === "high" ? <Badge tone="high">優先</Badge> : null}
            {task.originTaskId ? <Badge tone="info">前日から繰越</Badge> : null}
            {task.fulfilledByTaskId ? <Badge tone="info">前倒し消化済み</Badge> : null}
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-slate-600">
            <span>
              場所: {task.areaLabel || task.categoryLabel || "—"}
            </span>
            <span>担当: {task.assigneeName || task.position || "指定なし"}</span>
            <span>{dueText ? `${dueText} まで` : "期限なし"}</span>
            <span>目安: {formatWorkload(task.estimatedMinutes)}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {PHOTO_REQUIREMENT_LABELS[task.photoRequirement]}
            {task.photoCount > 0 ? ` ・ 写真${task.photoCount}枚` : ""}
            {task.status === "done" && task.completedByName
              ? ` ・ ${formatTimeJst(task.completedAt)} ${task.completedByName}`
              : ""}
          </div>
        </Link>

        <div className="flex w-28 shrink-0 flex-col items-end gap-1">
          <StatusBadge status={optimisticStatus} />

          {canQuickComplete ? (
            <button
              type="button"
              onClick={completeQuick}
              disabled={pending}
              className="tap flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-600 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden />
              完了する
            </button>
          ) : null}

          {needsPhotoLink ? (
            <Link
              href={`/today/${task.id}`}
              className="tap flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-600 py-2 text-center text-sm font-bold text-white"
            >
              <Camera className="h-4 w-4" aria-hidden />
              写真を追加
            </Link>
          ) : null}

          {optimisticStatus === "pending" || optimisticStatus === "overdue" ? (
            <button
              type="button"
              onClick={start}
              disabled={pending}
              className="tap flex w-full items-center justify-center gap-1 rounded-lg py-1 text-xs font-bold text-slate-500 hover:bg-slate-100 disabled:opacity-50"
            >
              <Play className="h-3 w-3" aria-hidden />
              開始のみ記録
            </button>
          ) : null}

          {optimisticStatus === "done" || optimisticStatus === "skipped" ? (
            <Link
              href={`/today/${task.id}`}
              className="tap flex w-full items-center justify-center gap-1 rounded-lg border border-slate-300 py-1.5 text-center text-xs font-bold text-slate-600"
            >
              詳細
              <ChevronRight className="h-3 w-3" aria-hidden />
            </Link>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{error}</p>
      ) : null}
    </div>
  );
}
