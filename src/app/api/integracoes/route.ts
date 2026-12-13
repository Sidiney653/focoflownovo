import { NextResponse, type NextRequest } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { META_ACCOUNTS, graphGet, metaToken } from "@/lib/traqueamento/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// CRUD das integrações ilimitadas (só Meta + plataformas de venda).
// Segredos nunca voltam: só "preenchido" mascarado. Escrita de segredo
// e credenciais via service role, após validar sessão + workspace.

async function ctx() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: m } = await supabase.from("workspace_members").select("workspace_id")
    .eq("user_id", user.id).eq("status", "active").order("created_at").limit(1).maybeSingle();
  if (!m?.workspace_id) return null;
  return { supabase, user, workspaceId: m.workspace_id as string, admin: createAdminClient() };
}
const mask = (v: unknown) => (typeof v === "string" && v ? `••••${v.slice(-4)}` : null);
const cleanSecrets = (input: Record<string, unknown>, prev: Record<string, unknown> = {}) => {
  const out = { ...prev };
  for (const [k, v] of Object.entries(input)) {
    if (typeof v === "string" && v.trim() && !v.startsWith("••••")) out[k] = v.trim();
  }
  return out;
};

export async function GET() {
  const c = await ctx();
  if (!c) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const { supabase, workspaceId, admin } = c;
  const [wh, px, wa, cp, acc, reports] = await Promise.all([
    supabase.from("tracking_webhooks").select("*").eq("workspace_id", workspaceId).order("created_at"),
    supabase.from("tracking_pixels").select("*").eq("workspace_id", workspaceId).order("created_at"),
    supabase.from("tracking_whatsapp_numbers").select("*").eq("workspace_id", workspaceId).order("created_at"),
    supabase.from("tracking_custom_params").select("*").eq("workspace_id", workspaceId).order("created_at"),
    supabase.from("tracking_ad_accounts").select("*").eq("workspace_id", workspaceId).order("created_at"),
    supabase.from("tracking_scheduled_reports").select("*").eq("workspace_id", workspaceId).order("created_at"),
  ]);
  const tablesReady = !wh.error && !px.error;
  // Contas do Meta ao vivo (ilimitadas): tudo que o token enxerga.
  let metaAccounts: { id: string; name: string; status: string }[] = [];
  let metaError: string | null = null;
  if (metaToken()) {
    try {
      const json = await graphGet("me/adaccounts", { fields: "account_id,name,account_status", limit: "200" });
      const data = Array.isArray(json.data) ? json.data as Record<string, unknown>[] : [];
      metaAccounts = data.map((a) => ({
        id: String(a.account_id ?? ""), name: String(a.name ?? a.account_id ?? ""),
        status: Number(a.account_status) === 1 ? "Ativa" : `Status ${a.account_status ?? "?"}`,
      })).filter((a) => a.id);
    } catch (e) { metaError = e instanceof Error ? e.message : "Erro Meta"; }
  }
  if (!metaAccounts.length) {
    metaAccounts = META_ACCOUNTS.map((a) => ({ id: a.id, name: a.name, status: "Ativa" }));
  }
  const savedAcc = new Map((acc.data ?? []).map((a) => [a.account_id, a]));
  const accounts = metaAccounts.map((a) => ({
    ...a, active: savedAcc.has(a.id) ? Boolean(savedAcc.get(a.id)?.active) : true,
    saved: savedAcc.has(a.id),
  }));

  let webhooks: Record<string, unknown>[] = wh.data ?? [];
  let pixels: Record<string, unknown>[] = px.data ?? [];
  let credentials: Record<string, unknown>[] = [];
  if (admin && tablesReady) {
    const [whs, pxs, creds] = await Promise.all([
      admin.from("tracking_webhook_secrets").select("webhook_id,secrets").eq("workspace_id", workspaceId),
      admin.from("tracking_pixel_secrets").select("pixel_config_id,secrets").eq("workspace_id", workspaceId),
      admin.from("tracking_api_credentials").select("id,name,token_prefix,active,last_used_at,created_at")
        .eq("workspace_id", workspaceId).order("created_at"),
    ]);
    const whMap = new Map((whs.data ?? []).map((s) => [s.webhook_id, s.secrets as Record<string, unknown>]));
    webhooks = webhooks.map((w) => ({
      ...w,
      secretsMasked: Object.fromEntries(Object.entries(whMap.get(w.id as string) ?? {})
        .map(([k, v]) => [k, mask(v)])),
    }));
    const pxMap = new Map((pxs.data ?? []).map((s) => [s.pixel_config_id, s.secrets as Record<string, unknown>]));
    pixels = pixels.map((p) => {
      const tokens = ((pxMap.get(p.id as string)?.tokens ?? {}) as Record<string, unknown>);
      const subs = (Array.isArray(p.subpixels) ? p.subpixels : []) as Record<string, unknown>[];
      return { ...p, subpixels: subs.map((s) => ({ ...s, hasToken: Boolean(tokens[String(s.pixel_id)]),
        tokenMasked: mask(tokens[String(s.pixel_id)]) })) };
    });
    credentials = (creds.data ?? []).map((cr) => ({ ...cr, tokenMasked: `${cr.token_prefix}••••` }));
  }
  return NextResponse.json({
    ok: true, tablesReady, tokenConfigured: Boolean(metaToken()), metaError,
    accounts, webhooks, pixels, credentials,
    whatsapp: wa.data ?? [], customParams: cp.data ?? [], scheduledReports: reports.data ?? [],
  });
}

