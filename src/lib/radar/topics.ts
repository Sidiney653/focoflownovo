/**
 * Escopo do Radar (pedido do Sidiney, 2026-12-12): SOMENTE low ticket +
 * resposta direta no Facebook Ads (Meta). Nada de Google, YouTube,
 * WhatsApp ou outro assunto.
 */
export const RADAR_PLATFORMS = {
  meta: { label: "Meta Ads", words: ["meta", "facebook", "instagram", "advantage+", "advantage plus", "meta ads", "facebook ads", "instagram ads"] },
} as const;

export type RadarPlatform = keyof typeof RADAR_PLATFORMS;
export const PLATFORM_KEYS = Object.keys(RADAR_PLATFORMS) as RadarPlatform[];

/** Temas do Radar (classificação por palavras-chave, PT e EN — sem custo de IA). */
export const RADAR_TOPICS = {
  direct: { label: "Resposta direta", priority: 4, words: ["direct response", "resposta direta", "copywriting", "copy", "vsl", "funil", "funnel", "landing page", "página de vendas", "pagina de vendas", "taxa de conversão", "conversion rate", "lead", "leads", "geração de leads", "lead generation", "oferta", "offer", "infoproduto", "lançamento", "perpétuo", "remarketing", "retargeting", "cpl", "teste a/b", "a/b test", "ab test", "creative testing", "teste de criativos", "dtc", "direct-to-consumer", "ecommerce", "e-commerce", "tráfego pago", "trafego pago", "performance marketing", "marketing de performance", "order bump", "upsell", "downsell", "checkout"] },
  lowticket: { label: "Low ticket", priority: 4, words: ["low ticket", "low-ticket", "baixo ticket", "produto de baixo ticket", "oferta low ticket", "produto de entrada", "tripwire", "oferta de entrada", "produto digital barato", "infoproduto barato", "low ticket offer", "low-ticket product", "low ticket product"] },
  outage: { label: "Instabilidade", priority: 7, words: ["outage", "fora do ar", "instabilidade", "instável", "bug", "falha", "queda", "down for", "not working", "erro na plataforma", "glitch"] },
  policy: { label: "Políticas", priority: 6, words: ["policy", "policies", "política", "políticas", "restrição", "restrict", "ban", "banido", "bloqueio", "compliance", "privacidade", "privacy", "regulat", "regulament", "lgpd", "gdpr", "dma", "lawsuit", "processo", "multa", "fine"] },
  api: { label: "API e técnico", priority: 5, words: ["marketing api", "graph api", "api", "sdk", "deprecat", "descontinu", "version", "versão", "developers", "endpoint"] },
  measurement: { label: "Mensuração", priority: 5, words: ["pixel", "conversions api", "capi", "attribution", "atribuição", "measurement", "mensuração", "tracking", "rastreamento", "ios", "conversion", "conversão", "lift", "reporting", "relatório"] },
  ai: { label: "IA e automação", priority: 4, words: ["advantage+", "advantage plus", "advantage", "andromeda", "ai", "inteligência artificial", "generative", "generativa", "automação", "automation", "llama", "meta ai", "ia"] },
  formats: { label: "Formatos e criativos", priority: 3, words: ["reels", "stories", "carousel", "carrossel", "formato", "format", "creative", "criativo", "vídeo", "video", "partnership ads", "creator", "influenc", "ugc", "gancho", "hook"] },
  delivery: { label: "Entrega e custos", priority: 3, words: ["algorithm", "algoritmo", "delivery", "entrega", "cpm", "cpc", "cpa", "roas", "custo", "cost", "auction", "leilão", "targeting", "segmentação", "audience", "público", "budget", "orçamento", "bidding", "lance", "conjunto de anúncios", "ad set", "campanha", "campaign", "frequência", "frequency"] },
  business: { label: "Mercado e negócios", priority: 2, words: ["earnings", "revenue", "receita", "faturamento", "ad revenue", "investidores", "investors", "market share", "advertisers", "anunciantes"] },
} as const;

export type RadarTopic = keyof typeof RADAR_TOPICS;
export const TOPIC_KEYS = Object.keys(RADAR_TOPICS) as RadarTopic[];

function normalize(text: string) {
  // minúsculas, pontuação vira espaço (mantém "+" de Advantage+)
  return ` ${text.toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, " ").replace(/\s+/g, " ").trim()} `;
}

/** Termos curtos (até 4 letras) só contam como palavra inteira: "api" não casa com "rápido". */
function has(t: string, word: string): boolean {
  const w = normalize(word).trim();
  if (!w) return false;
  return w.length <= 4 ? t.includes(` ${w} `) : t.includes(w);
}

export function classify(text: string): RadarTopic[] {
  const t = normalize(text);
  return TOPIC_KEYS.filter((k) => RADAR_TOPICS[k].words.some((w) => has(t, w)));
}

/** Fontes genéricas usam palavras-chave para manter só o que for relevante. */
export function matchesKeywords(text: string, keywords: string[]): boolean {
  if (!keywords.length) return true;
  const t = normalize(text);
  return keywords.some((k) => has(t, k));
}

