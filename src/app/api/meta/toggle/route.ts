import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { LEVELS, graphPostStatus, metaToken, type MetaLevel } from "@/lib/traqueamento/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/meta/toggle { level, id, status: "ACTIVE"|"PAUSED" }
 * Liga/desliga campanha/conjunto/anúncio DIRETO no Facebook (Graph API).
 * Sem META_ACCESS_TOKEN responde 503 — a tela desfaz o toggle e avisa.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; }
  catch { return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 }); }

  const level = body.level as MetaLevel;
  const id = typeof body.id === "string" ? body.id : "";
  const status = body.status;
  if (!LEVELS.includes(level) || level === "account" || !/^\d{5,30}$/.test(id)
      || (status !== "ACTIVE" && status !== "PAUSED")) {
    return NextResponse.json({ ok: false, error: "Pedido inválido." }, { status: 400 });
  }
  if (!metaToken()) {
    return NextResponse.json({
      ok: false, code: "META_NOT_CONNECTED",
      error: "Meta ainda não conectado: falta o token META_ACCESS_TOKEN na Vercel (aba Configuração mostra o passo a passo). Nada foi alterado no Facebook.",
    }, { status: 503 });
  }
  try {
    await graphPostStatus(id, status);
    return NextResponse.json({ ok: true, id, level, status });
  } catch (e) {
    return NextResponse.json({
      ok: false, error: e instanceof Error ? e.message : "Erro ao falar com o Meta.",
    }, { status: 502 });
  }
}
