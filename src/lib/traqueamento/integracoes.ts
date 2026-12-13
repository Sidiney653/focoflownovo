// Integrações ilimitadas estilo Utmify — SOMENTE Meta/Facebook (tráfego)
// + plataformas de venda. Sem Google, Kwai, TikTok ou Taboola.

export const BASE_URL = "https://focoflownovo.vercel.app";

export interface SalesPlatform {
  key: string; name: string;
  fields: { key: string; label: string; secret?: boolean }[];
}
const nome = { key: "name", label: "Nome" };
export const SALES_PLATFORMS: SalesPlatform[] = [
  { key: "hotmart", name: "Hotmart", fields: [nome,
    { key: "client_id", label: "Client ID" },
    { key: "client_secret", label: "Client Secret", secret: true },
    { key: "token", label: "Token do webhook (hottok)", secret: true }] },
  { key: "kiwify", name: "Kiwify", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "kirvano", name: "Kirvano", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "cakto", name: "Cakto", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "eduzz", name: "Eduzz", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "monetizze", name: "Monetizze", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "braip", name: "Braip", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "cartpanda", name: "Cartpanda", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "shopify", name: "Shopify", fields: [nome] },
  { key: "woocommerce", name: "WooCommerce", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "stripe", name: "Stripe", fields: [nome,
    { key: "secret_key", label: "Chave secreta da API", secret: true },
    { key: "webhook_secret", label: "Segredo do webhook", secret: true }] },
  { key: "clickbank", name: "ClickBank", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "perfectpay", name: "PerfectPay", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "ticto", name: "Ticto", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "greenn", name: "Greenn", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "pepper", name: "Pepper", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "lastlink", name: "Lastlink", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "herospark", name: "HeroSpark", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "nuvemshop", name: "Nuvemshop", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "yampi", name: "Yampi", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "loja-integrada", name: "Loja Integrada", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "buygoods", name: "BuyGoods", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "digistore24", name: "Digistore24", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "vturb", name: "Vturb", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "typebot", name: "Typebot", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "whatsapp", name: "WhatsApp", fields: [nome, { key: "token", label: "Token", secret: true }] },
  { key: "api", name: "API (genérico)", fields: [nome, { key: "token", label: "Token", secret: true }] },
];
export const platformName = (key: string) =>
  SALES_PLATFORMS.find((p) => p.key === key)?.name ?? key;

/** Códigos de UTM do Facebook por plataforma de venda (macros do Meta). */
export function facebookUtmCode(salesPlatform: string): string {
  const base = "utm_source={{site_source_name}}&utm_medium={{adset.name}}&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&utm_term={{placement}}";
  if (salesPlatform === "hotmart") return `${base}&sck=${base}`;
  if (salesPlatform === "cartpanda") return `${base}&src={{campaign.name}}`;
  return base;
}

/** Script de UTMs: captura da URL, guarda e propaga aos checkouts. */
export function utmScript(salesPlatform = "hotmart", customParams: string[] = []): string {
  const extra = customParams.filter((p) => /^[a-zA-Z0-9_]{1,60}$/.test(p));
  return `<script>
/* FocoFlow · Script de UTMs (${salesPlatform}) — cole abaixo do pixel, antes de </body> */
(function () {
  var keys = ["utm_source","utm_medium","utm_campaign","utm_content","utm_term","src","sck"${extra.map((p) => `,"${p}"`).join("")}];
  var params = new URLSearchParams(window.location.search);
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem("focoflow_utms") || "{}"); } catch (e) {}
  keys.forEach(function (k) { if (params.get(k)) saved[k] = params.get(k); });
  try { localStorage.setItem("focoflow_utms", JSON.stringify(saved)); } catch (e) {}
  var parts = keys.filter(function (k) { return saved[k]; })
    .map(function (k) { return k + "=" + encodeURIComponent(saved[k]); });
  if (!parts.length) return;
  var sck = ["utm_source","utm_medium","utm_campaign","utm_content","utm_term"]
    .filter(function (k) { return saved[k]; })
    .map(function (k) { return k + "=" + encodeURIComponent(saved[k]); }).join("&");
  document.querySelectorAll("a[href]").forEach(function (a) {
    var href = a.getAttribute("href") || "";
    if (!/hotmart|kiwify|kirvano|cakto|eduzz|monetizze|braip|cartpanda|checkout|pay\\./i.test(href)) return;
    try {
      var url = new URL(a.href);
      keys.forEach(function (k) { if (saved[k] && !url.searchParams.get(k)) url.searchParams.set(k, saved[k]); });
      if (sck) url.searchParams.set("sck", sck);
      a.href = url.toString();
    } catch (e) {}
  });
})();
</script>`;
}

