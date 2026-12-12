import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { pullOfferDataFromLibrary } from "@/lib/offers/auto-pull";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Inserção automática do Muse (opcional, desligada por padrão).
 *
 * Só funciona se as variáveis abaixo existirem na Vercel:
 *   MUSE_IMPORT_SECRET       — segredo compartilhado (header Authorization: Bearer ...)
 *   SUPABASE_SERVICE_ROLE_KEY — já usada pelo Radar
 * Sem elas, responde 503 e nada é gravado. O caminho que já funciona
 * sem nenhuma chave é o link de importação de um toque
 * (docs/FLUXO-OFERTAS-MUSE.md). A RLS das tabelas não muda: esta rota
 * é o único caminho de servidor, protegido pelo segredo.
 *
 * POST { "tipo": "validada", "link": "<Biblioteca de Anúncios>", "nome"?: "..." }
 * POST { "tipo": "pronta", "nome": "...", "pagina"?: "...", "copyPagina"?: "...",
 *        "copiesCriativos"?: "...", "criativos"?: [{ "label": "...", "url": "..." }],
 *        "original"?: "...", "notas"?: "..." }
 */

function authorized(request: NextRequest): boolean {
  const secret = process.env.MUSE_IMPORT_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const url = (v: unknown): string => {
  const s = str(v, 2000);
  return /^https?:\/\//i.test(s) ? s : "";
};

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

  // Workspace: o informado ou o mais antigo (conta pessoal do Sidiney).
  let workspaceId = str(body.workspaceId, 64);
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

  if (body.tipo === "validada") {
    const link = url(body.link);
    if (!link) return NextResponse.json({ ok: false, error: "Informe o link da Biblioteca de Anúncios." }, { status: 400 });
    const { data, error } = await admin
      .from("offers")
      .insert({
        workspace_id: workspaceId,
        name: str(body.nome, 160) || "Buscando dados da oferta…",
        price: str(body.preco, 30) || null,
        origin: "muse",
        link,
        sales_link: url(body.paginaVendas),
        video_url: "",
        ad_count: 0,
        ads_started_on: null,
        approved: true,
        check_status: "buscando",
        last_checked_at: new Date().toISOString(),
        last_check_error: null,
      })
      .select("id")
      .single();
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 502 });

    // Mesmo puxão automático da aba: nome, preço, página, anúncios, desde quando.
    const pulled = await pullOfferDataFromLibrary(link);
    const now = new Date().toISOString();
    if (pulled.error) {
      await admin.from("offers").update({ check_status: "erro", last_checked_at: now, last_check_error: pulled.error }).eq("id", data.id);
      return NextResponse.json({ ok: true, id: data.id, aviso: pulled.error });
    }
    const patch: Record<string, unknown> = { check_status: "ok", last_checked_at: now, last_check_error: null };
    if (pulled.name) patch.name = pulled.name;
    if (pulled.price) patch.price = pulled.price;
    if (pulled.salesLink) patch.sales_link = pulled.salesLink;
    if (pulled.adCount !== undefined) patch.ad_count = pulled.adCount;
    if (pulled.adsStartedOn) patch.ads_started_on = pulled.adsStartedOn;
    await admin.from("offers").update(patch).eq("id", data.id);
    if (pulled.adCount !== undefined && pulled.adCount > 0) {
      await admin.from("offer_observations").upsert(
        { offer_id: data.id, observed_on: pulled.adsStartedOn ?? now.slice(0, 10), ad_count: pulled.adCount },
        { onConflict: "offer_id,observed_on" },
      );
    }
    return NextResponse.json({ ok: true, id: data.id });
  }

  if (body.tipo === "pronta") {
    const nome = str(body.nome, 160);
    if (!nome) return NextResponse.json({ ok: false, error: "Informe o nome da oferta pronta." }, { status: 400 });
    const criativos = Array.isArray(body.criativos)
      ? body.criativos
          .map((c) => {
            const item = (c ?? {}) as Record<string, unknown>;
            return { label: str(item.label, 80), url: url(item.url) };
          })
          .filter((c) => c.url)
          .slice(0, 30)
      : [];
    const { data, error } = await admin
      .from("ready_offers")
      .insert({
        workspace_id: workspaceId,
        name: nome,
        sales_page_url: url(body.pagina),
        page_copy: str(body.copyPagina, 20000),
        creative_copies: str(body.copiesCriativos, 20000),
        creatives: criativos,
        original_offer_url: url(body.original),
        notes: str(body.notas, 4000),
        status: "aguardando",
      })
      .select("id")
      .single();
    if (error) {
      return NextResponse.json(
        { ok: false, error: `Não gravou: ${error.message}. Se a tabela ready_offers não existe, rode supabase/SQL-PARA-RODAR-AGORA.sql.` },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, id: data.id });
  }

  return NextResponse.json({ ok: false, error: 'tipo deve ser "validada" ou "pronta".' }, { status: 400 });
}
