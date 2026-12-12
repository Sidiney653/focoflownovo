"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, ExternalLink, Radar, Siren } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { isRadarOnScope, pickHighlights, RADAR_TOPICS, type RadarTopic } from "@/lib/radar/topics";
import { cn } from "@/lib/utils";
import type { RadarItem, RadarSource } from "@/services/radar.service";
import { timeAgo } from "@/utils/date";
import { markRadarReadAction, refreshRadarAction } from "../actions";
import { PlatformBadges, TOPIC_VARIANT } from "./radar-view";

interface Props {
  items: RadarItem[];
  sources: Pick<RadarSource, "id" | "name">[];
  configured: boolean;
}

/** Card do Dashboard: low ticket + resposta direta no Facebook Ads, últimas 24 horas. */
export function RadarDashboardCard({ items: initial, sources, configured }: Props) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [now, setNow] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => { setItems(initial.filter((i) => isRadarOnScope(`${i.title} ${i.summary ?? ""} ${i.title_original ?? ""}`))); setNow(Date.now()); }, [initial]);

  // Ao abrir o Dashboard, busca novidades (limitado a 1 coleta a cada 10 min no servidor)
  const started = useRef(false);
  useEffect(() => {
    if (!configured || started.current) return;
    started.current = true;
    setChecking(true);
    refreshRadarAction().then((res) => {
      setChecking(false);
      if (res.ok && !("skipped" in res.data) && res.data.newItems > 0) router.refresh();
    });
  }, [configured, router]);

  const names = new Map(sources.map((s) => [s.id, s.name]));
  const { last24h, highlights, alerts } = now ? pickHighlights(items, now, 5) : { last24h: [], highlights: [], alerts: [] };

  function open(id: string) {
    setItems((l) => l.map((i) => (i.id === id ? { ...i, read: true } : i)));
    markRadarReadAction([id]);
  }

  return (
    <Card className="cascade card-lift flex flex-col" style={{ animationDelay: "330ms" }}>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2"><Radar className="h-4 w-4 text-primary" /> Anúncios hoje</CardTitle>
        <Link href="/radar" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          Ver tudo <ArrowUpRight className="h-4 w-4" />
        </Link>
      </CardHeader>
      <CardContent className="flex-1">
        {!now ? (
          <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : !configured ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            O Radar precisa da variável <code>SUPABASE_SERVICE_ROLE_KEY</code> configurada no servidor para buscar as notícias.
          </p>
        ) : last24h.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {checking ? "Buscando as notícias de hoje…" : "Nenhuma novidade de Meta Ads, low ticket ou resposta direta nas últimas 24 horas."}
          </p>
        ) : (
          <>
            <p className="mb-2 text-sm text-muted-foreground">
              {last24h.length} notícia{last24h.length > 1 ? "s" : ""} nas últimas 24h
              {alerts.length > 0 && <> · <b className="text-destructive">{alerts.length} alerta{alerts.length > 1 ? "s" : ""}</b></>}
            </p>
            <ul className="divide-y">
              {highlights.map((i) => (
                <li key={i.id} className="py-2.5">
                  <a href={i.link} target="_blank" rel="noopener noreferrer" onClick={() => open(i.id)}
                    className={cn("group text-sm font-semibold leading-snug hover:text-primary", i.read && "font-medium text-muted-foreground")}>
                    {i.topics.includes("outage") && <Siren className="mr-1 inline h-3.5 w-3.5 text-destructive" />}
                    {i.title} <ExternalLink className="inline h-3 w-3 opacity-40 group-hover:opacity-100" />
                  </a>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <PlatformBadges platforms={i.platforms} />
                    {i.translated && <span title={i.title_original ?? undefined} className="rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-semibold">Traduzido</span>}
                    <span>{names.get(i.source_id)}</span><span>·</span><span>{timeAgo(i.published_at)}</span>
                    {i.topics.slice(0, 2).map((t) => RADAR_TOPICS[t as RadarTopic] && (
                      <Badge key={t} variant={TOPIC_VARIANT[t as RadarTopic]} className="text-[11px]">{RADAR_TOPICS[t as RadarTopic].label}</Badge>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