export interface SubPixel { pixel_id: string; apelido: string; hasToken?: boolean }
export interface PixelRules {
  viewContent?: boolean; addToCart?: boolean; initiateCheckout?: boolean;
  lead?: "none" | "checkout_click" | "page_load";
  purchase?: "approved" | "pending_approved" | "pending" | "none";
  purchasePayments?: string[]; mainProductsOnly?: boolean;
  valueMode?: "total" | "commission";
  products?: string[]; // vazio = todos
  ipMode?: "click" | "sale";
}
export const DEFAULT_PIXEL_RULES: Required<PixelRules> = {
  viewContent: true, addToCart: true, initiateCheckout: true,
  lead: "none", purchase: "approved", purchasePayments: [],
  mainProductsOnly: false, valueMode: "total", products: [], ipMode: "click",
};

/** Código do Pixel para colar no <head> da página de vendas. */
export function pixelCode(configId: string, subpixels: SubPixel[], rules: PixelRules): string {
  const cfg = {
    id: configId,
    pixels: subpixels.map((s) => s.pixel_id).filter(Boolean),
    endpoint: `${BASE_URL}/api/pixel/event`,
    rules: { ...DEFAULT_PIXEL_RULES, ...rules },
  };
  const b64 = typeof Buffer !== "undefined"
    ? Buffer.from(JSON.stringify(cfg)).toString("base64")
    : btoa(JSON.stringify(cfg));
  return `<script>
/* FocoFlow Pixel (Meta) — cole no <head> da página de vendas */
(function () {
  var cfg = JSON.parse(atob("${b64}"));
  var params = new URLSearchParams(window.location.search);
  var utms = {};
  ["utm_source","utm_medium","utm_campaign","utm_content","utm_term","src","sck"].forEach(function (k) {
    if (params.get(k)) utms[k] = params.get(k);
  });
  try {
    var saved = JSON.parse(localStorage.getItem("focoflow_utms") || "{}");
    Object.keys(saved).forEach(function (k) { if (!utms[k]) utms[k] = saved[k]; });
  } catch (e) {}
  function cookie(n) { var m = document.cookie.match(new RegExp("(^| )" + n + "=([^;]+)")); return m ? m[2] : null; }
  function eid() { return "ff-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10); }
  /* Pixel do Facebook (navegador) */
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}
  (window,document,"script","https://connect.facebook.net/en_US/fbevents.js");
  cfg.pixels.forEach(function (id) { fbq("init", id); });
  function send(name, data) {
    data = data || {};
    var eventId = data.event_id || eid();
    try { fbq("track", name, data, { eventID: eventId }); } catch (e) {}
    var payload = JSON.stringify({ config_id: cfg.id, event_name: name, event_id: eventId,
      url: location.href, referrer: document.referrer, utms: utms,
      fbp: cookie("_fbp"), fbc: cookie("_fbc") || (params.get("fbclid") ? "fb.1." + Date.now() + "." + params.get("fbclid") : null),
      value: data.value || null, currency: data.currency || null,
      content_name: data.content_name || document.title });
    if (navigator.sendBeacon) navigator.sendBeacon(cfg.endpoint, new Blob([payload], { type: "application/json" }));
    else fetch(cfg.endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: payload, keepalive: true });
    return eventId;
  }
  window.focoflowPixel = { track: send, config: cfg };
  send("PageView");
  if (cfg.rules.viewContent) send("ViewContent");
  if (cfg.rules.lead === "page_load") send("Lead");
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("a[href],button");
    if (!a) return;
    var href = a.getAttribute && (a.getAttribute("href") || "");
    var isCheckout = /hotmart|kiwify|kirvano|cakto|eduzz|monetizze|braip|cartpanda|checkout|pay\\./i.test(href);
    if (isCheckout) {
      if (cfg.rules.addToCart) send("AddToCart");
      if (cfg.rules.initiateCheckout) send("InitiateCheckout");
      if (cfg.rules.lead === "checkout_click") send("Lead");
    }
  }, true);
})();
</script>`;
}

/** Bloco completo como o Sidiney usa: pixel primeiro, script UTM abaixo. */
export function pixelPlusUtmBlock(configId: string, subpixels: SubPixel[], rules: PixelRules, salesPlatform = "hotmart", customParams: string[] = []): string {
  return `${pixelCode(configId, subpixels, rules)}\n${utmScript(salesPlatform, customParams)}`;
}
