import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { isAdminOrCleaningLeader, requireMember } from "@/lib/auth/guard";
import { getHistory, getPhotosForTasks } from "@/lib/data/tasks";
import { formatLongJp, formatInstantJst } from "@/lib/date/jst";
import { summarizeProgress } from "@/lib/cleaning/progress";
import { groupBySlot, slotLabel } from "@/lib/cleaning/slots";
import { getStoreSettings } from "@/lib/data/settings";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/Badge";
import { COMPLETION_DEFINITION, DefinitionNote } from "@/components/ui/DefinitionNote";
import { TodaySummary } from "@/components/today/TodaySummary";
import { PhotoThumbs } from "@/components/history/PhotoThumbs";

export const dynamic = "force-dynamic";

export default async function ReportDatePage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const me = await requireMember();
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();

  const [tasks, store] = await Promise.all([
    getHistory({ from: date, to: date, limit: 500 }),
    getStoreSettings(),
  ]);
  const photosByTask = await getPhotosForTasks(tasks.map((t) => t.id));
  const summary = summarizeProgress(tasks);
  const groups = groupBySlot(tasks);

  return (
    <div className="space-y-4">
      <PageHeader
        title={formatLongJp(date)}
        description="この日の清掃実施状況と写真"
        back={
          isAdminOrCleaningLeader(me)
            ? { href: `/reports?month=${date.slice(0, 7)}`, label: "完了レポート" }
            : { href: `/history?from=${date}&to=${date}`, label: "清掃履歴" }
        }
      />

      {tasks.length === 0 ? (
        <EmptyState
          title="この日の清掃タスクはありません"
          description="未来日、または生成前です。"
        />
      ) : (
        <>
          <TodaySummary summary={summary} title="この日の実施状況" />
          <DefinitionNote>
            集計対象はこの日に予定された清掃タスク {summary.total} 件です。{COMPLETION_DEFINITION}
          </DefinitionNote>
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`slot-${g.key}`}>
              <h2 id={`slot-${g.key}`} className="mb-2 text-base font-bold text-foreground">
                {slotLabel(g.key, store.timeSlots)}
                <span className="tabular ml-1.5 text-sm font-semibold text-muted">
                  {g.items.length}件
                </span>
              </h2>
              <ul className="space-y-1.5">
                {g.items.map((t) => {
                  const photos = photosByTask.get(t.id) ?? [];
                  const doneLine =
                    t.status === "done" && t.completedByName
                      ? `${formatInstantJst(t.completedAt) ?? ""} ${t.completedByName}`.trim()
                      : null;
                  const place = t.areaLabel || t.categoryLabel || "";
                  return (
                    <li
                      key={t.id}
                      className="rounded-xl border border-border bg-surface p-3 text-sm shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/today/${t.id}`}
                            className="font-bold text-foreground hover:underline"
                          >
                            {t.masterName}
                          </Link>
                          <div className="tabular mt-0.5 text-xs text-muted">
                            {[place, doneLine ? `実施 ${doneLine}` : null].filter(Boolean).join(" ・ ")}
                          </div>
                          {t.comment ? (
                            <p className="mt-1 flex items-start gap-1 text-xs text-foreground">
                              <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-label="コメント" />
                              <span className="min-w-0 break-words">{t.comment}</span>
                            </p>
                          ) : null}
                          {t.skipReason ? (
                            <p className="mt-1 text-xs text-foreground">スキップ理由: {t.skipReason}</p>
                          ) : null}
                        </div>
                        <div className="shrink-0">
                          <StatusBadge status={t.status} />
                        </div>
                      </div>
                      {photos.length > 0 ? (
                        <div className="mt-2">
                          <PhotoThumbs photos={photos} count={photos.length} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
