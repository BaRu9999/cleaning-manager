import { requireMember } from "@/lib/auth/guard";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { SETTINGS_TABS } from "@/components/admin/settings-tabs";
import { ProfileForm } from "@/components/ProfileForm";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const me = await requireMember();

  return (
    <div className="space-y-4">
      <PageHeader title="プロフィール" back={{ href: "/today", label: "今日の清掃" }} />
      {me.role === "admin" ? <Tabs items={SETTINGS_TABS} active="/profile" /> : null}
      <ProfileForm
        displayName={me.displayName}
        phone={me.phone}
        email={me.email}
        role={me.role}
        position={me.position}
      />
    </div>
  );
}
