import { cn } from "@/lib/utils";

/** Marca FocoFlow: um raio branco dentro do quadrado laranja. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("logo-bolt h-8 w-8", className)} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#FF7A2F" />
      <path d="M18.2 4.5 8.8 18h5.2l-1.8 9.5L21.8 14h-5.2l1.6-9.5Z" fill="#fff" />
    </svg>
  );
}

export function Logo({ collapsed = false, className }: { collapsed?: boolean; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      {!collapsed && <span className="logo-word text-[17px] font-extrabold tracking-tight">FocoFlow</span>}
    </span>
  );
}
