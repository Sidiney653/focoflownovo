import { XMLParser } from "fast-xml-parser";

export interface FeedItem {
  guid: string;
  title: string;
  link: string;
  summary: string | null;
  publishedAt: string;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text", processEntities: true, htmlEntities: true });

type Node = string | number | { [k: string]: unknown } | undefined | null;

function text(n: Node): string {
  if (n == null) return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  const v = (n as Record<string, unknown>)["#text"];
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&#8217;": "’", "&#8216;": "‘", "&#8220;": "“", "&#8221;": "”", "&#8230;": "…", "&#8211;": "–" };

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[#a-z0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? (e.startsWith("&#") ? String.fromCharCode(parseInt(e.replace(/[&#;x]/gi, ""), e.toLowerCase().startsWith("&#x") ? 16 : 10)) : " "))
    .replace(/\s+/g, " ")
    .trim();
}

function asArray<T>(v: T | T[] | undefined): T[] {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

function toIso(raw: string): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Lê RSS 2.0, RSS 1.0 (RDF) e Atom. Itens sem título/link são descartados. */
export function parseFeed(xml: string, now = new Date()): FeedItem[] {
  const doc = parser.parse(xml) as Record<string, Record<string, unknown>>;
  const out: FeedItem[] = [];

  const rssItems = asArray((doc.rss?.channel as Record<string, unknown> | undefined)?.item as Record<string, Node>[] | undefined)
    .concat(asArray((doc["rdf:RDF"] as Record<string, unknown> | undefined)?.item as Record<string, Node>[] | undefined));
  for (const it of rssItems) {
    const title = stripHtml(text(it.title));
    const link = text(it.link).trim();
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const summary = stripHtml(text(it.description) || text(it["content:encoded"]));
    out.push({
      guid: (text(it.guid) || link).slice(0, 500),
      title: title.slice(0, 300),
      link,
      summary: summary ? summary.slice(0, 500) : null,
      publishedAt: toIso(text(it.pubDate) || text(it["dc:date"])) ?? now.toISOString(),
    });
  }

  const feed = doc.feed as Record<string, unknown> | undefined;
  for (const e of asArray(feed?.entry as Record<string, unknown>[] | undefined)) {
    const title = stripHtml(text(e.title as Node));
    const links = asArray(e.link as Record<string, string>[] | Record<string, string> | undefined);
    const alt = links.find((l) => !l["@_rel"] || l["@_rel"] === "alternate") ?? links[0];
    const link = (alt?.["@_href"] ?? "").trim();
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const summary = stripHtml(text(e.summary as Node) || text(e.content as Node));
    out.push({
      guid: (text(e.id as Node) || link).slice(0, 500),
      title: title.slice(0, 300),
      link,
      summary: summary ? summary.slice(0, 500) : null,
      publishedAt: toIso(text(e.published as Node) || text(e.updated as Node)) ?? now.toISOString(),
    });
  }
  return out;
}

/** Evita que URLs cadastradas apontem para a rede interna do servidor. */
export function isSafeFeedUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (!["http:", "https:"].includes(u.protocol)) return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h === "[::1]" || h === "0.0.0.0") return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
    return true;
  } catch {
    return false;
  }
}

export async function fetchFeed(url: string, timeoutMs = 10000): Promise<string> {
  if (!isSafeFeedUrl(url)) throw new Error("Endereço não permitido.");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "FocoFlowRadar/1.0 (+https://github.com)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5" },
      cache: "no-store",
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`A fonte respondeu ${res.status}.`);
    const body = await res.text();
    if (body.length > 3_000_000) throw new Error("Feed grande demais.");
    if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(body)) throw new Error("O endereço não é um feed RSS/Atom.");
    return body;
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("Tempo esgotado ao acessar a fonte.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