export async function POST(request: NextRequest) {
  const c = await ctx();
  if (!c) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const { supabase, workspaceId, admin, user } = c;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  const action = String(body.action ?? "");
  const id = typeof body.id === "string" ? body.id : null;
  const fail = (e: { message: string }) =>
    NextResponse.json({ ok: false, error: e.message.includes("does not exist") || e.message.includes("schema cache")
      ? "Rode a migration 0024 no Supabase para liberar as integrações ilimitadas." : e.message }, { status: 400 });

  try {
    // ---- Contas de anúncio (checkbox ativa/desativa) ----
    if (action === "accounts_save") {
      const list = (Array.isArray(body.accounts) ? body.accounts : []) as Record<string, unknown>[];
      for (const a of list.slice(0, 200)) {
        const accountId = String(a.id ?? "");
        if (!/^\d{5,30}$/.test(accountId)) continue;
        const { error } = await supabase.from("tracking_ad_accounts").upsert({
          workspace_id: workspaceId, account_id: accountId,
          name: String(a.name ?? ""), status: String(a.status ?? "Ativa"),
          active: Boolean(a.active),
        }, { onConflict: "workspace_id,account_id" });
        if (error) return fail(error);
      }
      return NextResponse.json({ ok: true });
    }
    // ---- Webhooks ----
    if (action === "webhook_save") {
      const values = {
        workspace_id: workspaceId, created_by: user.id,
        name: String(body.name ?? "").trim(), platform: String(body.platform ?? "api"),
        active: body.active !== false, ignore_recurrence: Boolean(body.ignore_recurrence),
      };
      if (!values.name) return NextResponse.json({ ok: false, error: "Dê um nome ao webhook." }, { status: 400 });
      const q = id
        ? supabase.from("tracking_webhooks").update(values).eq("id", id).eq("workspace_id", workspaceId)
        : supabase.from("tracking_webhooks").insert(values);
      const { data, error } = await q.select("id").single();
      if (error) return fail(error);
      const secretsIn = (body.secrets ?? {}) as Record<string, unknown>;
      if (admin && Object.keys(secretsIn).length) {
        const { data: prev } = await admin.from("tracking_webhook_secrets")
          .select("secrets").eq("webhook_id", data.id).maybeSingle();
        await admin.from("tracking_webhook_secrets").upsert({
          webhook_id: data.id, workspace_id: workspaceId,
          secrets: cleanSecrets(secretsIn, (prev?.secrets ?? {}) as Record<string, unknown>),
        }, { onConflict: "webhook_id" });
      }
      return NextResponse.json({ ok: true, id: data.id });
    }
    if (action === "webhook_delete" && id) {
      const { error } = await supabase.from("tracking_webhooks").delete().eq("id", id).eq("workspace_id", workspaceId);
      return error ? fail(error) : NextResponse.json({ ok: true });
    }
    // ---- Credenciais de API ----
    if (action === "credential_create") {
      if (!admin) return NextResponse.json({ ok: false, error: "Service role ausente na Vercel." }, { status: 503 });
      const name = String(body.name ?? "").trim();
      if (!name) return NextResponse.json({ ok: false, error: "Dê um nome à credencial." }, { status: 400 });
      const token = `ff_${randomBytes(24).toString("hex")}`;
      const { data, error } = await admin.from("tracking_api_credentials").insert({
        workspace_id: workspaceId, created_by: user.id, name,
        token_hash: createHash("sha256").update(token).digest("hex"),
        token_prefix: token.slice(0, 7),
      }).select("id").single();
      if (error) return fail(error);
      // Token completo só nesta resposta (copiar agora).
      return NextResponse.json({ ok: true, id: data.id, token });
    }
    if (action === "credential_update" && id && admin) {
      const { error } = await admin.from("tracking_api_credentials")
        .update({ name: String(body.name ?? "").trim(), active: body.active !== false })
        .eq("id", id).eq("workspace_id", workspaceId);
      return error ? fail(error) : NextResponse.json({ ok: true });
    }
    if (action === "credential_delete" && id && admin) {
      const { error } = await admin.from("tracking_api_credentials").delete()
        .eq("id", id).eq("workspace_id", workspaceId);
      return error ? fail(error) : NextResponse.json({ ok: true });
    }
    // ---- Pixels Meta ----
    if (action === "pixel_save" || action === "pixel_duplicate") {
      const subsIn = (Array.isArray(body.subpixels) ? body.subpixels : []) as Record<string, unknown>[];
      const subs = subsIn.map((s) => ({
        pixel_id: String(s.pixel_id ?? "").trim(), apelido: String(s.apelido ?? "").trim(),
      })).filter((s) => /^\d{5,30}$/.test(s.pixel_id));
      const values = {
        workspace_id: workspaceId, created_by: user.id,
        name: String(body.name ?? "").trim() || "Pixel Meta", type: "meta",
        active: body.active !== false, subpixels: subs,
        rules: (body.rules ?? {}) as Record<string, unknown>,
      };
      const q = id && action === "pixel_save"
        ? supabase.from("tracking_pixels").update(values).eq("id", id).eq("workspace_id", workspaceId)
        : supabase.from("tracking_pixels").insert(values);
      const { data, error } = await q.select("id").single();
      if (error) return fail(error);
      if (admin) {
        const { data: prev } = await admin.from("tracking_pixel_secrets")
          .select("secrets").eq("pixel_config_id", id && action === "pixel_save" ? id : data.id).maybeSingle();
        const prevTokens = (((prev?.secrets as Record<string, unknown>)?.tokens ?? {}) as Record<string, unknown>);
        const tokens: Record<string, string> = {};
        for (const s of subsIn) {
          const pid = String(s.pixel_id ?? "").trim();
          const tok = typeof s.token === "string" ? s.token.trim() : "";
          if (tok && !tok.startsWith("••••")) tokens[pid] = tok;
          else if (typeof prevTokens[pid] === "string") tokens[pid] = prevTokens[pid] as string;
        }
        await admin.from("tracking_pixel_secrets").upsert({
          pixel_config_id: data.id, workspace_id: workspaceId, secrets: { tokens },
        }, { onConflict: "pixel_config_id" });
      }
      return NextResponse.json({ ok: true, id: data.id });
    }
    if (action === "pixel_delete" && id) {
      const { error } = await supabase.from("tracking_pixels").delete().eq("id", id).eq("workspace_id", workspaceId);
      return error ? fail(error) : NextResponse.json({ ok: true });
    }
    // ---- WhatsApp / parâmetros / relatórios agendados ----
    const simple: Record<string, { table: string; fields: string[] }> = {
      whatsapp_save: { table: "tracking_whatsapp_numbers", fields: ["name", "number", "pixel_config_id", "active"] },
      custom_param_save: { table: "tracking_custom_params", fields: ["name"] },
      report_save: { table: "tracking_scheduled_reports", fields: ["name", "channel", "destination", "frequency", "send_time", "metrics", "active"] },
    };
    if (simple[action]) {
      const { table, fields } = simple[action];
      const values: Record<string, unknown> = { workspace_id: workspaceId };
      for (const f of fields) if (body[f] !== undefined) values[f] = body[f] === "" ? null : body[f];
      const q = id ? supabase.from(table).update(values).eq("id", id).eq("workspace_id", workspaceId)
        : supabase.from(table).insert(values);
      const { data, error } = await q.select("id").single();
      return error ? fail(error) : NextResponse.json({ ok: true, id: data.id });
    }
    const deletes: Record<string, string> = {
      whatsapp_delete: "tracking_whatsapp_numbers",
      custom_param_delete: "tracking_custom_params",
      report_delete: "tracking_scheduled_reports",
    };
    if (deletes[action] && id) {
      const { error } = await supabase.from(deletes[action]).delete().eq("id", id).eq("workspace_id", workspaceId);
      return error ? fail(error) : NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false, error: `Ação desconhecida: ${action}` }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Erro" }, { status: 500 });
  }
}
