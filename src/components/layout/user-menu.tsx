"use client";

import { useEffect, useRef, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Building2, ChevronDown, LogOut, Moon, Settings, Sun, UserRound } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/shared/user-avatar";
import { signOutAction } from "@/features/auth/actions";
import { switchWorkspaceAction } from "@/features/workspace/actions";
import { ROLE_LABEL } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import type { WorkspaceMembership, WorkspaceRole } from "@/types/domain";

interface UserMenuProps {
  userId: string;
  initialTheme: string | null;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: WorkspaceRole;
  workspaceId: string;
  memberships: WorkspaceMembership[];
}

export function UserMenu({ userId, initialTheme, name, email, avatarUrl, role, workspaceId, memberships }: UserMenuProps) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [pending, startTransition] = useTransition();
  const themeApplied = useRef(false);

  // Tema salvo no Supabase (profiles.theme): igual no celular e no notebook.
  useEffect(() => {
    if (themeApplied.current) return;
    themeApplied.current = true;
    if (initialTheme === "dark" || initialTheme === "light") setTheme(initialTheme);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTheme]);

  function toggleTheme() {
    const next = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
    // Grava na nuvem; se a coluna ainda não existir (SQL pendente), fica
    // só neste aparelho até o SQL rodar — sem travar a troca de tema.
    void createClient().from("profiles").update({ theme: next }).eq("id", userId);
  }

  function switchWorkspace(id: string) {
    if (id === workspaceId) return;
    startTransition(async () => {
      const res = await switchWorkspaceAction(id);
      if (!res.ok) toast.error(res.error);
      else router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Menu do perfil"
      >
        <UserAvatar name={name} src={avatarUrl} size="sm" />
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block max-w-[160px] truncate text-sm font-semibold leading-tight">{name}</span>
          <span className="block max-w-[160px] truncate text-xs text-muted-foreground">{email}</span>
        </span>
        <ChevronDown className="hidden h-4 w-4 text-muted-foreground sm:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <span className="block text-sm font-semibold text-foreground">{name}</span>
          <span className="block truncate">{email}</span>
          <span className="mt-1 inline-block rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">{ROLE_LABEL[role]}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/configuracoes"><UserRound /> Meu perfil</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/configuracoes#workspace"><Settings /> Configurações</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={toggleTheme}>
          {resolvedTheme === "dark" ? <Sun /> : <Moon />}
          {resolvedTheme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
        </DropdownMenuItem>
        {memberships.length > 1 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" /> Workspaces</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={workspaceId} onValueChange={switchWorkspace}>
              {memberships.map((m) => (
                <DropdownMenuRadioItem key={m.workspace.id} value={m.workspace.id} disabled={pending}>
                  <span className="truncate">{m.workspace.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => startTransition(() => signOutAction())}>
          <LogOut /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
