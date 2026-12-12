// Ofertas Prontas: ofertas já modeladas (página, copies e criativos)
// aguardando a revisão do Sidiney antes de subir campanha.

export type ReadyOfferStatus = "aguardando" | "aprovada" | "descartada";

export interface ReadyCreative {
  label: string;
  url: string;
}

export interface ReadyOffer {
  id: string;
  name: string;
  salesPageUrl: string;
  pageCopy: string;
  creativeCopies: string;
  creatives: ReadyCreative[];
  originalOfferUrl: string;
  notes: string;
  status: ReadyOfferStatus;
  approvedAt: string | null;
  createdAt: string; // ISO
}

export const STATUS_META: Record<
  ReadyOfferStatus,
  { label: string; badge: "warning" | "success" | "destructive" }
> = {
  aguardando: { label: "Aguardando aprovação", badge: "warning" },
  aprovada: { label: "Aprovada para campanha", badge: "success" },
  descartada: { label: "Descartada", badge: "destructive" },
};

export function newReadyId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeCreatives(raw: unknown): ReadyCreative[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c) => {
      const item = (c ?? {}) as Record<string, unknown>;
      return {
        label: String(item.label ?? "").slice(0, 80),
        url: String(item.url ?? "").slice(0, 2000),
      };
    })
    .filter((c) => /^https?:\/\//i.test(c.url))
    .slice(0, 30);
}

export function normalizeReadyOffer(raw: unknown): ReadyOffer | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.name !== "string" || !o.name.trim()) return null;
  const status = (["aguardando", "aprovada", "descartada"].includes(String(o.status))
    ? o.status
    : "aguardando") as ReadyOfferStatus;
  return {
    id: o.id,
    name: o.name,
    salesPageUrl: String(o.salesPageUrl ?? ""),
    pageCopy: String(o.pageCopy ?? ""),
    creativeCopies: String(o.creativeCopies ?? ""),
    creatives: normalizeCreatives(o.creatives),
    originalOfferUrl: String(o.originalOfferUrl ?? ""),
    notes: String(o.notes ?? ""),
    status,
    approvedAt: typeof o.approvedAt === "string" ? o.approvedAt : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : new Date().toISOString(),
  };
}

/** Linha da tabela public.ready_offers -> ReadyOffer. */
export function mapReadyOfferRow(row: Record<string, unknown>): ReadyOffer {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    salesPageUrl: String(row.sales_page_url ?? ""),
    pageCopy: String(row.page_copy ?? ""),
    creativeCopies: String(row.creative_copies ?? ""),
    creatives: normalizeCreatives(row.creatives),
    originalOfferUrl: String(row.original_offer_url ?? ""),
    notes: String(row.notes ?? ""),
    status: (["aguardando", "aprovada", "descartada"].includes(String(row.status))
      ? row.status
      : "aguardando") as ReadyOfferStatus,
    approvedAt: typeof row.approved_at === "string" ? row.approved_at : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export function isImageUrl(url: string): boolean {
  return /\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i.test(url);
}

export function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?.*)?$/i.test(url);
}
