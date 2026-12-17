import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Circle, CircleSlash, PlayCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Priority, TaskStatus } from "@/config/constants";
import { PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/config/constants";
import { TONE_BADGE_CLASS } from "@/lib/ui/tone";

const STATUS_ICON: Record<TaskStatus, LucideIcon> = {
  pending: Circle,
  in_progress: PlayCircle,
  done: CheckCircle2,
  overdue: AlertCircle,
  skipped: CircleSlash,
};

type Tone =
  | "neutral"
  | "pending"
  | "in_progress"
  | "done"
  | "overdue"
  | "skipped"
  | "info"
  | "high";

// pending/skipped はタスク状態特有の強弱（pending=通常よりやや濃い枠、skipped=淡色）があるため、
// 共有トーンそのままではなく個別に定義。他は src/lib/ui/tone.ts の共有トーンを参照する。
const TONES: Record<Tone, string> = {
  neutral: TONE_BADGE_CLASS.neutral,
  pending: "bg-surface text-muted border-border",
  in_progress: TONE_BADGE_CLASS.info,
  done: TONE_BADGE_CLASS.success,
  overdue: TONE_BADGE_CLASS.danger,
  // 淡色表現でも AA を満たすよう文字は slate-600 以上の濃さにする（旧 slate-400 は 3:1 未満）
  skipped: "bg-background text-muted border-border",
  info: TONE_BADGE_CLASS.info,
  high: TONE_BADGE_CLASS.warning,
};

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-bold",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  // 想定外のステータス値でも画面全体を落とさない（防御的フォールバック）
  const Icon = STATUS_ICON[status] ?? Circle;
  const tone = status in TONES ? status : "neutral";
  return (
    <Badge tone={tone}>
      <Icon className="h-3 w-3" aria-hidden />
      {TASK_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority === "normal") return null;
  return (
    <Badge tone={priority === "high" ? "high" : "neutral"}>
      優先度{PRIORITY_LABELS[priority]}
    </Badge>
  );
}
