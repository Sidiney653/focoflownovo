import { Badge } from "@/components/ui/badge";
import { ROLE_LABEL } from "@/lib/permissions";
import type { MemberStatus, WorkspaceRole } from "@/types/domain";

const VARIANT = { admin: "default", manager: "info", member: "secondary" } as const;

export function RoleBadge({ role }: { role: WorkspaceRole }) {
  return <Badge variant={VARIANT[role]}>{ROLE_LABEL[role]}</Badge>;
}

export function StatusBadge({ status }: { status: MemberStatus }) {
  return status === "active" ? (
    <Badge variant="success"><span className="h-1.5 w-1.5 rounded-full bg-success" />Ativo</Badge>
  ) : (
    <Badge variant="outline"><span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />Inativo</Badge>
  );
}
