"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, BookmarkCheck, CheckCheck, ExternalLink, Languages, Newspaper, RefreshCw, Search, Settings2, Siren } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/empty-state";
import { pickHighlights, PLATFORM_KEYS, RADAR_PLATFORMS, RADAR_TOPICS, TOPIC_KEYS, type RadarPlatform, type RadarTopic } from "@/lib/radar/topics";
import { cn } from "@/lib/utils";
import type { RadarItem, RadarSource } from "@/services/radar.service";
import { timeAgo, toDateKey } from "@/utils/date";
import { markRadarReadAction, refreshRadarAction, toggleRadarSavedAction } from "../actions";
import { SourcesDialog } from "./sources-dialog";

const POLL_MS = 15 * 60 * 1000; // enquanto a aba está aberta, busca novidades a cada 15 min
export const TOPIC_VARIANT: Record<RadarTopic, "destructive" | "warning" | "info" | "violet" | "default" | "secondary" | "success"> = {
  outage: "destructive", policy: "warning", api: "info", measurement: "violet", ai: "default", direct: "default", lowticket: "success", formats: "secondary", delivery: "success", business: "secondary",
};

type Period = "today" | "7d" | "30d";

/** Cores das marcas para identificar a plataforma de relance */
export const PLATFORM_STYLE: Record<RadarPlatform, string> = {
  meta: "bg-[#0866FF]/15 text-[#5b9bff]",
  google: "bg-[#34A853]/15 text-[#5cc77a]",
  youtube: "bg-[#FF0000]/15 text-[#ff6b6b]",
  whatsapp: "bg-[#25D366]/15 text-[#4ade80]",
};

export function PlatformBadges({ platforms, className }: { platforms: string[]; className?: string }) {
  return (
    <>
      {platforms.filter((p): p is RadarPlatform => p in RADAR_PLATFORMS).map((p) => (
        <span key={p} className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold", PLATFORM_STYLE[p], className)}>
          {RADAR_PLATFORMS[p].label}
        </span>
      ))}
    </>
  );
}

interface RadarViewProps {
  items: RadarItem[];
  sources: RadarSource[];
  lastRunAt: string | null;
  isAdmin: boolean;
  configured: boolean;
}

