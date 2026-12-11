import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { ProfileSettings, WorkspaceSettings } from "@/features/profile/components/profile-settings";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const ctx = await getSessionContext();
  return (
    <div className="max-w-3xl">
      <PageHeader title="Configurações" description="Perfil pessoal e dados do workspace." />
      <div className="flex flex-col gap-6">
        <ProfileSettings profile={ctx.profile} />
        <WorkspaceSettings name={ctx.workspace.name} role={ctx.role} />
      </div>
    </div>
  );
}
