import Link from "next/link";
import { cn } from "@/lib/cn";
import type { NavGroup, NavItem } from "./nav-items";

const GROUP_LABELS: Record<NavGroup, string> = {
  primary: "",
  operations: "運用",
  management: "管理",
  reports: "分析・レポート",
};

/** PC・タブレット用の常設左サイドバー。`md:`（768px）以上で表示（それ未満は MobileNavigation が担当）。 */
export function Sidebar({
  groups,
  isActive,
}: {
  groups: { group: NavGroup; items: NavItem[] }[];
  isActive: (href: string) => boolean;
}) {
  return (
    <nav className="hidden w-56 shrink-0 flex-col gap-4 border-r border-slate-200 bg-white px-3 py-4 md:flex">
      {groups.map(({ group, items }) => (
        <div key={group}>
          {GROUP_LABELS[group] ? (
            <div className="mb-1 px-2.5 text-[11px] font-bold tracking-wide text-slate-400">
              {GROUP_LABELS[group]}
            </div>
          ) : null}
          <div className="flex flex-col gap-0.5">
            {items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-bold transition-colors",
                    active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