function dayLabel(key: string, today: string, yesterday: string) {
  if (key === today) return "Hoje";
  if (key === yesterday) return "Ontem";
  return new Date(key + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
}

export function RadarView({ items: initial, sources, lastRunAt, isAdmin, configured }: RadarViewProps) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [period, setPeriod] = useState<Period>("7d");
  const [topic, setTopic] = useState<RadarTopic | "">("");
  const [platform, setPlatform] = useState<RadarPlatform | "">("");
  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [, startTransition] = useTransition();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setItems(initial), [initial]);
  useEffect(() => setNow(new Date()), [initial]);

  const sourceName = useMemo(() => new Map(sources.map((s) => [s.id, s.name])), [sources]);

  const refresh = useCallback(async (manual: boolean) => {
    if (!configured) return;
    setRefreshing(true);
    const res = await refreshRadarAction({ manual });
    setRefreshing(false);
    if (!res.ok) { if (manual) toast.error(res.error); return; }
    if ("skipped" in res.data) { if (manual) toast.info("As notícias foram atualizadas há menos de 1 minuto."); return; }
    if (manual || res.data.newItems > 0) toast.success(res.data.newItems ? `${res.data.newItems} notícia(s) nova(s).` : "Tudo atualizado, sem novidades.", { description: res.data.failed ? `${res.data.failed} fonte(s) com erro.` : undefined });
    startTransition(() => router.refresh());
  }, [configured, router]);

  // Atualiza ao abrir (se estiver desatualizado) e periodicamente com a aba aberta
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; refresh(false); }
    const id = setInterval(() => { if (document.visibilityState === "visible") refresh(false); }, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  if (!now) return null;
  const today = toDateKey(now);
  const yesterday = toDateKey(new Date(now.getTime() - 86400000));
  const from = period === "today" ? today : toDateKey(new Date(now.getTime() - (period === "7d" ? 6 : 29) * 86400000));
  const { last24h, highlights, alerts } = pickHighlights(items, now.getTime());

  const filtered = items.filter((i) => {
    const key = toDateKey(new Date(i.published_at));
    if (key < from) return false;
    if (topic && !i.topics.includes(topic)) return false;
    if (platform && !i.platforms.includes(platform)) return false;
    if (source && i.source_id !== source) return false;
    if (onlyUnread && i.read) return false;
    if (onlySaved && !i.saved) return false;
    if (q && !`${i.title} ${i.summary ?? ""}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });
  const groups = new Map<string, RadarItem[]>();
  filtered.forEach((i) => { const k = toDateKey(new Date(i.published_at)); groups.set(k, [...(groups.get(k) ?? []), i]); });
  const failing = sources.filter((s) => s.enabled && s.last_status === "error");

  function patch(ids: string[], p: Partial<RadarItem>) {
    setItems((list) => list.map((i) => (ids.includes(i.id) ? { ...i, ...p } : i)));
  }
  async function markRead(ids: string[], read = true) {
    if (!ids.length) return;
    patch(ids, { read });
    const res = await markRadarReadAction(ids, read);
    if (!res.ok) { patch(ids, { read: !read }); toast.error(res.error); }
  }
  async function toggleSaved(i: RadarItem) {
    patch([i.id], { saved: !i.saved });
    const res = await toggleRadarSavedAction(i.id, !i.saved);
    if (!res.ok) { patch([i.id], { saved: i.saved }); toast.error(res.error); }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[1.7rem]">Radar de Anúncios</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Em português (notícias em inglês são traduzidas automaticamente). Novidades e alertas de anúncios online (Meta, Google, YouTube e WhatsApp), de resposta direta, do mercado low ticket e de campanhas de WhatsApp, de fontes oficiais e especializadas. A coleta roda ao abrir a aba e a cada 15 minutos com ela aberta.
            {lastRunAt && <> · Atualizado {timeAgo(lastRunAt)}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && <Button variant="outline" onClick={() => setSourcesOpen(true)}><Settings2 /> Fontes</Button>}
          <Button onClick={() => refresh(true)} loading={refreshing} disabled={!configured}><RefreshCw /> Atualizar agora</Button>
        </div>
      </div>

      {!configured && (
        <Card className="border-warning/40 bg-warning/5 p-4 text-sm">
          <b>Falta uma configuração no servidor.</b> O Radar coleta notícias pelo servidor e precisa da variável <code>SUPABASE_SERVICE_ROLE_KEY</code> (gratuita, em Supabase → Project Settings → API). Veja o README.
        </Card>
      )}
      {isAdmin && failing.length > 0 && (
        <button onClick={() => setSourcesOpen(true)} className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-left text-sm">
          {failing.length} fonte(s) com erro na última coleta: {failing.map((s) => s.name).join(", ")}. <span className="font-semibold text-primary">Ver fontes</span>
        </button>
      )}

      {/* Resumo das últimas 24h */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-semibold"><Newspaper className="h-4 w-4 text-primary" /> Resumo das últimas 24 horas</h2>
          <span className="text-sm text-muted-foreground">{last24h.length} notícia(s){alerts.length > 0 && <> · <b className="text-destructive">{alerts.length} alerta(s)</b></>}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {PLATFORM_KEYS.map((p) => {
            const n = last24h.filter((i) => i.platforms.includes(p)).length;
            return n ? <span key={p} className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold", PLATFORM_STYLE[p])}>{RADAR_PLATFORMS[p].label}: {n}</span> : null;
          })}
          {TOPIC_KEYS.map((k) => {
            const n = last24h.filter((i) => i.topics.includes(k)).length;
            return n ? <Badge key={k} variant={TOPIC_VARIANT[k]}>{RADAR_TOPICS[k].label}: {n}</Badge> : null;
          })}
          {last24h.length === 0 && <span className="text-sm text-muted-foreground">Nenhuma notícia nas últimas 24 horas ainda.</span>}
        </div>
        {highlights.length > 0 && (
          <ol className="mt-4 flex flex-col gap-2">
            {highlights.map((i, idx) => (
              <li key={i.id} className="flex gap-3 text-sm">
                <span className="w-5 shrink-0 font-bold text-primary tabular-nums">{idx + 1}.</span>
                <a href={i.link} target="_blank" rel="noopener noreferrer" onClick={() => markRead([i.id])} className="min-w-0 hover:text-primary">
                  {i.topics.includes("outage") && <Siren className="mr-1 inline h-3.5 w-3.5 text-destructive" />}
                  <PlatformBadges platforms={i.platforms} className="mr-1.5 align-middle" />
                  <span className="font-medium">{i.title}</span>
                  <span className="text-muted-foreground"> · {sourceName.get(i.source_id)}</span>
                </a>
              </li>
            ))}
          </ol>
        )}
      </Card>

      {/* Filtros */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Plataforma">
          {(["", ...PLATFORM_KEYS] as (RadarPlatform | "")[]).map((p) => (
            <button key={p || "all"} onClick={() => setPlatform(p)} aria-pressed={platform === p}
              className={cn("h-8 rounded-full border px-3 text-sm font-semibold", platform === p ? "border-primary/50 bg-primary/10" : "text-muted-foreground hover:bg-secondary")}>
              {p ? RADAR_PLATFORMS[p].label : "Todas as plataformas"}
              <span className="ml-1.5 text-xs opacity-70">{p ? items.filter((i) => i.platforms.includes(p)).length : items.length}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["today", "7d", "30d"] as Period[]).map((p) => (
            <button key={p} onClick={() => setPeriod(p)} className={cn("h-8 rounded-full border px-3 text-sm font-medium", period === p ? "border-primary/50 bg-primary/10" : "text-muted-foreground hover:bg-secondary")}>
              {p === "today" ? "Hoje" : p === "7d" ? "7 dias" : "30 dias"}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-border" />
          <button onClick={() => setOnlyUnread(!onlyUnread)} className={cn("h-8 rounded-full border px-3 text-sm font-medium", onlyUnread ? "border-primary/50 bg-primary/10" : "text-muted-foreground hover:bg-secondary")}>Não lidas</button>
          <button onClick={() => setOnlySaved(!onlySaved)} className={cn("h-8 rounded-full border px-3 text-sm font-medium", onlySaved ? "border-primary/50 bg-primary/10" : "text-muted-foreground hover:bg-secondary")}>Salvas</button>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => markRead(filtered.filter((i) => !i.read).map((i) => i.id))} disabled={!filtered.some((i) => !i.read)}>
            <CheckCheck /> Marcar todas como lidas
          </Button>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nas notícias" className="pl-9" aria-label="Buscar nas notícias" />
          </div>
          <Select value={topic || "all"} onValueChange={(v) => setTopic(v === "all" ? "" : (v as RadarTopic))}>
            <SelectTrigger className="sm:w-48" aria-label="Tema"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os temas</SelectItem>
              {TOPIC_KEYS.map((k) => <SelectItem key={k} value={k}>{RADAR_TOPICS[k].label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={source || "all"} onValueChange={(v) => setSource(v === "all" ? "" : v)}>
            <SelectTrigger className="sm:w-56" aria-label="Fonte"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as fontes</SelectItem>
              {sources.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Lista agrupada por dia */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={Newspaper}
          title={items.length === 0 ? "Nenhuma notícia coletada ainda" : "Nada encontrado com esses filtros"}
          description={items.length === 0 ? "Clique em Atualizar agora para buscar as novidades nas fontes." : "Tente ampliar o período ou limpar os filtros."}
        />
      ) : (
        [...groups.entries()].map(([key, list]) => (
          <section key={key}>
            <h3 className="mb-2 text-sm font-semibold capitalize text-muted-foreground">{dayLabel(key, today, yesterday)} · {list.length}</h3>
            <Card className="divide-y overflow-hidden">
              {list.map((i) => (
                <article key={i.id} className={cn("flex gap-3 px-4 py-3", !i.read && "bg-primary/[0.03]")}>
                  <span aria-label={i.read ? "Lida" : "Não lida"} className={cn("mt-2 h-2 w-2 shrink-0 rounded-full", i.read ? "bg-transparent" : "bg-primary")} />
                  <div className="min-w-0 flex-1">
                    <a href={i.link} target="_blank" rel="noopener noreferrer" onClick={() => markRead([i.id])}
                      className={cn("group inline font-semibold leading-snug hover:text-primary", i.read && "font-medium text-muted-foreground")}>
                      {i.title} <ExternalLink className="inline h-3.5 w-3.5 opacity-50 group-hover:opacity-100" />
                    </a>
                    {i.summary && i.summary !== i.title && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{i.summary}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <PlatformBadges platforms={i.platforms} />
                      {i.translated && (
                        <span title={i.title_original ? `Original: ${i.title_original}` : undefined} className="inline-flex items-center gap-1 rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-semibold">
                          <Languages className="h-3 w-3" /> Traduzido
                        </span>
                      )}
                      <span>{sourceName.get(i.source_id)}</span><span>·</span>
                      <time dateTime={i.published_at}>{new Date(i.published_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</time>
                      {i.topics.map((t) => RADAR_TOPICS[t as RadarTopic] && <Badge key={t} variant={TOPIC_VARIANT[t as RadarTopic]} className="text-[11px]">{RADAR_TOPICS[t as RadarTopic].label}</Badge>)}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <Button variant="ghost" size="icon" onClick={() => toggleSaved(i)} aria-label={i.saved ? "Remover dos salvos" : "Salvar"} aria-pressed={i.saved}>
                      {i.saved ? <BookmarkCheck className="text-primary" /> : <Bookmark />}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => markRead([i.id], !i.read)} aria-label={i.read ? "Marcar como não lida" : "Marcar como lida"}>
                      <CheckCheck className={i.read ? "text-success" : undefined} />
                    </Button>
                  </div>
                </article>
              ))}
            </Card>
          </section>
        ))
      )}

      {isAdmin && <SourcesDialog open={sourcesOpen} onOpenChange={setSourcesOpen} sources={sources} />}
    </div>
  );
}
