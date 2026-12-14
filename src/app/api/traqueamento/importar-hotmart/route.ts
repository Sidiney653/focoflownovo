import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/traqueamento/importar-hotmart { csv }
 * Importa o relatório de vendas exportado da Hotmart (CSV) para fechar
 * o histórico: pedidos pendentes/cancelados viram IC, aprovadas entram
 * com líquido BRL REAL por venda (cotação do dia, igual Utmify).
 * Dedupe por transação+evento: reimportar não duplica. Nada inventado:
 * linha sem transação/data/status reconhecido é ignorada e contada.
 */

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = []; let cur = ""; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { out.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  out.push(cur.trim()); return out;
}
const parseNum = (v: string | undefined): number | null => {
  if (!v) return null;
  const s = v.replace(/[R$\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};
function parseDate(v: string | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (br) return new Date(`${br[3]}-${br[2]}-${br[1]}T${br[4] ?? "12"}:${br[5] ?? "00"}:${br[6] ?? "00"}-03:00`).toISOString();
  const d = Date.parse(s);
  return Number.isNaN(d) ? null : new Date(d).toISOString();
}
function eventType(status: string): string | null {
  const s = norm(status);
  if (/aprovad|approved|complete|concluid|pago|paid/.test(s)) return "PURCHASE_APPROVED";
  if (/aguardando|pendente|waiting|boleto|billet|processando|delayed|atrasad/.test(s)) return "PURCHASE_WAITING_PAYMENT";
  if (/cancelad|canceled|cancelled|recusad|refused|expirad|expired/.test(s)) return "PURCHASE_CANCELED";
  if (/reembols|refund/.test(s)) return "PURCHASE_REFUNDED";
  if (/chargeback/.test(s)) return "PURCHASE_CHARGEBACK";
  return null;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const { data: membership } = await supabase.from("workspace_members")
    .select("workspace_id").eq("user_id", user.id).eq("status", "active")
    .order("created_at").limit(1).maybeSingle();
  const workspaceId = membership?.workspace_id as string | undefined;
  if (!workspaceId) return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY na Vercel." }, { status: 503 });

  const body = await request.json().catch(() => null) as { csv?: string } | null;
  const csv = body?.csv ?? "";
  if (!csv.trim()) return NextResponse.json({ ok: false, error: "CSV vazio." }, { status: 400 });
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return NextResponse.json({ ok: false, error: "CSV sem linhas de venda." }, { status: 400 });
  const delim = (lines[0].match(/;/g)?.length ?? 0) >= (lines[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const headers = splitCsvLine(lines[0], delim).map(norm);
  const col = (...names: string[]) => {
    for (const n of names) { const i = headers.indexOf(norm(n)); if (i >= 0) return i; }
    return -1;
  };
  const cTx = col("transacao", "transaction", "codigo da transacao", "id da transacao", "pedido", "order");
  const cDate = col("data da venda", "data", "date", "data de aprovacao", "approved date", "data do pedido");
  const cProduct = col("produto", "product", "nome do produto");
  const cStatus = col("status", "situacao", "status da venda");
  const cBrl = col("valor recebido (r$)", "valor recebido", "comissao (r$)", "comissao", "liquido (r$)", "valor liquido", "recebido");
  const cUsd = col("valor recebido (us$)", "comissao (us$)", "liquido (us$)", "valor (us$)");
  const cGrossBrl = col("preco (r$)", "valor da venda (r$)", "valor total (r$)", "preco");
  const cGrossUsd = col("preco (us$)", "valor da venda (us$)", "valor total (us$)");
  const cBuyer = col("comprador", "buyer", "nome do comprador", "cliente");
  const cCountry = col("pais", "country", "pais do comprador");
  const cPayment = col("forma de pagamento", "pagamento", "payment type", "metodo de pagamento");
  if (cTx < 0 || cDate < 0 || cStatus < 0) {
    return NextResponse.json({ ok: false, error: `Não achei colunas de transação/data/status no CSV. Colunas vistas: ${splitCsvLine(lines[0], delim).join(" | ")}` }, { status: 400 });
  }

  let imported = 0, duplicates = 0, ignored = 0;
  const byType: Record<string, number> = {};
  for (const line of lines.slice(1, 5001)) {
    const cells = splitCsvLine(line, delim);
    const tx = cells[cTx]?.trim();
    const at = parseDate(cells[cDate]);
    const type = eventType(cells[cStatus] ?? "");
    if (!tx || !at || !type) { ignored++; continue; }
    const revenueBrl = cBrl >= 0 ? parseNum(cells[cBrl]) : null;
    const usd = cUsd >= 0 ? parseNum(cells[cUsd]) : null;
    const row = {
      workspace_id: workspaceId, event_type: type, transaction: tx.slice(0, 80),
      product_id: null, product_name: cProduct >= 0 ? cells[cProduct]?.slice(0, 200) || null : null,
      status: (cells[cStatus] ?? "").toUpperCase().slice(0, 40),
      value: usd ?? revenueBrl, currency: usd != null ? "USD" : revenueBrl != null ? "BRL" : null,
      gross_value: cGrossUsd >= 0 ? parseNum(cells[cGrossUsd]) : cGrossBrl >= 0 ? parseNum(cells[cGrossBrl]) : null,
      gross_currency: cGrossUsd >= 0 && parseNum(cells[cGrossUsd]) != null ? "USD" : "BRL",
      revenue_brl: revenueBrl,
      gross_brl: cGrossBrl >= 0 ? parseNum(cells[cGrossBrl]) : null,
      buyer_name: cBuyer >= 0 ? cells[cBuyer]?.slice(0, 160) || null : null,
      buyer_email_masked: null,
      payment_type: cPayment >= 0 ? cells[cPayment]?.toUpperCase().slice(0, 40) || null : null,
      country: cCountry >= 0 ? cells[cCountry]?.slice(0, 60) || null : null,
      utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null,
      sck: null, is_test: false, event_at: at, created_at: at,
      raw: { source: "csv_hotmart_import" },
    };
    let { error } = await admin.from("hotmart_events").insert(row);
    if (error && /revenue_brl|gross_brl|gross_value|gross_currency/.test(error.message)) {
      const { revenue_brl: _r, gross_brl: _g, gross_value: _gv, gross_currency: _gc, ...rest } = row;
      ({ error } = await admin.from("hotmart_events").insert(rest));
      if (!error) return NextResponse.json({ ok: false, error: "Rode a migration 0035 no Supabase antes de importar (coluna revenue_brl)." }, { status: 409 });
    }
    if (error?.code === "23505") {
      // Já existe (webhook ou import anterior): completa o BRL real se faltava.
      duplicates++;
      if (revenueBrl != null) {
        await admin.from("hotmart_events").update({ revenue_brl: revenueBrl, gross_brl: row.gross_brl })
          .eq("workspace_id", workspaceId).eq("transaction", row.transaction).eq("event_type", type)
          .is("revenue_brl", null);
      }
      continue;
    }
    if (error) { ignored++; continue; }
    imported++; byType[type] = (byType[type] ?? 0) + 1;
  }
  return NextResponse.json({ ok: true, imported, duplicates, ignored, byType });
}
