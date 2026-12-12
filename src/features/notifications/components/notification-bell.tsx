"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { AppNotification } from "@/types/domain";
import { timeAgo } from "@/utils/date";
import { toUserMessage } from "@/utils/errors";
import { NOTIFICATION_ICON } from "../constants";

const PAGE = 30;

export function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [list, count] = await Promise.all([
      supabase
        .from("notifications")
        .select("id, type, title, body, task_id, read_at, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(PAGE),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null),
    ]);
    if (!list.error) setItems((list.data ?? []) as AppNotification[]);
    if (!count.error) setUnread(count.count ?? 0);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    const supabase = createClient();
    // Gera alertas de prazo próximo/atraso para o usuário e então carrega
    supabase.rpc("sync_deadline_notifications").then(() => load());

    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload) => {
          const n = payload.new as AppNotification;
          setItems((prev) => [n, ...prev.filter((p) => p.id !== n.id)].slice(0, PAGE));
          setUnread((u) => u + 1);
          toast(n.title, { description: n.body ?? undefined });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, load]);

  async function markRead(ids: string[]) {
    if (ids.length === 0) return;
    const now = new Date().toISOString();
    const previous = items;
    setItems((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, read_at: n.read_at ?? now } : n)));
    setUnread((u) => Math.max(0, u - ids.filter((id) => !previous.find((p) => p.id === id)?.read_at).length));
    const { error } = await createClient().from("notifications").update({ read_at: now }).in("id", ids);
    if (error) {
      setItems(previous);
      toast.error(toUserMessage(error));
      load();
    }
  }

  async function markAllRead() {
    const now = new Date().toISOString();
    const previous = items;
    setItems((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? now })));
    setUnread(0);
    const { error } = await createClient().from("notifications").update({ read_at: now }).eq("user_id", userId).is("read_at", null);
    if (error) {
      setItems(previous);
      toast.error(toUserMessage(error));
      load();
    }
  }

  function openNotification(n: AppNotification) {
    if (!n.read_at) markRead([n.id]);
    setOpen(false);
    if (n.type === "radar_digest") router.push("/radar");
    else if (n.task_id) router.push(`/tarefas?tarefa=${n.task_id}`);
    else router.push("/dashboard");
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notificações${unread ? `: ${unread} não lidas` : ""}`}>
          <Bell className="!h-[18px] !w-[18px]" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground ring-2 ring-background">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(380px,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Notificações</p>
          <Button variant="ghost" size="sm" onClick={markAllRead} disabled={unread === 0}>
            <CheckCheck /> Marcar todas como lidas
          </Button>
        </div>
        <div className="max-h-[420px] overflow-y-auto scrollbar-thin">
          {loading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="h-8 w-8 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <Bell className="mx-auto h-8 w-8 text-muted-foreground/50" />
              <p className="mt-3 text-sm font-medium">Tudo em dia</p>
              <p className="mt-1 text-xs text-muted-foreground">Você será avisado quando receber tarefas, comentários ou prazos.</p>
            </div>
          ) : (
            <ul>
              {items.map((n) => {
                const meta = NOTIFICATION_ICON[n.type];
                const Icon = meta.icon;
                return (
                  <li key={n.id}>
                    <button
                      onClick={() => openNotification(n)}
                      className={cn(
                        "flex w-full gap-3 border-b px-4 py-3 text-left transition-colors last:border-0 hover:bg-secondary/60",
                        !n.read_at && "bg-primary/[0.04]",
                      )}
                    >
                      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", meta.className)}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium leading-snug">{n.title}</span>
                        {n.body && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{n.body}</span>}
                        <span className="mt-1 block text-[11px] text-muted-foreground/80">{timeAgo(n.created_at)}</span>
                      </span>
                      {!n.read_at && <span aria-label="Não lida" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
