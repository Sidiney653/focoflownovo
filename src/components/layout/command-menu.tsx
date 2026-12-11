"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckSquare, Search, UserRound } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/shared/user-avatar";
import { useDebounce } from "@/hooks/use-debounce";
import { createClient } from "@/lib/supabase/client";
import { NAV_ITEMS } from "./nav-config";

interface TaskHit { id: string; title: string; status: string }
interface MemberHit { id: string; full_name: string; email: string; avatar_url: string | null }

/** Busca global (Ctrl/⌘ + K). Pesquisa tarefas e membros; novos módulos entram aqui conforme forem implementados. */
export function CommandMenu({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debounced = useDebounce(query.trim(), 250);
  const [tasks, setTasks] = useState<TaskHit[]>([]);
  const [members, setMembers] = useState<MemberHit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open || debounced.length < 2) {
      setTasks([]);
      setMembers([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const supabase = createClient();
    const term = `%${debounced.replace(/[%_]/g, "\\$&")}%`;
    Promise.all([
      supabase.from("tasks").select("id, title, status").eq("workspace_id", workspaceId).ilike("title", term).limit(8),
      supabase
        .from("workspace_members")
        .select("profiles!inner(id, full_name, email, avatar_url)")
        .eq("workspace_id", workspaceId)
        .or(`full_name.ilike.${term},email.ilike.${term}`, { referencedTable: "profiles" })
        .limit(6),
    ]).then(([t, m]) => {
      if (cancelled) return;
      setTasks((t.data ?? []) as TaskHit[]);
      setMembers(((m.data ?? []) as unknown as { profiles: MemberHit }[]).map((r) => r.profiles));
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [debounced, open, workspaceId]);

  function go(href: string) {
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  const pages = NAV_ITEMS.filter((i) => i.available && i.label.toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-9 w-9 justify-center px-0 text-muted-foreground sm:w-64 sm:justify-start sm:px-3"
        aria-label="Buscar (Ctrl + K)"
      >
        <Search />
        <span className="hidden flex-1 text-left font-normal sm:inline">Buscar...</span>
        <kbd className="hidden rounded border bg-secondary px-1.5 text-[10px] font-medium sm:inline">Ctrl K</kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl gap-0 overflow-hidden p-0 [&>button:last-child]:hidden">
          <DialogTitle className="sr-only">Busca global</DialogTitle>
          <DialogDescription className="sr-only">Pesquise tarefas, membros e páginas</DialogDescription>
          <Command shouldFilter={false}>
            <CommandInput value={query} onValueChange={setQuery} placeholder="Buscar tarefas, membros ou páginas..." />
            <CommandList>
              <CommandEmpty>{loading ? "Buscando..." : debounced.length < 2 ? "Digite ao menos 2 letras." : "Nada encontrado."}</CommandEmpty>
              {tasks.length > 0 && (
                <CommandGroup heading="Tarefas">
                  {tasks.map((t) => (
                    <CommandItem key={t.id} value={`task-${t.id}`} onSelect={() => go(`/tarefas?tarefa=${t.id}`)}>
                      <CheckSquare className="text-primary" />
                      <span className="truncate">{t.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {members.length > 0 && (
                <CommandGroup heading="Membros">
                  {members.map((m) => (
                    <CommandItem key={m.id} value={`member-${m.id}`} onSelect={() => go(`/equipe?busca=${encodeURIComponent(m.email)}`)}>
                      <UserAvatar name={m.full_name || m.email} src={m.avatar_url} size="xs" />
                      <span className="truncate">{m.full_name || m.email}</span>
                      <span className="ml-auto truncate text-xs text-muted-foreground">{m.email}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {pages.length > 0 && (
                <CommandGroup heading="Páginas">
                  {pages.map((p) => (
                    <CommandItem key={p.href} value={`page-${p.href}`} onSelect={() => go(p.href)}>
                      <p.icon />
                      {p.label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {members.length === 0 && tasks.length === 0 && debounced.length >= 2 && !loading && pages.length === 0 && (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                  <UserRound className="h-4 w-4" /> Nenhum resultado para “{debounced}”.
                </div>
              )}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
