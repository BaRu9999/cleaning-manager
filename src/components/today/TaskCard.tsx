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
import { saveFlash } from "@/lib/ui/flash";
import {
  ensureCurrentBuildBeforeAction,
  reloadWithFreshDocument,
} from "@/lib/ui/auto-reload";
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
      // デプロイ切り替え後の旧タブから送るとエラー画面になるため送信前に確認
      if (!(await ensureCurrentBuildBeforeAction())) return;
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
      } catch {
        // デプロイ直後の旧タブでは新ビルドのチャンクを読めず例外になることがある。
        // その場合は再読み込みで新ビルドへ切り替えて復旧する。
        // 保存自体は成功して再描画側で例外になる事例が本番で確認されたため
        // （2026-12-16）、例外種別を問わず再読み込みで実状態を表示して復旧する。
        // 保存前に失敗していた場合は未完了のまま表示されるので再操作できる。
        // 通常の reload() は Safari が古いHTMLを再利用して同じ失敗を繰り返す
        // ことがあるため、キャッシュ回避付きで最新HTMLを取り直す。
        reloadWithFreshDocument();
      }
    });
  }

  function completeQuick() {
    setError(null);
    startTransition(async () => {
      if (!(await ensureCurrentBuildBeforeAction())) return;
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
        // v2: 成功トーストはリロード後の画面で表示する（表示専用。業務処理には関与しない）
        saveFlash({ kind: "complete", name: task.masterName });
        window.location.reload();
      } catch {
        // 保存成功後の再描画例外でも実状態へ復旧するため再読み込みする
        // （2026-12-16 本番報告。保存前失敗なら未完了表示に戻る）。
        // 古いHTMLの再利用を避けるためキャッシュ回避付きで取り直す。
        reloadWithFreshDocument();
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
  // 写真任意のタスクは1タップ完了を維持しつつ、写真付きで完了したい場合の導線を控えめに出す
  // （e2e が「写真を追加」＝写真必須の導線として参照するため、文言は分けている）
  const showOptionalPhotoLink =
    canQuickComplete && task.photoRequirement === "optional" && task.photoCount < 1;
  const isDone = optimisticStatus === "done";

  return (
    <div className={cn("rounded-xl border p-3 shadow-sm", STATUS_CARD_CLASS[optimisticStatus])}>
      <div className="flex items-start justify-between gap-3">
        <Link href={`/today/${task.id}`} className="min-w-0 flex-1 rounded-lg">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "text-base font-bold",
                optimisticStatus === "skipped" ? "text-muted" : "text-foreground",
              )}
            >
              {task.masterName}
            </span>
            {task.priority === "high" ? <Badge tone="high">優先</Badge> : null}
            {task.originTaskId ? <Badge tone="info">前日から繰越</Badge> : null}
            {task.fulfilledByTaskId ? <Badge tone="info">前倒し消化済み</Badge> : null}
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-muted">
            <span>場所: {task.areaLabel || task.categoryLabel || "—"}</span>
            <span>担当: {task.assigneeName || task.position || "指定なし"}</span>
            <span
              className={cn(optimisticStatus === "overdue" && "font-bold text-danger-fg")}
            >
              {dueText ? `${dueText} まで` : "期限なし"}
            </span>
            <span>目安: {formatWorkload(task.estimatedMinutes)}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1 text-xs text-muted">
            <Camera className="h-3 w-3 shrink-0" aria-hidden />
            <span
              className={cn(needsPhotoLink && "font-bold text-warning-fg")}
            >
              {PHOTO_REQUIREMENT_LABELS[task.photoRequirement]}
              {task.photoCount > 0 ? ` ・ 写真${task.photoCount}枚` : needsPhotoLink ? " ・ 未添付" : ""}
            </span>
            {isDone && task.status === "done" && task.completedByName ? (
              <span className="font-bold text-success-fg">
                ・ ✓ {formatTimeJst(task.completedAt)} {task.completedByName}
              </span>
            ) : null}
          </div>
        </Link>

        <div className="flex w-32 shrink-0 flex-col items-end gap-1.5">
          <StatusBadge status={optimisticStatus} />

          {canQuickComplete ? (
            <button
              type="button"
              onClick={completeQuick}
              disabled={pending}
              aria-busy={pending}
              className="tap-lg flex w-full items-center justify-center gap-1 rounded-lg bg-primary-solid text-base font-bold text-white hover:bg-primary-solid-hover disabled:bg-border disabled:text-muted"
            >
              <Check className="h-5 w-5" aria-hidden />
              完了する
            </button>
          ) : null}

          {needsPhotoLink ? (
            <Link
              href={`/today/${task.id}`}
              className="tap-lg flex w-full items-center justify-center gap-1 rounded-lg bg-primary-solid text-center text-base font-bold text-white hover:bg-primary-solid-hover"
            >
              <Camera className="h-5 w-5" aria-hidden />
              写真を追加
            </Link>
          ) : null}

          {showOptionalPhotoLink ? (
            <Link
              href={`/today/${task.id}`}
              className="tap flex w-full items-center justify-center gap-1 rounded-lg border border-primary-border bg-surface text-xs font-bold text-primary-fg hover:bg-primary-subtle"
            >
              <Camera className="h-4 w-4" aria-hidden />
              写真付きで完了
            </Link>
          ) : null}

          {optimisticStatus === "pending" || optimisticStatus === "overdue" ? (
            <button
              type="button"
              onClick={start}
              disabled={pending}
              className="tap flex w-full items-center justify-center gap-1 rounded-lg text-xs font-bold text-muted hover:bg-background disabled:opacity-50"
            >
              <Play className="h-3 w-3" aria-hidden />
              開始のみ記録
            </button>
          ) : null}

          {optimisticStatus === "done" || optimisticStatus === "skipped" ? (
            <Link
              href={`/today/${task.id}`}
              className="tap flex w-full items-center justify-center gap-1 rounded-lg border border-border bg-surface text-center text-xs font-bold text-muted"
            >
              詳細
              <ChevronRight className="h-3 w-3" aria-hidden />
            </Link>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger-fg">
          {error}
        </p>
      ) : null}
    </div>
  );
}