export function detectPlatforms(text: string): RadarPlatform[] {
  const t = normalize(text);
  return PLATFORM_KEYS.filter((k) => RADAR_PLATFORMS[k].words.some((w) => has(t, w)));
}

/** Fontes oficiais de uma plataforma: usa o endereço como pista quando o texto não cita a plataforma. */
export function platformHintFromUrl(url: string): RadarPlatform | null {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (/(^|\.)(fb\.com|facebook\.com|meta\.com|instagram\.com)$/.test(host)) return "meta";
  return null;
}

export function topicScore(topics: string[]): number {
  return topics.reduce((s, k) => s + (RADAR_TOPICS[k as RadarTopic]?.priority ?? 0), 0);
}

/** Notícias das últimas 24h ordenadas por importância (alertas primeiro) e recência. */
export function pickHighlights<T extends { topics: string[]; published_at: string }>(items: T[], nowMs: number, limit = 5): { last24h: T[]; highlights: T[]; alerts: T[] } {
  const last24h = items.filter((i) => nowMs - new Date(i.published_at).getTime() < 86400000);
  const highlights = [...last24h].sort((a, b) => topicScore(b.topics) - topicScore(a.topics) || b.published_at.localeCompare(a.published_at)).slice(0, limit);
  const alerts = last24h.filter((i) => i.topics.includes("outage") || i.topics.includes("policy"));
  return { last24h, highlights, alerts };
}

// Plataformas/assuntos proibidos pelo Sidiney: se a notícia cita um
// deles, não entra — mesmo que também cite Meta. Radar é só low ticket
// + Facebook Ads, nada mais.
const OFF_SCOPE_WORDS = [
  "google", "youtube", "whatsapp", "tiktok", "linkedin", "pinterest",
  "snapchat", "seo", "search engine", "adwords", "performance max",
  "pmax", "bing", "microsoft ads", "amazon ads", "telegram",
  "twitter ads", "x ads", "threads ads",
];

// Só termos fortes entram. Palavra genérica sozinha ("oferta", "creative",
// "campaign", "audience", "conversion", "checkout", "instagram", "meta")
// NÃO basta: notícia genérica de marketing/negócios fica fora.
const FACEBOOK_ADS_WORDS = [
  "facebook ads", "meta ads", "instagram ads", "anúncios no facebook",
  "anuncios no facebook", "anúncios na meta", "anuncios na meta",
  "anúncios no instagram", "anuncios no instagram", "publicidade no facebook",
  "publicidade na meta", "anunciar no facebook", "anunciar na meta",
  "anunciar no instagram", "facebook advertising", "meta advertising",
  "instagram advertising", "advantage+", "advantage plus", "meta advantage",
  "andromeda", "conversions api", "gerenciador de anúncios",
  "gerenciador de anuncios", "ads manager", "conjunto de anúncios",
  "conjunto de anuncios", "ad set", "ad sets", "conta de anúncios",
  "conta de anuncios", "ad account", "campanha no facebook",
  "campanha na meta", "campanhas no facebook", "criativo de anúncio",
  "criativos de anúncio", "criativos de anuncios", "partnership ads",
  "pixel da meta", "pixel do facebook", "meta pixel", "facebook pixel",
  "biblioteca de anúncios", "biblioteca de anuncios", "ads library",
  "meta business", "facebook business", "custo por clique no facebook",
  "anúncios do facebook", "anuncios do facebook", "anúncios da meta",
  "anuncios da meta",
];

const LOW_TICKET_WORDS = [
  "low ticket", "low-ticket", "baixo ticket", "produto de baixo ticket",
  "oferta low ticket", "low ticket offer", "low-ticket product",
  "low ticket product", "tripwire", "produto de entrada barato",
  "infoproduto barato",
];

const DIRECT_RESPONSE_WORDS = [
  "resposta direta", "direct response", "infoproduto", "infoprodutos",
  "funil de vendas", "sales funnel", "copywriting", "página de vendas",
  "pagina de vendas", "sales page", "vsl", "order bump", "upsell",
  "downsell", "tráfego pago", "trafego pago",
];

/**
 * Trava de escopo (reforçada 2026-12-12): só entra notícia de Facebook
 * Ads (Meta), low ticket ou resposta direta de infoproduto. Google,
 * YouTube, WhatsApp e qualquer outra plataforma/assunto ficam fora,
 * sem exceção. Termo genérico de marketing sozinho não passa.
 */
export function isRadarOnScope(text: string): boolean {
  const t = normalize(text);
  if (OFF_SCOPE_WORDS.some((w) => has(t, w))) return false;
  return [...FACEBOOK_ADS_WORDS, ...LOW_TICKET_WORDS, ...DIRECT_RESPONSE_WORDS]
    .some((w) => has(t, w));
}

/** Fonte fora do escopo pelo endereço (Google/YouTube/WhatsApp etc.). */
export function isOffScopeSourceUrl(url: string): boolean {
  return /(google|youtube|whatsapp|searchengineland|digitalmarketer|tiktok|linkedin|pinterest|snapchat|bing\.com)/i.test(url);
}
