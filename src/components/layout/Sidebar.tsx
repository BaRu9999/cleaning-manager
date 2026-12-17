import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import type { NavGroup, NavItem } from "./nav-items";

const GROUP_LABELS: Record<NavGroup, string> = {
  primary: "",
  operations: "運用",
  management: "管理",
  reports: "分析・レポート",
};

/**
 * PC・タブレット用の常設左サイドバー。`md:`（768px）以上で表示（それ未満は MobileNavigation が担当）。
 * v2: 折りたたみ（アイコンのみ表示）に対応。折りたたみ状態は AppShell が保持する。
 * 折りたたみ時もリンク名は aria-label / title で保持し、スクリーンリーダー・ツールチップで判別できる。
 */
export function Sidebar({
  groups,
  isActive,
  collapsed,
  onToggle,
}: {
  groups: { group: NavGroup; items: NavItem[] }[];
  isActive: (href: string) => boolean;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <nav
      aria-label="メインメニュー"
      className={cn(
        "sticky top-[calc(3.5rem+1px)] hidden h-[calc(100dvh-3.5rem-1px)] shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-surface py-3 md:flex",
        collapsed ? "w-16 px-2" : "w-56 px-3",
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "メニューを展開する" : "メニューを折りたたむ"}
        title={collapsed ? "メニューを展開する" : "メニューを折りたたむ"}
        className={cn(
          "flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-xs font-bold text-muted hover:bg-slate-100",
          collapsed && "justify-center px-0",
        )}
      >
        {collapsed ? (
          <PanelLeftOpen className="h-4 w-4" aria-hidden />
        ) : (
          <>
            <PanelLeftClose className="h-4 w-4" aria-hidden />
            折りたたむ
          </>
        )}
      </button>
      {groups.map(({ group, items }) => (
        <div key={group}>
          {GROUP_LABELS[group] ? (
            collapsed ? (
              <div className="mx-2 mb-1 border-t border-border" aria-hidden />
            ) : (
              <div className="mb-1 px-2.5 text-xs font-bold tracking-wide text-muted">
                {GROUP_LABELS[group]}
              </div>
            )
          ) : null}
          <div className="flex flex-col gap-0.5">
            {items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex min-h-10 items-center gap-2 rounded-lg border-l-4 py-2 text-sm font-bold transition-colors",
                    collapsed ? "justify-center px-0" : "px-2",
                    active
                      ? "border-l-primary-solid bg-primary-subtle text-primary-fg"
                      : "border-l-transparent text-slate-700 hover:bg-slate-100",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  {collapsed ? null : <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
