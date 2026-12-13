import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { graphDelete, graphPost, metaToken } from "@/lib/traqueamento/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/meta/action {action, ids[], value?, name?}
 * Ações em massa/edição direto no Facebook: duplicate|activate|pause|
 * budget|bid|limits|rename|delete. Erros do Meta voltam honestos por id. */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  if (!metaToken()) return NextResponse.json({ ok: false, error: "Meta não conectado (META_ACCESS_TOKEN). Nada foi alterado." }, { status: 503 });

  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; }
  catch { return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 }); }

  const action = String(body.action ?? "");
  const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((i) => /^\d{5,30}$/.test(i)).slice(0, 50);
  const value = typeof body.value === "number" ? body.value : Number(body.value);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!ids.length) return NextResponse.json({ ok: false, error: "Nenhum item selecionado." }, { status: 400 });

  const cents = (v: number) => String(Math.max(1, Math.round(v * 100)));
  const results: { id: string; ok: boolean; error?: string; newId?: string }[] = [];
  for (const id of ids) {
    try {
      if (action === "activate") await graphPost(id, { status: "ACTIVE" });
      else if (action === "pause") await graphPost(id, { status: "PAUSED" });
      else if (action === "rename") { if (!name) throw new Error("Nome vazio."); await graphPost(id, { name }); }
      else if (action === "budget") { if (!(value > 0)) throw new Error("Orçamento inválido."); await graphPost(id, { daily_budget: cents(value) }); }
      else if (action === "bid") { if (!(value > 0)) throw new Error("Bid cap inválido."); await graphPost(id, { bid_amount: cents(value) }); }
      else if (action === "limits") {
        if (!(value > 0)) throw new Error("Limite inválido.");
        try { await graphPost(id, { spend_cap: cents(value) }); }
        catch { await graphPost(id, { daily_spend_cap: cents(value) }); }
      }
      else if (action === "duplicate") {
        const r = await graphPost(`${id}/copies`, { deep_copy: "true", status_option: "PAUSED" });
        results.push({ id, ok: true, newId: r.id ? String(r.id) : undefined });
        continue;
      }
      else if (action === "delete") await graphDelete(id);
      else throw new Error(`Ação desconhecida: ${action}`);
      results.push({ id, ok: true });
    } catch (e) {
      results.push({ id, ok: false, error: e instanceof Error ? e.message : "Erro no Meta" });
    }
  }
  const okCount = results.filter((r) => r.ok).length;
  return NextResponse.json({ ok: okCount > 0, okCount, results });
}
