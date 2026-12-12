import type { TabItem } from "@/components/ui/Tabs";

/** 店舗設定・通知設定・プロフィールの3画面で共有するタブ構成（ルーティングは変えない） */
export const SETTINGS_TABS: TabItem[] = [
  { href: "/admin/settings", label: "店舗設定" },
  { href: "/admin/notifications", label: "通知設定" },
  { href: "/profile", label: "プロフィール" },
];
