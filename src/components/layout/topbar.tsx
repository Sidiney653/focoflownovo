"use client";

import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import type { WorkspaceMembership, WorkspaceRole } from "@/types/domain";
import { CommandMenu } from "./command-menu";
import { UserMenu } from "./user-menu";

interface TopbarProps {
  onOpenMobileNav: () => void;
  user: { id: string; name: string; email: string; avatarUrl: string | null; theme: string | null };
  role: WorkspaceRole;
  workspaceId: string;
  memberships: WorkspaceMembership[];
}

export function Topbar({ onOpenMobileNav, user, role, workspaceId, memberships }: TopbarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur-md sm:gap-3 sm:px-6">
      <Button variant="ghost" size="icon" className="md:hidden" onClick={onOpenMobileNav} aria-label="Abrir menu">
        <Menu />
      </Button>
      <CommandMenu workspaceId={workspaceId} />
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <NotificationBell userId={user.id} />
        <UserMenu
          userId={user.id}
          initialTheme={user.theme}
          name={user.name}
          email={user.email}
          avatarUrl={user.avatarUrl}
          role={role}
          workspaceId={workspaceId}
          memberships={memberships}
        />
      </div>
    </header>
  );
}
