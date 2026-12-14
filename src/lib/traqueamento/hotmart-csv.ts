import { maskEmail, type HotmartEventRow } from "./hotmart";

/**
 * Parser do CSV real de "Relatórios de vendas" da Hotmart.
 *
 * Cabeçalho real (exportação pt-BR, separador ";", BOM UTF-8):
 * Nome do Produto;...;Transação;...;Data de Venda;Data de Confirmação;
 * Status;Nome;...;País;...;Código do Produto;...;Tipo de Pagamento;...
 * Preço Total;...;Preço Total Convertido;...;Moeda de recebimento;
 * Valor que você recebeu convertido;Taxa de Câmbio do valor recebido;...
 * Moeda de recebimento;Faturamento líquido;...
 *
 * Atenção às colunas repetidas: "Moeda de recebimento" aparece mais de
 * uma vez e muda de sentido conforme a posição — antes de "Valor que
 * você recebeu convertido" é BRL; antes de "Faturamento líquido" é a
 * moeda de recebimento (USD). Por isso o mapeamento é posicional, não
 * só por nome. Nada inventado: campo ausente vira null.
 */

export interface HotmartCsvParseResult {
  rows: HotmartEventRow[];
  ignored: number;
  headers: string[];
  missingRequired: string[];
}

/** Repara mojibake comum (UTF-8 lido como Latin-1) em cabeçalhos/status. */
function repairMojibake(s: string): string {
  if (!/[ÃÂ]/.test(s)) return s;
  try {
    const bytes = Uint8Array.from([...s].map((c) => c.charCodeAt(0) & 0xff));
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return decoded.includes("\uFFFD") ? s : decoded;
  } catch {
    return s;
  }
}

/** Normaliza p/ comparação: sem BOM, sem acento, minúsculo, só [a-z0-9]. */
export function normalizeHotmartHeader(s: string): string {
  return repairMojibake(s.replace(/^\uFEFF+/, "").replace(/^\u00EF\u00BB\u00BF/, ""))
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

const norm = normalizeHotmartHeader;

/** Divide o CSV respeitando aspas (incl. quebra de linha dentro de campo). */
function parseCsvRows(csv: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let quoted = false;
  const text = csv.replace(/^\uFEFF+/, "").replace(/^\u00EF\u00BB\u00BF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cur.trim()); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur.trim()); cur = "";
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  return rows;
}

const parseNum = (v: string | undefined): number | null => {
  if (!v) return null;
  let s = v.replace(/[^\d.,-]/g, "");
  if (!s || s === "-") return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    // O último separador é o decimal; o outro é milhar.
    s = lastComma > lastDot
      ? s.replace(/\./g, "").replace(",", ".")
      : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    s = s.replace(/\./g, "").replace(",", ".");
  }
  // Só ponto: exportação real da Hotmart usa ponto decimal (ex.: 10.99).
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

function parseDate(v: string | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (br) {
    const pad = (x: string) => x.padStart(2, "0");
    return new Date(
      `${br[3]}-${pad(br[2])}-${pad(br[1])}T${pad(br[4] ?? "12")}:${br[5] ?? "00"}:${br[6] ?? "00"}-03:00`,
    ).toISOString();
  }
  const d = Date.parse(s);
  return Number.isNaN(d) ? null : new Date(d).toISOString();
}

function eventType(status: string): string | null {
  const s = norm(status);
  // "Completo" é o status real da Hotmart p/ venda concluída; o Resumo
  // soma PURCHASE_APPROVED, então completo/concluído entram como aprovada.
  if (/aprovad|approved|complet|concluid|pago|paid/.test(s)) return "PURCHASE_APPROVED";
  if (/aguardando|pendente|waiting|boleto|billet|processando|delayed|atrasad/.test(s)) return "PURCHASE_WAITING_PAYMENT";
  if (/cancelad|canceled|cancelled|recusad|refused|expirad|expired/.test(s)) return "PURCHASE_CANCELED";
  if (/reembols|refund/.test(s)) return "PURCHASE_REFUNDED";
  if (/chargeback/.test(s)) return "PURCHASE_CHARGEBACK";
  return null;
}

