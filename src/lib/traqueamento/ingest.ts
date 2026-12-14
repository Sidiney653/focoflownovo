import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REVERSAL_EVENTS, type HotmartEventRow } from "./hotmart";
import { classifyProduct } from "./preset";
import { sendPushToWorkspace } from "@/lib/push/server";
import { COTACAO_USD_BRL } from "@/lib/trafego/seed-mes-2026-12";
import { GRAPH } from "./meta";
import type { PixelRules, SubPixel } from "./integracoes";

// Ingestão compartilhada de vendas (webhooks de qualquer plataforma +
// API de vendas) e disparo Purchase via CAPI nos pixels cadastrados.

export async function firstWorkspaceId(admin: SupabaseClient): Promise<string | null> {
  const { data } = await admin.from("workspaces").select("id")
    .order("created_at", { ascending: true }).limit(1).maybeSingle();
  return (data?.id as string) ?? null;
}

export interface IngestResult { duplicate?: boolean; error?: string }

export async function ingestSaleEvent(
  admin: SupabaseClient, workspaceId: string,
  event: HotmartEventRow & { platform?: string; webhook_id?: string | null; src?: string | null },
  opts: { ignoreRecurrence?: boolean } = {},
): Promise<IngestResult> {
  const row: Record<string, unknown> = {
    workspace_id: workspaceId, ...event,
    platform: event.platform ?? "hotmart",
    webhook_id: event.webhook_id ?? null, src: event.src ?? null,
  };
  let { error } = await admin.from("hotmart_events").insert(row);
  if (error && /payment_type|country|platform|webhook_id|src|gross_value|gross_currency|revenue_brl|gross_brl/.test(error.message)) {
    const { payment_type: _p, country: _c, platform: _pl, webhook_id: _w, src: _s, gross_value: _g, gross_currency: _gc, revenue_brl: _rb, gross_brl: _gb, ...rest } = row;
    ({ error } = await admin.from("hotmart_events").insert(rest));
  }
  if (error) {
    if (error.code === "23505") return { duplicate: true };
    return { error: error.message };
  }
  if (event.webhook_id) {
    await admin.from("tracking_webhooks")
      .update({ last_event_at: new Date().toISOString() }).eq("id", event.webhook_id);
  }

  const isApproved = event.event_type === "PURCHASE_APPROVED";
  const isReversal = REVERSAL_EVENTS.includes(event.event_type);
  if (!event.is_test && event.product_name && (isApproved || isReversal)) {
    const saleDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
      .format(event.event_at ? new Date(event.event_at) : new Date());
    const usd = event.currency === "USD" ? (event.value ?? 0) : 0;
    const { data: existing } = await admin.from("hotmart_sales")
      .select("sales_count,revenue_usd,revenue_brl").eq("workspace_id", workspaceId)
      .eq("sale_date", saleDate).eq("product", event.product_name).maybeSingle();
    const delta = isApproved ? 1 : -1;
    await admin.from("hotmart_sales").upsert({
      workspace_id: workspaceId, sale_date: saleDate, product: event.product_name,
      sales_count: Math.max(0, (existing?.sales_count ?? 0) + delta),
      revenue_usd: Math.max(0, Math.round(((existing?.revenue_usd ?? 0) + delta * usd) * 100) / 100),
      revenue_brl: event.revenue_brl != null || existing?.revenue_brl != null
        ? Math.max(0, Math.round(((existing?.revenue_brl ?? 0) + delta * (event.revenue_brl ?? 0)) * 100) / 100) : null,
      source: event.platform ?? "hotmart",
      notes: `Webhook ${event.platform ?? "hotmart"} (traqueamento)`,
    }, { onConflict: "workspace_id,sale_date,product" });
  }

  // Push: somente venda aprovada, formato "Venda Aprovada! / Valor: R$".
  if (!event.is_test && isApproved) {
    const value = event.value ?? 0;
    const brl = event.revenue_brl ?? (event.currency === "USD" ? value * COTACAO_USD_BRL : value);
    await sendPushToWorkspace(admin, workspaceId, {
      title: "Venda Aprovada!",
      body: `Valor: R$ ${brl.toFixed(2).replace(".", ",")}`,
      url: "/traqueamento", tag: `venda-${event.transaction}`,
    }, "sale");
    await firePurchaseCapi(admin, workspaceId, event).catch(() => undefined);
  } else if (!event.is_test && event.event_type === "PURCHASE_WAITING_PAYMENT") {
    await firePurchaseCapi(admin, workspaceId, event).catch(() => undefined);
  }
  void opts;
  return {};
}

