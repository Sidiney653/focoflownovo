import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushToWorkspace } from "@/lib/push/server";

export const dynamic = "force-dynamic";

/** POST /api/push/test — notificação de teste nos aparelhos do workspace. */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const { data: membership } = await supabase.from("workspace_members")
    .select("workspace_id").eq("user_id", user.id).eq("status", "active")
    .order("created_at").limit(1).maybeSingle();
  if (!membership?.workspace_id) {
    return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY na Vercel." }, { status: 503 });
  const result = await sendPushToWorkspace(admin, membership.workspace_id as string, {
    title: "FocoFlow · teste 🔔",
    body: "Push funcionando! Cada venda aprovada vai chegar aqui no celular.",
    url: "/traqueamento",
    tag: "focoflow-teste",
  });
  if (result.sent === 0) {
    const msg = result.skipped === "sem-aparelhos"
      ? "Nenhum aparelho inscrito ainda. Toque em “Ativar notificações neste celular” primeiro."
      : result.skipped === "sem-vapid"
        ? "Rode a migration 0023 (SQL-PARA-RODAR-AGORA.sql) para liberar o push."
        : "Não consegui enviar o teste agora.";
    return NextResponse.json({ ok: false, error: msg, ...result }, { status: 502 });
  }
  return NextResponse.json({ ok: true, ...result });
}
