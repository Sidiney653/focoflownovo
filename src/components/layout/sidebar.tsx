"use client";

import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/shared/logo";
import { cn } from "@/lib/utils";
import { NavLinks } from "./nav-links";

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  workspaceName: string;
}

/** Desktop: aberto (recolhível). Tablet: trilho de ícones. Mobile: oculto (usa drawer). */
export function Sidebar({ collapsed, onToggle, workspaceName }: SidebarProps) {
  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-surface transition-[width] duration-200 md:flex",
        collapsed ? "w-[72px]" : "w-[72px] lg:w-[252px]",
      )}
    >
      <div className={cn("flex h-16 items-center px-4", collapsed ? "justify-center" : "justify-center lg:justify-between")}>
        <Link href="/dashboard" aria-label="FocoFlow — Dashboard">
          <Logo collapsed className={collapsed ? undefined : "[&>span:last-child]:hidden lg:[&>span:last-child]:inline"} />
        </Link>
      </div>

      {!collapsed && (
        <div className="mx-4 mb-3 hidden rounded-lg border bg-card px-3 py-2 lg:block">
          <p className="text-[11px] text-muted-foreground">Workspace</p>
          <p className="truncate text-sm font-semibold">{workspaceName}</p>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-3 pb-3 scrollbar-thin">
        <NavLinks mode={collapsed ? "collapsed" : "responsive"} />
      </div>

      <div className="hidden border-t p-3 lg:block">
        <Button
          variant="ghost"
          size="sm"
          onClick={onToggle}
          className={cn("w-full text-muted-foreground", collapsed ? "justify-center px-0" : "justify-start")}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          {!collapsed && "Recolher menu"}
        </Button>
      </div>
    </aside>
  );
}
