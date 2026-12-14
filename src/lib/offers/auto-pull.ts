import "server-only";

/**
 * Puxa os dados de uma oferta a partir SÓ do link da Biblioteca de
 * Anúncios (link do perfil). Tenta, nesta ordem:
 *  1. Ler a página da Biblioteca e extrair nome da página/anunciante,
 *     quantidade de anúncios ativos e desde quando rodam.
 *  2. Achar o link da página de vendas nos anúncios e, a partir dele,
 *     extrair o preço exibido na página.
 *
 * A Meta bloqueia a leitura automática com frequência (a página é
 * renderizada por JavaScript e exige login/cookies em muitos casos):
 * quando isso acontece, retorna { error } — e o app mostra o erro
 * honestamente e deixa editar manualmente. NUNCA inventa nome, preço,
 * data ou contagem: campos não encontrados voltam como undefined.
 */

export interface PulledOfferData {
  name?: string;
  price?: string;
  salesLink?: string;
  adCount?: number;
  adsStartedOn?: string; // YYYY-MM-DD
  error?: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent": UA,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
  "Sec-Ch-Ua": '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
};

// Cache curto em memória: evita martelar a Meta em retries seguidos
// (403 piora com repetição) e reaproveita leitura boa por 1h.
const cache = new Map<string, { at: number; data: PulledOfferData }>();

export function parseLibraryPageId(link: string): string | null {
  try {
    const u = new URL(link);
    for (const key of ["view_all_page_id", "page_id", "id", "advertiser_id"]) {
      const v = u.searchParams.get(key);
      if (v && /^\d{5,}$/.test(v)) return v;
    }
    const m = link.match(/(?:view_all_page_id|page_id)[=%3D](\d{5,})/i);
    return m?.[1] ?? null;
  } catch {
    const m = link.match(/(?:view_all_page_id|page_id)[=%3D](\d{5,})/i);
    return m?.[1] ?? null;
  }
}

function libraryUrlVariants(link: string): string[] {
  const urls = [link];
  const pageId = parseLibraryPageId(link);
  let country = "BR";
  try { country = new URL(link).searchParams.get("country") || "BR"; } catch { /* mantém BR */ }
  if (pageId) {
    urls.push(
      `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${country}&view_all_page_id=${pageId}&search_type=page&media_type=all`,
      `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=ALL&view_all_page_id=${pageId}&search_type=page&media_type=all`,
      `https://www.facebook.com/profile.php?id=${pageId}`,
    );
  }
  return [...new Set(urls)];
}

