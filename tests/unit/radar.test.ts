// Testes do Radar: leitura de feeds e classificação. Rodar: npx tsx tests/unit/radar.test.ts
import { parseFeed, isSafeFeedUrl, stripHtml } from "../../src/lib/radar/feeds";
import { classify, detectPlatforms, matchesKeywords, pickHighlights, platformHintFromUrl } from "../../src/lib/radar/topics";

let fail = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "ok   " : "FALHA") + "  " + m); if (!c) fail++; };

const rss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Google News</title>
<item><title>Meta anuncia mudanças no Advantage+ para anunciantes - Meio &amp; Mensagem</title><link>https://news.google.com/rss/articles/abc</link>
<guid isPermaLink="false">CBMiabc</guid><pubDate>Wed, 07 Oct 2026 13:00:00 GMT</pubDate><description>&lt;a href="x"&gt;Meta anuncia&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font color="#6f6f6f"&gt;Meio &amp;amp; Mensagem&lt;/font&gt;</description></item>
<item><title>Instabilidade no Gerenciador de Anúncios afeta campanhas</title><link>https://ex.com/2</link><pubDate>Thu, 08 Oct 2026 09:00:00 -0300</pubDate></item>
<item><title>Sem link</title></item>
</channel></rss>`;
const items = parseFeed(rss);
ok(items.length === 2, "RSS: lê itens válidos e descarta sem link");
ok(items[0].title === "Meta anuncia mudanças no Advantage+ para anunciantes - Meio & Mensagem", "RSS: decodifica entidades no título");
ok(items[0].guid === "CBMiabc" && items[0].publishedAt === "2026-10-07T13:00:00.000Z", "RSS: guid e data");
ok(items[0].summary === "Meta anuncia Meio & Mensagem", "RSS: remove HTML do resumo");
ok(items[1].publishedAt === "2026-10-08T12:00:00.000Z", "RSS: converte fuso horário");

const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Blog</title>
<entry><title type="html">Marketing API v24.0 is now available</title><link rel="alternate" href="https://developers.facebook.com/blog/post/1"/>
<id>tag:dev,2026:1</id><updated>2026-10-06T10:00:00Z</updated><summary>New &lt;b&gt;Conversions API&lt;/b&gt; features and deprecations.</summary></entry></feed>`;
const a = parseFeed(atom);
ok(a.length === 1 && a[0].link === "https://developers.facebook.com/blog/post/1" && a[0].guid === "tag:dev,2026:1", "Atom: link alternate e id");
ok(a[0].summary === "New Conversions API features and deprecations.", "Atom: resumo sem HTML");

ok(classify(items[0].title).includes("ai"), "classifica Advantage+ como IA");
ok(!classify(items[0].title).includes("api"), "não confunde texto com API");
ok(classify(items[1].title).includes("outage"), "classifica instabilidade");
const t = classify(`${a[0].title} ${a[0].summary}`);
ok(t.includes("api") && t.includes("measurement"), "classifica API e mensuração");
ok(!classify("Rápido crescimento do mercado").includes("api"), "palavra curta só casa inteira (rápido ≠ api)");
ok(classify("New AI tools for advertisers, says Meta").includes("ai"), "reconhece 'AI,' com pontuação");

ok(matchesKeywords("Instagram adds new Reels ads", ["ads"]), "palavra-chave 'ads' encontrada");
ok(!matchesKeywords("Page loads faster in new update", ["ads"]), "'ads' não casa com 'loads'");
ok(matchesKeywords("Qualquer coisa", []), "sem palavras-chave mantém tudo");

ok(isSafeFeedUrl("https://about.fb.com/news/feed/"), "URL pública permitida");
ok(!isSafeFeedUrl("http://localhost:3000/x") && !isSafeFeedUrl("http://192.168.0.1/feed") && !isSafeFeedUrl("file:///etc/passwd"), "bloqueia endereços internos");
ok(stripHtml("<p>Olá&nbsp;<b>mundo</b> &#8217;</p>") === "Olá mundo ’", "stripHtml");

