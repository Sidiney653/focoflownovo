import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseGenericWebhook } from "@/lib/traqueamento/generic-webhook";
import { ingestSaleEvent } from "@/lib/traqueamento/ingest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/vendas — enviar venda via API com credencial gerada em
 *  Integrações > Webhooks > Credenciais de API.
 *  Header: Authorization: Bearer ff_... (ou x-api-token).
 *  Body: { event/status, transaction/order_id, product_name, value,
 *          currency, buyer:{name,email}, payment_type, country,
 *          utm_source, utm_medium, utm_campaign, utm_content, utm_term, sck } */
export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Service role ausente." }, { status: 503 });
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "") || request.headers.get("x-api-token") || "";
  if (!token) return NextResponse.json({ ok: false, error: "Token ausente." }, { status: 401 });
  const hash = createHash("sha256").update(token).digest("hex");
  const { data: cred } = await admin.from("tracking_api_credentials")
    .select("id,workspace_id,active").eq("token_hash", hash).maybeSingle();
  if (!cred || !cred.active) return NextResponse.json({ ok: false, error: "Token inválido." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  const event = parseGenericWebhook("api", body);
  if (!event) return NextResponse.json({ ok: false, error: "Falta transaction/order_id." }, { status: 400 });
  await admin.from("tracking_api_credentials")
    .update({ last_used_at: new Date().toISOString() }).eq("id", cred.id);
  const result = await ingestSaleEvent(admin, cred.workspace_id, { ...event, platform: "api" });
  if (result.error) return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
  return NextResponse.json({ ok: true, event: event.event_type, duplicate: Boolean(result.duplicate) });
}
