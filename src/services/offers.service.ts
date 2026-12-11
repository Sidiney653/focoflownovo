import type { SupabaseClient } from "@supabase/supabase-js";

export type OfferOrigin = "minhas" | "muse";

export interface OfferObservation {
  date: string; // YYYY-MM-DD
  count: number;
}

export type OfferCheckStatus = "pendente" | "buscando" | "ok" | "erro";

export interface Offer {
  id: string;
  workspace_id: string;
  name: string;
  price: string | null;
  origin: OfferOrigin;
  link: string;
  salesLink: string;
  videoUrl: string;
  adCount: number;
  adsStartedOn: string | null; // YYYY-MM-DD
  createdAt: string; // YYYY-MM-DD
  approved: boolean;
  checkStatus: OfferCheckStatus;
  lastCheckedAt: string | null;
  lastCheckError: string | null;
  observations: OfferObservation[];
}

const OFFER_SELECT =
  "id, workspace_id, name, price, origin, link, sales_link, video_url, ad_count, ads_started_on, created_at, approved, check_status, last_checked_at, last_check_error, offer_observations(observed_on, ad_count)";

type OfferRow = {
  id: string;
  workspace_id: string;
  name: string;
  price: string | null;
  origin: OfferOrigin;
  link: string;
  sales_link: string;
  video_url: string;
  ad_count: number;
  ads_started_on: string | null;
  created_at: string;
  approved: boolean;
  check_status: OfferCheckStatus;
  last_checked_at: string | null;
  last_check_error: string | null;
  offer_observations: { observed_on: string; ad_count: number }[] | null;
};

export function mapOfferRow(row: OfferRow): Offer {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    name: row.name,
    price: row.price,
    origin: row.origin,
    link: row.link ?? "",
    salesLink: row.sales_link ?? "",
    videoUrl: row.video_url ?? "",
    adCount: row.ad_count,
    adsStartedOn: row.ads_started_on,
    createdAt: row.created_at.slice(0, 10),
    approved: row.approved,
    checkStatus: row.check_status ?? "pendente",
    lastCheckedAt: row.last_checked_at,
    lastCheckError: row.last_check_error,
    observations: (row.offer_observations ?? [])
      .map((o) => ({ date: o.observed_on, count: o.ad_count }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** Ofertas do workspace (RLS aplica as regras de membro). Fonte da verdade: Supabase. */
export async function listOffers(supabase: SupabaseClient, workspaceId: string): Promise<Offer[]> {
  const { data, error } = await supabase
    .from("offers")
    .select(OFFER_SELECT)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as OfferRow[]).map(mapOfferRow);
}

export async function getOffer(supabase: SupabaseClient, offerId: string): Promise<Offer | null> {
  const { data, error } = await supabase
    .from("offers")
    .select(OFFER_SELECT)
    .eq("id", offerId)
    .maybeSingle();
  if (error) throw error;
  return data ? mapOfferRow(data as unknown as OfferRow) : null;
}