async function fetchText(url: string, timeoutMs: number): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: BROWSER_HEADERS,
      cache: "no-store",
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`A Biblioteca respondeu ${res.status} — leitura bloqueada pela Meta.`);
    const body = await res.text();
    if (body.length < 500) throw new Error("A Biblioteca devolveu uma página vazia — leitura bloqueada pela Meta.");
    return body;
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("Tempo esgotado ao ler a Biblioteca de Anúncios.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function firstMatch(html: string, patterns: RegExp[]): string | null {
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

const GENERIC_NAMES = new Set([
  "biblioteca de anúncios", "ad library", "meta", "facebook", "instagram",
  "biblioteca de anuncios", "ads library", "anúncios",
]);

function cleanName(raw: string): string | null {
  const name = raw.replace(/&amp;/g, "&").replace(/&#\d+;/g, "").replace(/\s+/g, " ").trim().slice(0, 160);
  if (!name || name.length < 2 || GENERIC_NAMES.has(name.toLowerCase())) return null;
  return name;
}

const MONTHS_EN: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
};
const MONTHS_PT: Record<string, string> = {
  janeiro: "01", fevereiro: "02", "março": "03", marco: "03", abril: "04", maio: "05", junho: "06",
  julho: "07", agosto: "08", setembro: "09", outubro: "10", novembro: "11", dezembro: "12",
};

function parseStartedDate(html: string): string | null {
  // "Started running on December 8, 2025" / "Começou a ser veiculado em 8 de dezembro de 2025"
  const en = html.match(/Started running on\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/);
  if (en) {
    const m = MONTHS_EN[en[1].toLowerCase()];
    if (m) return `${en[3]}-${m}-${en[2].padStart(2, "0")}`;
  }
  const pt = html.match(/veiculado em\s+(\d{1,2})\s+de\s+([A-Za-zçãõ]+)\s+de\s+(\d{4})/i);
  if (pt) {
    const m = MONTHS_PT[pt[2].toLowerCase()];
    if (m) return `${pt[3]}-${m}-${pt[1].padStart(2, "0")}`;
  }
  const iso = html.match(/"start_date"\s*:\s*"(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  return null;
}

function findSalesLink(html: string): string | null {
  // Links externos dentro dos anúncios (o destino do botão do anúncio).
  const candidates = new Map<string, number>();
  for (const m of html.matchAll(/https?:\\\/\\\/([a-z0-9.-]+\.[a-z]{2,})[^"'\s\\]*/gi)) {
    const host = m[1].toLowerCase();
    if (host.includes("facebook.com") || host.includes("fb.com") || host.includes("meta.com") ||
        host.includes("instagram.com") || host.includes("google") || host.includes("gstatic") ||
        host.includes("w3.org") || host.endsWith(".js") || host.endsWith(".css")) continue;
    const url = m[0].replace(/\\\//g, "/");
    candidates.set(url, (candidates.get(url) ?? 0) + 1);
  }
  const hrefs = [...html.matchAll(/href="(https?:\/\/[^"]+)"/gi)].map((m) => m[1]);
  for (const href of hrefs) {
    try {
      const host = new URL(href).hostname.toLowerCase();
      if (host.includes("facebook.com") || host.includes("meta.com") || host.includes("instagram.com")) continue;
      candidates.set(href, (candidates.get(href) ?? 0) + 1);
    } catch { /* ignora href inválido */ }
  }
  if (!candidates.size) return null;
  return [...candidates.entries()].sort((a, b) => b[1] - a[1])[0][0].slice(0, 2000);
}

function findPrice(html: string): string | null {
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ");
  const brl = text.match(/R\$\s?(\d{1,3}(?:\.\d{3})*,\d{2})/);
  if (brl) return `R$ ${brl[1]}`;
  const usd = text.match(/(?:US\$|USD)\s?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/);
  if (usd) return `US$ ${usd[1]}`;
  return null;
}

/** Lê a Biblioteca a partir só do link e devolve o que conseguiu achar (sem inventar nada). */
export async function pullOfferDataFromLibrary(link: string): Promise<PulledOfferData> {
  const cached = cache.get(link);
  if (cached) {
    const ttl = cached.data.error ? 5 * 60_000 : 60 * 60_000;
    if (Date.now() - cached.at < ttl) return cached.data;
  }
  const finish = (data: PulledOfferData) => { cache.set(link, { at: Date.now(), data }); return data; };

  let html = "";
  let lastError = "";
  for (const url of libraryUrlVariants(link)) {
    try {
      const body = await fetchText(url, 12000);
      // Página de login/checkpoint da Meta não traz dados da oferta.
      if (/login|checkpoint/i.test(body.slice(0, 4000)) && !/page_name|total_ads|resultados|results/i.test(body)) {
        lastError = "A Meta pediu login para ler a Biblioteca (leitura automática bloqueada).";
        continue;
      }
      html = body;
      break;
    } catch (e) {
      lastError = e instanceof Error ? e.message : "Não foi possível ler a Biblioteca de Anúncios.";
    }
  }
  if (!html) {
    return finish({ error: `${lastError} Tente de novo em alguns minutos ou preencha manualmente — nenhum dado foi inventado.` });
  }

  const name =
    cleanName(firstMatch(html, [
      /"page_name"\s*:\s*"([^"]+)"/,
      /"name"\s*:\s*"([^"]{2,80})"\s*,\s*"page_id"/,
      /"advertiser_name"\s*:\s*"([^"]+)"/,
      /<meta property="og:title" content="([^"]+)"/,
      /<title>([^<]+)<\/title>/,
    ]) ?? "") ?? undefined;

  const adCountRaw = firstMatch(html, [
    /"total_ads"\s*:\s*(\d+)/,
    /"result_count"\s*:\s*(\d+)/,
    /"active_ads"\s*:\s*(\d+)/,
    /(\d[\d,.]*)\s+results?/i,
    /(\d[\d,.]*)\s+resultados?/i,
    /"count"\s*:\s*(\d+)/,
    /~\s*(\d[\d,.]*)\s+(?:anúncios|ads)/i,
  ]);
  const adCount = adCountRaw ? parseInt(adCountRaw.replace(/[.,]/g, ""), 10) : undefined;
  const adsStartedOn = parseStartedDate(html) ?? undefined;
  const salesLink = findSalesLink(html) ?? undefined;

  let price: string | undefined;
  if (salesLink) {
    try {
      price = findPrice(await fetchText(salesLink, 8000)) ?? undefined;
    } catch {
      // Página de vendas não leu: preço fica vazio, sem inventar.
      price = undefined;
    }
  }

  const found = [name, price, salesLink, adCount, adsStartedOn].some((v) => v !== undefined);
  if (!found) {
    return finish({
      error:
        "A Biblioteca não devolveu os dados da oferta (a Meta bloqueia a leitura automática). Copie o nome, o preço, a página de vendas, a quantidade de anúncios e a data de início manualmente.",
    });
  }
  return finish({ name, price, salesLink, adCount, adsStartedOn });
}
