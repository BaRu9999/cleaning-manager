import Link from "next/link";
import { Camera } from "lucide-react";
import type { CleaningTask, TimeSlotConfig } from "@/lib/types/domain";
import { formatInstantJst, formatLongJp } from "@/lib/date/jst";
import { groupBySlot, slotLabel } from "@/lib/cleaning/slots";
import { DAY_STATE_META, countDayStatuses, dayState } from "@/lib/cleaning/calendar-view";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { cn } from "@/lib/cn";
import { DAY_STATE_TEXT_CLASS } from "./MonthCalendarGrid";

/**
 * 清掃カレンダーの「選択日の詳細」（v2 Phase 2）。
 * データは既存 getHistory()（その日の CleaningTask）をそのまま表示整形するだけ。
 * 繰越は CleaningTask.originTaskId の有無で識別する。
 */
export function CalendarDayPanel({
  date,
  today,
  tasks,
  timeSlots,
  compact = false,
}: {
  date: string;
  today: string;
  tasks: CleaningTask[];
  timeSlots: TimeSlotConfig[];
  /** 月・週表示の下に出す場合は見出しを控えめにする */
  compact?: boolean;
}) {
  const c = countDayStatuses(tasks);
  const state = dayState(c);
  const carried = tasks.filter((t) => t.originTaskId).length;
  const groups = groupBySlot(tasks);

  return (
    <Card as="section">
      <CardHeader
        title={
          <span>
            {compact ? "選択日: " : ""}
            {formatLongJp(date)}
            {date === today ? <span className="ml-1 text-sm text-muted">（今日）</span> : null}
          </span>
        }
        subtitle={
          c.total > 0 ? (
            <span className={cn("font-bold", DAY_STATE_TEXT_CLASS[state])}>
              {DAY_STATE_META[state].symbol} {DAY_STATE_META[state].label}
            </span>
          ) : undefined
        }
        action={
          <Link
            href={`/admin/calendar/${date}`}
            className="tap inline-flex items-center rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-background"
          >
            詳細ページ
          </Link>
        }
      />
      <CardBody className="space-y-4">
        {tasks.length === 0 ? (
          <EmptyState
            compact
            title="この日の清掃タスクはありません"
            description={date > today ? "未来日はタスク生成前のため表示されません。" : undefined}
          />
        ) : (
          <>
            <ProgressBar done={c.done} total={c.planned} label={`${formatLongJp(date)}の完了率`} />
            <ul className="flex flex-wrap gap-1.5 text-sm" aria-label="状態の内訳">
              <li><Badge tone="neutral">予定 {c.total}件</Badge></li>
              <li><Badge tone="done">✓ 完了 {c.done}</Badge></li>
              <li><Badge tone="high">○ 未実施 {c.open}</Badge></li>
              {c.inProgress > 0 ? <li><Badge tone="info">▶ 実施中 {c.inProgress}</Badge></li> : null}
              <li><Badge tone="overdue">! 期限超過 {c.overdue}</Badge></li>
              {c.skipped > 0 ? <li><Badge tone="skipped">− スキップ {c.skipped}</Badge></li> : null}
              {carried > 0 ? <li><Badge tone="info">↪ 繰越 {carried}</Badge></li> : null}
            </ul>
            <p className="text-xs text-muted">完了率はスキップを除いた予定に対する完了の割合です。</p>

            {groups.map((g) => (
              <section key={g.key}>
                <h3 className="mb-1.5 text-sm font-bold text-slate-700">
                  {slotLabel(g.key, timeSlots)}
                  <span className="tabular ml-1 font-normal text-muted">（{g.items.length}件）</span>
                </h3>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {g.items.map((t) => (
                    <li key={t.id}>
                      <Link
                        href={`/today/${t.id}`}
                        className="tap flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-background"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="font-bold text-slate-800">{t.masterName}</span>
                            {t.originTaskId ? <Badge tone="info">↪ 繰越</Badge> : null}
                          </div>
                          <div className="text-xs text-slate-600">
                            {t.completedByName
                              ? `${formatInstantJst(t.completedAt)} ${t.completedByName}`
                              : [t.areaLabel || t.categoryLabel, t.assigneeName ? `担当 ${t.assigneeName}` : null]
                                  .filter(Boolean)
                                  .join(" ・ ")}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {t.photoCount > 0 ? (
                            <span className="tabular inline-flex items-center gap-0.5 text-xs text-slate-600">
                              <Camera className="h-3.5 w-3.5" aria-hidden />
                              <span className="sr-only">写真</span>
                              {t.photoCount}
                            </span>
                          ) : null}
                          <StatusBadge status={t.status} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </CardBody>
    </Card>
  );
}
