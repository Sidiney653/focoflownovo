import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseHotmartWebhook } from "@/lib/traqueamento/hotmart";
import { parseGenericWebhook } from "@/lib/traqueamento/generic-webhook";
import { firstWorkspaceId, ingestSaleEvent } from "@/lib/traqueamento/ingest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Receptor ilimitado: POST /api/webhooks/<plataforma>?id=<webhookId>
 *  variante ?ignoreRecurrence=true&id=<id> (igual Utmify). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  return NextResponse.json({ ok: true, service: "focoflow-webhook", platform });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Service role ausente." }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    const text = await request.text().catch(() => "");
    try { body = JSON.parse(text); } catch {
      return NextResponse.json({ ok: true, ignored: true });
    }
  }
  const webhookId = request.nextUrl.searchParams.get("id");
  const ignoreRecurrence = request.nextUrl.searchParams.get("ignoreRecurrence") === "true";
  let workspaceId: string | null = null;
  let secrets: Record<string, unknown> = {};
  if (webhookId) {
    const { data: wh } = await admin.from("tracking_webhooks")
      .select("id,workspace_id,active,platform").eq("id", webhookId).maybeSingle();
    if (wh) {
      if (!wh.active) return NextResponse.json({ ok: true, ignored: "webhook desativado" });
      workspaceId = wh.workspace_id;
      const { data: sec } = await admin.from("tracking_webhook_secrets")
        .select("secrets").eq("webhook_id", webhookId).maybeSingle();
      secrets = (sec?.secrets ?? {}) as Record<string, unknown>;
    }
  }
  workspaceId = workspaceId ?? await firstWorkspaceId(admin);
  if (!workspaceId) return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });

  // Hotmart: valida hottok se cadastrado neste webhook.
  if (platform === "hotmart" && typeof secrets.token === "string" && secrets.token) {
    const given = request.headers.get("x-hotmart-hottok")
      ?? (typeof body.hottok === "string" ? body.hottok : "");
    if (given !== secrets.token) {
      return NextResponse.json({ ok: false, error: "hottok inválido." }, { status: 401 });
    }
  }
  const event = platform === "hotmart"
    ? parseHotmartWebhook(body) : parseGenericWebhook(platform, body);
  if (!event) return NextResponse.json({ ok: true, ignored: true });
  const result = await ingestSaleEvent(admin, workspaceId,
    { ...event, platform, webhook_id: webhookId }, { ignoreRecurrence });
  if (result.error) return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
  return NextResponse.json({ ok: true, event: event.event_type, test: event.is_test, duplicate: Boolean(result.duplicate) });
}
