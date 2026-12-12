"use client";

import { useState } from "react";
import type { WorkspaceMembership, WorkspaceRole } from "@/types/domain";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

import { SIDEBAR_COOKIE } from "@/lib/constants";

interface AppShellProps {
  children: React.ReactNode;
  initialCollapsed: boolean;
  user: { id: string; name: string; email: string; avatarUrl: string | null; theme: string | null };
  role: WorkspaceRole;
  workspace: { id: string; name: string };
  memberships: WorkspaceMembership[];
}

export function AppShell({ children, initialCollapsed, user, role, workspace, memberships }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  function toggle() {
    setCollapsed((c) => {
      const next = !c;
      document.cookie = `${SIDEBAR_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }

  return (
    <div className="flex min-h-dvh">
      <Sidebar collapsed={collapsed} onToggle={toggle} workspaceName={workspace.name} />
      <MobileNav open={mobileOpen} onOpenChange={setMobileOpen} workspaceName={workspace.name} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMobileNav={() => setMobileOpen(true)} user={user} role={role} workspaceId={workspace.id} memberships={memberships} />
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
