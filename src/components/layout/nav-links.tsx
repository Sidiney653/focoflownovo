"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "./nav-config";

interface NavLinksProps {
  /** collapsed: só ícones. "responsive": ícones no tablet, completo no desktop. */
  mode: "collapsed" | "expanded" | "responsive";
  onNavigate?: () => void;
}

export function NavLinks({ mode, onNavigate }: NavLinksProps) {
  const pathname = usePathname();
  const labelClass = mode === "collapsed" ? "sr-only" : mode === "responsive" ? "sr-only lg:not-sr-only lg:truncate" : "truncate";
  const soonClass = mode === "expanded" ? "inline-flex" : mode === "responsive" ? "hidden lg:inline-flex" : "hidden";

  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-0.5">
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        const Icon = item.icon;
        const base = cn(
          "group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
          mode === "collapsed" && "justify-center px-0",
          mode === "responsive" && "justify-center px-0 lg:justify-start lg:px-3",
        );

        const content = item.available ? (
          <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              base,
              "nav-anim",
              active ? "bg-primary/15 text-foreground shadow-[inset_0_0_0_1px_hsl(var(--primary)/0.28)]" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
            data-active={active ? "true" : undefined}
          >
            {active && <span aria-hidden className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-primary" />}
            <Icon className={cn("h-[18px] w-[18px] shrink-0", active && "text-primary")} />
            <span className={labelClass}>{item.label}</span>
          </Link>
        ) : (
          <span aria-disabled="true" className={cn(base, "cursor-not-allowed text-muted-foreground/45")}>
            <Icon className="h-[18px] w-[18px] shrink-0" />
            <span className={labelClass}>{item.label}</span>
            <span className={cn("ml-auto rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground/70", soonClass)}>
              Em breve
            </span>
          </span>
        );

        if (mode === "expanded") return <div key={item.href}>{content}</div>;
        return (
          <Tooltip key={item.href}>
            <TooltipTrigger asChild>{content}</TooltipTrigger>
            <TooltipContent side="right" className={mode === "responsive" ? "lg:hidden" : undefined}>
              {item.label}
              {!item.available && " · em breve"}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}
