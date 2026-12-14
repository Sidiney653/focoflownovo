import { NextResponse, type NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { facebookProfileFromLibraryLink } from "@/services/offers.service";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Inserção automática do Minerador/Muse em Ofertas Validadas > Do Muse.
 *
 * Regra do Sidiney (2026-12-13): TODA oferta minerada sobe sozinha para
 * a sub-aba "Do Muse" — sem ele aprovar nem tocar link para entrar.
 * A aprovação dele é para modelar, não para entrar.
 *
 * Autenticação (Authorization: Bearer <segredo>), uma das duas:
 *   1. MUSE_IMPORT_SECRET na Vercel, ou
 *   2. hash SHA-256 do segredo em public.muse_import_config
 *      (migração 0025; só service role lê a tabela).
 * Sem nenhuma das duas, responde 503 e nada é gravado. A RLS das
 * tabelas não muda: esta rota é o único caminho de servidor.
 *
 * POST { "tipo": "validada", "link": "<Biblioteca>", "nome"?, "preco"?,
 *        "paginaVendas"?, "facebookPerfil"?, "anuncios"?, "desde"? }
 *   - Oferta nova: entra em Do Muse (approved=false) com os dados
 *     enviados; o que faltar é puxado da Biblioteca/página de vendas.
 *   - Oferta já cadastrada (mesmo link): atualiza contagem e grava
 *     observação de hoje — o gráfico sobe/desce conforme oscila.
 *   - Oferta excluída pelo Sidiney (excluded_offers): NÃO volta.
 * POST { "tipo": "observacao", "link": "...", "anuncios": 250, "data"? }
 *   - Atualiza a contagem de uma oferta já cadastrada + observação.
 * POST { "tipo": "pronta", ... } — oferta modelada (fluxo existente).
 * GET  — lista links excluídos e ofertas Do Muse cadastradas
 *        (dedupe do garimpo).
 */

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

async function authorized(request: NextRequest, admin: Admin): Promise<boolean> {
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given) return false;
  const envSecret = process.env.MUSE_IMPORT_SECRET;
  if (envSecret && given.length === envSecret.length &&
      timingSafeEqual(Buffer.from(given), Buffer.from(envSecret))) {
    return true;
  }
  const { data } = await admin
    .from("muse_import_config")
    .select("secret_hash")
    .eq("id", 1)
    .maybeSingle();
  const stored = (data?.secret_hash as string) ?? "";
  if (!/^[0-9a-f]{64}$/.test(stored)) return false;
  const hash = createHash("sha256").update(given).digest("hex");
  return timingSafeEqual(Buffer.from(hash), Buffer.from(stored));
}

const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const url = (v: unknown): string => {
  const s = str(v, 2000);
  return /^https?:\/\//i.test(s) ? s : "";
};
const count = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : undefined;
const dateOnly = (v: unknown): string | undefined =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

async function resolveWorkspace(admin: Admin, body: Record<string, unknown>): Promise<string> {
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
  return workspaceId;
}

async function recordObservation(admin: Admin, offerId: string, adCount: number, on: string) {
  await admin.from("offer_observations").upsert(
    { offer_id: offerId, observed_on: on, ad_count: adCount },
    { onConflict: "offer_id,observed_on" },
  );
  await admin.from("offers").update({ ad_count: adCount }).eq("id", offerId);
}

// Cache curto em memória (por instância): garimpo/ponte chamam a cada
// poucos minutos; 30s evita bater no Supabase em rajada sem atrasar
// oferta aprovada de forma perceptível. Só após autenticar.
let getCache: { at: number; workspaceId: string; payload: unknown } | null = null;
const GET_CACHE_MS = 30_000;
const QUERY_TIMEOUT_MS = 8_000;

