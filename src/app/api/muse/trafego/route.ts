import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizeTrafficRows, toDbRow } from "@/lib/trafego/import-code";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Alimentação automática do Muse da aba "Gasto em tráfego infoproduto"
 * (opcional, desligada por padrão — mesmo padrão de /api/muse/ofertas).
 *
 * Só funciona se as variáveis abaixo existirem na Vercel:
 *   MUSE_IMPORT_SECRET       — segredo compartilhado (Authorization: Bearer <redacted>)
 *   SUPABASE_SERVICE_ROLE_KEY — já usada pelo Radar
 * Sem elas, responde 503 e nada é gravado. O caminho que já funciona
 * sem nenhuma chave é o link de importação de um toque
 * (docs/FLUXO-TRAFEGO-MUSE.md). A RLS não muda.
 *
 * POST { "linhas": [{ "data": "2026-12-13", "produto": "Rebanadas de Pastel",
 *   "campanha": "Campanha 09", "gasto": 25.54, "impostoMeta": null,
 *   "cliques": null, "visitas": null, "ctr": null, "ic": 2, "compras": 0,
 *   "faturamento": null, "notas": "Parcial" }] }
 * Upsert por (data, produto, campanha): reenviar o mesmo dia atualiza.
 */

function authorized(request: NextRequest): boolean {
  const secret = process.env.MUSE_IMPORT_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export async function POST(request: NextRequest) {
  if (!process.env.MUSE_IMPORT_SECRET) {
    return NextResponse.json(
      { ok: false, error: "Importação automática desligada: falta MUSE_IMPORT_SECRET na Vercel. Use o link de importação de um toque." },
      { status: 503 },
    );
  }
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Não autorizado." }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY na Vercel." },
      { status: 503 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }

  const linhas = sanitizeTrafficRows(body.linhas);
  if (linhas.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Informe linhas válidas (data yyyy-MM-dd e produto são obrigatórios)." },
      { status: 400 },
    );
  }

  // Workspace: o informado ou o mais antigo (conta pessoal do Sidiney).
  let workspaceId = typeof body.workspaceId === "string" ? body.workspaceId.trim().slice(0, 64) : "";
  if (!workspaceId) {
    const { data } = await admin
      .from("workspaces")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    workspaceId = (data?.id as string) ?? "";
  }
  if (!workspaceId) {
    return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
  }

  const { error } = await admin.from("traffic_reports").upsert(
    linhas.map((r) => toDbRow(r, workspaceId, null, "muse")),
    { onConflict: "workspace_id,report_date,product,campaign" },
  );
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 502 });
  return NextResponse.json({ ok: true, linhas: linhas.length });
}
