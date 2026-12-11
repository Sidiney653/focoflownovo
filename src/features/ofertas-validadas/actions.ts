"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { pullOfferDataFromLibrary } from "@/lib/offers/auto-pull";
import { createClient } from "@/lib/supabase/server";
import { getOffer, type OfferOrigin } from "@/services/offers.service";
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
async function createOfferFromLink(
  link: string,
  origin: OfferOrigin,
): Promise<ActionResult<{ offerId: string }>> {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("offers")
    .insert({
      workspace_id: ctx.workspace.id,
      created_by: ctx.userId,
      name: "Buscando dados da oferta…",
      price: null,
      origin,
      link,
      sales_link: "",
      video_url: "",
      ad_count: 0,
      ads_started_on: null,
      check_status: "buscando",
      last_checked_at: new Date().toISOString(),
      last_check_error: null,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateOffers();
  return { ok: true, data: { offerId: data.id } };
}

export async function createOfferAction(input: OfferLinkValues): Promise<ActionResult<{ offerId: string }>> {
  const parsed = offerLinkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Informe o link da Biblioteca de Anúncios.", fieldErrors: parsed.error.flatten().fieldErrors };
  return createOfferFromLink(parsed.data.link, "minhas");
}

/** O Muse coloca a oferta: só o link, tudo automático, sem o usuário digitar nada. */
export async function createMuseOfferAction(input: OfferLinkValues): Promise<ActionResult<{ offerId: string }>> {
  const parsed = offerLinkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Informe o link da Biblioteca de Anúncios.", fieldErrors: parsed.error.flatten().fieldErrors };
  return createOfferFromLink(parsed.data.link, "muse");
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
  const { error } = await supabase.from("offers").update(patch).eq("id", parsed.data.offerId);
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

  const { error } = await supabase.from("offers").delete().eq("id", offerId);
  if (error) return { ok: false, error: toUserMessage(error) };

  revalidateOffers();
  return { ok: true, data: undefined };
}
