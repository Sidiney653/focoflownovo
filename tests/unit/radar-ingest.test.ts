// Fluxo de coleta com banco e internet simulados. Rodar: npx tsx --conditions=react-server tests/unit/radar-ingest.test.ts
import { refreshWorkspaceRadar } from "../../src/lib/radar/ingest";
import type { SupabaseClient } from "@supabase/supabase-js";

let fail = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "ok   " : "FALHA") + "  " + m); if (!c) fail++; };

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {
  radar_sources: [
    { id: "s1", workspace_id: "w1", name: "News", url: "https://news.example.com/rss", keywords: [], enabled: true },
    { id: "s2", workspace_id: "w1", name: "Geral", url: "https://geral.example.com/feed", keywords: ["meta", "facebook"], enabled: true },
    { id: "s3", workspace_id: "w1", name: "Quebrada", url: "https://broken.example.com/feed", keywords: [], enabled: true },
  ],
  radar_items: [], radar_refresh: [{ workspace_id: "w1", last_run_at: null, last_digest_date: null }],
  workspace_members: [{ workspace_id: "w1", user_id: "u1", status: "active" }, { workspace_id: "w1", user_id: "u2", status: "active" }],
  notifications: [],
};

// Mini cliente compatível com o subconjunto usado do supabase-js
function from(table: string) {
  let op = "select"; let payload: Row | Row[] | null = null; let opts: Record<string, unknown> = {};
  const filters: ((r: Row) => boolean)[] = []; let lim = Infinity; let single = false;
  const api = {
    select() { return api; }, insert(p: Row | Row[]) { op = "insert"; payload = p; return api; },
    upsert(p: Row | Row[], o: Record<string, unknown>) { op = "upsert"; payload = p; opts = o; return api; },
    update(p: Row) { op = "update"; payload = p; return api; }, delete() { op = "delete"; return api; },
    eq(k: string, v: unknown) { filters.push((r) => r[k] === v); return api; }, in(k: string, v: unknown[]) { filters.push((r) => v.includes(r[k])); return api; },
    gte(k: string, v: string) { filters.push((r) => String(r[k]) >= v); return api; }, lt(k: string, v: string) { filters.push((r) => String(r[k]) < v); return api; },
    order() { return api; }, limit(n: number) { lim = n; return api; }, maybeSingle() { single = true; return api; }, single() { single = true; return api; },
    then(res: (v: { data: unknown; error: null }) => void) {
      const rows = db[table]; let data: unknown = null;
      const match = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "select") data = single ? match[0] ?? null : match.slice(0, lim);
      if (op === "insert") { const l = ([] as Row[]).concat(payload!); rows.push(...l); data = l; }
      if (op === "update") { match.forEach((r) => Object.assign(r, payload)); data = match; }
      if (op === "delete") { db[table] = rows.filter((r) => !match.includes(r)); data = match; }
      if (op === "upsert") {
        const l = ([] as Row[]).concat(payload!); const out: Row[] = [];
        const keys = String(opts.onConflict).split(",");
        for (const p of l) {
          const ex = rows.find((r) => keys.every((k) => r[k] === p[k]));
          if (ex) { if (!opts.ignoreDuplicates) Object.assign(ex, p); } else { const n = { id: "i" + rows.length, ...p }; rows.push(n); out.push(n); }
        }
        data = out;
      }
      res({ data, error: null });
    },
  };
  return api;
}
const admin = { from } as unknown as SupabaseClient;

