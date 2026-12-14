// Traqueamento Hotmart: parsing defensivo do webhook v2 da Hotmart.
// Payload típico: { id, creation_date, event, version, hottok,
//   data: { product: {id,name}, buyer: {name,email,...},
//     purchase: { transaction, status, price:{value,currency_value},
//       tracking:{source,source_sck}, approved_date, ... },
//     commissions: [{source:"PRODUCER", value, currency_value}] } }
// Nada aqui inventa dado: campo ausente vira null.

export interface HotmartEventRow {
  event_type: string;
  transaction: string;
  product_id: string | null;
  product_name: string | null;
  status: string | null;
  value: number | null; // líquido: comissão do produtor (padrão Utmify)
  currency: string | null;
  gross_value: number | null; // bruto: preço pago pelo comprador
  gross_currency: string | null;
  revenue_brl: number | null; // líquido real em BRL quando a Hotmart informa
  gross_brl: number | null;
  buyer_name: string | null;
  buyer_email_masked: string | null;
  payment_type: string | null;
  country: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  sck: string | null;
  is_test: boolean;
  event_at: string | null;
  raw: Record<string, unknown>;
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: unknown, max = 300): string | null => {
  if (typeof v === "number" && Number.isFinite(v)) return String(v).slice(0, max);
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s ? s : null;
};
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : (v as number);
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

export function maskEmail(email: string | null): string | null {
  if (!email || !email.includes("@")) return null;
  const [user, domain] = email.split("@");
  return `${user.slice(0, 1)}***@${domain}`.slice(0, 160);
}

/** Remove dados pessoais do payload antes de gravar o bruto. */
function scrubRaw(body: Record<string, unknown>): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
  delete clone.hottok;
  const data = obj(clone.data);
  const buyer = obj(data.buyer);
  if (Object.keys(buyer).length) {
    data.buyer = { name: buyer.name ?? null, address: { country: obj(buyer.address).country ?? null } };
    clone.data = data;
  }
  return clone;
}

/** sck pode vir "utm_source=..&utm_campaign=.." (script do FocoFlow) ou texto livre. */
function parseUtms(sck: string | null, source: string | null) {
  const out = { utm_source: null as string | null, utm_medium: null as string | null, utm_campaign: null as string | null, utm_content: null as string | null, utm_term: null as string | null };
  for (const candidate of [sck, source]) {
    if (!candidate || !candidate.includes("=")) continue;
    try {
      const params = new URLSearchParams(candidate.replace(/^\?/, ""));
      for (const key of Object.keys(out) as (keyof typeof out)[]) {
        if (!out[key]) out[key] = str(params.get(key), 200);
      }
    } catch { /* segue */ }
  }
  if (!out.utm_source && source && !source.includes("=")) out.utm_source = str(source, 200);
  return out;
}

export function parseHotmartWebhook(body: unknown): HotmartEventRow | null {
  const root = obj(body);
  const data = obj(root.data);
  const purchase = obj(data.purchase);
  const product = obj(data.product);
  const buyer = obj(data.buyer);
  const price = obj(purchase.price);
  const tracking = obj(purchase.tracking);
  const payment = obj(purchase.payment);
  const buyerAddress = obj(buyer.address);

  const eventType = str(root.event, 80) ?? str(purchase.status, 80);
  const transaction = str(purchase.transaction, 80);
  if (!eventType || !transaction) return null;

  // Valor recebido: comissão do produtor quando existe; senão preço cheio.
  const commissions = Array.isArray(data.commissions) ? data.commissions : [];
  const producer = commissions.map(obj).find((c) => str(c.source)?.toUpperCase() === "PRODUCER");
  const value = num(producer?.value) ?? num(price.value);
  const currency = (str(producer?.currency_value, 3) ?? str(price.currency_value, 3) ?? str(price.currency, 3))?.toUpperCase() ?? null;
  const grossValue = num(price.value);
  const grossCurrency = (str(price.currency_value, 3) ?? str(price.currency, 3))?.toUpperCase() ?? null;
  // BRL real: só quando a própria Hotmart informa valor em reais
  // (comissão do produtor em BRL ou campo convertido explícito).
  const producerBrl = commissions.map(obj).find((c) =>
    str(c.source)?.toUpperCase() === "PRODUCER" && str(c.currency_value, 3)?.toUpperCase() === "BRL");
  const revenueBrl = currency === "BRL" ? value : num(producerBrl?.value)
    ?? num(purchase.converted_value) ?? num(price.converted_value) ?? null;
  const grossBrl = grossCurrency === "BRL" ? grossValue : null;

  const sck = str(tracking.source_sck, 500) ?? str(purchase.sck, 500);
  const source = str(tracking.source, 500) ?? str(purchase.source, 500);
  const created = root.creation_date;
  const eventAt =
    typeof created === "number" && created > 0 ? new Date(created).toISOString()
    : str(purchase.approved_date) && !Number.isNaN(Date.parse(String(purchase.approved_date))) ? new Date(String(purchase.approved_date)).toISOString()
    : null;

  return {
    event_type: eventType.toUpperCase(),
    transaction,
    product_id: str(product.id, 40),
    product_name: str(product.name, 200),
    status: str(purchase.status, 40)?.toUpperCase() ?? null,
    value,
    currency: currency && currency.length === 3 ? currency : null,
    gross_value: grossValue,
    gross_currency: grossCurrency && grossCurrency.length === 3 ? grossCurrency : null,
    revenue_brl: revenueBrl,
    gross_brl: grossBrl,
    buyer_name: str(buyer.name, 160),
    buyer_email_masked: maskEmail(str(buyer.email)),
    payment_type: str(payment.type, 40)?.toUpperCase() ?? str(purchase.payment_type, 40)?.toUpperCase() ?? null,
    country: str(buyerAddress.country, 60) ?? str(buyerAddress.country_iso, 60) ?? str(buyerAddress.country_code, 60) ?? str(buyer.country, 60) ?? str(buyer.country_iso, 60) ?? str(purchase.country, 60) ?? null,
    ...parseUtms(sck, source),
    sck,
    is_test: /TEST/i.test(eventType) || /^TEST/i.test(transaction),
    event_at: eventAt,
    raw: scrubRaw(root),
  };
}

export const APPROVED_EVENTS = ["PURCHASE_APPROVED", "PURCHASE_COMPLETE"];
export const REVERSAL_EVENTS = ["PURCHASE_REFUNDED", "PURCHASE_CHARGEBACK", "PURCHASE_CANCELED", "PURCHASE_CANCELLED"];
export const IC_EVENTS = ["PURCHASE_WAITING_PAYMENT", "PURCHASE_BILLET_PRINTED", "PURCHASE_DELAYED"];

/** Script para colar nas páginas de venda: leva as UTMs ao checkout Hotmart via sck. */
export const UTM_SCRIPT = `<script>
(function () {
  var params = new URLSearchParams(window.location.search);
  var keys = ["utm_source","utm_medium","utm_campaign","utm_content","utm_term"];
  var parts = keys.filter(function (k) { return params.get(k); })
    .map(function (k) { return k + "=" + encodeURIComponent(params.get(k)); });
  if (!parts.length) return;
  var sck = parts.join("&");
  document.querySelectorAll('a[href*="pay.hotmart.com"], a[href*="hotmart.com/product"]').forEach(function (a) {
    var url = new URL(a.href);
    url.searchParams.set("sck", sck);
    a.href = url.toString();
  });
})();
</script>`;
