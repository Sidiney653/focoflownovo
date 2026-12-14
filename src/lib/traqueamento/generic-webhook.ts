// Parser genérico best-effort de webhooks de plataformas de venda
// (Kiwify, Kirvano, Cakto, Eduzz, Stripe, API etc.). Normaliza para o
// mesmo formato do Hotmart. Campo ausente vira null — nada inventado.
import { maskEmail, type HotmartEventRow } from "./hotmart";

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
function deep(root: Record<string, unknown>, paths: string[]): unknown {
  for (const p of paths) {
    let cur: unknown = root;
    for (const part of p.split(".")) cur = obj(cur)[part];
    if (cur !== undefined && cur !== null && cur !== "") return cur;
  }
  return null;
}
const str = (v: unknown, max = 300): string | null => {
  if (typeof v === "number" && Number.isFinite(v)) return String(v).slice(0, max);
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max); return s ? s : null;
};
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(/[^\d.,-]/g, "").replace(",", ".")) : (v as number);
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
};

function normalizeEvent(raw: string | null): string {
  const s = (raw ?? "").toLowerCase();
  if (/refund|reembols/.test(s)) return "PURCHASE_REFUNDED";
  if (/chargeback/.test(s)) return "PURCHASE_CHARGEBACK";
  if (/cancel/.test(s)) return "PURCHASE_CANCELED";
  if (/waiting|pending|pendente|aguardando|billet|boleto|pix.*(gerado|created)|delayed|atrasad/.test(s))
    return "PURCHASE_WAITING_PAYMENT";
  if (/complete|complet/.test(s)) return "PURCHASE_COMPLETE";
  if (/approved|aprovad|paid|pago|success|succeeded|completed|order\.paid|sale/.test(s))
    return "PURCHASE_APPROVED";
  if (/test/.test(s)) return "TEST";
  return (raw ?? "EVENT").toUpperCase().slice(0, 80);
}

function scrub(body: Record<string, unknown>): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
  const walk = (o: Record<string, unknown>) => {
    for (const k of Object.keys(o)) {
      if (/token|secret|password|api[_-]?key/i.test(k)) delete o[k];
      else if (o[k] && typeof o[k] === "object" && !Array.isArray(o[k])) walk(obj(o[k]));
    }
  };
  walk(clone);
  return clone;
}

export function parseGenericWebhook(platform: string, body: unknown): HotmartEventRow | null {
  const root = obj(body);
  const data = { ...root, ...obj(root.data), ...obj(root.order), ...obj(root.sale) };
  const rawEvent = str(deep(root, ["event", "type", "status", "data.status", "order.status", "webhook_event_type", "event_type"]));
  const transaction = str(deep(data, ["transaction", "order_id", "order.id", "id", "sale_id", "purchase.transaction", "charge.id", "payment.id"]), 80)
    ?? str(deep(root, ["id"]), 80);
  if (!transaction) return null;
  const eventType = normalizeEvent(rawEvent);
  let value = num(deep(data, ["value", "amount", "price", "total", "order.amount", "product.price", "commission", "net_amount", "amount_total"]));
  // Stripe manda centavos em amount_total.
  if (platform === "stripe" && value !== null) value = Math.round(value) / 100;
  const currency = (str(deep(data, ["currency", "currency_value", "order.currency"]), 3) ?? "BRL")?.toUpperCase() ?? "BRL";
  const tracking = obj(deep(data, ["tracking", "utm", "utms", "metadata"]));
  const utm = (k: string) => str(tracking[k] ?? deep(data, [k, `tracking.${k}`]), 200);
  const sck = str(deep(data, ["sck", "tracking.source_sck", "src"]), 500);
  const utms = { utm_source: utm("utm_source"), utm_medium: utm("utm_medium"),
    utm_campaign: utm("utm_campaign"), utm_content: utm("utm_content"), utm_term: utm("utm_term") };
  if (sck?.includes("=")) {
    const p = new URLSearchParams(sck.replace(/^\?/, ""));
    for (const k of Object.keys(utms) as (keyof typeof utms)[]) if (!utms[k]) utms[k] = str(p.get(k), 200);
  }
  const email = str(deep(data, ["buyer.email", "customer.email", "email", "client.email"]));
  const dateRaw = deep(data, ["created_at", "date", "approved_date", "paid_at", "created"]);
  const eventAt = typeof dateRaw === "number" ? new Date(dateRaw > 1e12 ? dateRaw : dateRaw * 1000).toISOString()
    : typeof dateRaw === "string" && !Number.isNaN(Date.parse(dateRaw)) ? new Date(dateRaw).toISOString() : null;
  return {
    event_type: eventType, transaction,
    product_id: str(deep(data, ["product.id", "product_id", "item.id"]), 40),
    product_name: str(deep(data, ["product.name", "product_name", "product.title", "item.name", "name"]), 200),
    status: str(deep(data, ["status", "order.status"]), 40)?.toUpperCase() ?? null,
    value, currency: currency.length === 3 ? currency : "BRL", gross_value: value, revenue_brl: currency === "BRL" ? value : null, gross_brl: currency === "BRL" ? value : null, gross_currency: currency.length === 3 ? currency : "BRL",
    buyer_name: str(deep(data, ["buyer.name", "customer.name", "client.name", "name_customer"]), 160),
    buyer_email_masked: maskEmail(email),
    payment_type: str(deep(data, ["payment.type", "payment_method", "payment_type", "method"]), 40)?.toUpperCase() ?? null,
    country: str(deep(data, ["buyer.address.country", "country", "customer.country"]), 60),
    ...utms, sck,
    is_test: eventType === "TEST" || /^TEST/i.test(transaction),
    event_at: eventAt, raw: scrub(root),
  };
}
