"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { Play, Wrench } from "lucide-react";
import { EQUIPMENT_SEVERITY_LABELS, type EquipmentSeverity } from "@/config/constants";
import {
  resolveEquipmentIssueAction,
  startEquipmentIssueAction,
} from "@/lib/data/equipment-issue-actions";
import { formatInstantJst } from "@/lib/date/jst";
import { cn } from "@/lib/cn";
import { ISSUE_STATUS_META, SEVERITY_META } from "@/lib/cleaning/equipment-issue-view";
import { TONE_ACCENT_CLASS, TONE_BADGE_CLASS } from "@/lib/ui/tone";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";

export interface EquipmentIssueCardData {
  id: string;
  reportedAt: string;
  reportedByName: string | null;
  /** 報告元の清掃タスク（あれば詳細へのリンクを出す） */
  taskId?: string | null;
  masterName: string | null;
  areaName: string | null;
  title: string;
  description: string | null;
  severity: EquipmentSeverity;
  status: "open" | "in_progress" | "resolved";
  photoSignedUrl?: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  resolutionNote: string | null;
}

// 状態・重要度は 記号 + 文字 + 色 で示す（high/critical は同じ赤系だが記号 ! / !! と文言で区別）。

export function EquipmentIssueCard({ issue }: { issue: EquipmentIssueCardData }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState("");
  // 「対応開始」はクリック直後に反映（失敗時は自動でissue.statusへ戻る＝ロールバック）
  const [optimisticStatus, setOptimisticStatus] = useOptimistic(issue.status);
  const statusMeta = ISSUE_STATUS_META[optimisticStatus];
  const severityMeta = SEVERITY_META[issue.severity];

  // router.refresh()はNext.jsのクライアントルーターが処理する前に画面上の他の
  // プリフェッチトラフィックと競合してハングする事例が確認されたため使わない。
  // status変更を確実に反映する必要があるためフルリロードする
  // （resolve()の失敗時のみ、入力済みの対応内容メモを残すため呼ばない）。

  function start() {
    setError(null);
    startTransition(async () => {
      setOptimisticStatus("in_progress");
      try {
        const res = await startEquipmentIssueAction(issue.id);
        if (!res.ok) {
          // 対応内容メモの入力はまだ無い時点のため、競合後の最新状態を見せる
          // ためにエラーメッセージを読めるよう少し待ってからリロードする。
          setError(res.error);
          setTimeout(() => window.location.reload(), 1500);
          return;
        }
        window.location.reload();
      } catch {
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  }

  function resolve() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await resolveEquipmentIssueAction(issue.id, note);
        if (!res.ok) {
          // 入力済みの対応内容メモ（note）を消さないためリロードしない。
          setError(res.error);
          return;
        }
        setResolving(false);
        window.location.reload();
      } catch {
        setError("通信エラーが発生しました。電波の良い場所でもう一度お試しください。");
      }
    });
  }

  return (
    <article
      aria-labelledby={`issue-${issue.id}-title`}
      className={cn(
        "rounded-xl border border-l-4 border-border bg-surface p-3 shadow-sm",
        TONE_ACCENT_CLASS[statusMeta.tone],
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold",
            TONE_BADGE_CLASS[statusMeta.tone],
          )}
        >
          <span aria-hidden>{statusMeta.symbol}</span>
          {statusMeta.label}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold",
            TONE_BADGE_CLASS[severityMeta.tone],
          )}
        >
          <span aria-hidden>{severityMeta.symbol}</span>
          重要度 {EQUIPMENT_SEVERITY_LABELS[issue.severity]}
        </span>
      </div>
      <h3 id={`issue-${issue.id}-title`} className="mt-1.5 text-base font-bold text-foreground">
        {issue.title}
      </h3>

      <dl className="mt-1.5 grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-1 text-sm">
        <dt className="text-muted">対象・場所</dt>
        <dd className="text-foreground">
          {[issue.areaName, issue.masterName].filter(Boolean).join(" / ") || "場所未指定"}
          {issue.taskId ? (
            <Link
              href={`/today/${issue.taskId}`}
              className="ml-2 inline-flex items-center text-sm font-bold text-primary-fg hover:underline"
            >
              清掃タスク →
            </Link>
          ) : null}
        </dd>
        <dt className="text-muted">報告</dt>
        <dd className="tabular text-foreground">
          {formatInstantJst(issue.reportedAt) ?? "—"} ・ {issue.reportedByName ?? "不明"}
        </dd>
        {issue.description ? (
          <>
            <dt className="text-muted">内容</dt>
            <dd className="whitespace-pre-wrap break-words text-foreground">{issue.description}</dd>
          </>
        ) : null}
      </dl>

      {issue.photoSignedUrl ? (
        <a
          href={issue.photoSignedUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block overflow-hidden rounded-lg border border-border"
          aria-label="設備異常の写真を拡大して開く"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={issue.photoSignedUrl} alt="" loading="lazy" className="h-32 w-32 object-cover" />
        </a>
      ) : null}

      {issue.status === "resolved" ? (
        <div className="mt-2 rounded-lg border border-success-border bg-success-subtle p-2 text-sm text-foreground">
          <span className="font-bold text-success-fg">
            <span aria-hidden>✓ </span>対応済み
          </span>{" "}
          <span className="tabular">{formatInstantJst(issue.resolvedAt) ?? ""}</span>{" "}
          {issue.resolvedByName ?? ""}
          {issue.resolutionNote ? (
            <p className="mt-1 whitespace-pre-wrap break-words">{issue.resolutionNote}</p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <Alert tone="danger" className="mt-2">
          {error}
        </Alert>
      ) : null}

      {optimisticStatus !== "resolved" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {optimisticStatus === "open" ? (
            <Button variant="secondary" onClick={start} disabled={pending}>
              <Play className="h-4 w-4" aria-hidden />
              対応開始
            </Button>
          ) : null}
          <Button
            onClick={() => setResolving((v) => !v)}
            disabled={pending}
            aria-expanded={resolving}
          >
            <Wrench className="h-4 w-4" aria-hidden />
            解決
          </Button>
        </div>
      ) : null}

      {resolving ? (
        <div className="mt-2 space-y-2">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="対応内容（任意）"
            aria-label="対応内容（任意）"
            rows={2}
          />
          <Button onClick={resolve} disabled={pending}>
            {pending ? "処理中…" : "解決として記録"}
          </Button>
        </div>
      ) : null}
    </article>
  );
}
