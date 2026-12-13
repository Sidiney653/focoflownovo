/**
 * Código de importação do Muse (um toque).
 *
 * Como o Muse não tem a sessão logada do Sidiney nem chave de serviço
 * (e a RLS não é enfraquecida), ele entrega a oferta como um link:
 *   https://focoflownovo.vercel.app/ofertas-validadas?importar=<código>
 *   https://focoflownovo.vercel.app/ofertas-validadas?aba=validadas&importar=<código> (oferta modelada)
 * Ao abrir logado, o app mostra a oferta aguardando e ele toca em
 * "Adicionar" — a gravação acontece com a sessão dele, dentro das
 * regras normais do workspace. O código é só JSON em base64url
 * (não é segredo, não dá acesso a nada sozinho).
 * Ver docs/FLUXO-OFERTAS-MUSE.md.
 */

export interface ImportCreative {
  label: string;
  url: string;
}

export type MuseImportPayload =
  | {
      v: 1;
      tipo: "validada";
      /** Link da Biblioteca de Anúncios (perfil da oferta minerada). */
      link: string;
      nome?: string;
      preco?: string;
      paginaVendas?: string;
      facebookPerfil?: string;
      anuncios?: number;
      desde?: string; // YYYY-MM-DD
    }
  | {
      v: 1;
      tipo: "pronta";
      nome: string;
      pagina?: string;
      copyPagina?: string;
      copiesCriativos?: string;
      criativos?: ImportCreative[];
      original?: string;
      notas?: string;
    };

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(code: string): Uint8Array {
  const b64 = code.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function encodeImportCode(payload: MuseImportPayload): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function buildImportLink(baseUrl: string, payload: MuseImportPayload): string {
  // Oferta modelada cai dentro de Ofertas Validadas, na sub-aba "Ofertas Validadas".
  const path = payload.tipo === "validada" ? "/ofertas-validadas" : "/ofertas-validadas?aba=validadas";
  const sep = path.includes("?") ? "&" : "?";
  return `${baseUrl.replace(/\/$/, "")}${path}${sep}importar=${encodeImportCode(payload)}`;
}

const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const url = (v: unknown): string => {
  const s = str(v, 2000);
  return /^https?:\/\//i.test(s) ? s : "";
};

/** Aceita o código puro ou o link inteiro colado. Retorna null se inválido. */
export function decodeImportCode(raw: string): MuseImportPayload | null {
  if (!raw) return null;
  let code = raw.trim();
  const match = code.match(/[?&]importar=([A-Za-z0-9_-]+)/);
  if (match) code = match[1];
  if (!/^[A-Za-z0-9_-]{8,}$/.test(code)) return null;
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(code));
    const data = JSON.parse(json) as Record<string, unknown>;
    if (data.v !== 1) return null;
    if (data.tipo === "validada") {
      const link = url(data.link);
      if (!link) return null;
      const anuncios = typeof data.anuncios === "number" && data.anuncios >= 0 ? Math.floor(data.anuncios) : undefined;
      const desde = typeof data.desde === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.desde) ? data.desde : undefined;
      return {
        v: 1, tipo: "validada", link,
        nome: str(data.nome, 160) || undefined,
        preco: str(data.preco, 30) || undefined,
        paginaVendas: url(data.paginaVendas) || undefined,
        facebookPerfil: url(data.facebookPerfil) || undefined,
        anuncios, desde,
      };
    }
    if (data.tipo === "pronta") {
      const nome = str(data.nome, 160);
      if (!nome) return null;
      const criativos = Array.isArray(data.criativos)
        ? data.criativos
            .map((c) => {
              const item = (c ?? {}) as Record<string, unknown>;
              return { label: str(item.label, 80), url: url(item.url) };
            })
            .filter((c) => c.url)
            .slice(0, 30)
        : [];
      return {
        v: 1,
        tipo: "pronta",
        nome,
        pagina: url(data.pagina) || undefined,
        copyPagina: str(data.copyPagina, 20000) || undefined,
        copiesCriativos: str(data.copiesCriativos, 20000) || undefined,
        criativos,
        original: url(data.original) || undefined,
        notas: str(data.notas, 4000) || undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}
