import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Clock,
  Minus,
  PlayCircle,
  TrendingDown,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { requireAdmin } from "@/lib/auth/guard";
import { WEEKDAY_LABELS } from "@/config/constants";
import { getStatTasks, startOfWeekMon } from "@/lib/data/stats-data";
import { getTasksForDate } from "@/lib/data/tasks";
import { getEquipmentIssueOpenCount } from "@/lib/data/equipment-issues";
import { addDays, formatLongJp, formatShortJp, jstDateString, startOfMonth } from "@/lib/date/jst";
import {
  completionByArea,
  implementationByStaff,
  missRanking,
  missedByWeekday,
  overallCompletion,
  type Completion,
} from "@/lib/cleaning/stats";
import { computeStaffWorkload } from "@/lib/cleaning/workload";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { KPICard } from "@/components/ui/KPICard";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/Badge";
import { COMPLETION_DEFINITION, DefinitionNote } from "@/components/ui/DefinitionNote";
import {
  ATTENTION_KIND_LABEL,
  summarizeAttention,
  type AttentionKind,
} from "@/lib/cleaning/attention-list";
import { MiniBar } from "@/components/ui/ProgressBar";
import { RegenerateButton } from "@/components/today/RegenerateButton";
import { compareRate, formatPoints } from "@/lib/ui/compare";
import { cn } from "@/lib/cn";
import { TONE_BAR_CLASS, type Tone } from "@/lib/ui/tone";

export const dynamic = "force-dynamic";

function rateTone(rate: number): Tone {
  return rate >= 90 ? "success" : rate >= 70 ? "warning" : "danger";
}

const ATTENTION_KIND_ORDER: AttentionKind[] = ["overdue", "high", "unassigned", "carriedOver"];

const ATTENTION_CHIP_CLASS: Record<AttentionKind, string> = {
  overdue: "border-danger-border bg-danger-subtle text-danger-fg",
  high: "border-warning-border bg-warning-subtle text-warning-fg",
  unassigned: "border-border bg-surface text-muted",
  carriedOver: "border-info-border bg-info-subtle text-info-fg",
};

