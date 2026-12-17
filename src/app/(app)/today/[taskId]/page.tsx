import { notFound } from "next/navigation";
import { CalendarClock, History, MapPin, Timer, User, type LucideIcon } from "lucide-react";
import { requireMember } from "@/lib/auth/guard";
import { getTask, getTaskLogs, getTaskPhotos } from "@/lib/data/tasks";
import { getMaster } from "@/lib/data/masters";
import { getStoreSettings } from "@/lib/data/settings";
import { PRIORITY_LABELS } from "@/config/constants";
import { formatLongJp, formatInstantJst } from "@/lib/date/jst";
import { slotLabel } from "@/lib/cleaning/slots";
import { formatWorkload } from "@/lib/cleaning/workload";
import { splitMethodSteps } from "@/lib/cleaning/task-detail-view";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { CompleteForm } from "@/components/today/CompleteForm";
import { PhotoRequirementBadge } from "@/components/today/PhotoRequirementBadge";
import { AdminTaskControls } from "@/components/today/AdminTaskControls";
import { LogTimeline } from "@/components/today/LogTimeline";

export const dynamic = "force-dynamic";

export default async function TaskDetailPage({
  params,
}: {
  params: Promise<{ taskId: string }>;
}) {
  const me = await requireMember();
  const { taskId } = await params;

  const task = await getTask(taskId);
  if (!task) notFound();

  const [photos, logs, store, master] = await Promise.all([
    getTaskPhotos(taskId),
    getTaskLogs(taskId),
    getStoreSettings(),
    task.masterId ? getMaster(task.masterId) : Promise.resolve(null),
  ]);

  const dueText = task.fixedTime
    ? `${task.fixedTime.slice(0, 5)}`
    : formatInstantJst(task.dueAt) ?? "期限なし";

  // 上部のメタ情報グリッド（現場で最初に確認する4項目）
  const primaryMeta: { icon: LucideIcon; label: string; value: string; emphasize?: boolean }[] = [
    { icon: MapPin, label: "場所", value: task.areaLabel || task.categoryLabel || "—" },
    {
      icon: CalendarClock,
      label: "期限",
      value: dueText,
      emphasize: task.status === "overdue",
    },
    { icon: User, label: "担当", value: task.assigneeName || task.position || "指定なし" },
    { icon: Timer, label: "所要時間の目安", value: formatWorkload(task.estimatedMinutes) },
  ];

  const secondaryMeta: [string, string][] = [
    ["日付", formatLongJp(task.taskDate)],
    ["時間帯", slotLabel(task.timeSlot, store.timeSlots)],
    ["優先度", PRIORITY_LABELS[task.priority]],
    ["種別", task.source === "manual" ? "手動追加" : "自動生成"],
  ];

  const steps = splitMethodSteps(master?.method);
  const hasHowTo = !!master && !!(master.description || master.method || master.supplies || master.notes);
  // 履歴画面（既存の /history）をこの清掃項目で絞り込んで開く
  const historyHref = task.masterId
    ? `/history?masterId=${encodeURIComponent(task.masterId)}`
    : `/history?q=${encodeURIComponent(task.masterName)}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title={task.masterName}
        back={{ href: "/today", label: "今日の清掃" }}
        action={
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {task.originTaskId ? <Badge tone="info">↪ 前日から繰越</Badge> : null}
            {task.fulfilledByTaskId ? <Badge tone="info">前倒し消化済み</Badge> : null}
            <StatusBadge status={task.status} />
          </div>
        }
      />

      <Card>
        <CardBody className="space-y-3">
          <dl className="grid grid-cols-2 gap-2">
            {primaryMeta.map(({ icon: Icon, label, value, emphasize }) => (
              <div
                key={label}
                className={
                  emphasize
                    ? "rounded-lg border border-danger-border bg-danger-subtle p-2.5"
                    : "rounded-lg border border-border bg-background p-2.5"
                }
              >
                <dt className="flex items-center gap-1 text-xs font-bold text-muted">
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {label}
                </dt>
                <dd
                  className={
                    emphasize
                      ? "mt-0.5 text-base font-bold text-danger-fg"
                      : "mt-0.5 text-base font-bold text-foreground"
                  }
                >
                  {value}
                  {emphasize ? <span className="ml-1 text-xs">（期限超過）</span> : null}
                </dd>
              </div>
            ))}
          </dl>

          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm sm:grid-cols-[auto_1fr_auto_1fr]">
            {secondaryMeta.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="font-bold text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>

          {/* 枚数・完了可否は下の写真欄（アップロードで即時更新）に出すため、ここは静的表示 */}
          <PhotoRequirementBadge requirement={task.photoRequirement} photoCount={null} />

          {task.status === "done" ? (
            <p className="rounded-lg border border-success-border bg-success-subtle p-2.5 text-sm text-foreground">
              <span className="font-bold text-success-fg">✓ 完了</span>{" "}
              {formatInstantJst(task.completedAt)} に {task.completedByName ?? "?"} が完了
              {task.actualMinutes != null ? `（${task.actualMinutes}分）` : ""}
              {task.wasOverdue ? " ・ 期限超過後の完了" : ""}
              {task.comment ? ` / ${task.comment}` : ""}
            </p>
          ) : null}
          {task.status === "skipped" && task.skipReason ? (
            <p className="rounded-lg border border-border bg-slate-100 p-2.5 text-sm text-slate-700">
              <span className="font-bold">⊘ スキップ理由:</span> {task.skipReason}
            </p>
          ) : null}

          {/* 履歴確認への導線（フルナビゲーションの通常リンク） */}
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <a
              href="#task-history"
              className="tap inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-background"
            >
              <History className="h-4 w-4" aria-hidden />
              このタスクの操作履歴
            </a>
            <a
              href={historyHref}
              className="tap inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-background"
            >
              <History className="h-4 w-4" aria-hidden />
              この清掃の過去の記録
            </a>
          </div>
        </CardBody>
      </Card>

      {master && hasHowTo ? (
        <Card>
          <CardHeader title="やり方" />
          <CardBody className="space-y-4 text-base">
            {master.description ? (
              <section>
                <h3 className="text-sm font-bold text-muted">内容</h3>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed">{master.description}</p>
              </section>
            ) : null}
            {steps.length > 0 ? (
              <section>
                <h3 className="text-sm font-bold text-muted">手順</h3>
                {steps.length > 1 ? (
                  <ol className="mt-2 space-y-2">
                    {steps.map((s, i) => (
                      <li key={i} className="flex gap-3">
                        <span
                          className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-bold text-white"
                          aria-hidden
                        >
                          {i + 1}
                        </span>
                        <span className="pt-0.5 leading-relaxed">
                          <span className="sr-only">手順{i + 1}: </span>
                          {s}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed">{steps[0]}</p>
                )}
              </section>
            ) : null}
            {master.supplies ? (
              <section>
                <h3 className="text-sm font-bold text-muted">洗剤・備品</h3>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed">{master.supplies}</p>
              </section>
            ) : null}
            {master.notes ? (
              <section className="rounded-lg border border-warning-border bg-warning-subtle p-3">
                <h3 className="text-sm font-bold text-warning-fg">備考・注意点</h3>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed">{master.notes}</p>
              </section>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      <CompleteForm
        taskId={task.id}
        taskDate={task.taskDate}
        status={task.status}
        photoRequirement={task.photoRequirement}
        canOperate={true}
        initialPhotos={photos.map((p) => ({ id: p.id, signedUrl: p.signedUrl ?? null }))}
        masterId={task.masterId}
        areaId={task.areaId}
        masterName={task.masterName}
        estimatedMinutes={task.estimatedMinutes}
      />

      {me.role === "admin" ? (
        <AdminTaskControls taskId={task.id} status={task.status} />
      ) : null}

      <Card as="section">
        <div id="task-history" className="scroll-mt-20">
          <CardHeader title="操作履歴" subtitle="開始・完了・繰越などの記録（新しい順）" />
        </div>
        <CardBody>
          <LogTimeline logs={logs} />
        </CardBody>
      </Card>
    </div>
  );
}
