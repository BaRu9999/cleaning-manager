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
    <div className="flex gap-1 overflow-x-auto border-b border-border">
      {items.map((item) => {
        const isActive = item.href === active;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "tap -mb-px inline-flex shrink-0 items-center border-b-2 px-3 text-sm font-bold",
              isActive
                ? "border-primary-solid text-foreground"
                : "border-transparent text-muted hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
