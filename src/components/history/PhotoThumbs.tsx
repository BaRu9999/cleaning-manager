import { Camera } from "lucide-react";
import { cn } from "@/lib/cn";
import type { CleaningPhoto } from "@/lib/types/domain";

/**
 * 清掃写真のサムネイル列（履歴・日別レポートで共用）。
 * タップで原寸（署名付きURL）を新しいタブで開く。URL が無い写真はプレースホルダーを出す。
 * `photos` を渡さず `count` だけの場合は枚数表示のみ（サムネイル未取得分）。
 */
export function PhotoThumbs({
  photos,
  count,
  size = "md",
  label = "清掃写真",
}: {
  photos?: CleaningPhoto[];
  count: number;
  size?: "sm" | "md";
  label?: string;
}) {
  if (count <= 0) return null;
  const box = size === "sm" ? "h-12 w-12" : "h-16 w-16";

  if (!photos || photos.length === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-bold text-muted">
        <Camera className="h-3.5 w-3.5" aria-hidden />
        写真 <span className="tabular">{count}</span>枚
      </span>
    );
  }

  return (
    <ul className="flex gap-1.5 overflow-x-auto" aria-label={`${label} ${photos.length}枚`}>
      {photos.map((p, i) => (
        <li key={p.id} className="shrink-0">
          {p.signedUrl ? (
            <a
              href={p.signedUrl}
              target="_blank"
              rel="noreferrer"
              className={cn("block overflow-hidden rounded-lg border border-border bg-border/50", box)}
              aria-label={`${label} ${i + 1}枚目を開く`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.signedUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
            </a>
          ) : (
            <span
              className={cn(
                "flex items-center justify-center rounded-lg border border-dashed border-border bg-border/50 text-muted",
                box,
              )}
              title="写真を表示できません"
            >
              <Camera className="h-4 w-4" aria-hidden />
              <span className="sr-only">写真を表示できません</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
