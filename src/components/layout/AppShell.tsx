"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { APP_NAME, ROLE_LABELS, type JobTitle, type Role } from "@/config/constants";
import { cn } from "@/lib/cn";
import {
  bottomTabsForRole,
  contentWidthFor,
  groupedNavItemsForRole,
  isNavActive,
  navItemsForRole,
} from "./nav-items";
import { Sidebar } from "./Sidebar";
import { MobileBottomTabs, MobileMenuOverlay } from "./MobileNavigation";

/** サイドバー折りたたみ状態の保存キー（端末ごとの表示設定。業務データではない） */
const SIDEBAR_STORAGE_KEY = "sidebar-collapsed";

/** 役割別の本文最大幅（v2: max-w-6xl 一律から変更）。クラス名は静的に持つ */
const WIDTH_CLASS = {
  field: "max-w-field",
  admin: "max-w-admin",
} as const;

export function AppShell({
  role,
  jobTitle,
  displayName,
  storeName,
  children,
}: {
  role: Role;
  jobTitle: JobTitle;
  displayName: string;
  storeName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const items = navItemsForRole(role, jobTitle);
  const groups = groupedNavItemsForRole(role, jobTitle);
  const tabs = bottomTabsForRole(role, jobTitle);
  const isActive = (href: string) => isNavActive(pathname, href);
  const width = contentWidthFor(pathname, role, jobTitle);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1");
    } catch {
      // localStorage が使えない環境では展開表示のまま
    }
  }, []);

  function toggleSidebar() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // 保存できなくても切替自体は成立させる
      }
      return next;
    });
  }

  // 注意: ルート要素に overflow-x-clip 等を付けると、子孫の position: fixed
  // （下部タブバー）の基準が変わり iOS Safari で画面途中に浮く。
  // 横はみ出し防止は main 側の overflow-x-clip で行う。
  return (
    <div className="min-h-dvh bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-bold focus:shadow"
      >
        本文へスキップ
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="flex min-h-14 items-center justify-between gap-2 px-3 py-1 md:h-14 md:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              className="tap flex min-w-12 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-background md:hidden"
              aria-label={menuOpen ? "メニューを閉じる" : "メニューを開く"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? (
                <X className="h-[22px] w-[22px]" aria-hidden />
              ) : (
                <Menu className="h-[22px] w-[22px]" aria-hidden />
              )}
            </button>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-bold text-foreground" title={storeName}>{storeName}</div>
              <div className="hidden text-xs text-muted sm:block">{APP_NAME}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link
              href="/profile"
              className="flex min-h-12 items-center rounded-lg px-2 hover:bg-background"
              title="プロフィール"
            >
              <span
                className={cn(
                  "whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-bold",
                  role === "admin"
                    ? "border-foreground bg-foreground text-white"
                    : "border-border bg-background text-muted",
                )}
              >
                {ROLE_LABELS[role]}
              </span>
            </Link>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="tap whitespace-nowrap rounded-lg px-2 text-xs font-bold text-muted hover:bg-background"
                title={displayName}
              >
                ログアウト
              </button>
            </form>
          </div>
        </div>

        <MobileMenuOverlay
          items={items}
          isActive={isActive}
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
        />
      </header>

      <div className="flex">
        <Sidebar groups={groups} isActive={isActive} collapsed={collapsed} onToggle={toggleSidebar} />
        <main
          id="main"
          className={cn("min-w-0 flex-1 overflow-x-clip px-3 py-4 md:px-6 md:py-6", tabs.length > 0 && "pb-bottom-nav")}
        >
          <div className={cn("mx-auto w-full min-w-0", WIDTH_CLASS[width])}>{children}</div>
        </main>
      </div>

      <MobileBottomTabs tabs={tabs} isActive={isActive} />
    </div>
  );
}
