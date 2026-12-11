"use client";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Logo } from "@/components/shared/logo";
import { NavLinks } from "./nav-links";

interface MobileNavProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceName: string;
}

export function MobileNav({ open, onOpenChange, workspaceName }: MobileNavProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[280px] p-0">
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <SheetDescription className="sr-only">Navegação principal do FocoFlow</SheetDescription>
        <div className="flex h-16 items-center px-5">
          <Logo />
        </div>
        <div className="mx-4 mb-3 rounded-lg border bg-surface px-3 py-2">
          <p className="text-[11px] text-muted-foreground">Workspace</p>
          <p className="truncate text-sm font-semibold">{workspaceName}</p>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-6">
          <NavLinks mode="expanded" onNavigate={() => onOpenChange(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
