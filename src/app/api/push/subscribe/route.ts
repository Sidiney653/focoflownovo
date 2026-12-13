import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/push/subscribe — salva a inscrição push deste aparelho
 * (endpoint + chaves do pushManager.subscribe) no workspace do usuário.
 * DELETE ?endpoint=... — remove a inscrição deste aparelho.
 * RLS: só membros do workspace (migration 0023).
 */

async function session() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: membership } = await supabase.from("workspace_members")
    .select("workspace_id").eq("user_id", user.id).eq("status", "active")
    .order("created_at").limit(1).maybeSingle();
  if (!membership?.workspace_id) return null;
  return { supabase, user, workspaceId: membership.workspace_id as string };
}

export async function POST(request: NextRequest) {
  const s = await session();
  if (!s) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  let body: { endpoint?: string; keys?: { p256dh?: string; auth?: string }; userAgent?: string };
  try { body = await request.json(); } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  const endpoint = body.endpoint ?? "";
  const p256dh = body.keys?.p256dh ?? "";
  const auth = body.keys?.auth ?? "";
  if (!endpoint.startsWith("https://") || !p256dh || !auth) {
    return NextResponse.json({ ok: false, error: "Inscrição incompleta." }, { status: 400 });
  }
  const { error } = await s.supabase.from("push_subscriptions").upsert({
    workspace_id: s.workspaceId,
    user_id: s.user.id,
    endpoint,
    p256dh,
    auth,
    user_agent: (body.userAgent ?? request.headers.get("user-agent") ?? "").slice(0, 500),
  }, { onConflict: "endpoint" });
  if (error) {
    const hint = /push_subscriptions/.test(error.message)
      ? " Rode a migration 0023 (SQL-PARA-RODAR-AGORA.sql)." : "";
    return NextResponse.json({ ok: false, error: `${error.message}${hint}` }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const s = await session();
  if (!s) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const endpoint = request.nextUrl.searchParams.get("endpoint") ?? "";
  if (!endpoint) return NextResponse.json({ ok: false, error: "Falta endpoint." }, { status: 400 });
  const { error } = await s.supabase.from("push_subscriptions")
    .delete().eq("workspace_id", s.workspaceId).eq("endpoint", endpoint);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 502 });
  return NextResponse.json({ ok: true });
}
