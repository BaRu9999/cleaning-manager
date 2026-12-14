import { isAdminOrCleaningLeader, requireMember } from "@/lib/auth/guard";
import { getTodayTasks } from "@/lib/data/tasks";
import { listAssignableUsers, listMasters } from "@/lib/data/masters";
import { getStoreSettings } from "@/lib/data/settings";
import { formatLongJp } from "@/lib/date/jst";
import { PageHeader } from "@/components/layout/PageHeader";
import { TodayTaskList, type TodayTaskRow } from "@/components/today/TodayTaskList";
import { RegenerateButton } from "@/components/today/RegenerateButton";
import { AddManualTask } from "@/components/today/AddManualTask";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const me = await requireMember();

  const canAddManualTask = isAdminOrCleaningLeader(me);
  const [{ date, tasks }, store, masters, users] = await Promise.all([
    getTodayTasks(),
    getStoreSettings(),
    canAddManualTask ? listMasters() : Promise.resolve([]),
    canAddManualTask ? listAssignableUsers() : Promise.resolve([]),
  ]);

  const rows: TodayTaskRow[] = tasks.map(toRow);

  return (
    <div>
      <PageHeader title="今日の清掃" description={formatLongJp(date)} />

      <TodayTaskList tasks={rows} myId={me.id} timeSlots={store.timeSlots} isAdmin={me.role === "admin"} />

      {canAddManualTask ? (
        <div className="mt-6 space-y-3">
          <AddManualTask
            masters={masters.map((m) => ({ id: m.id, name: m.name }))}
            users={users.map((u) => ({ id: u.id, name: u.displayName }))}
          />
          {tasks.length > 0 && me.role === "admin" ? (
            <div className="flex justify-center">
              <RegenerateButton label="不足分を生成（冪等）" />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function toRow(t: Awaited<ReturnType<typeof getTodayTasks>>["tasks"][number]): TodayTaskRow {
  return {
    id: t.id,
    masterName: t.masterName,
    areaLabel: t.areaLabel,
    categoryLabel: t.categoryLabel,
    position: t.position,
    assigneeName: t.assigneeName,
    assigneeId: t.assigneeId,
    status: t.status,
    dueAt: t.dueAt,
    fixedTime: t.fixedTime,
    estimatedMinutes: t.estimatedMinutes,
    priority: t.priority,
    photoRequirement: t.photoRequirement,
    photoCount: t.photoCount,
    completedAt: t.completedAt,
    completedByName: t.completedByName,
    originTaskId: t.originTaskId,
    fulfilledByTaskId: t.fulfilledByTaskId,
    timeSlot: t.timeSlot,
  };
}