/** 2時点比較の差分表示（色だけに頼らずアイコン＋符号付きテキストで示す） */
function DeltaText({ current, previous }: { current: Completion; previous: Completion }) {
  const d = compareRate(current, previous);
  if (d.points == null || d.direction == null) {
    return <span className="text-muted">比較データなし</span>;
  }
  const Icon = d.direction === "up" ? TrendingUp : d.direction === "down" ? TrendingDown : Minus;
  const cls =
    d.direction === "up" ? "text-success-fg" : d.direction === "down" ? "text-danger-fg" : "text-muted";
  return (
    <span className={cn("inline-flex items-center gap-1 font-bold", cls)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {d.direction === "up" ? "改善" : d.direction === "down" ? "低下" : "横ばい"} {formatPoints(d.points)}
    </span>
  );
}

/** 2時点の完了率を同じ尺度（0-100%）の横棒で並べる */
function CompareRow({
  label,
  period,
  c,
  emphasis,
}: {
  label: string;
  period: string;
  c: Completion;
  emphasis?: boolean;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className={cn("min-w-0 break-words font-bold", emphasis ? "text-foreground" : "text-muted")}>
          {label}
          <span className="ml-1 text-xs font-normal text-muted">{period}</span>
        </span>
        <span className="tabular whitespace-nowrap">
          <span className={cn("font-bold", emphasis ? "text-xl text-foreground" : "text-base text-muted")}>
            {c.planned > 0 ? `${c.rate}%` : "—"}
          </span>
          <span className="ml-1 text-xs text-muted">
            ({c.done}/{c.planned})
          </span>
        </span>
      </div>
      <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-background" aria-hidden>
        <div
          className={cn("h-full rounded-full", emphasis ? TONE_BAR_CLASS[rateTone(c.rate)] : "bg-muted")}
          style={{ width: `${c.planned > 0 ? Math.min(100, c.rate) : 0}%` }}
        />
      </div>
    </div>
  );
}

export default async function AdminDashboardPage() {
  await requireAdmin();

  const today = jstDateString();
  const weekStart = startOfWeekMon(today);
  const monthStart = startOfMonth(today);
  // 2時点比較: 確定済みの日（昨日まで）同士で比べ、進行中の本日分による偏りを避ける
  const recentTo = addDays(today, -1);
  const recentFrom = addDays(today, -7);
  const prevTo = addDays(today, -8);
  const prevFrom = addDays(today, -14);
  const rangeFrom = [weekStart, monthStart, prevFrom].sort()[0]!;

  const [tasks, todayFullTasks, equipmentOpenCount] = await Promise.all([
    getStatTasks(rangeFrom, today),
    getTasksForDate(today),
    getEquipmentIssueOpenCount(),
  ]);
  const todayTasks = tasks.filter((t) => t.taskDate === today);
  const weekTasks = tasks.filter((t) => t.taskDate >= weekStart);
  const monthTasks = tasks.filter((t) => t.taskDate >= monthStart);
  const recentTasks = tasks.filter((t) => t.taskDate >= recentFrom && t.taskDate <= recentTo);
  const prevTasks = tasks.filter((t) => t.taskDate >= prevFrom && t.taskDate <= prevTo);

  const todayC = overallCompletion(todayTasks);
  const weekC = overallCompletion(weekTasks);
  const monthC = overallCompletion(monthTasks);
  const recentC = overallCompletion(recentTasks);
  const prevC = overallCompletion(prevTasks);

  const todayPending = todayTasks.filter((t) => t.status === "pending").length;
  const todayOverdue = todayTasks.filter((t) => t.status === "overdue").length;
  const todayInProgress = todayFullTasks.filter((t) => t.status === "in_progress").length;
  const plannedMinutes = todayFullTasks
    .filter((t) => t.status !== "skipped")
    .reduce((s, t) => s + (t.estimatedMinutes ?? 0), 0);
  const doneActualMinutes = todayFullTasks
    .filter((t) => t.status === "done")
    .reduce((s, t) => s + (t.actualMinutes ?? 0), 0);
  const pulledForwardToday = todayFullTasks.filter((t) => t.fulfilledByTaskId).length;
  const todayWorkload = computeStaffWorkload(
    todayFullTasks.map((t) => ({
      assigneeId: t.assigneeId,
      assigneeName: t.assigneeName,
      estimatedMinutes: t.estimatedMinutes,
      status: t.status,
    })),
  );
  const maxWorkloadMinutes = Math.max(1, ...todayWorkload.map((w) => w.totalMinutes));

  const byArea = completionByArea(monthTasks).slice(0, 10);
  const byStaff = implementationByStaff(monthTasks).slice(0, 10);
  const byWeekday = missedByWeekday(monthTasks);
  const maxStaff = Math.max(1, ...byStaff.map((s) => s.done));
  const maxMissedWd = Math.max(1, ...byWeekday.map((w) => w.missed));
  const ranking = missRanking(monthTasks, { minPlanned: 3 }).slice(0, 5);
  const attention = summarizeAttention(todayFullTasks);
  const attentionShown = attention.items.slice(0, 8);
  const attentionTotal = attention.total + (equipmentOpenCount > 0 ? 1 : 0);

  return (
    <div className="min-w-0 space-y-4">
      <PageHeader
        title="管理ダッシュボード"
        description={`${formatLongJp(today)} 時点。今週 ${weekStart}〜 / 今月 ${monthStart}〜`}
        action={<RegenerateButton label="本日分を生成" />}
      />

      {/* 1. 要対応（最優先）: 期限超過・優先度高・未割当・繰越・設備異常を1か所に集約し、
          各項目から対象へ直接移動できるようにする */}
      <Card
        as="section"
        className={cn(attentionTotal > 0 && "border-l-4 border-l-danger-solid")}
      >
        <CardHeader
          title={
            <span className="inline-flex items-center gap-1.5">
              {attentionTotal > 0 ? (
                <AlertCircle className="h-4 w-4 text-danger-fg" aria-hidden />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-success-fg" aria-hidden />
              )}
              要対応一覧（{attentionTotal}件）
            </span>
          }
          subtitle="期限超過・優先度「高」の未完了・未割当・繰越・未対応の設備異常"
          action={
            <Link
              href="/today"
              className="tap inline-flex items-center text-xs font-bold text-primary-fg hover:underline"
            >
              今日の清掃 →
            </Link>
          }
        />
        <CardBody>
          {attentionTotal === 0 ? (
            <EmptyState
              compact
              title="要対応の項目はありません"
              description="期限超過・優先度「高」の未完了・未割当・繰越・設備異常は現在ありません。"
            />
          ) : (
            <>
              <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="理由別の件数">
                {ATTENTION_KIND_ORDER.filter((k) => attention.counts[k] > 0).map((k) => (
                  <li
                    key={k}
                    className={cn(
                      "tabular rounded-md border px-2 py-0.5 text-xs font-bold",
                      ATTENTION_CHIP_CLASS[k],
                    )}
                  >
                    {ATTENTION_KIND_LABEL[k]} {attention.counts[k]}件
                  </li>
                ))}
                {equipmentOpenCount > 0 ? (
                  <li className="tabular rounded-md border border-danger-border bg-danger-subtle px-2 py-0.5 text-xs font-bold text-danger-fg">
                    設備異常 {equipmentOpenCount}件
                  </li>
                ) : null}
              </ul>
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5 xl:grid-cols-2">
                {equipmentOpenCount > 0 ? (
                  <li className="min-w-0">
                    <Link
                      href="/admin/equipment-issues"
                      className="flex min-h-12 min-w-0 items-center gap-2 rounded-lg border border-danger-border bg-danger-subtle px-3 py-2 text-sm hover:border-danger-solid"
                    >
                      <Wrench className="h-4 w-4 shrink-0 text-danger-fg" aria-hidden />
                      <span className="flex-1 font-bold text-foreground">
                        未対応の設備異常 {equipmentOpenCount} 件
                      </span>
                      <span className="text-xs font-bold text-danger-fg">確認する →</span>
                    </Link>
                  </li>
                ) : null}
                {attentionShown.map(({ task, kinds }) => (
                  <li key={task.id} className="min-w-0">
                    <Link
                      href={`/today/${task.id}`}
                      className="flex min-h-12 min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm hover:border-muted"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold text-foreground">
                          {task.masterName}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {(task.categoryLabel || "未分類") +
                            (task.areaLabel ? ` / ${task.areaLabel}` : "") +
                            ` ・ 担当: ${task.assigneeName ?? "未割当"}` +
                            " ・ " +
                            kinds.map((k) => ATTENTION_KIND_LABEL[k]).join("・")}
                        </span>
                      </span>
                      <StatusBadge status={task.status} />
                    </Link>
                  </li>
                ))}
              </ul>
              {attention.total > attentionShown.length ? (
                <p className="pt-2 text-center">
                  <Link
                    href="/today"
                    className="tap inline-flex items-center text-sm font-bold text-primary-fg hover:underline"
                  >
                    残り {attention.total - attentionShown.length} 件を今日の清掃で確認する →
                  </Link>
                </p>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>

      {/* 2. 本日のKPI（最も参照頻度が高い） */}
      <section aria-label="本日の指標" className="grid grid-cols-2 gap-2 [&>*]:min-w-0 lg:grid-cols-4">
        <KPICard
          label="今日の完了率"
          value={todayC.rate}
          unit="%"
          tone={rateTone(todayC.rate)}
          priority="attention"
          icon={CheckCircle2}
          sub={`${todayC.done}/${todayC.planned}`}
          href="/today"
        />
        <KPICard
          label="本日の未実施"
          value={todayPending}
          unit="件"
          tone={todayPending > 0 ? "warning" : "success"}
          priority={todayPending > 0 ? "attention" : "normal"}
          icon={Circle}
          href="/today"
        />
        <KPICard
          label="本日の期限超過"
          value={todayOverdue}
          unit="件"
          tone={todayOverdue > 0 ? "danger" : "success"}
          priority={todayOverdue > 0 ? "attention" : "normal"}
          icon={AlertCircle}
          href="/today"
        />
        <KPICard
          label="設備異常"
          value={equipmentOpenCount}
          unit="件"
          tone={equipmentOpenCount > 0 ? "danger" : "success"}
          priority={equipmentOpenCount > 0 ? "attention" : "normal"}
          icon={Wrench}
          sub="未対応"
          href="/admin/equipment-issues"
        />
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 [&>*]:min-w-0 lg:grid-cols-5">
        {/* 3. 2時点比較（既存の完了率を2期間で算出して並べるだけ。日別推移は扱わない） */}
        <Card as="section" className="lg:col-span-2">
          <CardHeader
            title="完了率の比較"
            subtitle="確定済みの日（昨日まで）の直近7日と、その前の7日"
            action={
              <Link
                href="/admin/analysis"
                className="tap inline-flex items-center text-xs font-bold text-primary-fg hover:underline"
              >
                分析 →
              </Link>
            }
          />
          <CardBody className="space-y-3">
            <CompareRow
              label="直近7日"
              period={`${formatShortJp(recentFrom)}〜${formatShortJp(recentTo)}`}
              c={recentC}
              emphasis
            />
            <CompareRow
              label="前の7日"
              period={`${formatShortJp(prevFrom)}〜${formatShortJp(prevTo)}`}
              c={prevC}
            />
            <p className="tabular text-sm">
              前の7日比: <DeltaText current={recentC} previous={prevC} />
            </p>
          </CardBody>
        </Card>

        {/* 4. 週次・月次・補足（毎日の優先確認事項ではないため控えめに表示） */}
        <section aria-label="週次・月次の指標" className="grid grid-cols-2 gap-2 [&>*]:min-w-0 sm:grid-cols-3 lg:col-span-3">
          <KPICard label="今週の完了率" value={weekC.rate} unit="%" tone={rateTone(weekC.rate)} sub={`${weekC.done}/${weekC.planned}`} href="/admin/analysis" />
          <KPICard label="今月の完了率" value={monthC.rate} unit="%" tone={rateTone(monthC.rate)} sub={`${monthC.done}/${monthC.planned}`} href="/admin/analysis" />
          <KPICard label="今月の未実施" value={monthC.missed} unit="件" tone={monthC.missed > 0 ? "warning" : "success"} />
          <KPICard label="本日 実施中" value={todayInProgress} unit="件" icon={PlayCircle} />
          <KPICard label="予定清掃時間" value={plannedMinutes} unit="分" icon={Clock} />
          <KPICard label="完了済実績時間" value={doneActualMinutes} unit="分" icon={Clock} />
        </section>
      </div>
      <DefinitionNote>{COMPLETION_DEFINITION}</DefinitionNote>
      {pulledForwardToday > 0 ? (
        <Alert tone="info" title={`前倒し消化が ${pulledForwardToday} 件あります`}>
          予定日より前に同じ清掃が実施済みのため、自動で完了扱いになっています。
          <Link href="/today" className="ml-1 font-bold hover:underline">
            確認する →
          </Link>
        </Alert>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 [&>*]:min-w-0 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="本日のスタッフ負荷"
            subtitle="推定作業時間の合計。偏りがあれば「出勤・清掃割当」で調整できます。"
            action={
              <Link
                href="/admin/assignments"
                className="tap inline-flex items-center text-xs font-bold text-primary-fg hover:underline"
              >
                出勤・割当 →
              </Link>
            }
          />
          <CardBody className="space-y-1.5">
            {todayWorkload.length === 0 ? (
              <EmptyState compact title="本日の担当割当がまだありません" description="「出勤・清掃割当」から担当を割り当ててください。" />
            ) : (
              todayWorkload.map((w) => (
                <MiniBar
                  key={w.staffId}
                  label={`${w.staffName}（${w.count}件）`}
                  value={w.totalMinutes}
                  max={maxWorkloadMinutes}
                  suffix="分"
                />
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="清掃漏れ分析（今月）"
            subtitle="よく忘れられている清掃 上位5件"
            action={
              <Link
                href="/admin/analysis"
                className="tap inline-flex items-center text-xs font-bold text-primary-fg hover:underline"
              >
                詳細 →
              </Link>
            }
          />
          <CardBody>
            {ranking.length === 0 ? (
              <EmptyState compact title="対象データがまだありません" description="今月の予定が3件以上ある清掃項目が対象です。" />
            ) : (
              <ol className="space-y-1.5">
                {ranking.map((r, i) => (
                  <li key={r.masterId ?? r.masterName} className="flex items-center gap-2 text-sm">
                    <span className="w-5 text-right font-bold text-muted">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{r.masterName}</span>
                    <span className="tabular font-bold text-danger-fg">未実施 {r.missRate}%</span>
                    <span className="tabular text-xs text-muted">
                      ({r.missed}/{r.planned})
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="清掃場所別 完了率（今月）" subtitle="低い順" />
        <CardBody className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1.5 [&>*]:min-w-0 lg:grid-cols-2">
          {byArea.length === 0 ? (
            <EmptyState compact title="データがありません" />
          ) : (
            byArea.map((a) => (
              <MiniBar
                key={a.key}
                label={a.label}
                value={a.rate}
                max={100}
                suffix="%"
                tone={TONE_BAR_CLASS[rateTone(a.rate)]}
              />
            ))
          )}
        </CardBody>
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 [&>*]:min-w-0 lg:grid-cols-2">
        <Card>
          <CardHeader title="スタッフ別 実施数（今月）" />
          <CardBody className="space-y-1.5">
            {byStaff.length === 0 ? (
              <EmptyState compact title="データがありません" />
            ) : (
              byStaff.map((s) => (
                <MiniBar key={s.id} label={s.name} value={s.done} max={maxStaff} suffix="件" />
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="曜日別 未実施件数（今月）" />
          <CardBody className="space-y-1.5">
            {byWeekday.map((w) => (
              <MiniBar
                key={w.weekday}
                label={`${WEEKDAY_LABELS[w.weekday]}曜`}
                value={w.missed}
                max={maxMissedWd}
                suffix="件"
                tone="bg-danger-solid"
              />
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