const nowMs = Date.parse("2026-10-08T12:00:00Z");
const h = (hoursAgo: number) => new Date(nowMs - hoursAgo * 3600000).toISOString();
const sample = [
  { id: "a", topics: ["formats"], published_at: h(1) },
  { id: "b", topics: ["outage"], published_at: h(5) },
  { id: "c", topics: ["policy", "delivery"], published_at: h(3) },
  { id: "d", topics: ["ai"], published_at: h(30) },
];
const hl = pickHighlights(sample, nowMs, 5);
ok(hl.last24h.length === 3, "dashboard: só notícias das últimas 24h");
ok(hl.highlights[0].id === "c" && hl.highlights[1].id === "b", "dashboard: alertas e temas importantes primeiro");
ok(hl.alerts.length === 2, "dashboard: conta alertas (instabilidade + política)");
ok(pickHighlights(sample, nowMs, 1).highlights.length === 1, "dashboard: respeita o limite de itens");

ok(JSON.stringify(detectPlatforms("Google Ads lança novidades no Performance Max")) === '["google"]', "plataforma: Google Ads");
ok(JSON.stringify(detectPlatforms("YouTube testa anúncios nos Shorts")) === '["youtube"]', "plataforma: YouTube");
ok(JSON.stringify(detectPlatforms("Instagram e Facebook mudam o Advantage+")) === '["meta"]', "plataforma: Meta");
ok(detectPlatforms("Meta e Google disputam anunciantes").length === 2, "plataforma: notícia com Meta e Google");
ok(detectPlatforms("Mercado de varejo cresce").length === 0, "plataforma: notícia sem plataforma");
ok(platformHintFromUrl("https://blog.google/products/ads-commerce/rss/") === "google", "pista: blog oficial do Google");
ok(platformHintFromUrl("https://ads-developers.googleblog.com/feeds/posts/default") === "google", "pista: Google Ads Developer Blog");
ok(platformHintFromUrl("https://about.fb.com/news/feed/") === "meta", "pista: Meta Newsroom");
ok(platformHintFromUrl("https://blog.youtube/rss/") === "youtube", "pista: blog do YouTube");
ok(platformHintFromUrl("https://news.google.com/rss/search?q=x") === null, "pista: Google Notícias não força plataforma");
ok(classify("Google amplia o Performance Max e a correspondência ampla").includes("ai") && classify("Google amplia o Performance Max e a correspondência ampla").includes("delivery"), "temas de Google Ads (IA e entrega)");
ok(classify("Novos anúncios bumper nos Shorts do YouTube").includes("formats"), "temas de YouTube (formatos)");

ok(detectPlatforms("Meta amplia anúncios para WhatsApp no Brasil").includes("whatsapp"), "plataforma: WhatsApp");
ok(detectPlatforms("Meta amplia anúncios para WhatsApp no Brasil").includes("meta"), "WhatsApp também conta como Meta");
ok(detectPlatforms("New click-to-WhatsApp ads features").includes("whatsapp"), "plataforma: click-to-WhatsApp");
ok(platformHintFromUrl("https://business.whatsapp.com/blog/rss") === "whatsapp", "pista: site do WhatsApp Business");
ok(classify("Como montar um funil de vendas com VSL e copy de resposta direta").includes("direct"), "tema: resposta direta (PT)");
ok(classify("Direct response advertising: offer and landing page tests").includes("direct"), "tema: resposta direta (EN)");
ok(classify("Campanhas de click to WhatsApp geram mais leads").includes("direct"), "tema: campanha de WhatsApp conta como resposta direta");

console.log(fail ? `\n${fail} FALHA(S)` : "\nRADAR UNIT: TODOS OS TESTES PASSARAM");
process.exit(fail ? 1 : 0);
