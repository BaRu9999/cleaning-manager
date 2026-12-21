"use client";

import Link from "next/link";
import { cn } from "@/lib/cn";
import type { NavItem } from "./nav-items";

/**
 * ハンバーガー展開メニュー（全項目）。ヘッダー内の通常フローに置く想定。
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
 * モバイル用の下部タブ（最大5件）。Liquid Glass 風の半透明・浮遊ピル型バー
 * （2026-12-21 プレビュー承認済み）。AppShell のグリッドで main の上に
 * 重ねて配置し、main の下余白を確保することで、バーの下をコンテンツが
 * 流れて backdrop-filter でぼけて透ける。
 * position: fixed は iOS Safari で画面途中に浮く事象が再発したため使わない
 * （2026-12-18 PR #12 / 12-21 再発・PR #14）。
 * タップ領域 52px、文字 12px、セーフエリア分の余白を確保。現在地は
 * 滑って移動する選択ピル + 色 + aria-current で示す。
 */
export function MobileBottomTabs({
  tabs,
  isActive,
}: {
  tabs: NavItem[];
  isActive: (href: string) => boolean;
}) {
  if (tabs.length === 0) return null;
  const activeIndex = tabs.findIndex((item) => isActive(item.href));
  return (
    <nav
      aria-label="下部メニュー"
      className="liquid-glass-nav relative z-30 grid self-end justify-self-stretch rounded-full p-1.5 mb-[calc(0.75rem+env(safe-area-inset-bottom))] ml-[calc(0.875rem+env(safe-area-inset-left))] mr-[calc(0.875rem+env(safe-area-inset-right))] [grid-area:stack] md:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {activeIndex >= 0 ? (
        <span
          className="liquid-glass-pill pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 rounded-full"
          style={{
            width: `calc((100% - 0.75rem) / ${tabs.length})`,
            transform: `translateX(${activeIndex * 100}%)`,
          }}
          aria-hidden
        />
      ) : null}
      {tabs.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "liquid-glass-tab relative flex h-[3.25rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-xs font-bold",
              active ? "text-primary-fg" : "text-muted",
            )}
          >
            <Icon className="relative h-5 w-5" aria-hidden />
            <span className="relative max-w-full truncate whitespace-nowrap">{item.short}</span>
          </Link>
        );
      })}
    </nav>
  );
}
