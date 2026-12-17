import Link from "next/link";
import { ChevronRight, MessageSquare } from "lucide-react";
import { formatInstantJst, formatShortJp } from "@/lib/date/jst";
import type { CleaningPhoto, CleaningTask } from "@/lib/types/domain";
import { StatusBadge } from "@/components/ui/Badge";
import { PhotoThumbs } from "./PhotoThumbs";

function placeOf(t: CleaningTask): string {
  return (t.categoryLabel || "未分類") + (t.areaLabel ? ` / ${t.areaLabel}` : "");
}

/** 実施日時・実施者（完了したもののみ） */
function doneAt(t: CleaningTask): string | null {
  if (t.status !== "done") return null;
  return [formatInstantJst(t.completedAt), t.completedByName].filter(Boolean).join(" ") || null;
}

/** 展開して読む詳細（担当・開始・所要時間・コメント・スキップ理由） */
function TaskDetail({ t }: { t: CleaningTask }) {
  return (
    <details className="group">
      <summary className="tap inline-flex cursor-pointer list-none items-center gap-1 text-sm font-bold text-primary-fg [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="h-4 w-4 transition-transform group-open:rotate-90 motion-reduce:transition-none"
          aria-hidden
        />
        詳細
        {t.comment ? <MessageSquare className="h-3.5 w-3.5" aria-label="コメントあり" /> : null}
        {t.skipReason ? <span className="text-xs font-semibold text-muted">（理由あり）</span> : null}
      </summary>
      <dl className="mt-1 grid grid-cols-[6rem_1fr] gap-x-2 gap-y-1 rounded-lg bg-background p-2.5 text-sm">
        <dt className="text-muted">担当</dt>
        <dd className="text-foreground">{t.assigneeName ?? "未割当"}</dd>
        {t.startedAt ? (
          <>
            <dt className="text-muted">開始</dt>
            <dd className="tabular text-foreground">
              {[formatInstantJst(t.startedAt), t.startedByName].filter(Boolean).join(" ")}
            </dd>
          </>
        ) : null}
        {t.actualMinutes != null ? (
          <>
            <dt className="text-muted">所要時間</dt>
            <dd className="tabular text-foreground">
              {t.actualMinutes}分
              {t.estimatedMinutes != null ? `（目安 ${t.estimatedMinutes}分）` : ""}
            </dd>
          </>
        ) : null}
        {t.comment ? (
          <>
            <dt className="text-muted">コメント</dt>
            <dd className="whitespace-pre-wrap break-words text-foreground">{t.comment}</dd>
          </>
        ) : null}
        {t.skipReason ? (
          <>
            <dt className="text-muted">スキップ理由</dt>
            <dd className="break-words text-foreground">{t.skipReason}</dd>
          </>
        ) : null}
      </dl>
      <Link
        href={`/today/${t.id}`}
        className="tap mt-1 inline-flex items-center gap-1 text-sm font-bold text-primary-fg hover:underline"
      >
        タスク詳細を開く <span aria-hidden>→</span>
      </Link>
    </details>
  );
}

/** lg 以上の列定義（見出し行と各行で共有） */
const ROW_GRID =
  "lg:grid lg:grid-cols-[6.5rem_minmax(0,1.6fr)_8rem_minmax(0,1fr)_minmax(0,9rem)_minmax(0,1.2fr)] lg:items-start lg:gap-3";

/**
 * 清掃履歴の一覧（v2 Phase 3）。
 * 1つのリストを、スマホ・タブレットではカード、lg 以上では列をそろえた表形式で見せる
 * （DOM を二重に持たない。読み上げ順も1通り）。状態は StatusBadge（アイコン + 文字 + 色）。
 */
export function HistoryList({
  tasks,
  photosByTask,
}: {
  tasks: CleaningTask[];
  photosByTask: Map<string, CleaningPhoto[]>;
}) {
  return (
    <div className="lg:overflow-hidden lg:rounded-xl lg:border lg:border-border lg:bg-surface">
      {/* PC 用の列見出し（各行内にも sr-only の見出しを持つため読み上げ対象外） */}
      <div
        aria-hidden
        className={`hidden border-b border-border bg-background px-3 py-2 text-xs font-bold text-muted ${ROW_GRID}`}
      >
        <span>予定日</span>
        <span>清掃項目・場所</span>
        <span>状態</span>
        <span>実施日時・実施者</span>
        <span>写真</span>
        <span>詳細</span>
      </div>
      <ul className="space-y-2 lg:space-y-0 lg:divide-y lg:divide-border" aria-label="清掃履歴">
        {tasks.map((t) => {
          const done = doneAt(t);
          return (
            <li
              key={t.id}
              className={`rounded-xl border border-border bg-surface p-3 shadow-sm lg:rounded-none lg:border-0 lg:px-3 lg:py-2 lg:shadow-none lg:hover:bg-background ${ROW_GRID}`}
            >
              {/* 予定日 */}
              <div className="tabular text-xs font-bold text-muted lg:pt-0.5 lg:text-sm lg:text-foreground">
                <span className="sr-only">予定日 </span>
                {formatShortJp(t.taskDate)}
              </div>

              {/* 清掃項目・場所（スマホは状態バッジを右上に並べる） */}
              <div className="mt-0.5 flex items-start justify-between gap-2 lg:mt-0 lg:block">
                <div className="min-w-0">
                  <Link
                    href={`/today/${t.id}`}
                    className="block text-base font-bold text-foreground hover:underline lg:text-sm"
                  >
                    {t.masterName}
                  </Link>
                  <div className="mt-0.5 text-xs text-muted">{placeOf(t)}</div>
                </div>
                <div className="shrink-0 lg:hidden">
                  <StatusBadge status={t.status} />
                </div>
              </div>

              {/* 状態（PC） */}
              <div className="hidden lg:block">
                <StatusBadge status={t.status} />
              </div>

              {/* 実施日時・実施者 */}
              <div className={done ? "tabular mt-1.5 text-sm text-foreground lg:mt-0" : "hidden lg:block lg:text-sm lg:text-muted"}>
                <span className="text-xs text-muted lg:sr-only">実施 </span>
                {done ?? "—"}
              </div>

              {/* 写真 */}
              <div className={t.photoCount > 0 ? "mt-2 lg:mt-0" : "hidden lg:block lg:text-sm lg:text-muted"}>
                {t.photoCount > 0 ? (
                  <PhotoThumbs photos={photosByTask.get(t.id)} count={t.photoCount} size="sm" />
                ) : (
                  <>
                    <span aria-hidden>—</span>
                    <span className="sr-only">写真なし</span>
                  </>
                )}
              </div>

              {/* 詳細（展開） */}
              <div className="mt-1 border-t border-border pt-1 lg:mt-0 lg:border-0 lg:pt-0">
                <TaskDetail t={t} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
