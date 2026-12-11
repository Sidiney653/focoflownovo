"use client";

import { useMemo, useState, useTransition } from "react";
import { MailPlus, MoreHorizontal, Pencil, Search, Trash2, UserPlus, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { UserAvatar } from "@/components/shared/user-avatar";
import { can, ROLE_LABEL } from "@/lib/permissions";
import type { Invitation, TeamMember, WorkspaceRole } from "@/types/domain";
import { formatDateKey, timeAgo } from "@/utils/date";
import { removeMemberAction, revokeInvitationAction } from "../actions";
import { EditMemberDialog, InviteMemberDialog } from "./member-form-dialog";
import { RoleBadge, StatusBadge } from "./role-badge";

interface TeamViewProps {
  members: TeamMember[];
  invitations: Invitation[];
  role: WorkspaceRole;
  currentUserId: string;
  initialSearch?: string;
}

export function TeamView({ members, invitations, role, currentUserId, initialSearch = "" }: TeamViewProps) {
  const canManage = can(role, "team.manage");
  const [search, setSearch] = useState(initialSearch);
  const [roleFilter, setRoleFilter] = useState<"all" | WorkspaceRole>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter(
      (m) =>
        (roleFilter === "all" || m.role === roleFilter) &&
        (statusFilter === "all" || m.status === statusFilter) &&
        (!q || m.fullName.toLowerCase().includes(q) || m.email.toLowerCase().includes(q) || (m.jobTitle ?? "").toLowerCase().includes(q)),
    );
  }, [members, search, roleFilter, statusFilter]);

  const stats = [
    { label: "Membros", value: members.length },
    { label: "Ativos", value: members.filter((m) => m.status === "active").length },
    { label: "Gestão", value: members.filter((m) => m.role !== "member").length, hint: "admins e gestores" },
    { label: "Convites pendentes", value: invitations.length },
  ];

  const hasFilters = search || roleFilter !== "all" || statusFilter !== "all";

  function rowActions(m: TeamMember) {
    if (!canManage) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Ações para ${m.fullName}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(m)}><Pencil /> Editar</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => setRemoving(m)}><Trash2 /> Remover da equipe</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <p className="text-sm text-muted-foreground">{s.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{s.value}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, e-mail ou cargo" className="pl-9" aria-label="Buscar membros" />
        </div>
        <div className="flex gap-2">
          <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as typeof roleFilter)}>
            <SelectTrigger className="w-full lg:w-40" aria-label="Filtrar por perfil"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os perfis</SelectItem>
              <SelectItem value="admin">{ROLE_LABEL.admin}</SelectItem>
              <SelectItem value="manager">{ROLE_LABEL.manager}</SelectItem>
              <SelectItem value="member">{ROLE_LABEL.member}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
            <SelectTrigger className="w-full lg:w-36" aria-label="Filtrar por status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="active">Ativos</SelectItem>
              <SelectItem value="inactive">Inativos</SelectItem>
            </SelectContent>
          </Select>
          {hasFilters && (
            <Button variant="ghost" size="icon" onClick={() => { setSearch(""); setRoleFilter("all"); setStatusFilter("all"); }} aria-label="Limpar filtros">
              <X />
            </Button>
          )}
        </div>
        {canManage && (
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus /> Adicionar membro
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={hasFilters ? "Nenhum membro encontrado" : "Sua equipe ainda está vazia"}
          description={hasFilters ? "Ajuste a busca ou os filtros." : "Adicione pessoas para atribuir tarefas e trabalhar em conjunto."}
          action={!hasFilters && canManage ? <Button onClick={() => setInviteOpen(true)}><UserPlus /> Adicionar membro</Button> : undefined}
        />
      ) : (
        <>
          {/* Desktop/tablet: tabela */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-surface text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Membro</th>
                    <th className="px-4 py-3 font-medium">Cargo</th>
                    <th className="px-4 py-3 font-medium">Perfil</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="hidden px-4 py-3 font-medium lg:table-cell">Telefone</th>
                    <th className="hidden px-4 py-3 font-medium lg:table-cell">Entrada</th>
                    <th className="w-12 px-2 py-3"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => (
                    <tr key={m.membershipId} className="border-b last:border-0 hover:bg-secondary/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <UserAvatar name={m.fullName} src={m.avatarUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {m.fullName}
                              {m.userId === currentUserId && <span className="ml-1.5 text-xs text-muted-foreground">(você)</span>}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{m.jobTitle ?? "—"}</td>
                      <td className="px-4 py-3"><RoleBadge role={m.role} /></td>
                      <td className="px-4 py-3"><StatusBadge status={m.status} /></td>
                      <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">{m.phone ?? "—"}</td>
                      <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">{formatDateKey(m.joinedAt, "dd/MM/yyyy")}</td>
                      <td className="px-2 py-3 text-right">{rowActions(m)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile: cartões */}
          <div className="grid gap-3 md:hidden">
            {filtered.map((m) => (
              <Card key={m.membershipId} className="p-4">
                <div className="flex items-start gap-3">
                  <UserAvatar name={m.fullName} src={m.avatarUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{m.fullName}{m.userId === currentUserId && <span className="ml-1 text-xs font-normal text-muted-foreground">(você)</span>}</p>
                    <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                    {m.jobTitle && <p className="mt-0.5 text-sm text-muted-foreground">{m.jobTitle}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <RoleBadge role={m.role} />
                      <StatusBadge status={m.status} />
                    </div>
                  </div>
                  {rowActions(m)}
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {can(role, "team.viewInvitations") && invitations.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><MailPlus className="h-4 w-4 text-primary" /> Convites pendentes</h2>
          <Card className="divide-y">
            {invitations.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <UserAvatar name={inv.full_name || inv.email} size="sm" className="opacity-70" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{inv.full_name || inv.email}</p>
                  <p className="truncate text-xs text-muted-foreground">{inv.email} · convidado {timeAgo(inv.created_at)}</p>
                </div>
                <RoleBadge role={inv.role} />
                {canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      startTransition(async () => {
                        const res = await revokeInvitationAction(inv.id);
                        if (res.ok) toast.success("Convite cancelado.");
                        else toast.error(res.error);
                      })
                    }
                  >
                    Cancelar convite
                  </Button>
                )}
              </div>
            ))}
          </Card>
        </section>
      )}

      <InviteMemberDialog open={inviteOpen} onOpenChange={setInviteOpen} />
      <EditMemberDialog member={editing} onOpenChange={(o) => !o && setEditing(null)} isSelf={editing?.userId === currentUserId} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remover membro da equipe?"
        description={`${removing?.fullName ?? ""} perderá o acesso a este workspace. As tarefas atribuídas a essa pessoa ficarão sem responsável visível. Para apenas suspender o acesso, marque como inativo.`}
        confirmLabel="Remover"
        onConfirm={async () => {
          if (!removing) return;
          const res = await removeMemberAction(removing.membershipId);
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          toast.success("Membro removido.");
        }}
      />
    </div>
  );
}