const sha256 = (s: string) => createHash("sha256").update(s.trim().toLowerCase()).digest("hex");

/** Purchase server-side (CAPI) nos pixels Meta ativos, respeitando regras. */
export async function firePurchaseCapi(
  admin: SupabaseClient, workspaceId: string, event: HotmartEventRow,
): Promise<void> {
  const { data: pixels } = await admin.from("tracking_pixels")
    .select("id,name,subpixels,rules").eq("workspace_id", workspaceId).eq("active", true);
  if (!pixels?.length) return;
  const approved = event.event_type === "PURCHASE_APPROVED";
  const kind = classifyProduct(event.product_name).kind;
  for (const px of pixels) {
    const rules = (px.rules ?? {}) as PixelRules;
    const mode = rules.purchase ?? "approved";
    const send = mode === "pending_approved" || (mode === "approved" && approved)
      || (mode === "pending" && !approved);
    if (!send) continue;
    if (rules.mainProductsOnly && kind !== "front" && kind !== "outro") continue;
    if (rules.products?.length && event.product_name
      && !rules.products.some((p) => event.product_name!.toLowerCase().includes(p.toLowerCase()))) continue;
    if (rules.purchasePayments?.length && event.payment_type
      && !rules.purchasePayments.map((p) => p.toUpperCase()).includes(event.payment_type.toUpperCase())) continue;
    const { data: secret } = await admin.from("tracking_pixel_secrets")
      .select("secrets").eq("pixel_config_id", px.id).maybeSingle();
    const tokens = ((secret?.secrets as Record<string, unknown>)?.tokens ?? {}) as Record<string, string>;
    const subs = (Array.isArray(px.subpixels) ? px.subpixels : []) as SubPixel[];
    for (const sub of subs) {
      const token = tokens[sub.pixel_id];
      const eventId = `ff-${event.transaction}-${sub.pixel_id}`;
      if (!token) {
        await logPixelEvent(admin, workspaceId, px.id, sub.pixel_id, "Purchase", eventId,
          "skipped", "Sem token CAPI cadastrado para este pixel.", event);
        continue;
      }
      try {
        const res = await fetch(`${GRAPH}/${sub.pixel_id}/events`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({
            access_token: token,
            data: [{
              event_name: "Purchase",
              event_time: Math.floor((event.event_at ? new Date(event.event_at) : new Date()).getTime() / 1000),
              event_id: eventId, action_source: "website",
              user_data: event.buyer_email_masked ? {} : {},
              custom_data: {
                value: event.value ?? 0, currency: event.currency ?? "BRL",
                content_name: event.product_name ?? undefined,
                order_id: event.transaction,
              },
            }],
          }),
        });
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        const ok = res.ok && !json.error;
        await logPixelEvent(admin, workspaceId, px.id, sub.pixel_id, "Purchase", eventId,
          ok ? "sent" : "error",
          ok ? "CAPI aceitou o Purchase." : JSON.stringify(json.error ?? json).slice(0, 500), event);
      } catch (e) {
        await logPixelEvent(admin, workspaceId, px.id, sub.pixel_id, "Purchase", eventId,
          "error", e instanceof Error ? e.message : "Erro CAPI", event);
      }
    }
  }
}

export async function logPixelEvent(
  admin: SupabaseClient, workspaceId: string, configId: string | null,
  pixelId: string | null, eventName: string, eventId: string | null,
  status: string, detail: string | null,
  event?: Partial<HotmartEventRow> & { url?: string },
) {
  await admin.from("tracking_pixel_events").insert({
    workspace_id: workspaceId, pixel_config_id: configId, pixel_id: pixelId,
    event_name: eventName, event_id: eventId, status, detail,
    url: event?.url ?? null, value: event?.value ?? null,
    currency: event?.currency ?? null,
    payload: event ? { transaction: event.transaction, product: event.product_name, utm_campaign: event.utm_campaign } : {},
  });
}
export { sha256 };
