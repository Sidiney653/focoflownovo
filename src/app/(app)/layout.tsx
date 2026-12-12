import { cookies } from "next/headers";
import { AppShell } from "@/components/layout/app-shell";
import { SIDEBAR_COOKIE } from "@/lib/constants";
import { getSessionContext } from "@/lib/auth/session";

export default async function PrivateLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getSessionContext();
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "1";

  return (
    <AppShell
      initialCollapsed={collapsed}
      user={{
        id: ctx.userId,
        name: ctx.profile.full_name || ctx.profile.email,
        email: ctx.profile.email,
        avatarUrl: ctx.profile.avatar_url,
        theme: ctx.profile.theme ?? null,
      }}
      role={ctx.role}
      workspace={ctx.workspace}
      memberships={ctx.memberships}
    >
      {children}
    </AppShell>
  );
}
