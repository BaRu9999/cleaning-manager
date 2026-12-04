import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { TONE_ALERT_CLASS, TONE_ICON, type Tone } from "@/lib/ui/tone";

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const Icon = TONE_ICON[tone];
  return (
    <div
      className={cn(
        "flex gap-2 rounded-lg border px-3 py-2 text-sm",
        TONE_ALERT_CLASS[tone],
        className,
      )}
      role={tone === "danger" ? "alert" : undefined}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title ? <div className="font-bold">{title}</div> : null}
        {children ? <div className={cn(title && "mt-1")}>{children}</div> : null}
      </div>
    </div>
  );
}
