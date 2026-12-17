import Link from "next/link";
import { LayoutDashboard } from "lucide-react";
import { requireAdmin } from "@/lib/auth/guard";
import { listEquipmentIssues } from "@/lib/data/equipment-issues";
import {
  ISSUE_STATUS_META,
  ISSUE_STATUS_ORDER,
  countIssuesByStatus,
  sortIssuesForDisplay,
} from "@/lib/cleaning/equipment-issue-view";
import { cn } from "@/lib/cn";
import { TONE_TEXT_CLASS } from "@/lib/ui/tone";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { DefinitionNote } from "@/components/ui/DefinitionNote";
import { EquipmentIssueCard } from "@/components/admin/EquipmentIssueCard";

export const dynamic = "force-dynamic";

export default async function EquipmentIssuesPage() {
  await requireAdmin();
  const issues = await listEquipmentIssues();

  // 表示用の並び替え（取得条件は変更しない）
  const sorted = sortIssuesForDisplay(issues);
  const counts = countIssuesByStatus(issues);
  const unresolved = counts.open + counts.in_progress;

  return (
    <div className="space-y-4">
      <PageHeader
        title="設備異常"
        description="清掃中に見つかった設備の異常と対応状況です。未対応のものから順に表示します。"
        action={
          <Link
            href="/admin"
            className="tap inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 text-sm font-bold text-foreground hover:bg-background"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden />
            ダッシュボード
          </Link>
        }
      />

      {/* 状態別の件数（記号 + 文字 + 色）。各セクションへのアンカー */}
      <ul className="grid grid-cols-3 gap-2" aria-label="対応状況の件数">
        {ISSUE_STATUS_ORDER.map((status) => {
          const meta = ISSUE_STATUS_META[status];
          const n = counts[status];
          return (
            <li key={status}>
              <a
                href={n > 0 ? `#issues-${status}` : undefined}
                aria-disabled={n === 0 || undefined}
                className={cn(
                  "tap block rounded-xl border border-border bg-surface p-3 shadow-sm",
                  n > 0 && "hover:bg-background",
                )}
              >
                <span className={cn("flex items-center gap-1 text-xs font-bold", TONE_TEXT_CLASS[meta.tone])}>
                  <span aria-hidden>{meta.symbol}</span>
                  {meta.label}
                </span>
                <span
                  className={cn(
                    "tabular mt-1 block text-2xl font-bold leading-tight",
                    n > 0 && status !== "resolved" ? TONE_TEXT_CLASS[meta.tone] : "text-foreground",
                  )}
                >
                  {n}
                  <span className="ml-0.5 text-sm font-semibold text-muted">件</span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>

      {unresolved > 0 ? (
        <Alert tone={counts.open > 0 ? "danger" : "info"}>
          未解決（未対応・対応中）の設備異常 {unresolved} 件は、
          <Link href="/admin" className="font-bold text-primary-fg underline">
            ダッシュボード
          </Link>
          の「要対応」と「設備異常」カードにも表示されます。解決として記録すると表示から外れます。
        </Alert>
      ) : null}

      {issues.length === 0 ? (
        <EmptyState
          title="設備異常の報告はありません"
          description="スタッフが清掃中に発見した設備異常は、清掃タスクの詳細画面から報告されます。"
        />
      ) : (
        ISSUE_STATUS_ORDER.map((status) => {
          const list = sorted.filter((i) => i.status === status);
          const meta = ISSUE_STATUS_META[status];
          return (
            <section key={status} id={`issues-${status}`} aria-labelledby={`issues-${status}-h`} className="scroll-mt-20">
              <h2
                id={`issues-${status}-h`}
                className="mb-2 flex items-center gap-1.5 text-base font-bold text-foreground"
              >
                <span aria-hidden className={TONE_TEXT_CLASS[meta.tone]}>
                  {meta.symbol}
                </span>
                {meta.label}
                <span className="tabular text-sm font-semibold text-muted">{list.length}件</span>
              </h2>
              {list.length === 0 ? (
                <EmptyState compact title={`${meta.label}の設備異常はありません`} />
              ) : (
                <div className="space-y-2">
                  {list.map((issue) => (
                    <EquipmentIssueCard
                      key={issue.id}
                      issue={{
                        id: issue.id,
                        reportedAt: issue.reportedAt,
                        reportedByName: issue.reportedByName,
                        taskId: issue.taskId,
                        masterName: issue.masterName,
                        areaName: issue.areaName,
                        title: issue.title,
                        description: issue.description,
                        severity: issue.severity,
                        status: issue.status,
                        photoSignedUrl: issue.photoSignedUrl,
                        resolvedAt: issue.resolvedAt,
                        resolvedByName: issue.resolvedByName,
                        resolutionNote: issue.resolutionNote,
                      }}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}

      <DefinitionNote>
        並び順: 未対応 → 対応中 → 対応済み。未対応・対応中は重要度の高い順（同じ重要度は報告の古い順）、対応済みは解決の新しい順です。
        写真はタップすると拡大表示します。
      </DefinitionNote>
    </div>
  );
}
