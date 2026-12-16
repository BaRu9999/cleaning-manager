import { Skeleton, StatGridSkeleton } from "@/components/ui/Skeleton";

/** 管理ダッシュボードのローディング表示（案1 第2フェーズで画面形状に合わせた） */
export default function AdminLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="読み込み中">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-40 w-full rounded-xl" />
      <StatGridSkeleton count={4} />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  );
}
