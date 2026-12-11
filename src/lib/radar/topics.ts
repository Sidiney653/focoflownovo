/** Plataformas de anúncios acompanhadas pelo Radar. */
export const RADAR_PLATFORMS = {
  meta: { label: "Meta", words: ["meta", "facebook", "instagram", "whatsapp", "threads", "messenger", "advantage+", "advantage plus", "meta ads", "facebook ads", "instagram ads"] },
  google: { label: "Google", words: ["google ads", "google", "adwords", "performance max", "pmax", "demand gen", "search ads", "shopping ads", "merchant center", "ai max", "dv360", "display & video 360", "google analytics", "ga4"] },
  youtube: { label: "YouTube", words: ["youtube", "shorts"] },
  whatsapp: { label: "WhatsApp", words: ["whatsapp", "zap", "click to whatsapp", "click-to-whatsapp", "ctwa", "whatsapp business", "whatsapp ads", "click to message", "click-to-message", "business messaging", "mensagens comerciais", "anúncios para whatsapp", "anúncios no whatsapp", "campanha de whatsapp", "campanhas de whatsapp", "api do whatsapp", "whatsapp api"] },
} as const;

export type RadarPlatform = keyof typeof RADAR_PLATFORMS;
export const PLATFORM_KEYS = Object.keys(RADAR_PLATFORMS) as RadarPlatform[];

/** Temas do Radar (classificação por palavras-chave, PT e EN — sem custo de IA). */
export const RADAR_TOPICS = {
  direct: { label: "Resposta direta", priority: 4, words: ["direct response", "resposta direta", "copywriting", "copy", "vsl", "funil", "funnel", "landing page", "página de vendas", "pagina de vendas", "taxa de conversão", "conversion rate", "lead", "leads", "geração de leads", "lead generation", "oferta", "offer", "infoproduto", "lançamento", "perpétuo", "remarketing", "retargeting", "cpl", "teste a/b", "a/b test", "ab test", "creative testing", "teste de criativos", "dtc", "direct-to-consumer", "ecommerce", "e-commerce", "tráfego pago", "trafego pago", "performance marketing", "marketing de performance", "click to whatsapp", "click-to-whatsapp", "ctwa"] },
  lowticket: { label: "Low ticket", priority: 4, words: ["low ticket", "low-ticket", "baixo ticket", "produto de baixo ticket", "oferta low ticket", "produto de entrada", "tripwire", "oferta de entrada", "produto digital barato", "infoproduto barato", "low ticket offer", "low-ticket product", "low ticket product"] },
  outage: { label: "Instabilidade", priority: 7, words: ["outage", "fora do ar", "instabilidade", "instável", "bug", "falha", "queda", "down for", "not working", "erro na plataforma", "glitch"] },
  policy: { label: "Políticas", priority: 6, words: ["policy", "policies", "política", "políticas", "restrição", "restrict", "ban", "banido", "bloqueio", "compliance", "privacidade", "privacy", "regulat", "regulament", "lgpd", "gdpr", "dma", "lawsuit", "processo", "multa", "fine"] },
  api: { label: "API e técnico", priority: 5, words: ["marketing api", "graph api", "api", "sdk", "deprecat", "descontinu", "version", "versão", "developers", "endpoint"] },
  measurement: { label: "Mensuração", priority: 5, words: ["pixel", "conversions api", "capi", "enhanced conversions", "conversões otimizadas", "consent mode", "modo de consentimento", "ga4", "google analytics", "tag manager", "attribution", "atribuição", "measurement", "mensuração", "tracking", "rastreamento", "ios", "conversion", "conversão", "lift", "reporting", "relatório"] },
  ai: { label: "IA e automação", priority: 4, words: ["advantage+", "advantage plus", "advantage", "performance max", "pmax", "ai max", "smart bidding", "lances inteligentes", "gemini", "ai", "inteligência artificial", "generative", "generativa", "automação", "automation", "llama", "meta ai", "ia"] },
  formats: { label: "Formatos e criativos", priority: 3, words: ["reels", "stories", "carousel", "carrossel", "formato", "format", "creative", "criativo", "vídeo", "video", "threads", "whatsapp", "messenger", "partnership ads", "creator", "influenc", "shorts", "bumper", "in-stream", "demand gen", "discovery", "responsive search", "rsa"] },
  delivery: { label: "Entrega e custos", priority: 3, words: ["algorithm", "algoritmo", "delivery", "entrega", "cpm", "cpc", "cpa", "roas", "custo", "cost", "auction", "leilão", "targeting", "segmentação", "audience", "público", "budget", "orçamento", "bidding", "lance", "broad match", "correspondência ampla", "quality score", "índice de qualidade", "keyword", "palavra-chave", "cpv"] },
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
  if (/(^|\.)whatsapp\.(com|net)$/.test(host)) return "whatsapp";
  if (/(^|\.)(fb\.com|facebook\.com|meta\.com|instagram\.com)$/.test(host)) return "meta";
  if (/(^|\.)(youtube\.com|blog\.youtube)$/.test(host) || host === "blog.youtube") return "youtube";
  if (/(^|\.)(blog\.google|googleblog\.com|google\.com|thinkwithgoogle\.com)$/.test(host) && !host.startsWith("news.")) return "google";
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
