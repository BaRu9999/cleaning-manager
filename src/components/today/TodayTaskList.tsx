"use client";

import { useEffect, useState } from "react";
import { AlertCircle, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import type { TimeSlotConfig, TimeSlotKey } from "@/config/constants";
import { summarizeProgress } from "@/lib/cleaning/progress";
import { groupBySlot, slotLabel } from "@/lib/cleaning/slots";
import {
  filterTodayTasks,
  isAttentionTask,
  isFinishedTask,
  sortTodayTasks,
  splitPriorityQueue,
  type TodayFilter,
} from "@/lib/cleaning/today-view";
import { EmptyState } from "@/components/ui/EmptyState";
import { FlashToast } from "@/components/ui/Toast";
import { TodaySummary } from "./TodaySummary";
import { TaskCard, type TaskCardData } from "./TaskCard";
import { RegenerateButton } from "./RegenerateButton";

export interface TodayTaskRow extends TaskCardData {
  assigneeId: string | null;
  timeSlot: TimeSlotKey;
}

const FILTER_STORAGE_KEY = "today-filter";

const FILTERS: { key: TodayFilter; label: string }[] = [
  { key: "all", label: "すべて" },
  { key: "mine", label: "自分の担当" },
  { key: "attention", label: "要対応" },
];

/**
 * 「今日の清掃」の一覧本体（フィルタ切替・進捗・時間帯グループ表示）。
 * 案1 最小改修型: 要対応フィルタ追加、グループ内の優先表示順、
 * 完了・スキップ済みの折りたたみ、フィルタ選択の保持（sessionStorage）。
 * 完了後のフルリロードでもフィルタが戻らないようにするのが目的で、
 * サーバー状態や業務処理には関与しない。
 */
export function TodayTaskList({
  tasks,
  myId,
  timeSlots,
  isAdmin,
}: {
  tasks: TodayTaskRow[];
  myId: string;
  timeSlots: TimeSlotConfig[] | undefined;
  isAdmin: boolean;
}) {
  const [filter, setFilter] = useState<TodayFilter>("all");
  const [showFinished, setShowFinished] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(FILTER_STORAGE_KEY);
      if (saved === "mine" || saved === "attention" || saved === "all") {
        setFilter(saved);
      }
    } catch {
      // sessionStorage が使えない環境では既定（すべて）のまま
    }
  }, []);

  function changeFilter(next: TodayFilter) {
    setFilter(next);
    try {
      sessionStorage.setItem(FILTER_STORAGE_KEY, next);
    } catch {
      // 保持できなくても表示切替自体は成立させる
    }
  }

  const counts: Record<TodayFilter, number> = {
    all: tasks.length,
    mine: tasks.filter((t) => t.assigneeId === myId).length,
    attention: tasks.filter(isAttentionTask).length,
  };
  const visible = filterTodayTasks(tasks, filter, myId);
  const summary = summarizeProgress(visible);
  // 優先キュー: 「要対応」フィルタ中は一覧そのものが要対応なので分けない
  const { queue, rest }: { queue: TodayTaskRow[]; rest: TodayTaskRow[] } =
    filter === "attention" ? { queue: [], rest: visible } : splitPriorityQueue(visible);
  const groups = groupBySlot(rest);
  const slotTotals = new Map(
    groupBySlot(visible).map((g) => [
      g.key,
      { done: g.items.filter((t) => t.status === "done").length, total: g.items.length },
    ]),
  );

  return (
    <>
      <FlashToast />

      <div className="mb-3 flex gap-2" role="group" aria-label="表示フィルタ">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => changeFilter(f.key)}
            aria-pressed={filter === f.key}
            className={cn(
              "tap flex-1 rounded-lg border px-1 text-center text-sm font-bold",
              filter === f.key
                ? "border-primary-solid bg-primary-solid text-white"
                : "border-border bg-surface text-slate-700 hover:bg-background",
            )}
          >
            {f.label}
            <span className="tabular">（{counts[f.key]}）</span>
          </button>
        ))}
      </div>

      <TodaySummary summary={summary} />

      {queue.length > 0 ? (
        <section aria-labelledby="priority-queue-heading" className="mt-4">
          <h2
            id="priority-queue-heading"
            className="mb-2 flex items-center gap-1.5 text-sm font-bold text-danger-fg"
          >
            <AlertCircle className="h-4 w-4" aria-hidden />
            先に対応（期限超過・優先）
            <span className="tabular text-xs font-bold">{queue.length}件</span>
          </h2>
          <div className="space-y-2">
            {queue.map((t) => (
              <TaskCard key={t.id} task={t} />
            ))}
          </div>
        </section>
      ) : null}

      {visible.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title={
              filter === "mine"
                ? "あなたの担当タスクはありません"
                : filter === "attention"
                  ? "要対応のタスクはありません"
                  : "本日の清掃タスクがありません"
            }
            description={
              filter === "attention"
                ? "期限超過と優先度の高い未完了タスクがここに表示されます。"
                : isAdmin
                  ? "清掃項目マスタが未登録か、まだ生成されていません。下のボタンで生成できます（毎日 0:05 に自動生成）。"
                  : "まだ生成されていない可能性があります。管理者にお問い合わせください。"
            }
            action={isAdmin && filter === "all" ? <RegenerateButton /> : undefined}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {groups.map((g) => {
            const sorted = sortTodayTasks(g.items);
            const open = sorted.filter((t) => !isFinishedTask(t));
            const finished = sorted.filter(isFinishedTask);
            const expanded = showFinished[g.key] ?? false;
            return (
              <section key={g.key}>
                <h2 className="mb-2 flex items-baseline gap-2 text-sm font-bold text-slate-700">
                  {slotLabel(g.key, timeSlots)}
                  {/* 件数は「先に対応」へ移したタスクも含む時間帯全体の値（従来と同じ意味） */}
                  <span className="tabular text-xs font-normal text-muted">
                    完了 {slotTotals.get(g.key)?.done ?? 0}/{slotTotals.get(g.key)?.total ?? 0}
                    （「先に対応」含む）
                  </span>
                </h2>
                <div className="space-y-2">
                  {open.map((t) => (
                    <TaskCard key={t.id} task={t} />
                  ))}
                  {finished.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setShowFinished((s) => ({ ...s, [g.key]: !expanded }))
                        }
                        aria-expanded={expanded}
                        className="tap flex w-full items-center justify-center gap-1 rounded-lg border border-border bg-surface text-sm font-bold text-slate-700 hover:bg-background"
                      >
                        {expanded ? (
                          <ChevronDown className="h-4 w-4" aria-hidden />
                        ) : (
                          <ChevronRight className="h-4 w-4" aria-hidden />
                        )}
                        完了・スキップ済み（{finished.length}件）
                      </button>
                      {expanded
                        ? finished.map((t) => <TaskCard key={t.id} task={t} />)
                        : null}
                    </>
                  ) : null}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
