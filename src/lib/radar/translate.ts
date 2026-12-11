import { stripHtml } from "./feeds";

const PT = new Set(["de", "da", "do", "das", "dos", "e", "para", "com", "que", "em", "no", "na", "nos", "nas", "os", "as", "um", "uma", "não", "mais", "sobre", "como", "ao", "à", "são", "é", "pela", "pelo", "seu", "sua", "novo", "nova", "agora", "anúncios", "anunciantes"]);
const EN = new Set(["the", "and", "to", "of", "for", "with", "is", "are", "on", "in", "your", "how", "what", "will", "from", "this", "that", "new", "now", "its", "by", "at", "an", "be", "it", "you", "can", "more", "about", "ads", "advertisers", "launches", "adds", "update", "updates"]);

/** Idioma provável de um texto curto (título/resumo), sem bibliotecas. */
export function detectLang(text: string): "pt" | "en" | "other" {
  const words = text.toLowerCase().replace(/[^\p{L}\s]+/gu, " ").split(/\s+/).filter(Boolean);
  let pt = 0, en = 0;
  for (const w of words) {
    if (PT.has(w)) pt++;
    if (EN.has(w)) en++;
  }
  if (/[ãõçâêôàáéíóú]/i.test(text)) pt += 2;
  if (pt === 0 && en === 0) return "other";
  return pt >= en ? "pt" : "en";
}

const MAX_CHARS = 450; // o MyMemory aceita até 500 bytes por consulta

/**
 * Traduz de inglês para português usando a API pública e gratuita do MyMemory.
 * Retorna null se o serviço falhar ou se a cota diária acabar (o app mostra o original).
 */
export async function translateToPt(text: string, email?: string | null, timeoutMs = 8000): Promise<string | null> {
  const q = text.trim().slice(0, MAX_CHARS);
  if (!q) return null;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=en|pt-BR${email ? `&de=${encodeURIComponent(email)}` : ""}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { responseStatus?: number | string; responseData?: { translatedText?: string }; quotaFinished?: boolean };
    const out = data.responseData?.translatedText;
    if (Number(data.responseStatus) !== 200 || data.quotaFinished || !out) return null;
    if (/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID/i.test(out)) return null;
    const clean = stripHtml(out).trim();
    return clean && clean.toLowerCase() !== q.toLowerCase() ? clean : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
