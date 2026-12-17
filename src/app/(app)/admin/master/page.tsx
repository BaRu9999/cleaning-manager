import Link from "next/link";
import { requireReportViewer } from "@/lib/auth/guard";
import { listMasters } from "@/lib/data/masters";
import { getStoreSettings } from "@/lib/data/settings";
import {
  FREQUENCY_LABELS,
  PHOTO_REQUIREMENT_LABELS,
} from "@/config/constants";
import { describeRule } from "@/lib/cleaning/recurrence";
import { slotLabel } from "@/lib/cleaning/slots";
import { formatWorkload } from "@/lib/cleaning/workload";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { MasterRowActions } from "@/components/master/MasterRowActions";
import { MasterDetailPanel } from "@/components/master/MasterDetailPanel";

export const dynamic = "force-dynamic";

type MasterRow = Awaited<ReturnType<typeof listMasters>>[number];

export default async function MasterListPage() {
  const me = await requireReportViewer();
  const [masters, store] = await Promise.all([
    listMasters({ includeInactive: true }),
    getStoreSettings(),
  ]);
  const isAdmin = me.role === "admin";

  function frequencyOf(m: MasterRow): string {
    return m.schedules.length
      ? m.schedules
          .map((s) =>
            describeRule({
              frequency: s.frequency,
              weekdays: s.weekdays,
              daysOfMonth: s.daysOfMonth,
              intervalDays: s.intervalDays,
              anchorDate: s.anchorDate,
            }),
          )
          .join(" / ")
      : "スケジュール未設定";
  }

  const columns: DataTableColumn<MasterRow>[] = [
    {
      key: "name",
      header: "清掃項目名",
      primary: true,
      render: (m) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {isAdmin ? (
            <Link href={`/admin/master/${m.id}`} className="font-bold text-primary-fg hover:underline">
              {m.name}
            </Link>
          ) : (
            <span className="font-bold text-slate-900">{m.name}</span>
          )}
          {m.priority === "high" ? <Badge tone="high">優先</Badge> : null}
          <div className="basis-full">
            <MasterDetailPanel
              master={m}
              frequencyText={frequencyOf(m)}
              slotTexts={m.schedules.map(
                (s) =>
                  slotLabel(s.timeSlot, store.timeSlots) +
                  (s.dueTime ? ` 〜${s.dueTime.slice(0, 5)}` : ""),
              )}
            />
          </div>
        </div>
      ),
    },
    {
      key: "area",
      header: "エリア",
      render: (m) =>
        (m.categoryName || "未分類") + (m.areaName ? ` / ${m.areaName}` : ""),
    },
    {
      key: "frequency",
      header: "実施頻度",
      render: (m) => frequencyOf(m),
    },
    {
      key: "slot",
      header: "時間帯・写真",
      render: (m) => (
        <div className="flex flex-wrap gap-1">
          {m.schedules.map((s) => (
            <Badge key={s.id} tone="info">
              {slotLabel(s.timeSlot, store.timeSlots)}
              {s.dueTime ? ` 〜${s.dueTime.slice(0, 5)}` : ""}
            </Badge>
          ))}
          <Badge tone="neutral">{PHOTO_REQUIREMENT_LABELS[m.photoRequirement]}</Badge>
          {m.estimatedMinutes != null ? (
            <Badge tone="neutral">{formatWorkload(m.estimatedMinutes)}</Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "assignee",
      header: "担当",
      render: (m) =>
        (m.position ? m.position : "指定なし") +
        (m.defaultAssigneeName ? `（${m.defaultAssigneeName}）` : ""),
    },
    {
      key: "active",
      header: "状態",
      render: (m) => (m.active ? <Badge tone="done">有効</Badge> : <Badge tone="skipped">無効</Badge>),
    },
    ...(isAdmin
      ? [
          {
            key: "actions",
            header: "操作",
            className: "text-right",
            render: (m: MasterRow) => (
              <MasterRowActions id={m.id} active={m.active} name={m.name} />
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="清掃項目マスタ"
        description="清掃名・場所・頻度・時間帯・担当・写真要否を登録します。ここで登録した内容から毎日の清掃タスクが自動生成されます。"
        action={
          <Link href="/admin/master/new">
            <Button size="sm">＋ 新規登録</Button>
          </Link>
        }
      />

      <DataTable
        columns={columns}
        rows={masters}
        rowKey={(m) => m.id}
        emptyMessage="清掃項目がまだありません。「新規登録」から最初の清掃項目を追加してください。"
      />

      <p className="mt-4 text-xs text-muted">
        頻度の種類: {Object.values(FREQUENCY_LABELS).join(" / ")}
      </p>
    </div>
  );
}
