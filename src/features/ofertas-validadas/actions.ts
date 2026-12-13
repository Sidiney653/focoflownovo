"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { pullOfferDataFromLibrary } from "@/lib/offers/auto-pull";
import { createClient } from "@/lib/supabase/server";
import { facebookProfileFromLibraryLink, getOffer, type OfferOrigin } from "@/services/offers.service";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import {
  offerIdSchema, offerLinkSchema, offerManualSchema, recordCountSchema,
  type OfferLinkValues, type OfferManualValues,
} from "./schemas";

function revalidateOffers() {
  revalidatePath("/ofertas-validadas");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

/**
 * Regra das ofertas: o usuário coloca SOMENTE o link da Biblioteca de
 * Anúncios. A oferta é criada na hora com o estado "buscando dados..."
 * e a verificação automática tenta puxar nome, preço (via página de
 * vendas), link da página de vendas, quantidade de anúncios ativos e
 * desde quando a oferta está rodando. Se a Biblioteca bloquear a
 * leitura, o card mostra o erro honestamente e os campos podem ser
 * editados manualmente — sem inventar nenhum dado.
 *
 * O mesmo fluxo vale para ofertas colocadas pelo Muse (aba Do Muse):
 * `createMuseOfferAction` faz tudo automático a partir só do link,
 * sem o usuário digitar nada.
 */
export interface MuseOfferData {
  nome?: string;
  preco?: string;
  paginaVendas?: string;
  facebookPerfil?: string;
  anuncios?: number;
  desde?: string;
}

async function createOfferFromLink(
  link: string,
  origin: OfferOrigin,
  extra?: MuseOfferData,
): Promise<ActionResult<{ offerId: string }>> {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  // Cadastro manual do mesmo link desfaz uma exclusão anterior.
  await supabase.from("excluded_offers").delete()
    .eq("workspace_id", ctx.workspace.id).eq("link", link);
  const hasData = Boolean(extra?.nome || extra?.paginaVendas || extra?.anuncios);
  const base = {
    workspace_id: ctx.workspace.id,
    created_by: ctx.userId,
    name: extra?.nome?.slice(0, 160) || "Buscando dados da oferta…",
    price: extra?.preco?.slice(0, 30) || null,
    origin,
    link,
    sales_link: extra?.paginaVendas || "",
    video_url: "",
    ad_count: extra?.anuncios ?? 0,
    ads_started_on: extra?.desde ?? null,
    check_status: hasData ? "ok" : "buscando",
    last_checked_at: new Date().toISOString(),
    last_check_error: null,
  };
  let { data, error } = await supabase
    .from("offers")
    .insert({ ...base, facebook_profile_url: extra?.facebookPerfil || facebookProfileFromLibraryLink(link) })
    .select("id")
    .single();
  if (error) {
    // Migração 0025 ainda não rodada: grava sem a coluna nova.
    ({ data, error } = await supabase.from("offers").insert(base).select("id").single());
  }
  if (error || !data) return { ok: false, error: toUserMessage(error) };
  if (extra?.anuncios) {
    await supabase.from("offer_observations").upsert(
      { offer_id: data.id, observed_on: new Date().toISOString().slice(0, 10), ad_count: extra.anuncios },
      { onConflict: "offer_id,observed_on" },
    );
  }
  revalidateOffers();
  return { ok: true, data: { offerId: data.id } };
}

export async function createOfferAction(input: OfferLinkValues): Promise<ActionResult<{ offerId: string }>> {
  const parsed = offerLinkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Informe o link da Biblioteca de Anúncios.", fieldErrors: parsed.error.flatten().fieldErrors };
  return createOfferFromLink(parsed.data.link, "minhas");
}

/** O Muse coloca a oferta: só o link, tudo automático, sem o usuário digitar nada. */
export async function createMuseOfferAction(
  input: OfferLinkValues & MuseOfferData,
): Promise<ActionResult<{ offerId: string }>> {
  const parsed = offerLinkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Informe o link da Biblioteca de Anúncios.", fieldErrors: parsed.error.flatten().fieldErrors };
  return createOfferFromLink(parsed.data.link, "muse", input);
}

/**
 * Roda a verificação automática de uma oferta e preenche os campos com
 * o que a Biblioteca (e a página de vendas) devolveram. Campos não
 * encontrados ficam vazios — nunca inventados. Em caso de bloqueio,
 * grava o erro no card para o usuário ver e editar manualmente.
 */
export async function refreshOfferDataAction(offerId: string): Promise<ActionResult> {
  const parsed = offerIdSchema.safeParse({ offerId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getOffer(supabase, parsed.data.offerId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Oferta não encontrada.");

  await supabase
    .from("offers")
    .update({ check_status: "buscando", last_checked_at: new Date().toISOString(), last_check_error: null })
    .eq("id", parsed.data.offerId);

  const pulled = await pullOfferDataFromLibrary(current.link);
  const now = new Date().toISOString();

  if (pulled.error) {
    await supabase
      .from("offers")
      .update({ check_status: "erro", last_checked_at: now, last_check_error: pulled.error })
      .eq("id", parsed.data.offerId);
    revalidateOffers();
    return { ok: false, error: pulled.error };
  }

  const patch: Record<string, unknown> = {
    check_status: "ok",
    last_checked_at: now,
    last_check_error: null,
  };
  if (pulled.name) patch.name = pulled.name;
  if (pulled.price) patch.price = pulled.price;
  if (pulled.salesLink) patch.sales_link = pulled.salesLink;
  if (pulled.adCount !== undefined) patch.ad_count = pulled.adCount;
  if (pulled.adsStartedOn) patch.ads_started_on = pulled.adsStartedOn;
  const profile = facebookProfileFromLibraryLink(current.link);
  let { error } = await supabase.from("offers")
    .update(profile ? { ...patch, facebook_profile_url: profile } : patch)
    .eq("id", parsed.data.offerId);
  if (error && profile) {
    ({ error } = await supabase.from("offers").update(patch).eq("id", parsed.data.offerId));
  }
  if (error) return { ok: false, error: toUserMessage(error) };

  // Primeiro ponto do gráfico, com a quantidade puxada.
  if (pulled.adCount !== undefined && pulled.adCount > 0) {
    const observedOn = pulled.adsStartedOn ?? now.slice(0, 10);
    await supabase
      .from("offer_observations")
      .upsert(
        { offer_id: parsed.data.offerId, observed_on: observedOn, ad_count: pulled.adCount },
        { onConflict: "offer_id,observed_on" },
      );
  }
  revalidateOffers();
  return { ok: true, data: undefined };
}

/** Edição manual dos dados puxados (ou não puxados) da oferta. */
export async function updateOfferManualAction(
  offerId: string,
  input: OfferManualValues,
): Promise<ActionResult> {
  const parsed = offerManualSchema.safeParse(input);
  const idParsed = offerIdSchema.safeParse({ offerId });
  if (!parsed.success || !idParsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error?.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getOffer(supabase, idParsed.data.offerId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Oferta não encontrada.");

  const { error } = await supabase
    .from("offers")
    .update({
      name: parsed.data.name,
      price: parsed.data.price || null,
      sales_link: parsed.data.salesLink || "",
      ad_count: parsed.data.adCount,
      ads_started_on: parsed.data.adsStartedOn || null,
      check_status: "ok",
      last_check_error: null,
    })
    .eq("id", idParsed.data.offerId);
  if (error) return { ok: false, error: toUserMessage(error) };

  if (parsed.data.adCount > 0) {
    const observedOn = parsed.data.adsStartedOn ?? new Date().toISOString().slice(0, 10);
    await supabase
      .from("offer_observations")
      .upsert(
        { offer_id: idParsed.data.offerId, observed_on: observedOn, ad_count: parsed.data.adCount },
        { onConflict: "offer_id,observed_on" },
      );
  }
  revalidateOffers();
  return { ok: true, data: undefined };
}

export async function recordOfferCountAction(input: { offerId: string; count: number; date: string }): Promise<ActionResult> {
  const parsed = recordCountSchema.safeParse(input);
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getOffer(supabase, parsed.data.offerId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Oferta não encontrada.");

  const { error: obsError } = await supabase
    .from("offer_observations")
    .upsert(
      { offer_id: parsed.data.offerId, observed_on: parsed.data.date, ad_count: parsed.data.count },
      { onConflict: "offer_id,observed_on" },
    );
  if (obsError) return { ok: false, error: toUserMessage(obsError) };

  const { error } = await supabase
    .from("offers")
    .update({ ad_count: parsed.data.count })
    .eq("id", parsed.data.offerId);
  if (error) return { ok: false, error: toUserMessage(error) };

  revalidateOffers();
  return { ok: true, data: undefined };
}

export async function toggleOfferApprovedAction(offerId: string): Promise<ActionResult> {
  const parsed = offerIdSchema.safeParse({ offerId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getOffer(supabase, offerId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Oferta não encontrada.");

  const { error } = await supabase
    .from("offers")
    .update({ approved: !current.approved })
    .eq("id", offerId);
  if (error) return { ok: false, error: toUserMessage(error) };

  revalidateOffers();
  return { ok: true, data: undefined };
}

export async function moveOfferOriginAction(offerId: string): Promise<ActionResult> {
  const parsed = offerIdSchema.safeParse({ offerId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getOffer(supabase, offerId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Oferta não encontrada.");

  const { error } = await supabase
    .from("offers")
    .update({ origin: current.origin === "minhas" ? "muse" : "minhas" })
    .eq("id", offerId);
  if (error) return { ok: false, error: toUserMessage(error) };

  revalidateOffers();
  return { ok: true, data: undefined };
}

export async function updateOfferLinksAction(offerId: string, input: { salesLink?: string; videoUrl?: string }): Promise<ActionResult> {
  const parsed = offerIdSchema.safeParse({ offerId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getOffer(supabase, offerId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Oferta não encontrada.");

  const patch: { sales_link?: string; video_url?: string } = {};
  if (input.salesLink !== undefined) patch.sales_link = input.salesLink;
  if (input.videoUrl !== undefined) patch.video_url = input.videoUrl;
  const { error } = await supabase.from("offers").update(patch).eq("id", offerId);
  if (error) return { ok: false, error: toUserMessage(error) };

  revalidateOffers();
  return { ok: true, data: undefined };
}

export async function deleteOfferAction(offerId: string): Promise<ActionResult> {
  const parsed = offerIdSchema.safeParse({ offerId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getOffer(supabase, offerId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Oferta não encontrada.");

  // Registra a exclusão para o Minerador não reinserir a mesma oferta
  // no próximo garimpo (tabela excluded_offers, migração 0025).
  if (current.link) {
    await supabase.from("excluded_offers").upsert(
      { workspace_id: ctx.workspace.id, link: current.link, name: current.name },
      { onConflict: "workspace_id,link" },
    );
  }
  const { error } = await supabase.from("offers").delete().eq("id", offerId);
  if (error) return { ok: false, error: toUserMessage(error) };

  revalidateOffers();
  return { ok: true, data: undefined };
}
