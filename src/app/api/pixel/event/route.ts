import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { GRAPH } from "@/lib/traqueamento/meta";
import { logPixelEvent } from "@/lib/traqueamento/ingest";
import type { SubPixel } from "@/lib/traqueamento/integracoes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};
export async function OPTIONS() { return new NextResponse(null, { headers: CORS }); }

/** Recebe eventos do loader do pixel (página de vendas), grava no log
 *  (aba Eventos) e repassa via CAPI com o token cadastrado, mesmo
 *  event_id do navegador (dedupe no Meta). */
export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false }, { status: 503, headers: CORS });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400, headers: CORS });
  }
  const configId = String(body.config_id ?? "");
  const eventName = String(body.event_name ?? "PageView").slice(0, 60);
  const eventId = typeof body.event_id === "string" ? body.event_id.slice(0, 120) : null;
  const { data: px } = await admin.from("tracking_pixels")
    .select("id,workspace_id,subpixels,active").eq("id", configId).maybeSingle();
  if (!px) return NextResponse.json({ ok: false, error: "Pixel não encontrado." }, { status: 404, headers: CORS });
  if (!px.active) return NextResponse.json({ ok: true, ignored: "pixel desativado" }, { headers: CORS });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const ua = request.headers.get("user-agent");
  const { data: sec } = await admin.from("tracking_pixel_secrets")
    .select("secrets").eq("pixel_config_id", px.id).maybeSingle();
  const tokens = (((sec?.secrets as Record<string, unknown>)?.tokens ?? {}) as Record<string, string>);
  const subs = (Array.isArray(px.subpixels) ? px.subpixels : []) as SubPixel[];
  const results: { pixel_id: string; status: string }[] = [];

  for (const sub of subs) {
    const token = tokens[sub.pixel_id];
    if (!token) {
      await logPixelEvent(admin, px.workspace_id, px.id, sub.pixel_id, eventName, eventId,
        "skipped", "Sem token CAPI (só navegador).",
        { url: typeof body.url === "string" ? body.url : undefined,
          value: typeof body.value === "number" ? body.value : null,
          currency: typeof body.currency === "string" ? body.currency : null });
      results.push({ pixel_id: sub.pixel_id, status: "skipped" });
      continue;
    }
    try {
      const res = await fetch(`${GRAPH}/${sub.pixel_id}/events`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          access_token: token,
          data: [{
            event_name: eventName,
            event_time: Math.floor(Date.now() / 1000),
            event_id: eventId ?? undefined,
            event_source_url: typeof body.url === "string" ? body.url : undefined,
            action_source: "website",
            user_data: {
              client_ip_address: ip ?? undefined,
              client_user_agent: ua ?? undefined,
              fbp: typeof body.fbp === "string" ? body.fbp : undefined,
              fbc: typeof body.fbc === "string" ? body.fbc : undefined,
            },
            custom_data: {
              value: typeof body.value === "number" ? body.value : undefined,
              currency: typeof body.currency === "string" ? body.currency : undefined,
              content_name: typeof body.content_name === "string" ? body.content_name.slice(0, 200) : undefined,
            },
          }],
        }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const ok = res.ok && !json.error;
      await logPixelEvent(admin, px.workspace_id, px.id, sub.pixel_id, eventName, eventId,
        ok ? "sent" : "error",
        ok ? "CAPI aceitou." : JSON.stringify(json.error ?? json).slice(0, 500),
        { url: typeof body.url === "string" ? body.url : undefined,
          value: typeof body.value === "number" ? body.value : null,
          currency: typeof body.currency === "string" ? body.currency : null });
      results.push({ pixel_id: sub.pixel_id, status: ok ? "sent" : "error" });
    } catch (e) {
      await logPixelEvent(admin, px.workspace_id, px.id, sub.pixel_id, eventName, eventId,
        "error", e instanceof Error ? e.message : "Erro CAPI", {});
      results.push({ pixel_id: sub.pixel_id, status: "error" });
    }
  }
  return NextResponse.json({ ok: true, results }, { headers: CORS });
}
