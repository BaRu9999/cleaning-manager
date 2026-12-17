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
    <nav
      aria-label="全メニュー"
      className="grid max-h-[70dvh] grid-cols-2 gap-1 overflow-y-auto border-t border-border px-3 py-2 md:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onClose}
            aria-current={active ? "page" : undefined}
            className={cn(
              "tap flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold",
              active
                ? "bg-primary-subtle text-primary-fg ring-1 ring-primary-border"
                : "bg-background text-muted",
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

/**
 * モバイル用の固定下部タブ（最大5件）。backdrop-blur の影響を避けるためヘッダー外に置くこと。
 * v2: タップ領域 56px（--bottom-nav-h）、文字 12px 以上、iOS のホームインジケーター分の
 * セーフエリアを下余白に確保。タブ間には薄い縦仕切りを入れ、現在地は色だけでなく
 * セグメント風の背景 + aria-current で示す。
 */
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
      aria-label="下部メニュー"
      className="fixed inset-x-0 bottom-0 z-30 grid border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((item, index) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-[var(--bottom-nav-h)] min-w-0 flex-col items-center justify-center gap-0.5 px-1 text-xs font-bold",
              active ? "text-primary-fg" : "text-muted",
            )}
          >
            {index > 0 ? (
              <span className="absolute bottom-3 left-0 top-3 w-px bg-border" aria-hidden />
            ) : null}
            {active ? (
              <span
                className="absolute inset-x-1.5 inset-y-[5px] rounded-xl bg-primary-subtle ring-1 ring-primary-border"
                aria-hidden
              />
            ) : null}
            <Icon className="relative h-5 w-5" aria-hidden />
            <span className="relative max-w-full truncate whitespace-nowrap">{item.short}</span>
          </Link>
        );
      })}
    </nav>
  );
}
