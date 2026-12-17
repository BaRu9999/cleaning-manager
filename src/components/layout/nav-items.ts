import type { JobTitle, Role } from "@/config/constants";
import {
  AlertTriangle,
  Bell,
  Calendar,
  ClipboardList,
  Clock,
  FileBarChart,
  History,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Settings,
  Upload,
  UserCheck,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/** サイドバーの見出しグルーピング用（表示順もこの順） */
export const NAV_GROUPS = ["primary", "operations", "management", "reports"] as const;
export type NavGroup = (typeof NAV_GROUPS)[number];

export interface NavItem {
  href: string;
  label: string;
  short: string;
  icon: LucideIcon;
  group: NavGroup;
  /** admin のみ表示（cleaningLeaderOk=true なら清掃リーダーにも表示） */
  adminOnly?: boolean;
  /** adminOnly と併用。role が staff でも job_title=cleaning_leader なら表示する */
  cleaningLeaderOk?: boolean;
  /** モバイル下部タブに出す（表示順） */
  tab?: number;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/today", label: "今日の清掃", short: "今日", icon: ListChecks, group: "primary", tab: 1 },
  { href: "/history", label: "清掃履歴", short: "履歴", icon: History, group: "primary", tab: 5 },
  {
    href: "/admin",
    label: "管理ダッシュボード",
    short: "管理",
    icon: LayoutDashboard,
    group: "operations",
    adminOnly: true,
    tab: 2,
  },
  {
    href: "/admin/master",
    label: "清掃項目マスタ",
    short: "項目",
    icon: ClipboardList,
    group: "management",
    adminOnly: true,
    cleaningLeaderOk: true,
    tab: 3,
  },
  {
    href: "/admin/calendar",
    label: "清掃カレンダー",
    short: "カレンダー",
    icon: Calendar,
    group: "operations",
    adminOnly: true,
    tab: 4,
  },
  {
    href: "/admin/analysis",
    label: "清掃漏れ分析",
    short: "分析",
    icon: AlertTriangle,
    group: "reports",
    adminOnly: true,
  },
  {
    href: "/admin/analysis/time",
    label: "実績時間分析",
    short: "時間",
    icon: Clock,
    group: "reports",
    adminOnly: true,
  },
  {
    href: "/admin/assignments",
    label: "出勤・清掃割当",
    short: "割当",
    icon: UserCheck,
    group: "operations",
    adminOnly: true,
  },
  {
    href: "/admin/shift-import",
    label: "シフト取込",
    short: "シフト",
    icon: Upload,
    group: "operations",
    adminOnly: true,
  },
  {
    href: "/admin/equipment-issues",
    label: "設備異常",
    short: "設備",
    icon: Wrench,
    group: "operations",
    adminOnly: true,
  },
  {
    href: "/admin/areas",
    label: "カテゴリー・場所",
    short: "場所",
    icon: MapPin,
    group: "management",
    adminOnly: true,
  },
  {
    href: "/admin/staff",
    label: "スタッフ管理",
    short: "人員",
    icon: Users,
    group: "management",
    adminOnly: true,
  },
  {
    href: "/admin/settings",
    label: "店舗設定",
    short: "設定",
    icon: Settings,
    group: "management",
    adminOnly: true,
  },
  {
    href: "/admin/notifications",
    label: "通知設定",
    short: "通知",
    icon: Bell,
    group: "management",
    adminOnly: true,
  },
  {
    href: "/reports",
    label: "完了レポート",
    short: "レポート",
    icon: FileBarChart,
    group: "reports",
    adminOnly: true,
    cleaningLeaderOk: true,
  },
];

function canSee(item: NavItem, role: Role, jobTitle: JobTitle): boolean {
  if (!item.adminOnly) return true;
  if (role === "admin") return true;
  return item.cleaningLeaderOk === true && jobTitle === "cleaning_leader";
}

export function navItemsForRole(role: Role, jobTitle: JobTitle = "staff"): NavItem[] {
  return NAV_ITEMS.filter((item) => canSee(item, role, jobTitle));
}

/** navItemsForRole の結果をサイドバー表示用に group ごとへ分割する（NAV_GROUPS の順） */
export function groupedNavItemsForRole(
  role: Role,
  jobTitle: JobTitle = "staff",
): { group: NavGroup; items: NavItem[] }[] {
  const items = navItemsForRole(role, jobTitle);
  return NAV_GROUPS.map((group) => ({
    group,
    items: items.filter((i) => i.group === group),
  })).filter((g) => g.items.length > 0);
}

/**
 * 現在のパスがそのナビ項目を指しているか。
 * "/admin" はダッシュボード自身であり他の "/admin/*" 項目の前方一致にもなり得るため、
 * 完全一致のみを対象とする特例を設ける（それ以外は配下ページも含めてアクティブ扱い）。
 */
export function isNavActive(pathname: string, href: string): boolean {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * 本文の最大幅の種類（v2: max-w-6xl 一律の見直し）。
 * - field: 現場向け（片手・縦持ちで読みやすい幅）。一般スタッフは常にこれ。
 * - admin: 管理一覧・分析向け（高密度表示のため広く取る）。
 * 管理者・清掃リーダーでも、現場画面（今日の清掃・履歴・プロフィール）は field にする。
 */
export type ContentWidth = "field" | "admin";

const FIELD_PATHS = ["/today", "/history", "/profile"];

export function contentWidthFor(
  pathname: string,
  role: Role,
  jobTitle: JobTitle = "staff",
): ContentWidth {
  const isFieldOnly = role !== "admin" && jobTitle !== "cleaning_leader";
  if (isFieldOnly) return "field";
  const isFieldPage = FIELD_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return isFieldPage ? "field" : "admin";
}

export function bottomTabsForRole(role: Role, jobTitle: JobTitle = "staff"): NavItem[] {
  return navItemsForRole(role, jobTitle)
    .filter((i) => typeof i.tab === "number")
    .sort((a, b) => (a.tab ?? 99) - (b.tab ?? 99))
    .slice(0, 5);
}
