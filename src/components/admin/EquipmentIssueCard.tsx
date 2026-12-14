"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Play, Wrench } from "lucide-react";
import { EQUIPMENT_SEVERITY_LABELS, type EquipmentSeverity } from "@/config/constants";
import {
  resolveEquipmentIssueAction,
  startEquipmentIssueAction,
} from "@/lib/data/equipment-issue-actions";
import { formatInstantJst } from "@/lib/date/jst";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";

export interface EquipmentIssueCardData {
  id: string;
  reportedAt: string;
  reportedByName: string | null;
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

// Badge 自身のトーン（タスク状態と共用）を転用。high/critical は見た目は同じ赤になるが、
// ラベル文言（高/重大）で区別する（色だけに依存しない）。
const SEVERITY_BADGE_TONE: Record<EquipmentSeverity, "neutral" | "high" | "overdue"> = {
  low: "neutral",
  medium: "high",
  high: "overdue",
  critical: "overdue",
};

export function EquipmentIssueCard({ issue }: { issue: EquipmentIssueCardData }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState("");
  // 「対応開始」はクリック直後に反映（失敗時は自動でissue.statusへ戻る＝ロールバック）
  const [optimisticStatus, setOptimisticStatus] = useOptimistic(issue.status);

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
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={SEVERITY_BADGE_TONE[issue.severity]}>
              {EQUIPMENT_SEVERITY_LABELS[issue.severity]}
            </Badge>
            <span className="text-base font-bold text-slate-900">{issue.title}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {[issue.areaName, issue.masterName].filter(Boolean).join(" / ") || "場所未指定"} ・{" "}
            {issue.reportedByName ?? "不明"} ・ {formatInstantJst(issue.reportedAt)}
          </div>
          {issue.description ? (
            <p className="mt-1 text-sm text-slate-700">{issue.description}</p>
          ) : null}
          {issue.photoSignedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={issue.photoSignedUrl}
              alt="設備異常の写真"
              className="mt-2 h-32 w-32 rounded-lg object-cover"
            />
          ) : null}
          {issue.status === "resolved" ? (
            <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
              {formatInstantJst(issue.resolvedAt)} {issue.resolvedByName} が解決
              {issue.resolutionNote ? ` ／ ${issue.resolutionNote}` : ""}
            </p>
          ) : null}
        </div>
      </div>

      {error ? (
        <Alert tone="danger" className="mt-2">
          {error}
        </Alert>
      ) : null}

      {optimisticStatus !== "resolved" ? (
        <div className="mt-3 flex gap-2">
          {optimisticStatus === "open" ? (
            <Button size="sm" variant="secondary" onClick={start} disabled={pending}>
              <Play className="h-3.5 w-3.5" aria-hidden />
              対応開始
            </Button>
          ) : null}
          <Button size="sm" onClick={() => setResolving((v) => !v)} disabled={pending}>
            <Wrench className="h-3.5 w-3.5" aria-hidden />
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
            rows={2}
          />
          <Button size="sm" onClick={resolve} disabled={pending}>
            {pending ? "処理中…" : "解決として記録"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
