import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { META_ACCOUNTS, META_TAX_RATE, metaToken } from "@/lib/traqueamento/meta";

export const dynamic = "force-dynamic";

/** Estado das integrações do Traqueamento (nunca devolve valor de token). */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  return NextResponse.json({
    ok: true,
    metaTokenConfigured: Boolean(metaToken()),
    hotmartWebhookUrl: "https://focoflownovo.vercel.app/api/hotmart/webhook",
    hotmartHottokProtected: Boolean(process.env.HOTMART_HOTTOK),
    accounts: META_ACCOUNTS,
    taxRate: META_TAX_RATE,
  });
}
