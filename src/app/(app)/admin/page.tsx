import Link from "next/link";
import { AlertCircle, CheckCircle2, Circle, Clock, PlayCircle, Wrench } from "lucide-react";
import { requireAdmin } from "@/lib/auth/guard";
import { WEEKDAY_LABELS } from "@/config/constants";
import { getStatTasks, startOfWeekMon } from "@/lib/data/stats-data";
import { getTasksForDate } from "@/lib/data/tasks";
import { getEquipmentIssueOpenCount } from "@/lib/data/equipment-issues";
import { formatLongJp, jstDateString, startOfMonth } from "@/lib/date/jst";
import {
  completionByArea,
  implementationByStaff,
  missRanking,
  missedByWeekday,
  overallCompletion,
} from "@/lib/cleaning/stats";
import { computeStaffWorkload } from "@/lib/cleaning/workload";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { KPICard } from "@/components/ui/KPICard";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/Badge";
import {
  COMPLETION_DEFINITION,
  DefinitionNote,
} from "@/components/ui/DefinitionNote";
import {
  ATTENTION_KIND_LABEL,
  summarizeAttention,
} from "@/lib/cleaning/attention-list";
import { MiniBar } from "@/components/ui/ProgressBar";
import { RegenerateButton } from "@/components/today/RegenerateButton";
import type { Tone } from "@/lib/ui/tone";

export const dynamic = "force-dynamic";

function rateTone(rate: number): Tone {
  return rate >= 90 ? "success" : rate >= 70 ? "warning" : "danger";
}

export default async function AdminDashboardPage() {
  await requireAdmin();

  const today = jstDateString();
  const weekStart = startOfWeekMon(today);
  const monthStart = startOfMonth(today);
  const rangeFrom = weekStart < monthStart ? weekStart : monthStart;

  const [tasks, todayFullTasks, equipmentOpenCount] = await Promise.all([
    getStatTasks(rangeFrom, today),
    getTasksForDate(today),
    getEquipmentIssueOpenCount(),
  ]);
  const todayTasks = tasks.filter((t) => t.taskDate === today);
  const weekTasks = tasks.filter((t) => t.taskDate >= weekStart);
  const monthTasks = tasks.filter((t) => t.taskDate >= monthStart);

  const todayC = overallCompletion(todayTasks);
  const weekC = overallCompletion(weekTasks);
  const monthC = overallCompletion(monthTasks);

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

  return (
    <div className="space-y-4">
      <PageHeader
        title="管理ダッシュボード"
        description={`${formatLongJp(today)} 時点。今週 ${weekStart}〜 / 今月 ${monthStart}〜`}
        action={<RegenerateButton label="本日分を生成" />}
      />

      {/* 要対応一覧: 期限超過・優先度高・未割当・繰越・設備異常を1か所に集約し、
          各項目から対象へ直接移動できるようにする（案1 第2フェーズ） */}
      <Card>
        <CardHeader
          title={`要対応一覧（${attention.total + (equipmentOpenCount > 0 ? 1 : 0)}件）`}
          subtitle="期限超過・優先度「高」の未完了・未割当・繰越・未対応の設備異常"
          action={
            <Link href="/today" className="text-xs font-bold text-slate-500 hover:underline">
              今日の清掃 →
            </Link>
          }
        />
        <CardBody>
          {attention.total === 0 && equipmentOpenCount === 0 ? (
            <EmptyState
              compact
              title="要対応の項目はありません"
              description="期限超過・優先度「高」の未完了・未割当・繰越・設備異常は現在ありません。"
            />
          ) : (
            <ul className="space-y-1.5">
              {equipmentOpenCount > 0 ? (
                <li>
                  <Link
                    href="/admin/equipment-issues"
                    className="flex min-h-12 items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm hover:border-red-300"
                  >
                    <Wrench className="h-4 w-4 shrink-0 text-red-700" aria-hidden />
                    <span className="flex-1 font-bold text-slate-900">
                      未対応の設備異常 {equipmentOpenCount} 件
                    </span>
                    <span className="text-xs font-bold text-red-700">確認する →</span>
                  </Link>
                </li>
              ) : null}
              {attentionShown.map(({ task, kinds }) => (
                <li key={task.id}>
                  <Link
                    href={`/today/${task.id}`}
                    className="flex min-h-12 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:border-slate-300"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-slate-900">
                        {task.masterName}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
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
              {attention.total > attentionShown.length ? (
                <li className="pt-1 text-center">
                  <Link href="/today" className="text-sm font-bold hover:underline">
                    残り {attention.total - attentionShown.length} 件を今日の清掃で確認する →
                  </Link>
                </li>
              ) : null}
            </ul>
          )}
        </CardBody>
      </Card>

      {/* 本日のKPI（最も参照頻度が高い＝優先度を上げて表示） */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
      </div>

      {/* 週次・月次・補足情報（毎日の優先確認事項ではないため控えめに表示） */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <KPICard label="今週の完了率" value={weekC.rate} unit="%" tone={rateTone(weekC.rate)} sub={`${weekC.done}/${weekC.planned}`} href="/admin/analysis" />
        <KPICard label="今月の完了率" value={monthC.rate} unit="%" tone={rateTone(monthC.rate)} sub={`${monthC.done}/${monthC.planned}`} href="/admin/analysis" />
        <KPICard label="今月の未実施" value={monthC.missed} unit="件" tone={monthC.missed > 0 ? "warning" : "success"} />
        <KPICard label="本日 実施中" value={todayInProgress} unit="件" icon={PlayCircle} />
        <KPICard label="予定清掃時間" value={plannedMinutes} unit="分" icon={Clock} />
        <KPICard label="完了済実績時間" value={doneActualMinutes} unit="分" tone="info" icon={Clock} />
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

      <Card>
        <CardHeader
          title="本日のスタッフ負荷"
          subtitle="推定作業時間の合計。偏りがあれば「出勤・清掃割当」で調整できます。"
          action={
            <Link href="/admin/assignments" className="text-xs font-bold text-slate-500 hover:underline">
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
            <Link href="/admin/analysis" className="text-xs font-bold text-slate-500 hover:underline">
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
                  <span className="w-5 text-right font-bold text-slate-400">{i + 1}</span>
                  <span className="flex-1 truncate">{r.masterName}</span>
                  <span className="tabular font-bold text-red-700">未実施 {r.missRate}%</span>
                  <span className="tabular text-xs text-slate-500">
                    ({r.missed}/{r.planned})
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="清掃場所別 完了率（今月）" subtitle="低い順" />
        <CardBody className="space-y-1.5">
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
                tone={a.rate >= 90 ? "bg-emerald-500" : a.rate >= 70 ? "bg-amber-500" : "bg-red-500"}
              />
            ))
          )}
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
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
                tone="bg-red-400"
              />
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
