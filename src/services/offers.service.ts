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
  facebookProfileUrl: string;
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
  "id, workspace_id, name, price, origin, link, facebook_profile_url, sales_link, video_url, ad_count, ads_started_on, created_at, approved, check_status, last_checked_at, last_check_error, offer_observations(observed_on, ad_count)";
// Antes da migração 0025 rodar, a coluna facebook_profile_url não existe:
// nesse caso lê sem ela e deriva o perfil do link da Biblioteca.
const OFFER_SELECT_LEGACY =
  "id, workspace_id, name, price, origin, link, sales_link, video_url, ad_count, ads_started_on, created_at, approved, check_status, last_checked_at, last_check_error, offer_observations(observed_on, ad_count)";

/** Perfil do anunciante a partir do view_all_page_id do link da Biblioteca. */
export function facebookProfileFromLibraryLink(link: string): string {
  const id = link.match(/view_all_page_id=(\d+)/)?.[1];
  return id ? `https://www.facebook.com/profile.php?id=${id}` : "";
}

type OfferRow = {
  id: string;
  workspace_id: string;
  name: string;
  price: string | null;
  origin: OfferOrigin;
  link: string;
  facebook_profile_url?: string | null;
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
    facebookProfileUrl: row.facebook_profile_url || facebookProfileFromLibraryLink(row.link ?? ""),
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
  let { data, error }: { data: unknown; error: { message: string } | null } = await supabase
    .from("offers")
    .select(OFFER_SELECT)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  if (error) {
    ({ data, error } = await supabase
      .from("offers")
      .select(OFFER_SELECT_LEGACY)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false }));
  }
  if (error) throw error;
  return ((data ?? []) as unknown as OfferRow[]).map(mapOfferRow);
}

export async function getOffer(supabase: SupabaseClient, offerId: string): Promise<Offer | null> {
  let { data, error }: { data: unknown; error: { message: string } | null } = await supabase
    .from("offers")
    .select(OFFER_SELECT)
    .eq("id", offerId)
    .maybeSingle();
  if (error) {
    ({ data, error } = await supabase
      .from("offers")
      .select(OFFER_SELECT_LEGACY)
      .eq("id", offerId)
      .maybeSingle());
  }
  if (error) throw error;
  return data ? mapOfferRow(data as unknown as OfferRow) : null;
}
