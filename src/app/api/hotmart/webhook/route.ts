import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseHotmartWebhook, APPROVED_EVENTS, REVERSAL_EVENTS } from "@/lib/traqueamento/hotmart";
import { sendPushToWorkspace } from "@/lib/push/server";
import { COTACAO_USD_BRL } from "@/lib/trafego/seed-mes-2026-12";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Webhook da Hotmart (traqueamento próprio do Sidiney).
 * URL para colar na Hotmart (Ferramentas → Webhook):
 *   https://focoflownovo.vercel.app/api/hotmart/webhook
 * Segurança: se HOTMART_HOTTOK existir na Vercel, o hottok do payload
 * (ou header x-hotmart-hottok) precisa bater; sem a variável, aceita e
 * grava (configurar o hottok é o passo recomendado). Escrita via
 * service role; a tabela hotmart_events não aceita escrita de usuário.
 * Eventos de teste (event/transaction com TEST) são gravados marcados
 * is_test e nunca entram nos totais nem em hotmart_sales.
 */

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "focoflow-hotmart-webhook",
    configured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    hottokProtected: Boolean(process.env.HOTMART_HOTTOK),
  });
}

function hottokOk(request: NextRequest, body: Record<string, unknown>): boolean {
  const expected = process.env.HOTMART_HOTTOK;
  if (!expected) return true;
  const given = request.headers.get("x-hotmart-hottok") ?? (typeof body.hottok === "string" ? body.hottok : "");
  if (!given || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY na Vercel." }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  if (!hottokOk(request, body)) {
    return NextResponse.json({ ok: false, error: "hottok inválido." }, { status: 401 });
  }
  const event = parseHotmartWebhook(body);
  if (!event) {
    // 200 para a Hotmart não ficar reenviando evento que não sabemos ler.
    return NextResponse.json({ ok: true, ignored: true });
  }

  const { data: workspace } = await admin
    .from("workspaces").select("id").order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (!workspace?.id) {
    return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
  }

  let { error: insertError } = await admin.from("hotmart_events").insert({
    workspace_id: workspace.id,
    ...event,
  });
  if (insertError && /payment_type|country|gross_value|gross_currency|revenue_brl|gross_brl/.test(insertError.message)) {
    // Migration 0022 ainda não rodada: grava sem as colunas novas.
    const { payment_type: _p, country: _c, gross_value: _g, gross_currency: _gc, revenue_brl: _rb, gross_brl: _gb, ...rest } = event;
    ({ error: insertError } = await admin.from("hotmart_events").insert({
      workspace_id: workspace.id,
      ...rest,
    }));
  }
  if (insertError) {
    if (insertError.code === "23505") return NextResponse.json({ ok: true, duplicate: true });
    return NextResponse.json({ ok: false, error: insertError.message }, { status: 502 });
  }

  // Agregado diário em hotmart_sales (mesma tabela da aba de tráfego).
  // Cada order bump/upsell é transação própria: entra separado por
  // produto. PURCHASE_COMPLETE vem depois do APPROVED na mesma
  // transação, então só o APPROVED soma (senão contaria 2x).
  const isApproved = event.event_type === "PURCHASE_APPROVED";
  const isReversal = REVERSAL_EVENTS.includes(event.event_type);
  if (!event.is_test && event.product_name && (isApproved || isReversal)) {
    const saleDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
      .format(event.event_at ? new Date(event.event_at) : new Date());
    const usd = event.currency === "USD" ? (event.value ?? 0) : 0;
    const { data: existing } = await admin.from("hotmart_sales")
      .select("sales_count,revenue_usd,revenue_brl")
      .eq("workspace_id", workspace.id).eq("sale_date", saleDate).eq("product", event.product_name)
      .maybeSingle();
    const delta = isApproved ? 1 : -1;
    await admin.from("hotmart_sales").upsert({
      workspace_id: workspace.id,
      sale_date: saleDate,
      product: event.product_name,
      sales_count: Math.max(0, (existing?.sales_count ?? 0) + delta),
      revenue_usd: Math.max(0, Math.round(((existing?.revenue_usd ?? 0) + delta * usd) * 100) / 100),
      revenue_brl: event.revenue_brl != null || existing?.revenue_brl != null
        ? Math.max(0, Math.round(((existing?.revenue_brl ?? 0) + delta * (event.revenue_brl ?? 0)) * 100) / 100) : null,
      source: "hotmart",
      notes: "Webhook Hotmart (traqueamento)",
    }, { onConflict: "workspace_id,sale_date,product" });
  }

  // Push no celular (Web Push): SOMENTE venda aprovada (decisão do
  // Sidiney: IC não notifica). PURCHASE_COMPLETE não notifica (viria
  // duplicado do APPROVED) e teste nunca notifica.
  const pushKind = !event.is_test && event.event_type === "PURCHASE_APPROVED"
    ? "sale" as const : null;
  if (pushKind) {
    // Formato pedido: só "Venda Aprovada!" + valor em R$ (converte USD
    // pela cotação rotulada COTACAO_USD_BRL). Sem produto, sem US$.
    const value = event.value ?? 0;
    const brl = event.revenue_brl ?? (event.currency === "USD" ? value * COTACAO_USD_BRL : value);
    await sendPushToWorkspace(admin, workspace.id, {
      title: "Venda Aprovada!",
      body: `Valor: R$ ${brl.toFixed(2).replace(".", ",")}`,
      url: "/traqueamento",
      tag: `hotmart-${event.transaction}`,
    }, pushKind);
  }

  return NextResponse.json({ ok: true, event: event.event_type, test: event.is_test });
}
