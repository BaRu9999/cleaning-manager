import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { TONE_ALERT_CLASS, type Tone } from "@/lib/ui/tone";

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
  return (
    <div
      className={cn("rounded-lg border px-3 py-2 text-sm", TONE_ALERT_CLASS[tone], className)}
      role={tone === "danger" ? "alert" : undefined}
    >
      {title ? <div className="font-bold">{title}</div> : null}
      {children ? <div className={cn(title && "mt-1")}>{children}</div> : null}
    </div>
  );
}