const now = new Date();
const iso = (h: number) => new Date(now.getTime() - h * 3600000).toUTCString();
const feeds: Record<string, string> = {
  "https://news.example.com/rss": `<rss><channel>
    <item><title>Instabilidade no Gerenciador de Anúncios da Meta</title><link>https://n.ex/1</link><guid>n1</guid><pubDate>${iso(2)}</pubDate></item>
    <item><title>Meta muda política de anúncios políticos</title><link>https://n.ex/2</link><guid>n2</guid><pubDate>${iso(5)}</pubDate></item>
    <item><title>Notícia antiga</title><link>https://n.ex/3</link><guid>n3</guid><pubDate>${new Date(now.getTime() - 90 * 86400000).toUTCString()}</pubDate></item>
  </channel></rss>`,
  "https://geral.example.com/feed": `<rss><channel>
    <item><title>Facebook testa novo formato de Reels Ads</title><link>https://g.ex/1</link><guid>g1</guid><pubDate>${iso(3)}</pubDate></item>
    <item><title>Meta launches new AI tools for advertisers</title><link>https://g.ex/3</link><guid>g3</guid><pubDate>${iso(4)}</pubDate></item>
    <item><title>Google lança novidade no YouTube</title><link>https://g.ex/2</link><guid>g2</guid><pubDate>${iso(3)}</pubDate></item>
  </channel></rss>`,
};
let translations = 0;
globalThis.fetch = (async (url: string) => {
  if (url.startsWith("https://api.mymemory.translated.net/")) {
    translations++;
    const q = decodeURIComponent(new URL(url).searchParams.get("q") ?? "");
    return { ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: "PT: " + q } }) } as Response;
  }
  const body = feeds[url];
  return { ok: !!body, status: body ? 200 : 503, text: async () => body ?? "" } as Response;
}) as typeof fetch;

(async () => {
  const r1 = await refreshWorkspaceRadar(admin, "w1");
  ok(r1.sources === 3 && r1.failed === 1, "consulta 3 fontes e registra 1 com erro");
  ok(r1.newItems === 4, "grava só notícias recentes e relevantes (4)");
  const en = db.radar_items.find((i) => i.guid === "g3")!;
  ok(en.translated === true && en.title === "PT: Meta launches new AI tools for advertisers" && en.title_original === "Meta launches new AI tools for advertisers", "notícia em inglês traduzida, original guardado");
  const pt = db.radar_items.find((i) => i.guid === "g1")!;
  ok(pt.lang === "pt" && !pt.translated && pt.title === "Facebook testa novo formato de Reels Ads", "notícia em português não é traduzida");
  ok(translations === 1, "só 1 chamada de tradução (apenas o que estava em inglês)");
  ok(!db.radar_items.some((i) => i.title === "Google lança novidade no YouTube"), "palavras-chave filtram fonte geral");
  ok(!db.radar_items.some((i) => i.title === "Notícia antiga"), "descarta notícias com mais de 60 dias");
  const inst = db.radar_items.find((i) => String(i.title).startsWith("Instabilidade"))!;
  ok((inst.topics as string[]).includes("outage"), "classifica instabilidade");
  const s3 = db.radar_sources.find((s) => s.id === "s3")!;
  ok(s3.last_status === "error" && String(s3.last_error).includes("503"), "fonte quebrada fica marcada com o erro");
  ok(db.radar_sources.find((s) => s.id === "s1")!.last_status === "ok", "fonte saudável marcada como ok");
  ok(JSON.stringify(inst.platforms) === '["meta"]', "notícia marcada com a plataforma Meta");
  ok(db.notifications.length === 2 && String(db.notifications[0].title).includes("Radar de Anúncios") && String(db.notifications[0].title).includes("4 novidades") && String(db.notifications[0].title).includes("2 alertas"), "resumo diário enviado aos 2 membros com contagem de alertas");
  const r2 = await refreshWorkspaceRadar(admin, "w1");
  ok(r2.newItems === 0, "segunda coleta não duplica notícias");
  ok(translations === 1, "segunda coleta não traduz de novo");
  ok(db.notifications.length === 2, "resumo diário não se repete no mesmo dia");
  ok(!!db.radar_refresh[0].last_run_at, "registra horário da última coleta");
  console.log(fail ? `\n${fail} FALHA(S)` : "\nRADAR INGEST: TODOS OS TESTES PASSARAM");
  process.exit(fail ? 1 : 0);
})();
