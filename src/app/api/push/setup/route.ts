import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOrCreateVapid } from "@/lib/push/server";

export const dynamic = "force-dynamic";

/**
 * /api/push/setup — chave pública VAPID para o celular se inscrever.
 * GET e POST fazem o mesmo: geram e gravam o par na primeira vez
 * (privada só no servidor, tabela push_config via service role).
 * Exige sessão: nada de chave para visitante.
 */
async function handler() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY na Vercel." }, { status: 503 });
  const vapid = await getOrCreateVapid(admin);
  if (!vapid) {
    return NextResponse.json(
      { ok: false, error: "Rode a migration 0023 (SQL-PARA-RODAR-AGORA.sql) para liberar o push." },
      { status: 503 },
    );
  }
  return NextResponse.json({ ok: true, publicKey: vapid.publicKey });
}

export const GET = handler;
export const POST = handler;
