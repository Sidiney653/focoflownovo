/**
 * Relatório de tráfego do Muse (aba "Gasto em tráfego infoproduto").
 *
 * Como o Muse não tem a sessão logada do Sidiney nem chave de serviço
 * (e a RLS não é enfraquecida), ele entrega o relatório como link de
 * um toque, igual às ofertas:
 *   https://focoflownovo.vercel.app/gasto-trafego-infoproduto?importar=<código>
 * Ao abrir logado, a aba mostra as linhas aguardando e ele toca em
 * "Adicionar ao relatório" — a gravação acontece com a sessão dele.
 * O código é só JSON em base64url (não é segredo).
 * Ver docs/FLUXO-TRAFEGO-MUSE.md.
 *
 * Linha = uma campanha num dia. Campos que o Muse não apurou vão
 * como null/ausentes — nunca inventar número. `impostoMeta` é o
 * imposto do Meta daquele gasto, quando apurado.
 */

export interface TrafficRowInput {
  /** yyyy-MM-dd (America/Sao_Paulo) */
  data: string;
  produto: string;
  campanha?: string;
  conta?: string;
  gasto?: number | null;
  impostoMeta?: number | null;
  cliques?: number | null;
  visitas?: number | null;
  custoPorVisita?: number | null;
  /** CTR em % (ex.: 2.35 = 2,35%) */
  ctr?: number | null;
  ic?: number | null;
  compras?: number | null;
  faturamento?: number | null;
  moeda?: string;
  notas?: string;
}

export interface TrafficImportPayload {
  v: 1;
  tipo: "trafego";
  linhas: TrafficRowInput[];
}

const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10000) / 10000 : null;
};

const int = (v: unknown): number | null => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Valida/limpa uma linha vinda de fora (link, API ou formulário). */
export function sanitizeTrafficRow(raw: unknown): TrafficRowInput | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const data = str(r.data, 10);
  const produto = str(r.produto, 160);
  if (!DATE_RE.test(data) || !produto) return null;
  const gasto = num(r.gasto);
  const visitas = int(r.visitas);
  let custoPorVisita = num(r.custoPorVisita);
  if (custoPorVisita === null && gasto !== null && visitas !== null && visitas > 0) {
    custoPorVisita = Math.round((gasto / visitas) * 10000) / 10000;
  }
  const moeda = str(r.moeda, 3).toUpperCase();
  return {
    data,
    produto,
    campanha: str(r.campanha, 200) || undefined,
    conta: str(r.conta, 120) || undefined,
    gasto,
    impostoMeta: num(r.impostoMeta),
    cliques: int(r.cliques),
    visitas,
    custoPorVisita,
    ctr: num(r.ctr),
    ic: int(r.ic),
    compras: int(r.compras),
    faturamento: num(r.faturamento),
    moeda: /^[A-Z]{3}$/.test(moeda) ? moeda : "BRL",
    notas: str(r.notas, 2000) || undefined,
  };
}

export function sanitizeTrafficRows(raw: unknown): TrafficRowInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(sanitizeTrafficRow)
    .filter((r): r is TrafficRowInput => r !== null)
    .slice(0, 200);
}

/** Linha no formato da tabela traffic_reports (upsert por data+produto+campanha). */
export function toDbRow(row: TrafficRowInput, workspaceId: string, userId: string | null, source: "muse" | "manual") {
  return {
    workspace_id: workspaceId,
    created_by: userId,
    report_date: row.data,
    product: row.produto,
    campaign: row.campanha ?? "",
    ad_account: row.conta ?? null,
    spend: row.gasto ?? null,
    meta_tax: row.impostoMeta ?? null,
    clicks: row.cliques ?? null,
    page_views: row.visitas ?? null,
    cost_per_view: row.custoPorVisita ?? null,
    ctr: row.ctr ?? null,
    ic: row.ic ?? null,
    purchases: row.compras ?? null,
    revenue: row.faturamento ?? null,
    currency: row.moeda ?? "BRL",
    source,
    notes: row.notas ?? null,
  };
}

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

export function encodeTrafficImportCode(linhas: TrafficRowInput[]): string {
  const payload: TrafficImportPayload = { v: 1, tipo: "trafego", linhas };
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function buildTrafficImportLink(baseUrl: string, linhas: TrafficRowInput[]): string {
  return `${baseUrl.replace(/\/$/, "")}/gasto-trafego-infoproduto?importar=${encodeTrafficImportCode(linhas)}`;
}

/** Aceita o código puro ou o link inteiro colado. Retorna null se inválido. */
export function decodeTrafficImportCode(raw: string): TrafficImportPayload | null {
  if (!raw) return null;
  let code = raw.trim();
  const match = code.match(/[?&]importar=([A-Za-z0-9_-]+)/);
  if (match) code = match[1];
  if (!/^[A-Za-z0-9_-]{8,}$/.test(code)) return null;
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(code));
    const data = JSON.parse(json) as Record<string, unknown>;
    if (data.v !== 1 || data.tipo !== "trafego") return null;
    const linhas = sanitizeTrafficRows(data.linhas);
    if (linhas.length === 0) return null;
    return { v: 1, tipo: "trafego", linhas };
  } catch {
    return null;
  }
}
