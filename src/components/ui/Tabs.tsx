import Link from "next/link";
import { cn } from "@/lib/cn";

export interface TabItem {
  href: string;
  label: string;
}

/**
 * リンク型のタブ。ルーティングは変えず、見た目だけ1つのセクションとして
 * まとめる用途（店舗設定/通知設定/プロフィールの3画面を「設定」として統合）。
 */
export function Tabs({ items, active }: { items: TabItem[]; active: string }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {items.map((item) => {
        const isActive = item.href === active;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-bold",
              isActive
                ? "border-slate-900 text-slate-900"
                : "border-transparent text-slate-500 hover:text-slate-700",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
