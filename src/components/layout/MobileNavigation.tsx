"use client";

import Link from "next/link";
import { cn } from "@/lib/cn";
import type { NavItem } from "./nav-items";

/**
 * ハンバーガー展開メニュー（全項目）。ヘッダー内の通常フローに置く想定。
 * 下部固定タブ（MobileBottomTabs）とは別コンポーネントに分けている理由:
 * ヘッダーには backdrop-blur があり、これは position:fixed の子要素にとって
 * 新しい containing block を作ってしまう（fixed がビューポートではなく
 * ヘッダー自身の下端に張り付いてしまう）。そのため fixed な下部タブは
 * ヘッダーの外（backdrop-blur の影響を受けない場所）に置く必要がある。
 */
export function MobileMenuOverlay({
  items,
  isActive,
  open,
  onClose,
}: {
  items: NavItem[];
  isActive: (href: string) => boolean;
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <nav className="grid grid-cols-2 gap-1 border-t border-slate-100 px-3 py-2 lg:hidden">
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onClose}
            className={cn(
              "tap flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold",
              active ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-700",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** モバイル用の固定下部タブ（最大5件）。backdrop-blur の影響を避けるためヘッダー外に置くこと。 */
export function MobileBottomTabs({
  tabs,
  isActive,
}: {
  tabs: NavItem[];
  isActive: (href: string) => boolean;
}) {
  if (tabs.length === 0) return null;
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "tap flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-bold",
              active ? "text-slate-900" : "text-slate-400",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            {item.short}
          </Link>
        );
      })}
    </nav>
  );
}
