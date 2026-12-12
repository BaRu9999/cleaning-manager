"use client";

import { useState } from "react";
import type { TimeSlotConfig, TimeSlotKey } from "@/config/constants";
import { summarizeProgress } from "@/lib/cleaning/progress";
import { groupBySlot, slotLabel } from "@/lib/cleaning/slots";
import { EmptyState } from "@/components/ui/EmptyState";
import { TodaySummary } from "./TodaySummary";
import { TaskCard, type TaskCardData } from "./TaskCard";
import { RegenerateButton } from "./RegenerateButton";

export interface TodayTaskRow extends TaskCardData {
  assigneeId: string | null;
  timeSlot: TimeSlotKey;
}

/**
 * 「今日の清掃」の一覧本体（フィルタ切替・進捗・時間帯グループ表示）。
 * 「自分の担当/すべて」の切替は従来 ?mine=1 クエリでの全画面遷移だったが、
 * クライアント側のフィルタに変更（同じデータを再利用するだけなのでページ遷移は不要）。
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
  const [onlyMine, setOnlyMine] = useState(false);

  const myCount = tasks.filter((t) => t.assigneeId === myId).length;
  const visible = onlyMine ? tasks.filter((t) => t.assigneeId === myId) : tasks;
  const summary = summarizeProgress(visible);
  const groups = groupBySlot(visible);

  return (
    <>
      <div className="mb-3 flex gap-2">
        <button
          type="button"
          onClick={() => setOnlyMine(false)}
          className={`flex-1 rounded-lg border py-2 text-center text-sm font-bold ${
            onlyMine
              ? "border-slate-200 bg-white text-slate-500"
              : "border-slate-900 bg-slate-900 text-white"
          }`}
        >
          すべて（{tasks.length}）
        </button>
        <button
          type="button"
          onClick={() => setOnlyMine(true)}
          className={`flex-1 rounded-lg border py-2 text-center text-sm font-bold ${
            onlyMine
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-white text-slate-500"
          }`}
        >
          自分の担当（{myCount}）
        </button>
      </div>

      <TodaySummary summary={summary} />

      {visible.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title={
              onlyMine ? "あなたの担当タスクはありません" : "本日の清掃タスクがありません"
            }
            description={
              isAdmin
                ? "清掃項目マスタが未登録か、まだ生成されていません。下のボタンで生成できます（毎日 0:05 に自動生成）。"
                : "まだ生成されていない可能性があります。管理者にお問い合わせください。"
            }
            action={isAdmin ? <RegenerateButton /> : undefined}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {groups.map((g) => (
            <section key={g.key}>
              <h2 className="mb-2 flex items-baseline gap-2 text-sm font-bold text-slate-700">
                {slotLabel(g.key, timeSlots)}
                <span className="text-xs font-normal text-slate-400">
                  {g.items.filter((t) => t.status === "done").length}/{g.items.length}
                </span>
              </h2>
              <div className="space-y-2">
                {g.items.map((t) => (
                  <TaskCard key={t.id} task={t} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
