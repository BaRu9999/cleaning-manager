import { requireAdmin } from "@/lib/auth/guard";
import { getNotificationSettings } from "@/lib/data/settings";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Tabs } from "@/components/ui/Tabs";
import { SETTINGS_TABS } from "@/components/admin/settings-tabs";
import { NotificationSettingsForm } from "@/components/admin/NotificationSettingsForm";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await requireAdmin();
  const settings = await getNotificationSettings();

  return (
    <div className="space-y-4">
      <PageHeader
        title="通知設定"
        description="Slack（1チャンネルへ全体）。送信はすべてサーバー側の Cron から行われます。"
      />
      <Tabs items={SETTINGS_TABS} active="/admin/notifications" />
      {settings ? (
        <NotificationSettingsForm initial={settings} />
      ) : (
        <Alert tone="warning" title="設定行が見つかりません">
          <code className="text-xs">supabase/migrations/0008_cleaning_notification_settings.sql</code>{" "}
          を適用してください（<code className="text-xs">cleaning_notification_settings</code>{" "}
          の初期行が作成されます）。
        </Alert>
      )}

      <Alert tone="info" title="Cron の設定">
        <code className="text-xs">vercel.json</code>{" "}
        に登録済み。Vercel の環境変数に <code className="text-xs">CRON_SECRET</code>{" "}
        を設定してください。詳細は README。
      </Alert>
    </div>
  );
}