function parseUtmsFromText(text: string | null) {
  const out = {
    utm_source: null as string | null, utm_medium: null as string | null,
    utm_campaign: null as string | null, utm_content: null as string | null,
    utm_term: null as string | null,
  };
  if (!text || !text.includes("utm_")) return out;
  try {
    const params = new URLSearchParams(text.replace(/^[^?]*\?/, ""));
    for (const key of Object.keys(out) as (keyof typeof out)[]) {
      out[key] = params.get(key)?.slice(0, 200) || null;
    }
  } catch { /* segue sem UTM */ }
  return out;
}

export function parseHotmartCsv(csv: string): HotmartCsvParseResult {
  const firstLine = csv.replace(/^\uFEFF+/, "").split(/\r?\n/, 1)[0] ?? "";
  const delim = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const table = parseCsvRows(csv, delim);
  if (table.length === 0) return { rows: [], ignored: 0, headers: [], missingRequired: ["transação", "data", "status"] };

  const rawHeaders = table[0].map((h) => repairMojibake(h.replace(/^\uFEFF+/, "")));
  const headers = rawHeaders.map(norm);
  const findAll = (name: string) => {
    const target = norm(name);
    const idx: number[] = [];
    headers.forEach((h, i) => { if (h === target) idx.push(i); });
    return idx;
  };
  const col = (...names: string[]) => {
    for (const name of names) {
      const found = findAll(name);
      if (found.length) return found[0];
    }
    return -1;
  };
  /** Coluna `name` imediatamente antes de `anchorIdx` (moeda do valor seguinte). */
  const colBefore = (name: string, anchorIdx: number) => {
    if (anchorIdx < 0) return -1;
    const before = findAll(name).filter((i) => i < anchorIdx);
    return before.length ? before[before.length - 1] : -1;
  };

  const cTx = col("transação", "transaction", "código da transação", "id da transação", "pedido", "order");
  const cDate = col("data de venda", "data da venda", "data do pedido", "data de aprovação", "approved date", "data", "date");
  const cConfirmDate = col("data de confirmação");
  const cProduct = col("nome do produto", "produto", "product");
  const cProductId = col("código do produto", "product id", "id do produto");
  const cStatus = col("status", "situação", "status da venda");
  const cBuyer = col("nome", "comprador", "buyer", "nome do comprador", "cliente");
  const cEmail = col("email", "e-mail");
  const cCountry = col("país", "country", "país do comprador");
  const cPayment = col("tipo de pagamento", "meio de pagamento", "forma de pagamento", "pagamento", "payment type", "método de pagamento");

  // Valores reais da exportação Hotmart.
  const cNet = col("faturamento líquido", "valor recebido (us$)", "comissão (us$)", "líquido (us$)", "valor (us$)");
  const cNetCurrency = colBefore("moeda de recebimento", cNet);
  const cReceivedConverted = col("valor que você recebeu convertido", "valor recebido convertido");
  const cReceivedCurrency = colBefore("moeda de recebimento", cReceivedConverted);
  const cExchangeReceived = col("taxa de câmbio do valor recebido");
  const cGrossConverted = col("preço total convertido", "valor total convertido");
  const cGrossTotal = col("preço total", "preço (r$)", "valor da venda (r$)", "valor total (r$)", "preço");
  const cPurchaseCurrency = col("moeda de compra");
  const cReceivingCurrency = col("moeda de recebimento");
  // Formatos antigos/genéricos continuam aceitos.
  const cBrlLegacy = col("valor recebido (r$)", "valor recebido", "comissão (r$)", "comissão", "líquido (r$)", "valor líquido", "recebido");
  const cGrossBrlLegacy = col("preço (r$)", "valor da venda (r$)", "valor total (r$)");
  const cGrossUsdLegacy = col("preço (us$)", "valor da venda (us$)", "valor total (us$)");
  const cCheckoutOrigin = col("origem de checkout", "origem da venda", "origem", "chave", "sck");

  const missingRequired: string[] = [];
  if (cTx < 0) missingRequired.push("transação");
  if (cDate < 0 && cConfirmDate < 0) missingRequired.push("data");
  if (cStatus < 0) missingRequired.push("status");
  if (missingRequired.length) return { rows: [], ignored: 0, headers: rawHeaders, missingRequired };

  const cell = (cells: string[], idx: number) => (idx >= 0 ? cells[idx]?.trim() || null : null);
  const currencyAt = (cells: string[], idx: number) => {
    const value = cell(cells, idx)?.toUpperCase() ?? null;
    return value && /^[A-Z]{3}$/.test(value) ? value : null;
  };

  const rows: HotmartEventRow[] = [];
  let ignored = 0;
  for (const cells of table.slice(1, 5001)) {
    const tx = cell(cells, cTx);
    const at = parseDate(cell(cells, cDate) ?? undefined) ?? parseDate(cell(cells, cConfirmDate) ?? undefined);
    const type = eventType(cell(cells, cStatus) ?? "");
    if (!tx || !at || !type) { ignored++; continue; }

    const net = cNet >= 0 ? parseNum(cells[cNet]) : null;
    const netCurrency = currencyAt(cells, cNetCurrency) ?? currencyAt(cells, cReceivingCurrency);
    const receivedConverted = cReceivedConverted >= 0 ? parseNum(cells[cReceivedConverted]) : null;
    const receivedCurrency = currencyAt(cells, cReceivedCurrency);
    const revenueBrl = receivedCurrency === "BRL" ? receivedConverted
      : netCurrency === "BRL" ? net
      : cBrlLegacy >= 0 ? parseNum(cells[cBrlLegacy]) : null;

    const grossConverted = cGrossConverted >= 0 ? parseNum(cells[cGrossConverted]) : null;
    const grossLegacyUsd = cGrossUsdLegacy >= 0 ? parseNum(cells[cGrossUsdLegacy]) : null;
    const grossTotal = cGrossTotal >= 0 ? parseNum(cells[cGrossTotal]) : null;
    const purchaseCurrency = currencyAt(cells, cPurchaseCurrency);
    const grossValue = grossConverted ?? grossLegacyUsd ?? grossTotal;
    const grossCurrency = grossConverted != null
      ? netCurrency ?? currencyAt(cells, cReceivingCurrency)
      : grossLegacyUsd != null ? "USD" : purchaseCurrency;
    const exchangeReceived = cExchangeReceived >= 0 ? parseNum(cells[cExchangeReceived]) : null;
    const grossBrl = grossCurrency === "BRL" ? grossValue
      : cGrossBrlLegacy >= 0 ? parseNum(cells[cGrossBrlLegacy])
      : grossConverted != null && exchangeReceived != null && receivedCurrency === "BRL"
        ? Math.round(grossConverted * exchangeReceived * 100) / 100
        : null;

    const value = net ?? revenueBrl;
    const currency = net != null ? netCurrency : revenueBrl != null ? "BRL" : null;
    const checkoutOrigin = cell(cells, cCheckoutOrigin);

    rows.push({
      event_type: type,
      transaction: tx.slice(0, 80),
      product_id: cell(cells, cProductId)?.slice(0, 40) ?? null,
      product_name: cell(cells, cProduct)?.slice(0, 200) ?? null,
      status: (cell(cells, cStatus) ?? "").toUpperCase().slice(0, 40),
      value,
      currency,
      gross_value: grossValue,
      gross_currency: grossCurrency,
      revenue_brl: revenueBrl,
      gross_brl: grossBrl,
      buyer_name: cell(cells, cBuyer)?.slice(0, 160) ?? null,
      buyer_email_masked: maskEmail(cell(cells, cEmail)),
      payment_type: cell(cells, cPayment)?.toUpperCase().slice(0, 40) ?? null,
      country: cell(cells, cCountry)?.slice(0, 60) ?? null,
      ...parseUtmsFromText(checkoutOrigin),
      sck: checkoutOrigin?.slice(0, 500) ?? null,
      is_test: false,
      event_at: at,
      raw: { source: "csv_hotmart_import" },
    });
  }
  return { rows, ignored, headers: rawHeaders, missingRequired };
}