export async function GET(request: NextRequest) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY na Vercel." }, { status: 503 });
  // Auth e workspace em paralelo (antes eram sequenciais).
  const [authOk, workspaceId] = await Promise.all([
    authorized(request, admin),
    resolveWorkspace(admin, {}),
  ]);
  if (!authOk) {
    return NextResponse.json({ ok: false, error: "Não autorizado (segredo ausente ou migração 0025 não rodada)." }, { status: 401 });
  }
  if (getCache && getCache.workspaceId === workspaceId && Date.now() - getCache.at < GET_CACHE_MS) {
    return NextResponse.json(getCache.payload as Record<string, unknown>);
  }
  try {
    const [{ data: offers, error: offersError }, { data: excluded, error: excludedError }] = await Promise.all([
      admin.from("offers").select("id, name, link, sales_link, price, ad_count, ads_started_on, origin, approved, facebook_profile_url, created_at, updated_at")
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false })
        .limit(500)
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS)),
      admin.from("excluded_offers").select("link, name, excluded_at")
        .eq("workspace_id", workspaceId)
        .order("excluded_at", { ascending: false })
        .limit(500)
        .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS)),
    ]);
    if (offersError || excludedError) {
      // Serve cache vencido se existir; senão erro rápido em JSON
      // (antes pendurava até o 504 da Vercel).
      if (getCache && getCache.workspaceId === workspaceId) {
        return NextResponse.json(getCache.payload as Record<string, unknown>);
      }
      return NextResponse.json(
        { ok: false, error: `Supabase lento/erro: ${(offersError ?? excludedError)?.message ?? "desconhecido"}` },
        { status: 503 },
      );
    }
    const all = offers ?? [];
    const payload = {
      ok: true,
      ofertasDoClaude: all.filter((o) => o.origin === "muse" && !o.approved),
      ofertasAprovadas: all.filter((o) => o.approved),
      excluidas: excluded ?? [],
    };
    getCache = { at: Date.now(), workspaceId, payload };
    return NextResponse.json(payload);
  } catch {
    if (getCache && getCache.workspaceId === workspaceId) {
      return NextResponse.json(getCache.payload as Record<string, unknown>);
    }
    return NextResponse.json({ ok: false, error: "Tempo esgotado consultando o Supabase. Tente de novo." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY na Vercel." },
      { status: 503 },
    );
  }
  if (!(await authorized(request, admin))) {
    return NextResponse.json(
      { ok: false, error: "Não autorizado. Confira o segredo ou rode a migração 0025 no Supabase." },
      { status: 401 },
    );
  }

  getCache = null; // POST muda ofertas: próximo GET lê fresco
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }

  const workspaceId = await resolveWorkspace(admin, body);
  if (!workspaceId) {
    return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
  }

  if (body.tipo === "observacao") {
    const link = url(body.link);
    const anuncios = count(body.anuncios);
    if (!link || anuncios === undefined) {
      return NextResponse.json({ ok: false, error: "Informe link e anuncios." }, { status: 400 });
    }
    const { data: existing } = await admin
      .from("offers").select("id").eq("workspace_id", workspaceId).eq("link", link).maybeSingle();
    if (!existing) return NextResponse.json({ ok: false, error: "Oferta não cadastrada." }, { status: 404 });
    await recordObservation(admin, existing.id, anuncios, dateOnly(body.data) ?? today());
    return NextResponse.json({ ok: true, id: existing.id, atualizado: true });
  }

  if (body.tipo === "validada") {
    const link = url(body.link);
    if (!link) return NextResponse.json({ ok: false, error: "Informe o link da Biblioteca de Anúncios." }, { status: 400 });

    // Excluída pelo Sidiney: não volta sozinha.
    const { data: excluded } = await admin
      .from("excluded_offers").select("id")
      .eq("workspace_id", workspaceId).eq("link", link).maybeSingle();
    if (excluded) return NextResponse.json({ ok: true, excluida: true, aviso: "Oferta excluída pelo Sidiney; não reinserida." });

    const anuncios = count(body.anuncios);
    const desde = dateOnly(body.desde);
    const facebookPerfil = url(body.facebookPerfil) || facebookProfileFromLibraryLink(link);

    // Já cadastrada: só atualiza contagem/observação (gráfico oscila).
    const { data: existing } = await admin
      .from("offers").select("id, name, sales_link, price, ads_started_on")
      .eq("workspace_id", workspaceId).eq("link", link).maybeSingle();
    if (existing) {
      const patch: Record<string, unknown> = { last_checked_at: new Date().toISOString() };
      if (str(body.nome, 160)) patch.name = str(body.nome, 160);
      if (str(body.preco, 30)) patch.price = str(body.preco, 30);
      if (url(body.paginaVendas)) patch.sales_link = url(body.paginaVendas);
      if (desde) patch.ads_started_on = desde;
      let { error } = await admin.from("offers")
        .update(facebookPerfil ? { ...patch, facebook_profile_url: facebookPerfil } : patch)
        .eq("id", existing.id);
      if (error && facebookPerfil) {
        ({ error } = await admin.from("offers").update(patch).eq("id", existing.id));
      }
      if (anuncios !== undefined) await recordObservation(admin, existing.id, anuncios, today());
      return NextResponse.json({ ok: true, id: existing.id, existente: true });
    }

    const hasData = Boolean(str(body.nome, 160) || url(body.paginaVendas) || anuncios);
    const base = {
      workspace_id: workspaceId,
      name: str(body.nome, 160) || "Buscando dados da oferta…",
      price: str(body.preco, 30) || null,
      origin: "muse",
      link,
      sales_link: url(body.paginaVendas),
      video_url: "",
      ad_count: anuncios ?? 0,
      ads_started_on: desde ?? null,
      approved: false, // aprovação é para modelar, não para entrar
      check_status: hasData ? "ok" : "buscando",
      last_checked_at: new Date().toISOString(),
      last_check_error: null,
    };
    let { data, error } = await admin
      .from("offers")
      .insert({ ...base, facebook_profile_url: facebookPerfil })
      .select("id")
      .single();
    if (error) {
      // Migração 0025 ainda não rodada: grava sem a coluna nova.
      ({ data, error } = await admin.from("offers").insert(base).select("id").single());
    }
    if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "Não gravou." }, { status: 502 });

    if (anuncios !== undefined) {
      await recordObservation(admin, data.id, anuncios, today());
    }

    // Completa o que faltar puxando da Biblioteca/página de vendas.
    if (!hasData || !base.sales_link || anuncios === undefined) {
      // Import preguiçoso: não pesa o cold start do GET (dedupe/ponte).
      const { pullOfferDataFromLibrary } = await import("@/lib/offers/auto-pull");
      const pulled = await pullOfferDataFromLibrary(link);
      const now = new Date().toISOString();
      if (pulled.error && !hasData) {
        await admin.from("offers").update({ check_status: "erro", last_checked_at: now, last_check_error: pulled.error }).eq("id", data.id);
        return NextResponse.json({ ok: true, id: data.id, aviso: pulled.error });
      }
      if (!pulled.error) {
        const patch: Record<string, unknown> = { check_status: "ok", last_checked_at: now, last_check_error: null };
        if (!str(body.nome, 160) && pulled.name) patch.name = pulled.name;
        if (!base.price && pulled.price) patch.price = pulled.price;
        if (!base.sales_link && pulled.salesLink) patch.sales_link = pulled.salesLink;
        if (!desde && pulled.adsStartedOn) patch.ads_started_on = pulled.adsStartedOn;
        await admin.from("offers").update(patch).eq("id", data.id);
        if (anuncios === undefined && pulled.adCount !== undefined) {
          await recordObservation(admin, data.id, pulled.adCount, today());
        }
      }
    }
    return NextResponse.json({ ok: true, id: data.id, criada: true });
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

  return NextResponse.json({ ok: false, error: 'tipo deve ser "validada", "observacao" ou "pronta".' }, { status: 400 });
}
