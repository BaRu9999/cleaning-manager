"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { APP_NAME, ROLE_LABELS, type JobTitle, type Role } from "@/config/constants";
import { cn } from "@/lib/cn";
import { bottomTabsForRole, groupedNavItemsForRole, isNavActive, navItemsForRole } from "./nav-items";
import { Sidebar } from "./Sidebar";
import { MobileBottomTabs, MobileMenuOverlay } from "./MobileNavigation";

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
  const items = navItemsForRole(role, jobTitle);
  const groups = groupedNavItemsForRole(role, jobTitle);
  const tabs = bottomTabsForRole(role, jobTitle);
  const isActive = (href: string) => isNavActive(pathname, href);

  return (
    <div className="min-h-dvh bg-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="tap rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
              aria-label="メニュー"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Menu className="h-[22px] w-[22px]" aria-hidden />
            </button>
            <div className="leading-tight">
              <div className="text-sm font-bold text-slate-800">{storeName}</div>
              <div className="hidden text-[11px] text-slate-400 sm:block">{APP_NAME}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/profile"
              className={cn(
                "rounded-md border px-2 py-0.5 text-[11px] font-bold",
                role === "admin"
                  ? "border-slate-300 bg-slate-900 text-white"
                  : "border-slate-200 bg-slate-100 text-slate-600",
              )}
              title="プロフィール"
            >
              {ROLE_LABELS[role]}
            </Link>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="tap rounded-lg px-2 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100"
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

      <div className="mx-auto flex max-w-6xl">
        <Sidebar groups={groups} isActive={isActive} />
        <main className="min-w-0 flex-1 px-3 py-4 pb-24 md:px-6 md:py-6 md:pb-6">{children}</main>
      </div>

      <MobileBottomTabs tabs={tabs} isActive={isActive} />
    </div>
  );
}
