import { Camera } from "lucide-react";
import type { PhotoRequirement } from "@/config/constants";
import { cn } from "@/lib/cn";
import { photoRequirementView } from "@/lib/cleaning/task-detail-view";
import { TONE_BADGE_CLASS } from "@/lib/ui/tone";

/**
 * 写真の必須/任意/不要を「記号 + テキスト + 色」で示すバッジと説明文（v2 Phase 2）。
 * Server/Client どちらからも使える（state を持たない）。
 */
export function PhotoRequirementBadge({
  requirement,
  photoCount,
  showDescription = true,
  className,
}: {
  requirement: PhotoRequirement;
  /** null = 枚数に依存しない静的表示 */
  photoCount: number | null;
  showDescription?: boolean;
  className?: string;
}) {
  const v = photoRequirementView(requirement, photoCount);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)}>
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm font-bold",
          TONE_BADGE_CLASS[v.tone],
        )}
      >
        <Camera className="h-3.5 w-3.5" aria-hidden />
        <span aria-hidden>{v.symbol}</span>
        {v.label}
      </span>
      {showDescription ? <span className="text-sm text-slate-700">{v.description}</span> : null}
    </div>
  );
}
