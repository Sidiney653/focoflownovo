"use client";

// Traqueamento do Sidiney — estrutura equivalente à Utmify (só Meta +
// Hotmart, sem Google/TikTok/Taboola), código próprio no visual FocoFlow.
// Abas: Resumo | Meta (Contas/Campanhas/Conjuntos/Anúncios) | UTMs |
// Pedidos | Eventos | Relatórios | Regras | Taxas | Despesas |
// Notificações | Integrações. Dashboard padrão: FATIAS DE BOLO 01, com
// order bumps e upsell/downsell rastreados separados por produto.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useId } from "react";
import {
  BarChart3, Bell, Building2, Check, ChevronDown, ChevronUp, Copy, Download, Eye, EyeOff, FileText, Filter,
  Image as ImageIcon, Info, Layers, Link2, Megaphone, MousePointerClick, Play,
  Palette, Pencil, Plus, GripVertical, Radio, Receipt, RefreshCw, RotateCcw, Scale, Settings, ShoppingBag,
  ShoppingCart, SlidersHorizontal, Trash2, TrendingUp, Wallet, XCircle, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/shared/count-up";
import { createClient } from "@/lib/supabase/client";
import { COTACAO_USD_BRL } from "@/lib/trafego/seed-mes-2026-12";
import { UTM_SCRIPT, APPROVED_EVENTS, IC_EVENTS } from "@/lib/traqueamento/hotmart";
import { FATIAS_PRESET, KIND_LABEL, classifyProduct, type ProductKind } from "@/lib/traqueamento/preset";
import { PushActivate } from "./push-activate";
import { MetaDashboard } from "./meta-dashboard";
import { Integracoes } from "./integracoes";

const WEBHOOK_URL = "https://focoflownovo.vercel.app/api/hotmart/webhook";
type Level = "account" | "campaign" | "adset" | "ad";
type Tab = "resumo" | "meta" | "utms" | "pedidos" | "eventos" | "relatorios"
  | "regras" | "taxas" | "despesas" | "notificacoes" | "integracoes";

interface Row {
  id: string; name: string; accountId: string; accountName: string; product: string;
  status: string | null; effectiveStatus: string | null;
  campaignName: string | null; adsetName: string | null;
  spend: number; impressions: number; clicks: number; ctr: number;
  pageViews: number; ic: number; sales: number; pending: number; revenue: number;
  budget: number | null; refunded: number; chargebacks: number;
}
interface EventRow {
  id: string; event_type: string; transaction: string; product_name: string | null;
  status: string | null; value: number | null; currency: string | null;
  buyer_name: string | null; buyer_email_masked: string | null;
  utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  utm_content: string | null; utm_term: string | null; sck: string | null;
  payment_type?: string | null; country?: string | null;
  created_at: string; event_at: string | null;
}
interface ProductAgg { product: string; kind: ProductKind; sales: number; revenueUsd: number }
interface DataPayload {
  ok: boolean; source: string; metaError?: string | null; metaStale?: boolean; metaFetchedAt?: string | null; linkedAccounts?: {id:string;name:string}[]; linkedCampaigns?: {id:string;accountId:string;name:string}[]; unlinkedSpend?: number; unlinkedCampaigns?: string[]; tokenConfigured: boolean; configTablesReady: boolean;
  taxRate: number; usdBrl: number; from: string; to: string;
  totals: {
    revenueUsd: number; revenueBrl: number; sales: number; spend: number; tax: number;
    clicks: number; pageViews: number; ic: number; pending: number; refunded: number;
    chargebacks: number; cancelled: number; approvedEvents: number; extraFees: number;
    impressions?: number; reach?: number; viewContent?: number; pixelPageViews?: number; pixelIc?: number;
    leads?: number; grossUsd?: number; refundedUsd?: number; chargebackUsd?: number;
    metaPageViews?: number | null; pageViewsSource?: string; icSource?: string; initiatedOrders?: number; revenueBrlSource?: string;
    productCosts: number; expenses: number; profit: number; roas: number; roi: number;
    margin: number; cpa: number | null; ticketUsd: number | null; approvalRate: number | null;
  };
  byProduct: ProductAgg[]; bumps: ProductAgg[]; upsell: ProductAgg[];
  bySource: { name: string; sales: number; revenueUsd: number; pending: number }[];
  byPayment?: { name: string; sales: number; revenueUsd: number }[];
  bySrc?: { name: string; sales: number; revenueUsd: number }[];
  byPlacement?: { name: string; sales: number; revenueUsd: number }[];
  byCountry?: { name: string; sales: number; revenueUsd: number }[];
  byWeekday?: { name: string; sales: number; revenueUsd: number }[];
  pixelEvents?: Record<string, unknown>[];
  byHour: { hour: number; sales: number; revenueUsd: number }[];
  daily: { date: string; revenueUsd: number; sales: number; spend: number; clicks: number; pageViews: number; ic: number }[];
  events: EventRow[];
  fees: Record<string, unknown>[]; expenses: Record<string, unknown>[];
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const div = (a: number, b: number) => (b > 0 ? a / b : null);
const moneyOrDash = (n: number | null) => (n === null ? "N/A" : brl(n));
const pct = (n: number) => `${(n * 100).toFixed(2).replace(".", ",")}%`;
const num2 = (n: number) => n.toFixed(2).replace(".", ",");
const timeOf = (iso: string) => new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
}).format(new Date(iso));

function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

const TABS: { key: Tab; label: string; icon: typeof BarChart3 }[] = [
  { key: "resumo", label: "Resumo", icon: BarChart3 },
  { key: "meta", label: "Meta", icon: Megaphone },
  { key: "utms", label: "UTMs", icon: Link2 },
  { key: "pedidos", label: "Pedidos", icon: ShoppingBag },
  { key: "eventos", label: "Eventos", icon: Radio },
  { key: "relatorios", label: "Relatórios", icon: FileText },
  { key: "regras", label: "Regras", icon: Zap },
  { key: "taxas", label: "Taxas", icon: Scale },
  { key: "despesas", label: "Despesas", icon: Receipt },
  { key: "notificacoes", label: "Notificações", icon: Bell },
  { key: "integracoes", label: "Integrações", icon: Settings },
];
const LEVELS: { key: Level; label: string; icon: typeof Building2 }[] = [
  { key: "account", label: "Contas", icon: Building2 },
  { key: "campaign", label: "Campanhas", icon: Megaphone },
  { key: "adset", label: "Conjuntos", icon: Layers },
  { key: "ad", label: "Anúncios", icon: ImageIcon },
];
const LEVEL_NAME: Record<Level, string> = { account: "Conta", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };

const EVENT_LABEL: Record<string, string> = {
  PURCHASE_APPROVED: "Venda aprovada", PURCHASE_COMPLETE: "Compra completa",
  PURCHASE_WAITING_PAYMENT: "IC · aguardando pagamento", PURCHASE_BILLET_PRINTED: "Boleto gerado",
  PURCHASE_DELAYED: "Pagamento atrasado", PURCHASE_CANCELED: "Cancelada",
  PURCHASE_CANCELLED: "Cancelada", PURCHASE_REFUNDED: "Reembolsada", PURCHASE_CHARGEBACK: "Chargeback",
};


// ---------- Vendas / País: globo estilo Hotmart (mapa pontilhado escuro) ----------
// Coordenadas [latitude, longitude] dos países (centro aproximado).
const COUNTRY_COORDS: Record<string, [number, number]> = {
  BR: [-14.2, -51.9], PT: [39.6, -8.0], ES: [40.2, -3.6], US: [39.8, -98.6], MX: [23.6, -102.6],
  AR: [-38.4, -63.6], CL: [-31.8, -70.7], CO: [4.6, -74.1], PE: [-9.2, -75.0], VE: [7.1, -66.2],
  EC: [-1.8, -78.2], BO: [-17.1, -64.9], PY: [-23.4, -58.4], UY: [-32.5, -55.8], GT: [15.5, -90.3],
  CR: [9.7, -84.0], PA: [8.5, -80.8], DO: [18.7, -70.2], CU: [21.5, -78.7], PR: [18.2, -66.5],
  CA: [56.1, -106.3], GB: [54.0, -2.5], IE: [53.2, -8.2], FR: [46.6, 2.5], DE: [51.1, 10.4],
  IT: [42.8, 12.8], NL: [52.2, 5.3], BE: [50.6, 4.6], CH: [46.8, 8.2], AT: [47.6, 14.1],
  PL: [51.9, 19.1], SE: [62.0, 15.0], NO: [64.6, 11.5], DK: [56.3, 9.5], FI: [63.2, 25.9],
  CZ: [49.8, 15.5], HU: [47.2, 19.5], RO: [45.9, 25.0], GR: [39.1, 21.8], TR: [38.9, 35.2],
  RU: [61.5, 105.3], UA: [48.4, 31.2], IL: [31.0, 34.9], AE: [24.2, 54.3], SA: [23.9, 45.1],
  EG: [26.8, 30.8], ZA: [-29.0, 25.0], NG: [9.6, 7.5], KE: [0.5, 37.9], MA: [31.8, -6.0],
  AO: [-12.3, 17.9], MZ: [-17.3, 35.5], IN: [21.1, 78.4], PK: [30.4, 69.3], BD: [23.7, 90.4],
  CN: [35.0, 104.9], JP: [36.2, 138.3], KR: [36.4, 127.9], ID: [-2.2, 118.0], PH: [12.9, 121.8],
  VN: [14.1, 108.3], TH: [15.9, 101.0], MY: [4.2, 102.2], SG: [1.35, 103.8], AU: [-25.3, 133.8],
  NZ: [-41.8, 172.8], HN: [15.2, -86.2], SV: [13.8, -88.9], NI: [12.9, -85.0], JM: [18.1, -77.3],
  TT: [10.4, -61.3], GY: [4.9, -58.9], SR: [4.1, -56.0], GF: [3.9, -53.1], IS: [65.0, -18.7],
  LU: [49.8, 6.1], HR: [45.1, 15.2], SK: [48.7, 19.7], BG: [42.7, 25.5], RS: [43.9, 20.9],
  DZ: [28.0, 2.0], TN: [33.9, 9.6], GH: [7.9, -1.2], CI: [7.6, -5.6], CM: [6.0, 12.5],
  ET: [9.1, 40.5], TZ: [-6.4, 34.9], UG: [1.4, 32.4], IR: [32.4, 53.7], IQ: [33.2, 43.7],
  KZ: [48.2, 66.9], LK: [7.9, 80.8], NP: [28.4, 84.1], MM: [21.9, 96.0], KH: [12.6, 105.0],
  HK: [22.3, 114.2], TW: [23.7, 121.0],
};
const COUNTRY_NAMES: Record<string, string> = {
  BR: "Brasil", PT: "Portugal", ES: "Espanha", US: "Estados Unidos", MX: "México", AR: "Argentina",
  CL: "Chile", CO: "Colômbia", PE: "Peru", VE: "Venezuela", EC: "Equador", BO: "Bolívia",
  PY: "Paraguai", UY: "Uruguai", GT: "Guatemala", CR: "Costa Rica", PA: "Panamá",
  DO: "Rep. Dominicana", CU: "Cuba", PR: "Porto Rico", CA: "Canadá", GB: "Reino Unido",
  IE: "Irlanda", FR: "França", DE: "Alemanha", IT: "Itália", NL: "Holanda", BE: "Bélgica",
  CH: "Suíça", AT: "Áustria", PL: "Polônia", SE: "Suécia", NO: "Noruega", DK: "Dinamarca",
  FI: "Finlândia", CZ: "Tchéquia", HU: "Hungria", RO: "Romênia", GR: "Grécia", TR: "Turquia",
  RU: "Rússia", UA: "Ucrânia", IL: "Israel", AE: "Emirados Árabes", SA: "Arábia Saudita",
  EG: "Egito", ZA: "África do Sul", NG: "Nigéria", KE: "Quênia", MA: "Marrocos", AO: "Angola",
  MZ: "Moçambique", IN: "Índia", PK: "Paquistão", BD: "Bangladesh", CN: "China", JP: "Japão",
  KR: "Coreia do Sul", ID: "Indonésia", PH: "Filipinas", VN: "Vietnã", TH: "Tailândia",
  MY: "Malásia", SG: "Singapura", AU: "Austrália", NZ: "Nova Zelândia", HN: "Honduras",
  SV: "El Salvador", NI: "Nicarágua", JM: "Jamaica", IS: "Islândia",
};
const COUNTRY_ALIASES: Record<string, string> = {};
for (const [code, name] of Object.entries(COUNTRY_NAMES)) {
  COUNTRY_ALIASES[code] = code;
  COUNTRY_ALIASES[name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()] = code;
}
Object.assign(COUNTRY_ALIASES, {
  BRAZIL: "BR", BRASIL: "BR", SPAIN: "ES", ESPANA: "ES", "UNITED STATES": "US", USA: "US",
  "ESTADOS UNIDOS": "US", MEXICO: "MX", COLOMBIA: "CO", "UNITED KINGDOM": "GB", ENGLAND: "GB",
  GERMANY: "DE", ALEMANIA: "DE", FRANCE: "FR", FRANCIA: "FR", ITALY: "IT", ITALIA: "IT",
  NETHERLANDS: "NL", "SOUTH AFRICA": "ZA", JAPAN: "JP", JAPON: "JP", CHINA: "CN", INDIA: "IN",
  AUSTRALIA: "AU", CANADA: "CA", ARGENTINA: "AR", CHILE: "CL", PERU: "PE", PORTUGAL: "PT",
});
function countryCode(raw: string): string | null {
  const key = raw.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  return COUNTRY_ALIASES[key] ?? (COUNTRY_COORDS[key] ? key : null);
}
// Continentes simplificados (lon/lat) só para pontilhar o mapa.
const LAND_POLYGONS: [number, number][][] = [
  // América do Norte
  [[-168,66],[-140,70],[-125,71],[-110,68],[-95,69],[-85,66],[-80,73],[-70,62],[-65,50],[-55,47],[-65,44],[-70,42],[-74,39],[-76,35],[-80,32],[-81,26],[-84,30],[-89,29],[-94,29],[-97,26],[-97,22],[-94,18],[-90,21],[-87,21],[-88,16],[-83,9],[-79,9],[-83,15],[-90,14],[-95,16],[-102,18],[-105,20],[-110,24],[-114,29],[-117,33],[-122,37],[-124,46],[-130,54],[-145,60],[-160,58],[-168,66]],
  // América do Sul
  [[-79,9],[-72,12],[-64,10],[-52,5],[-50,0],[-44,-3],[-35,-8],[-39,-15],[-40,-22],[-48,-26],[-52,-33],[-58,-39],[-65,-41],[-65,-45],[-67,-50],[-69,-54],[-71,-54],[-74,-50],[-73,-44],[-73,-37],[-72,-30],[-70,-20],[-70,-15],[-75,-15],[-79,-8],[-81,-4],[-80,1],[-77,4],[-79,9]],
  // Europa
  [[-9,37],[-9,43],[-2,44],[-5,48],[0,49],[5,53],[8,55],[8,57],[18,56],[21,60],[25,66],[30,70],[45,68],[55,68],[60,65],[50,60],[40,55],[30,50],[28,45],[23,40],[19,42],[15,38],[16,40],[12,44],[8,44],[3,43],[0,39],[-2,37],[-9,37]],
  // África
  [[-17,15],[-10,31],[0,36],[10,37],[20,32],[30,31],[35,28],[40,20],[43,12],[51,12],[48,5],[40,-5],[40,-15],[36,-22],[32,-29],[20,-35],[17,-32],[14,-22],[12,-15],[9,-1],[9,4],[-8,4],[-13,8],[-17,15]],
  // Ásia
  [[30,70],[60,69],[90,75],[120,73],[150,70],[170,66],[178,65],[162,60],[156,51],[142,50],[140,40],[129,33],[122,30],[120,22],[108,12],[104,6],[100,7],[98,16],[92,21],[88,22],[80,13],[77,8],[72,20],[66,25],[57,27],[50,29],[48,30],[43,35],[36,36],[30,46],[28,55],[30,70]],
  // Oceania
  [[113,-22],[114,-28],[115,-34],[118,-35],[124,-33],[130,-32],[136,-35],[140,-38],[145,-38],[150,-37],[153,-30],[153,-25],[150,-22],[146,-19],[142,-11],[142,-14],[136,-15],[132,-11],[126,-14],[122,-17],[117,-20],[113,-22]],
  [[167,-45],[172,-41],[174,-37],[176,-38],[174,-41],[169,-46],[167,-45]],
  // Groenlândia
  [[-58,64],[-45,60],[-32,68],[-22,70],[-25,76],[-45,80],[-60,76],[-58,64]],
];
function SalesGlobe({ rows, hideValues }: { rows: { name: string; sales: number; revenueUsd: number }[]; hideValues?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const proj = (lat: number, lon: number): [number, number] => [((lon + 180) / 360) * 720, ((90 - lat) / 180) * 360];
  const byCode = new Map<string, { code: string; sales: number; revenueUsd: number }>();
  const unknown: typeof rows = [];
  for (const r of rows) {
    const code = r.name && r.name !== "N/A" ? countryCode(r.name) : null;
    if (!code || r.sales <= 0) { if (r.sales > 0) unknown.push(r); continue; }
    const cur = byCode.get(code) ?? { code, sales: 0, revenueUsd: 0 };
    cur.sales += r.sales; cur.revenueUsd += r.revenueUsd; byCode.set(code, cur);
  }
  const points = [...byCode.values()].sort((a, b) => b.sales - a.sales);
  const max = Math.max(1, ...points.map((p) => p.sales));
  const total = points.reduce((a, p) => a + p.sales, 0) + unknown.reduce((a, r) => a + r.sales, 0);
  return (
    <div className="mt-2 overflow-hidden rounded-xl bg-slate-900 p-2 text-white">
      <svg viewBox="0 0 720 360" className="w-full" role="img" aria-label="Mapa-múndi com países das vendas">
        <defs>
          <pattern id={`dots-${uid}`} width="9" height="9" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.7" fill="#475569" />
          </pattern>
          <clipPath id={`land-${uid}`}>
            {LAND_POLYGONS.map((poly, i) => (
              <polygon key={i} points={poly.map(([lon, lat]) => proj(lat, lon).join(",")).join(" ")} />
            ))}
          </clipPath>
        </defs>
        <rect width="720" height="360" fill="#0f172a" />
        <rect width="720" height="360" fill={`url(#dots-${uid})`} clipPath={`url(#land-${uid})`} />
        {points.map((p) => {
          const [lat, lon] = COUNTRY_COORDS[p.code];
          const [x, y] = proj(lat, lon);
          const r = 5 + 9 * Math.sqrt(p.sales / max);
          return (
            <g key={p.code}>
              <title>{`${COUNTRY_NAMES[p.code] ?? p.code}: ${p.sales} venda(s)`}</title>
              <circle cx={x} cy={y} r={r} fill="#f97316" opacity="0.35">
                <animate attributeName="r" values={`${r};${r + 9};${r}`} dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.45;0.05;0.45" dur="1.8s" repeatCount="indefinite" />
              </circle>
              <circle cx={x} cy={y} r={Math.max(3.5, r * 0.55)} fill="#fb923c" stroke="#fff7ed" strokeWidth="1.5" />
              {!hideValues && (
                <text x={x} y={y - r - 5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#fdba74">
                  {p.sales}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {total === 0 ? (
        <p className="px-1 pb-1 text-xs text-slate-400">Aguardando vendas — quando sair uma venda, a bolinha aparece no país do comprador.</p>
      ) : (
        <div className="space-y-1 px-1 pb-1">
          {points.map((p) => (
            <div key={p.code} className="flex items-center gap-2 text-xs">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-orange-400" />
              <span className="font-medium">{COUNTRY_NAMES[p.code] ?? p.code}</span>
              <span className="text-slate-400">{p.code}</span>
              <span className="ml-auto">{hideValues ? "••••" : `${p.sales} venda(s) · ${usd(p.revenueUsd)}`}</span>
            </div>
          ))}
          {unknown.map((r) => (
            <div key={r.name} className="flex items-center gap-2 text-xs text-slate-400">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-500" />
              <span>{r.name === "N/A" ? "País não informado" : r.name}</span>
              <span className="ml-auto">{hideValues ? "••••" : `${r.sales} venda(s) · ${usd(r.revenueUsd)}`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TraqueamentoView({ workspaceId }: { workspaceId: string }) {
  const [tab, setTab] = useState<Tab>("resumo");
  const [dashboard, setDashboard] = useState<"fatias" | "principal">("fatias");
  const [period, setPeriod] = useState("hoje");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<DataPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveIds, setLiveIds] = useState<Set<string>>(new Set());
  const [liveStatus, setLiveStatus] = useState<"conectando" | "ao vivo" | "polling">("conectando");
  const seenEventIds = useRef<Set<string> | null>(null);
  const dataRequestSeq = useRef(0);
  const [copied, setCopied] = useState<string | null>(null);

  // Meta
  const [level, setLevel] = useState<Level>("campaign");
  const [rows, setRows] = useState<Row[]>([]);
  const [source, setSource] = useState("fallback");
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [metaLoading, setMetaLoading] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [statusFilter, setStatusFilter] = useState("ativo");
  const [account, setAccount] = useState("todas");
  const [product, setProduct] = useState("todos");
  const [showColumns, setShowColumns] = useState(false);
  const [visibleCols, setVisibleCols] = useState<string[]>(() => {
    try {
      const saved = typeof window !== "undefined" ? localStorage.getItem("traq-colunas") : null;
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  // CRUD (regras/despesas/taxas/notificações/preferências)
  const [crud, setCrud] = useState<Record<string, Record<string, unknown>[]>>({});
  const [crudError, setCrudError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Record<string, unknown> | null>(null);
  const [showCustomize, setShowCustomize] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [showFunnelColor, setShowFunnelColor] = useState(false);
  const [funnelColorSnapshot, setFunnelColorSnapshot] = useState<{ from: string; to: string } | null>(null);
  const [layoutSnapshot, setLayoutSnapshot] = useState<typeof resumoLayout | null>(null);
  const [resumoLayout, setResumoLayout] = useState<{ fatias?: string[]; principal?: string[]; accent?: string; hideValues?: boolean; funnelColors?: Partial<Record<"fatias" | "principal", { from: string; to: string }>> }>(() => {
    try { return JSON.parse(localStorage.getItem("traq-resumo-layout") || "{}"); } catch { return {}; }
  });

  const taxRate = data?.taxRate ?? 0.1382;
  const profitOf = useCallback((r: { revenue: number; spend: number }) => r.revenue - r.spend * (1 + taxRate), [taxRate]);

  const loadData = useCallback(async (silent = false) => {
    const seq = ++dataRequestSeq.current;
    if (!silent) setLoading(true);
    try {
      const qs = new URLSearchParams({ period, dashboard });
      if (period === "personalizado" && customFrom && customTo) { qs.set("from", customFrom); qs.set("to", customTo); }
      const res = await fetch(`/api/traqueamento/data?${qs}`, { cache: "no-store" });
      const json = await res.json();
      // Corrida: poll/resposta antiga de outro dashboard/período não
      // pode sobrescrever a tela (Principal mostrando números FATIAS).
      if (seq !== dataRequestSeq.current) return;
      if (json.dashboard && json.dashboard !== dashboard) return;
      if (json.period && json.period !== period) return;
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao carregar");
      // Tempo real: detecta eventos novos (pixel + Hotmart), destaca e avisa.
      const incoming: { id: string; label: string }[] = [
        ...((json.pixelEvents ?? []) as Record<string, unknown>[]).map((e) => ({ id: `px:${String(e.id)}`, label: String(e.event_name ?? "Evento pixel") })),
        ...((json.events ?? []) as EventRow[]).map((e) => ({ id: `hm:${e.id}`, label: e.event_type })),
      ];
      if (seenEventIds.current === null) {
        seenEventIds.current = new Set(incoming.map((e) => e.id));
      } else {
        const fresh = incoming.filter((e) => !seenEventIds.current!.has(e.id));
        if (fresh.length) {
          fresh.forEach((e) => seenEventIds.current!.add(e.id));
          setLiveIds((prev) => new Set([...prev, ...fresh.map((e) => e.id)]));
          toast.success(fresh.length === 1 ? `Novo evento: ${fresh[0].label}` : `${fresh.length} novos eventos recebidos`);
          window.setTimeout(() => setLiveIds((prev) => {
            const next = new Set(prev); fresh.forEach((e) => next.delete(e.id)); return next;
          }), 10000);
        }
      }
      setData(json); setTokenConfigured(Boolean(json.tokenConfigured));
    } catch (e) {
      if (seq === dataRequestSeq.current && !silent) toast.error(e instanceof Error ? e.message : "Erro ao carregar o traqueamento");
    } finally { if (seq === dataRequestSeq.current && !silent) setLoading(false); }
  }, [period, dashboard, customFrom, customTo]);

  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    try {
      const params = new URLSearchParams({ level, period, account, product, status: statusFilter, name });
      if (period === "personalizado" && customFrom && customTo) { params.set("from", customFrom); params.set("to", customTo); }
      const res = await fetch(`/api/meta/insights?${params}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao carregar Meta");
      setRows(json.rows ?? []); setSource(json.source);
      setTokenConfigured(Boolean(json.tokenConfigured));
      if (json.metaError) toast.error(/\(#80004|\(#17\)|\(#4\)|too many calls|rate.?limit|request limit reached/i.test(json.metaError)
        ? "Meta limitou as consultas por alguns minutos. Mostrando os últimos números bons — volta sozinho."
        : `Meta: ${json.metaError}. Mostrando dados gravados.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar Meta");
    } finally { setMetaLoading(false); }
  }, [level, period, account, product, statusFilter, name, customFrom, customTo]);

  const loadCrud = useCallback(async (table: string) => {
    const supabase = createClient();
    const { data: rowsData, error } = await supabase.from(table).select("*")
      .eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(200);
    if (error) { setCrudError("Tabelas da fase 2 ainda não criadas no Supabase. Rode a migration 0022 (SQL-PARA-RODAR-AGORA.sql) para liberar Regras, Taxas, Despesas e Notificações."); return; }
    setCrudError(null);
    setCrud((c) => ({ ...c, [table]: (rowsData ?? []) as Record<string, unknown>[] }));
  }, [workspaceId]);

  const loadPrefs = useCallback(async () => {
    const supabase = createClient();
    const { data: p } = await supabase.from("tracking_preferences").select("*")
      .eq("workspace_id", workspaceId).maybeSingle();
    if (p) {
      setPrefs(p as Record<string, unknown>);
      if (Array.isArray(p.columns) && p.columns.length) setVisibleCols(p.columns as string[]);
      if (p.resumo_layout && typeof p.resumo_layout === "object") setResumoLayout(p.resumo_layout as typeof resumoLayout);
    }
  }, [workspaceId]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => { if (tab === "meta") loadMeta(); }, [tab, loadMeta]);
  useEffect(() => { loadPrefs(); }, [loadPrefs]);
  useEffect(() => {
    const map: Partial<Record<Tab, string>> = {
      regras: "tracking_rules", despesas: "tracking_expenses",
      taxas: "tracking_fees", notificacoes: "tracking_notifications",
      relatorios: "tracking_scheduled_reports",
    };
    const table = map[tab];
    if (table) loadCrud(table);
    if (tab === "regras") loadCrud("tracking_rule_runs");
  }, [tab, loadCrud]);
  // Eventos em tempo real: Supabase Realtime (pixel + Hotmart) com
  // fallback polling 5s no Resumo/Eventos. Resumo, funil e contadores
  // atualizam sozinhos, sem recarregar a página.
  useEffect(() => {
    const supabase = createClient();
    let timer: number | undefined;
    const refresh = () => { loadData(true); if (tab === "meta") loadMeta(); };
    const channel = supabase.channel(`traqueamento-live-${workspaceId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "hotmart_events", filter: `workspace_id=eq.${workspaceId}` }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "tracking_pixel_events", filter: `workspace_id=eq.${workspaceId}` }, refresh)
      .subscribe((status) => setLiveStatus(status === "SUBSCRIBED" ? "ao vivo" : "polling"));
    if (tab === "resumo" || tab === "eventos") {
      timer = window.setInterval(() => { if (!document.hidden) loadData(true); }, 5000);
    }
    return () => { if (timer) window.clearInterval(timer); supabase.removeChannel(channel); };
  }, [loadData, loadMeta, tab, workspaceId]);

  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); toast.success("Copiado!"); }
    catch { toast.error("Não consegui copiar; selecione e copie manualmente."); }
  };

  async function savePrefs(patch: Record<string, unknown>) {
    const supabase = createClient();
    const { error } = await supabase.from("tracking_preferences")
      .upsert({ workspace_id: workspaceId, dashboard: dashboard === "fatias" ? FATIAS_PRESET.dashboard : "Principal", ...patch },
        { onConflict: "workspace_id" });
    if (error) toast.error("Preferência salva só neste aparelho (migration 0022 pendente).");
    else loadPrefs();
  }

  function saveResumoLayout(next: typeof resumoLayout) {
    setResumoLayout(next);
    try { localStorage.setItem("traq-resumo-layout", JSON.stringify(next)); } catch { /* ignore */ }
    savePrefs({ resumo_layout: next });
  }

  const selectCls = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
  const th = "whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
  const td = "whitespace-nowrap px-3 py-2.5 text-sm";
  const t = data?.totals;
  const events = data?.events ?? [];

  // ---------- Colunas Meta (personalizáveis) ----------
  interface Col { key: string; label: string; def: boolean; render: (r: Row) => React.ReactNode; total?: (rows: Row[]) => React.ReactNode }
  const sum = (rows: Row[], f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);
  const COLS: Col[] = [
    { key: "veiculacao", label: "Veiculação", def: true, render: (r) => r.effectiveStatus ?? "—" },
    { key: "orcamento", label: "Orçamento", def: true, render: (r) => (r.budget ? `${brl(r.budget)}/dia` : "CBO/—") },
    { key: "gasto", label: "Gastos", def: true, render: (r) => brl(r.spend), total: (rs) => brl(sum(rs, (r) => r.spend)) },
    { key: "cliques", label: "Cliques", def: true, render: (r) => r.clicks, total: (rs) => sum(rs, (r) => r.clicks) },
    { key: "cpc", label: "CPC", def: true, render: (r) => moneyOrDash(div(r.spend, r.clicks)), total: (rs) => moneyOrDash(div(sum(rs, (r) => r.spend), sum(rs, (r) => r.clicks))) },
    { key: "impressoes", label: "Impressões", def: true, render: (r) => r.impressions.toLocaleString("pt-BR"), total: (rs) => sum(rs, (r) => r.impressions).toLocaleString("pt-BR") },
    { key: "ctr", label: "CTR", def: true, render: (r) => `${num2(r.ctr)}%` },
    { key: "cpm", label: "CPM", def: false, render: (r) => moneyOrDash(div(r.spend * 1000, r.impressions)) },
    { key: "visitas", label: "Vis. de pág.", def: true, render: (r) => r.pageViews, total: (rs) => sum(rs, (r) => r.pageViews) },
    { key: "cpv", label: "CPV", def: true, render: (r) => moneyOrDash(div(r.spend, r.pageViews)), total: (rs) => moneyOrDash(div(sum(rs, (r) => r.spend), sum(rs, (r) => r.pageViews))) },
    { key: "ic", label: "IC", def: true, render: (r) => r.ic, total: (rs) => sum(rs, (r) => r.ic) },
    { key: "cpi", label: "CPI", def: true, render: (r) => moneyOrDash(div(r.spend, r.ic)), total: (rs) => moneyOrDash(div(sum(rs, (r) => r.spend), sum(rs, (r) => r.ic))) },
    { key: "conversao", label: "Conversão", def: false, render: (r) => (r.pageViews ? pct(r.sales / r.pageViews) : "N/A") },
    { key: "vendas", label: "Vendas", def: true, render: (r) => r.sales, total: (rs) => sum(rs, (r) => r.sales) },
    { key: "pendentes", label: "Vendas pendentes", def: true, render: (r) => r.pending, total: (rs) => sum(rs, (r) => r.pending) },
    { key: "vendasTotais", label: "Vendas totais", def: false, render: (r) => r.sales + r.pending, total: (rs) => sum(rs, (r) => r.sales + r.pending) },
    { key: "reembolsadas", label: "Reembolsadas", def: false, render: (r) => r.refunded, total: (rs) => sum(rs, (r) => r.refunded) },
    { key: "chargeback", label: "Chargeback", def: false, render: (r) => r.chargebacks, total: (rs) => sum(rs, (r) => r.chargebacks) },
    { key: "cpa", label: "CPA", def: true, render: (r) => moneyOrDash(div(r.spend, r.sales)), total: (rs) => moneyOrDash(div(sum(rs, (r) => r.spend), sum(rs, (r) => r.sales))) },
    { key: "faturamento", label: "Faturamento", def: true, render: (r) => brl(r.revenue), total: (rs) => brl(sum(rs, (r) => r.revenue)) },
    { key: "lucro", label: "Lucro", def: true, render: (r) => <span className={profitOf(r) < 0 ? "font-semibold text-red-500" : "font-semibold text-emerald-500"}>{brl(profitOf(r))}</span>,
      total: (rs) => brl(sum(rs, (r) => r.revenue) - sum(rs, (r) => r.spend) * (1 + taxRate)) },
    { key: "margem", label: "Margem", def: false, render: (r) => (r.revenue ? pct(profitOf(r) / r.revenue) : "N/A") },
    { key: "roas", label: "ROAS", def: false, render: (r) => (r.spend ? num2(r.revenue / r.spend) : "0,00") },
    { key: "roi", label: "ROI", def: true, render: (r) => (r.spend ? num2(profitOf(r) / (r.spend * (1 + taxRate))) : "0,00") },
  ];
  const activeCols = COLS.filter((c) => (visibleCols.length ? visibleCols.includes(c.key) : c.def));

  async function toggle(row: Row) {
    const isActive = row.status === "ACTIVE" || row.effectiveStatus === "ACTIVE";
    const next = isActive ? "PAUSED" : "ACTIVE";
    if (next === "PAUSED" && !window.confirm(`Desligar "${row.name}" no Facebook agora?`)) return;
    const prev = rows;
    setToggling(row.id);
    setRows(rows.map((r) => (r.id === row.id ? { ...r, status: next, effectiveStatus: next } : r)));
    try {
      const res = await fetch("/api/meta/toggle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ level, id: row.id, status: next }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao alterar no Facebook");
      toast.success(next === "PAUSED" ? `"${row.name}" desligado no Facebook.` : `"${row.name}" ligado no Facebook.`);
    } catch (e) {
      setRows(prev);
      toast.error(e instanceof Error ? e.message : "Não consegui alterar no Facebook.");
    } finally { setToggling(null); }
  }

  // ---------- Resumo ----------
  function renderResumo() {
    if (!t || !data) return <Card className="p-6 text-sm text-muted-foreground">{loading ? "Carregando…" : "Sem dados."}</Card>;
    const bumpsAgg = data.bumps.reduce((a, b) => ({ sales: a.sales + b.sales, revenueUsd: a.revenueUsd + b.revenueUsd }), { sales: 0, revenueUsd: 0 });
    const upsellAgg = data.upsell.reduce((a, b) => ({ sales: a.sales + b.sales, revenueUsd: a.revenueUsd + b.revenueUsd }), { sales: 0, revenueUsd: 0 });
    const int = (n: number) => String(Math.round(n));
    const intLocale = (n: number) => Math.round(n).toLocaleString("pt-BR");
    interface ResumoCard { key: string; label: string; group: string; value: number; format: (n: number) => string; sub: string; kind?: "metric" | "widget" }
    const ALL_CARDS: ResumoCard[] = [
      { key: "faturamento", label: "Faturamento líquido", group: "Financeiro", value: t.revenueUsd, format: (n) => usd(n), sub: t.revenueBrlSource === "brl_real_por_venda" ? brl(t.revenueBrl) + " (R$ real por venda)" : `\u2248 ${brl(t.revenueBrl)}` },
      { key: "faturamentoBrl", label: "Faturamento (R$)", group: "Financeiro", value: t.revenueBrl, format: brl, sub: usd(t.revenueUsd) },
      { key: "gasto", label: "Gastos com anúncios", group: "Financeiro", value: t.spend, format: brl, sub: `+ imposto ${brl(t.tax)}` },
      { key: "imposto", label: "Imposto Meta", group: "Financeiro", value: t.tax, format: brl, sub: `${num2(taxRate * 100)}% do gasto` },
      { key: "gastoTotal", label: "Gasto total (c/ imposto)", group: "Financeiro", value: t.spend + t.tax, format: brl, sub: "anúncios + imposto" },
      { key: "lucro", label: "Lucro", group: "Financeiro", value: t.profit, format: brl, sub: `margem ${pct(t.margin)}` },
      { key: "margem", label: "Margem de lucro", group: "Financeiro", value: t.margin * 100, format: (n) => `${num2(n)}%`, sub: "lucro \u00f7 faturamento" },
      { key: "roas", label: "ROAS", group: "Financeiro", value: t.roas, format: num2, sub: "faturamento \u00f7 gasto" },
      { key: "roi", label: "ROI", group: "Financeiro", value: t.roi, format: num2, sub: "lucro \u00f7 gasto total" },
      { key: "despesas", label: "Despesas", group: "Financeiro", value: t.expenses, format: brl, sub: "aba Despesas" },
      { key: "taxasExtras", label: "Taxas extras", group: "Financeiro", value: t.extraFees, format: brl, sub: "aba Taxas" },
      { key: "custoProduto", label: "Custo de produto", group: "Financeiro", value: t.productCosts, format: brl, sub: "por venda cadastrado" },
      { key: "lucroPorVenda", label: "Lucro por venda", group: "Financeiro", value: div(t.profit, t.sales) ?? 0, format: (n) => (t.sales ? brl(n) : "N/A"), sub: "lucro \u00f7 vendas" },
      { key: "impressoes", label: "Impressões", group: "Tráfego (Meta)", value: t.impressions ?? 0, format: intLocale, sub: "Meta Ads" },
      { key: "alcance", label: "Alcance", group: "Tráfego (Meta)", value: t.reach ?? 0, format: intLocale, sub: "pessoas alcançadas" },
      { key: "cpm", label: "CPM", group: "Tráfego (Meta)", value: div(t.spend * 1000, t.impressions ?? 0) ?? 0, format: (n) => ((t.impressions ?? 0) ? brl(n) : "N/A"), sub: "custo por mil impressões" },
      { key: "cliques", label: "Cliques no link", group: "Tráfego (Meta)", value: t.clicks, format: intLocale, sub: "Meta Ads" },
      { key: "ctr", label: "CTR", group: "Tráfego (Meta)", value: (div(t.clicks, t.impressions ?? 0) ?? 0) * 100, format: (n) => ((t.impressions ?? 0) ? `${num2(n)}%` : "N/A"), sub: "cliques \u00f7 impressões" },
      { key: "cpc", label: "CPC", group: "Tráfego (Meta)", value: div(t.spend, t.clicks) ?? 0, format: (n) => (t.clicks ? brl(n) : "N/A"), sub: "custo por clique" },
      { key: "visitas", label: "Visitas na página", group: "Funil", value: t.pageViews, format: intLocale, sub: t.pageViewsSource === "meta" ? "landing page views do Meta Ads" : "pixel próprio (sem Meta ao vivo)" },
      { key: "custoVisita", label: "Custo por visita", group: "Funil", value: div(t.spend, t.pageViews) ?? 0, format: (n) => (t.pageViews ? brl(n) : "N/A"), sub: "gasto \u00f7 visitas" },
      { key: "viewContent", label: "ViewContent", group: "Funil", value: t.viewContent ?? 0, format: intLocale, sub: "pixel próprio" },
      { key: "ic", label: "IC (checkout iniciado)", group: "Funil", value: t.ic, format: intLocale, sub: "pedidos Hotmart iniciados (pendentes + aprovados)" },
      { key: "pixelIc", label: "IC pelo pixel próprio", group: "Funil", value: t.pixelIc ?? 0, format: intLocale, sub: "cliques no botão de compra (fora do funil)" },
      { key: "pixelVisitas", label: "Visitas pelo pixel próprio", group: "Funil", value: t.pixelPageViews ?? 0, format: intLocale, sub: "inclui visita direta/recarregamento; fora do funil" },
      { key: "custoIc", label: "Custo por IC", group: "Funil", value: div(t.spend, t.ic) ?? 0, format: (n) => (t.ic ? brl(n) : "N/A"), sub: "gasto \u00f7 IC" },
      { key: "convVisitaIc", label: "Conversão visita \u2192 IC", group: "Funil", value: (div(t.ic, t.pageViews) ?? 0) * 100, format: (n) => (t.pageViews ? `${num2(n)}%` : "N/A"), sub: "IC \u00f7 visitas" },
      { key: "convIcVenda", label: "Conversão IC \u2192 venda", group: "Funil", value: (div(t.sales, t.ic) ?? 0) * 100, format: (n) => (t.ic ? `${num2(n)}%` : "N/A"), sub: "vendas \u00f7 IC" },
      { key: "convGeral", label: "Conversão geral", group: "Funil", value: (div(t.sales, t.pageViews) ?? 0) * 100, format: (n) => (t.pageViews ? `${num2(n)}%` : "N/A"), sub: "vendas \u00f7 visitas" },
      { key: "vendas", label: "Vendas aprovadas", group: "Vendas", value: t.sales, format: int, sub: `ticket ${t.ticketUsd ? usd(t.ticketUsd) : "\u2014"}` },
      { key: "pendentes", label: "Vendas pendentes (IC)", group: "Vendas", value: t.pending, format: int, sub: `${t.ic} IC no funil` },
      { key: "vendasTotais", label: "Vendas totais", group: "Vendas", value: t.sales + t.pending, format: int, sub: "aprovadas + pendentes" },
      { key: "cpa", label: "CPA", group: "Vendas", value: t.cpa ?? 0, format: (n) => (t.cpa ? brl(n) : "N/A"), sub: "gasto \u00f7 vendas" },
      { key: "ticket", label: "Ticket médio", group: "Vendas", value: t.ticketUsd ?? 0, format: (n) => (t.ticketUsd ? usd(n) : "N/A"), sub: `\u2248 ${t.ticketUsd ? brl(t.ticketUsd * COTACAO_USD_BRL) : "\u2014"}` },
      { key: "aprovacao", label: "Taxa de aprovação", group: "Vendas", value: (t.approvalRate ?? 0) * 100, format: (n) => (t.approvalRate === null ? "\u2014" : `${num2(n)}%`), sub: `${t.refunded} reemb. \u00b7 ${t.chargebacks} chargeback` },
      { key: "canceladas", label: "Canceladas", group: "Vendas", value: t.cancelled, format: int, sub: "Hotmart" },
      { key: "reembolsos", label: "Reembolsos", group: "Vendas", value: t.refunded, format: int, sub: "Hotmart" },
      { key: "chargeback", label: "Chargebacks", group: "Vendas", value: t.chargebacks, format: int, sub: "Hotmart" },
      { key: "bumpsQtd", label: "Order bumps (qtd)", group: "Order bump / Upsell", value: bumpsAgg.sales, format: int, sub: usd(bumpsAgg.revenueUsd) },
      { key: "bumpsValor", label: "Order bumps (valor)", group: "Order bump / Upsell", value: bumpsAgg.revenueUsd, format: (n) => usd(n), sub: `${bumpsAgg.sales} venda(s)` },
      { key: "upsellQtd", label: "Upsell/downsell (qtd)", group: "Order bump / Upsell", value: upsellAgg.sales, format: int, sub: usd(upsellAgg.revenueUsd) },
      { key: "upsellValor", label: "Upsell/downsell (valor)", group: "Order bump / Upsell", value: upsellAgg.revenueUsd, format: (n) => usd(n), sub: `${upsellAgg.sales} venda(s)` },
      // ---- Utmify: Metas ----
      { key: "metaFaturamento", label: "Metas Diárias / Faturamento Líquido", group: "Metas", value: 0, format: brl, sub: "", kind: "widget" },
      { key: "metaLucro", label: "Metas Diárias / Lucro", group: "Metas", value: 0, format: brl, sub: "", kind: "widget" },
      // ---- Utmify: Geral ----
      { key: "faturamentoBruto", label: "Faturamento Bruto", group: "Geral", value: t.grossUsd ?? t.revenueUsd, format: (n) => usd(n), sub: `\u2248 ${brl((t.grossUsd ?? t.revenueUsd) * COTACAO_USD_BRL)} antes de reembolsos` },
      { key: "vendasProduto", label: "Vendas / Produto", group: "Geral", value: 0, format: int, sub: "", kind: "widget" },
      { key: "reembolsadas", label: "Vendas Reembolsadas", group: "Geral", value: t.refunded, format: int, sub: usd(t.refundedUsd ?? 0) },
      { key: "vendasChargeback", label: "Vendas chargeback", group: "Geral", value: t.chargebacks, format: int, sub: usd(t.chargebackUsd ?? 0) },
      { key: "devolvidas", label: "Vendas devolvidas", group: "Geral", value: t.refunded + t.chargebacks, format: int, sub: "reembolsos + chargebacks" },
      { key: "taxaReembolso", label: "Taxa de Reembolso", group: "Geral", value: (div(t.refunded, t.sales + t.refunded) ?? 0) * 100, format: (n) => `${num2(n)}%`, sub: "reembolsadas \u00f7 vendas" },
      { key: "chargebackValor", label: "Chargeback (valor)", group: "Geral", value: t.chargebackUsd ?? 0, format: (n) => usd(n), sub: `${t.chargebacks} caso(s)` },
      { key: "arpu", label: "ARPU", group: "Geral", value: div(t.revenueUsd, t.sales) ?? 0, format: (n) => (t.sales ? usd(n) : "N/A"), sub: "receita por comprador" },
      { key: "vendasPagamento", label: "Vendas / Pagamento", group: "Geral", value: 0, format: int, sub: "", kind: "widget" },
      { key: "faturamentoProduto", label: "Faturamento / Produto", group: "Geral", value: 0, format: int, sub: "", kind: "widget" },
      { key: "vendasFonte", label: "Vendas / Fonte", group: "Geral", value: 0, format: int, sub: "", kind: "widget" },
      { key: "vendasSrc", label: "Vendas / Src", group: "Geral", value: 0, format: int, sub: "", kind: "widget" },
      { key: "vendasPosicionamento", label: "Vendas / Posicionamento", group: "Geral", value: 0, format: int, sub: "", kind: "widget" },
      { key: "gastosAdicionais", label: "Gastos adicionais", group: "Geral", value: t.expenses + t.extraFees, format: brl, sub: "despesas + taxas extras" },
      { key: "leads", label: "Leads", group: "Geral", value: t.leads ?? 0, format: int, sub: "evento Lead do pixel" },
      { key: "custoLead", label: "Custo por Lead", group: "Geral", value: div(t.spend, t.leads ?? 0) ?? 0, format: (n) => ((t.leads ?? 0) ? brl(n) : "N/A"), sub: "gasto \u00f7 leads" },
      // ---- Utmify: Gráficos Avançados ----
      { key: "vendasPais", label: "Vendas / País", group: "Gráficos Avançados", value: 0, format: int, sub: "", kind: "widget" },
      { key: "vendasHorario", label: "Vendas / Horário", group: "Gráficos Avançados", value: 0, format: int, sub: "", kind: "widget" },
      { key: "lucroHorario", label: "Lucro / Horário", group: "Gráficos Avançados", value: 0, format: int, sub: "", kind: "widget" },
      { key: "vendasDia", label: "Vendas / Dia", group: "Gráficos Avançados", value: 0, format: int, sub: "", kind: "widget" },
      { key: "funilConversao", label: "Funil de Conversão", group: "Gráficos Avançados", value: 0, format: int, sub: "", kind: "widget" },
      { key: "fatInvLucroHora", label: "Faturamento x Investimento x Lucro por Hora", group: "Gráficos Avançados", value: 0, format: int, sub: "", kind: "widget" },
      // ---- Utmify: Impostos ----
      { key: "impostoGeral", label: "Imposto", group: "Impostos", value: t.extraFees, format: brl, sub: "taxas/impostos cadastrados" },
      { key: "impostoMeta", label: "Imposto Meta Ads", group: "Impostos", value: t.tax, format: brl, sub: `${num2(taxRate * 100)}% do gasto` },
      { key: "impostoTotal", label: "Imposto Total", group: "Impostos", value: t.tax + t.extraFees, format: brl, sub: "Meta + taxas cadastradas" },
      { key: "taxas", label: "Taxas", group: "Impostos", value: t.extraFees, format: brl, sub: "aba Taxas" },
      // ---- Utmify: WhatsApp (sem integração ainda: 0 honesto) ----
      { key: "whatsConversas", label: "Conversas (WhatsApp)", group: "WhatsApp", value: 0, format: int, sub: "sem integração WhatsApp ainda" },
      { key: "whatsCustoConversa", label: "Custo por Conversa", group: "WhatsApp", value: 0, format: () => "\u2014", sub: "sem integração WhatsApp ainda" },
      { key: "whatsCustoLead", label: "Custo por Lead (WhatsApp)", group: "WhatsApp", value: 0, format: () => "\u2014", sub: "sem integração WhatsApp ainda" },
      // ---- Utmify: Recorrência (sem assinaturas: 0 honesto) ----
      { key: "mrr", label: "MRR", group: "Recorrência", value: 0, format: brl, sub: "sem produto recorrente" },
      { key: "arr", label: "ARR", group: "Recorrência", value: 0, format: brl, sub: "sem produto recorrente" },
      { key: "arpuRecorrencia", label: "ARPU Recorrência", group: "Recorrência", value: 0, format: () => "\u2014", sub: "sem assinantes" },
      { key: "churn", label: "Taxa Churn", group: "Recorrência", value: 0, format: () => "\u2014", sub: "sem assinantes" },
      { key: "takeRate", label: "Take Rate Plano", group: "Recorrência", value: 0, format: () => "\u2014", sub: "sem plano recorrente" },
      { key: "assinantes", label: "Assinantes Ativos", group: "Recorrência", value: 0, format: int, sub: "sem produto recorrente" },
    ];
    const DEFAULT_CARDS = ["faturamento", "gasto", "lucro", "roas", "vendas", "cpa", "pendentes", "aprovacao"];
    const selectedKeys = (resumoLayout[dashboard]?.length ? resumoLayout[dashboard]! : DEFAULT_CARDS)
      .filter((k) => ALL_CARDS.some((c) => c.key === k));
    const cards = selectedKeys.map((k) => ALL_CARDS.find((c) => c.key === k)!).filter(Boolean);
    const accentCls: Record<string, string> = {
      primary: "border-l-primary", violet: "border-l-violet-500", sky: "border-l-sky-500",
      emerald: "border-l-emerald-500", amber: "border-l-amber-500", rose: "border-l-rose-500",
    };
    const accent = accentCls[resumoLayout.accent ?? "primary"] ?? accentCls.primary;
    const moveCard = (key: string, dir: -1 | 1) => {
      const arr = [...selectedKeys]; const i = arr.indexOf(key); const j = i + dir;
      if (i < 0 || j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      saveResumoLayout({ ...resumoLayout, [dashboard]: arr });
    };
    const reorderCard = (fromKey: string, toKey: string) => {
      if (fromKey === toKey) return;
      const arr = [...selectedKeys];
      const from = arr.indexOf(fromKey); const to = arr.indexOf(toKey);
      if (from < 0 || to < 0) return;
      arr.splice(from, 1); arr.splice(to, 0, fromKey);
      saveResumoLayout({ ...resumoLayout, [dashboard]: arr });
    };
    const toggleCard = (key: string) => {
      const arr = selectedKeys.includes(key) ? selectedKeys.filter((k) => k !== key) : [...selectedKeys, key];
      saveResumoLayout({ ...resumoLayout, [dashboard]: arr });
    };
    const bumpsTotal = data.bumps.reduce((a, b) => ({ sales: a.sales + b.sales, revenueUsd: a.revenueUsd + b.revenueUsd }), { sales: 0, revenueUsd: 0 });
    const funnel = [
      { label: "Cliques", value: t.clicks }, { label: "Vis. Página", value: t.pageViews },
      { label: "ICs", value: t.ic }, { label: "Vendas Inic.", value: t.pending + t.sales },
      { label: "Vendas Apr.", value: t.sales },
    ];
    const funnelColor = resumoLayout.funnelColors?.[dashboard] ?? FUNNEL_PRESETS[0];
    const previewFunnelColor = (c: { from: string; to: string }) =>
      setResumoLayout({ ...resumoLayout, funnelColors: { ...resumoLayout.funnelColors, [dashboard]: c } });
    const funnelColorPanel = (
      <div className="space-y-3 rounded-xl border border-slate-600 bg-slate-900/60 p-3 text-white">
        <div className="text-sm font-semibold">Cor do funil — {dashboard === "fatias" ? "FATIAS DE BOLO 01" : "Principal"}</div>
        <div className="flex flex-wrap gap-2">
          {FUNNEL_PRESETS.map((preset) => (
            <button key={preset.label} type="button" title={preset.label} aria-label={`Cor do funil ${preset.label}`}
              onClick={() => previewFunnelColor({ from: preset.from, to: preset.to })}
              className={`h-9 w-14 rounded-lg border-2 ${funnelColor.from === preset.from && funnelColor.to === preset.to ? "border-white" : "border-transparent"}`}
              style={{ background: `linear-gradient(90deg, ${preset.from}, ${preset.to})` }} />
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="space-y-1"><span className="block text-slate-300">Cor inicial</span>
            <span className="flex items-center gap-2">
              <input type="color" value={funnelColor.from} aria-label="Cor inicial do funil"
                onChange={(e) => previewFunnelColor({ ...funnelColor, from: e.target.value })}
                className="h-9 w-12 cursor-pointer rounded border border-slate-600 bg-transparent" />
              <span className="font-mono uppercase">{funnelColor.from}</span></span></label>
          <label className="space-y-1"><span className="block text-slate-300">Cor final</span>
            <span className="flex items-center gap-2">
              <input type="color" value={funnelColor.to} aria-label="Cor final do funil"
                onChange={(e) => previewFunnelColor({ ...funnelColor, to: e.target.value })}
                className="h-9 w-12 cursor-pointer rounded border border-slate-600 bg-transparent" />
              <span className="font-mono uppercase">{funnelColor.to}</span></span></label>
          <span className="ml-auto flex gap-1.5">
            <Button size="sm" variant="outline" onClick={() => {
              if (funnelColorSnapshot) previewFunnelColor(funnelColorSnapshot);
              setShowFunnelColor(false);
            }}>Cancelar</Button>
            <Button size="sm" onClick={() => { saveResumoLayout(resumoLayout); setShowFunnelColor(false); toast.success("Cor do funil salva."); }}>
              Salvar cor</Button>
          </span>
        </div>
        <p className="text-[11px] text-slate-400">A prévia muda na hora no funil; Salvar grava na sua conta para este dashboard.</p>
      </div>
    );
    const goalRev = Number(prefs?.daily_goal_revenue) || 0;
    const goalProfit = Number(prefs?.daily_goal_profit) || 0;

    const listWidget = (rows: { name: string; sales: number; revenueUsd: number }[], empty: string) => (
      <div className="mt-2 space-y-1">
        {rows.length === 0 && <p className="text-xs text-muted-foreground">{empty}</p>}
        {rows.slice(0, 8).map((r) => {
          const max = Math.max(1, ...rows.map((x) => x.sales));
          return (
            <div key={r.name} className="text-xs">
              <div className="flex justify-between gap-2"><span className="truncate font-medium">{r.name}</span>
                <span>{r.sales} venda(s) · <strong>{usd(r.revenueUsd)}</strong></span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${(r.sales / max) * 100}%` }} /></div>
            </div>); })}
      </div>);
    const hourBars = (vals: { label: string; value: number; display: string }[]) => {
      const max = Math.max(1, ...vals.map((v) => Math.abs(v.value)));
      return (
        <div className="mt-2 flex h-24 items-end gap-1">
          {vals.map((v) => (
            <div key={v.label} className="flex flex-1 flex-col items-center gap-1" title={`${v.label}: ${v.display}`}>
              <div className={`w-full rounded-t ${v.value < 0 ? "bg-red-500" : "bg-primary"}`}
                style={{ height: `${Math.max(3, (Math.abs(v.value) / max) * 72)}px` }} />
              <span className="text-[9px] text-muted-foreground">{v.label}</span>
            </div>))}
        </div>);
    };
    const spendPerHour = t.spend / 24;
    const renderWidget = (key: string) => {
      switch (key) {
        case "metaFaturamento": return goalRev > 0
          ? <div className="mt-2"><GoalBar label={`${brl(t.revenueBrl)} de ${brl(goalRev)}`} ratio={t.revenueBrl / goalRev} /></div>
          : <p className="mt-2 text-xs text-muted-foreground">Defina a meta diária de faturamento na aba Taxas.</p>;
        case "metaLucro": return goalProfit > 0
          ? <div className="mt-2"><GoalBar label={`${brl(t.profit)} de ${brl(goalProfit)}`} ratio={t.profit / goalProfit} /></div>
          : <p className="mt-2 text-xs text-muted-foreground">Defina a meta diária de lucro na aba Taxas.</p>;
        case "vendasProduto": return listWidget(data.byProduct.map((x) => ({ name: x.product, sales: x.sales, revenueUsd: x.revenueUsd })), "Sem vendas no período.");
        case "faturamentoProduto": return listWidget([...data.byProduct].sort((a, b) => b.revenueUsd - a.revenueUsd).map((x) => ({ name: x.product, sales: x.sales, revenueUsd: x.revenueUsd })), "Sem faturamento no período.");
        case "vendasPagamento": return listWidget(data.byPayment ?? [], "N/A — pagamento vem no webhook.");
        case "vendasFonte": return listWidget(data.bySource.map((x) => ({ name: x.name, sales: x.sales, revenueUsd: x.revenueUsd })), "Sem UTM no período.");
        case "vendasSrc": return listWidget(data.bySrc ?? [], "Sem src no período.");
        case "vendasPosicionamento": return listWidget(data.byPlacement ?? [], "Sem posicionamento (utm_content) no período.");
        case "vendasPais": return <SalesGlobe rows={data.byCountry ?? []} hideValues={resumoLayout.hideValues} />;
        case "vendasHorario": return hourBars(data.byHour.filter((h) => h.hour % 2 === 0).map((h) => ({ label: `${h.hour}h`, value: h.sales, display: `${h.sales} venda(s)` })));
        case "lucroHorario": return (<>{hourBars(data.byHour.filter((h) => h.hour % 2 === 0).map((h) => {
            const v = h.revenueUsd * COTACAO_USD_BRL - spendPerHour * 2;
            return { label: `${h.hour}h`, value: v, display: brl(v) }; }))}
          <p className="text-[10px] text-muted-foreground">Receita da hora − gasto do período dividido por hora.</p></>);
        case "vendasDia": return hourBars(data.daily.slice(-14).map((d) => ({ label: d.date.slice(8), value: d.sales, display: `${d.date}: ${d.sales} venda(s)` })));
        case "funilConversao": return (
          <div className="mt-2"><ConversionFunnel stages={funnel} compact hideValues={resumoLayout.hideValues} from={funnelColor.from} to={funnelColor.to} /></div>);
        case "fatInvLucroHora": return (
          <div className="mt-2 space-y-1 text-xs">
            {data.byHour.filter((h) => h.sales > 0 || h.revenueUsd > 0).map((h) => {
              const rev = h.revenueUsd * COTACAO_USD_BRL;
              return <div key={h.hour} className="flex justify-between border-b py-1 last:border-0">
                <span className="font-medium">{h.hour}h</span><span>Fat. {brl(rev)}</span>
                <span>Inv. {brl(spendPerHour)}</span><strong className={rev - spendPerHour < 0 ? "text-red-500" : "text-emerald-600"}>Lucro {brl(rev - spendPerHour)}</strong></div>; })}
            {data.byHour.every((h) => h.sales === 0) && <p className="text-muted-foreground">Sem vendas por hora no período.</p>}
          </div>);
        default: return null;
      }
    };
    return (
      <div className="space-y-4">
        {showCustomize && (
          <Card className="space-y-3 border-primary/40 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">Você está editando esse dashboard para: Desktop</h3>
              <span className="text-xs text-muted-foreground">{dashboard === "fatias" ? "FATIAS DE BOLO 01" : "Principal"} \u00b7 adicione, remova e arraste os cards abaixo para movimentar.</span>
              <span className="ml-auto flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" onClick={() => saveResumoLayout({ ...resumoLayout, [dashboard]: DEFAULT_CARDS })}>
                  <RotateCcw className="mr-1 h-4 w-4" />Redefinir</Button>
                <Button size="sm" variant="outline" onClick={() => downloadCsv(`resumo-${dashboard}.json`, [[JSON.stringify(resumoLayout)]])}>Exportar</Button>
                <label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted">
                  Importar
                  <input type="file" accept=".json,application/json" className="hidden" onChange={async (e) => {
                    const f = e.target.files?.[0]; if (!f) return;
                    try { const parsed = JSON.parse((await f.text()).replace(/^"|"$/g, "").replace(/""/g, '"'));
                      saveResumoLayout(parsed); toast.success("Layout importado."); }
                    catch { toast.error("Arquivo de layout inválido."); }
                  }} />
                </label>
                <Button size="sm" variant="outline" onClick={() => { if (layoutSnapshot) saveResumoLayout(layoutSnapshot); setShowCustomize(false); }}>Cancelar</Button>
                <Button size="sm" onClick={() => { saveResumoLayout(resumoLayout); setShowCustomize(false); toast.success("Resumo salvo."); loadData(true); }}>Salvar</Button>
              </span>
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">No seu Resumo ({selectedKeys.length})</div>
              <div className="flex flex-wrap gap-1.5">
                {cards.map((c, i) => (
                  <span key={c.key} draggable
                    onDragStart={(e) => { setDragKey(c.key); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.key); }}
                    onDragEnd={() => { setDragKey(null); setDragOverKey(null); }}
                    onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDragOverKey(c.key); if (dragKey && dragKey !== c.key) reorderCard(dragKey, c.key); }}
                    onDrop={(e) => { e.preventDefault(); const from = e.dataTransfer.getData("text/plain") || dragKey; if (from) reorderCard(from, c.key); setDragKey(null); setDragOverKey(null); }}
                    className={`flex cursor-grab items-center gap-1 rounded-full border bg-primary/10 px-2 py-1 text-xs font-medium active:cursor-grabbing ${dragKey === c.key ? "opacity-40" : ""} ${dragOverKey === c.key && dragKey !== c.key ? "ring-2 ring-primary" : ""}`}>
                    <GripVertical className="pointer-events-none h-3.5 w-3.5 text-muted-foreground" /><span className="pointer-events-none">{c.label}</span>
                    <button type="button" aria-label={`Mover ${c.label} para trás`} disabled={i === 0} onClick={() => moveCard(c.key, -1)} className="disabled:opacity-30"><ChevronUp className="h-3.5 w-3.5 -rotate-90" /></button>
                    <button type="button" aria-label={`Mover ${c.label} para frente`} disabled={i === cards.length - 1} onClick={() => moveCard(c.key, 1)} className="disabled:opacity-30"><ChevronDown className="h-3.5 w-3.5 -rotate-90" /></button>
                    <button type="button" aria-label={`Remover ${c.label}`} onClick={() => toggleCard(c.key)}><Trash2 className="h-3.5 w-3.5 text-red-500" /></button>
                  </span>
                ))}
                {cards.length === 0 && <span className="text-sm text-muted-foreground">Nenhum cartão \u2014 adicione abaixo.</span>}
              </div>
            </div>
            {funnelColorPanel}
            {[...new Set(ALL_CARDS.map((c) => c.group))].map((g) => (
              <div key={g}>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g}</div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_CARDS.filter((c) => c.group === g).map((c) => {
                    const on = selectedKeys.includes(c.key);
                    return (
                      <button key={c.key} type="button" onClick={() => toggleCard(c.key)}
                        className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                        {on ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}{c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>
        )}
        {(data.unlinkedSpend ?? 0) > 0 && (
          <div role="alert" className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
            <strong>Gasto fora deste dashboard: {brl(data.unlinkedSpend ?? 0)}</strong>
            {` em campanhas da conta não vinculadas aqui${data.unlinkedCampaigns?.length ? ` (${data.unlinkedCampaigns.join(", ")})` : ""}. O gasto acima soma só as campanhas vinculadas; no Gerenciador, a conta toda inclui esse valor.`}
          </div>
        )}
        {data.metaError && (() => {
          const rateLimited = /\(#80004|\(#17\)|\(#4\)|too many calls|rate.?limit|request limit reached/i.test(data.metaError);
          const since = data.metaFetchedAt ? ` (de ${new Date(data.metaFetchedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })})` : "";
          return (
            <div role="alert" className={`rounded-xl border p-3 text-sm ${rateLimited ? "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300" : "border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300"}`}>
              {rateLimited ? (
                <><strong>Meta limitou as consultas por alguns minutos.</strong>
                {data.metaStale
                  ? ` Mostrando os últimos números bons${since} — gasto, cliques e visitas não foram zerados. Volta sozinho, sem precisar fazer nada.`
                  : " Os números do Meta voltam sozinhos em alguns minutos, sem precisar fazer nada."}</>
              ) : (
                <><strong>Meta Ads: {data.metaError}</strong>
                {data.metaStale
                  ? ` Mostrando os últimos números bons do Meta${since} — gasto, cliques e visitas não foram zerados.`
                  : " Gasto, cliques e visitas do Meta podem estar incompletos neste momento."}</>
              )}
            </div>
          );
        })()}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map((c, i) => (
            <Card key={`${c.key}-${selectedKeys.indexOf(c.key)}`} data-card-key={c.key}
              draggable={showCustomize}
              onDragStart={(e) => { setDragKey(c.key); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.key); }}
              onDragEnd={() => { setDragKey(null); setDragOverKey(null); }}
              onDragOver={(e) => { if (showCustomize) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDragOverKey(c.key); if (dragKey && dragKey !== c.key) reorderCard(dragKey, c.key); } }}
              onDrop={(e) => { e.preventDefault(); const from = e.dataTransfer.getData("text/plain") || dragKey; if (from) reorderCard(from, c.key); setDragKey(null); setDragOverKey(null); }}
              className={`relative border-l-4 p-4 ${accent} ${c.key === "vendasPais" ? "col-span-2 lg:col-span-4" : c.kind === "widget" ? "col-span-2" : ""} ${showCustomize ? "cursor-grab ring-1 ring-dashed ring-primary/40 active:cursor-grabbing" : ""} ${dragKey === c.key ? "opacity-40" : ""} ${dragOverKey === c.key && dragKey !== c.key ? "ring-2 ring-primary" : ""}`}
              style={c.kind === "widget" ? undefined : { animation: `card-in .5s ${i * 60}ms both` }}>
              {showCustomize && (
                <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                  <GripVertical className="h-3.5 w-3.5" />arraste</span>)}
              {showCustomize && (
                <button type="button" aria-label={`Remover ${c.label}`} onClick={() => toggleCard(c.key)}
                  className="absolute right-2 top-2 rounded-full bg-red-500/15 p-1 text-red-600 hover:bg-red-500/25">
                  <Trash2 className="h-3.5 w-3.5" /></button>)}
              <div className={`text-xs uppercase tracking-wide text-muted-foreground ${showCustomize ? "pl-16" : ""}`}>{c.label}</div>
              {c.kind === "widget" ? renderWidget(c.key) : (<>
                <div className="text-xl font-bold">{resumoLayout.hideValues ? "\u2022\u2022\u2022\u2022" : <CountUp value={c.value} format={c.format} />}</div>
                <div className="text-xs text-muted-foreground">{resumoLayout.hideValues ? "" : c.sub}</div></>)}
            </Card>
          ))}
        </div>

        {(goalRev > 0 || goalProfit > 0) && (
          <Card className="space-y-2 p-4">
            <h3 className="font-semibold">Metas diárias</h3>
            {goalRev > 0 && <GoalBar label={`Faturamento ${brl(t.revenueBrl)} de ${brl(goalRev)}`} ratio={t.revenueBrl / goalRev} />}
            {goalProfit > 0 && <GoalBar label={`Lucro ${brl(t.profit)} de ${brl(goalProfit)}`} ratio={t.profit / goalProfit} />}
          </Card>
        )}

        <Card className="border-slate-700 bg-slate-800 p-4 text-white">
          <div className="mb-1 flex items-center gap-2">
            <h3 className="font-semibold">Funil de Conversão (Meta Ads)</h3>
            <span className="ml-auto flex items-center gap-2 text-xs text-slate-300">
              <span className={`h-2 w-2 rounded-full ${liveStatus === "ao vivo" ? "animate-pulse bg-emerald-400" : "bg-amber-400"}`} />
              {liveStatus === "ao vivo" ? "Tempo real" : "Atualizando a cada 5s"}
              <button type="button" title="Definir cor do funil" aria-label="Definir cor do funil"
                onClick={() => { if (!showFunnelColor) setFunnelColorSnapshot(funnelColor); setShowFunnelColor((v) => !v); }}
                className={`rounded-full p-1.5 hover:bg-white/15 ${showFunnelColor ? "bg-white/20" : ""}`}>
                <Palette className="h-4 w-4" /></button>
              <span title="Percentuais relativos à maior etapa entre Cliques e Vis. Página (100% nela, igual à Utmify). Cliques e Vis. Página (landing page views) do Meta Ads; ICs = pedidos Hotmart iniciados (pendentes + aprovados); vendas da Hotmart. Pixel próprio é métrica separada e não entra no funil.">
                <Info className="h-4 w-4 text-slate-400" />
              </span>
            </span>
          </div>
          {showFunnelColor && <div className="mb-3">{funnelColorPanel}</div>}
          <ConversionFunnel stages={funnel} hideValues={resumoLayout.hideValues} from={funnelColor.from} to={funnelColor.to} />
          <p className="mt-1 text-xs text-slate-400">
            Custo por visita {moneyOrDash(div(t.spend, t.pageViews))} · custo por IC {moneyOrDash(div(t.spend, t.ic))}
            <span className="block">Fonte: cliques e Vis. Página do Meta Ads (landing page views) · ICs e vendas da Hotmart (pedidos iniciados) · pixel próprio ({t.pixelPageViews ?? 0} visitas, {t.pixelIc ?? 0} IC) é métrica separada, fora do funil · eventos de teste não contam</span>
          </p>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">

          <Card className="p-4">
            <h3 className="mb-3 font-semibold">Vendas por produto {dashboard === "fatias" && "(FATIAS DE BOLO 01)"}</h3>
            {data.byProduct.map((p) => (
              <div key={p.product} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${p.kind === "order_bump" ? "bg-violet-500/15 text-violet-600" : p.kind === "upsell_downsell" ? "bg-sky-500/15 text-sky-600" : "bg-emerald-500/15 text-emerald-600"}`}>
                  {KIND_LABEL[p.kind]}
                </span>
                <span className="flex-1 font-medium">{p.product}</span>
                <span>{p.sales} venda(s)</span>
                <strong>{usd(p.revenueUsd)}</strong>
                <span className="text-xs text-muted-foreground">≈ {brl(p.revenueUsd * COTACAO_USD_BRL)}</span>
              </div>
            ))}
            {dashboard === "fatias" && (
              <div className="mt-3 rounded-xl bg-violet-500/10 p-3 text-sm">
                <strong>Order bumps no total:</strong> {bumpsTotal.sales} venda(s) · {usd(bumpsTotal.revenueUsd)} ≈ {brl(bumpsTotal.revenueUsd * COTACAO_USD_BRL)}
                {" "}— já somados no faturamento e no lucro, rastreados separados do produto principal.
              </div>
            )}
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h3 className="mb-3 font-semibold">Vendas por fonte (UTM)</h3>
            {data.bySource.length === 0 && <p className="text-sm text-muted-foreground">Sem eventos com UTM no período. Cole o script de UTM nas páginas (aba Integrações).</p>}
            {data.bySource.map((s) => (
              <div key={s.name} className="flex justify-between border-b py-2 text-sm last:border-0">
                <span className="font-medium">{s.name}</span>
                <span>{s.sales} venda(s) · {s.pending} pendente(s) · <strong>{usd(s.revenueUsd)}</strong></span>
              </div>
            ))}
            <h3 className="mb-2 mt-4 font-semibold">Vendas por pagamento</h3>
            {(data.byPayment ?? []).length === 0 && <p className="text-sm text-muted-foreground">N/A — pagamento vem no webhook quando a plataforma envia.</p>}
            {(data.byPayment ?? []).map((x) => (
              <div key={x.name} className="flex justify-between border-b py-2 text-sm last:border-0">
                <span className="font-medium">{x.name}</span><span>{x.sales} venda(s) · <strong>{usd(x.revenueUsd)}</strong></span>
              </div>))}
            <h3 className="mb-2 mt-4 font-semibold">Vendas por país</h3>
            {(data.byCountry ?? []).length === 0 && <p className="text-sm text-muted-foreground">N/A — país vem no webhook quando a plataforma envia.</p>}
            {(data.byCountry ?? []).map((x) => (
              <div key={x.name} className="flex justify-between border-b py-2 text-sm last:border-0">
                <span className="font-medium">{x.name}</span><span>{x.sales} venda(s) · <strong>{usd(x.revenueUsd)}</strong></span>
              </div>))}
            <h3 className="mb-2 mt-4 font-semibold">Vendas por dia da semana</h3>
            {(data.byWeekday ?? []).map((x) => (
              <div key={x.name} className="flex justify-between border-b py-2 text-sm last:border-0">
                <span className="font-medium">{x.name}</span><span>{x.sales} venda(s) · <strong>{usd(x.revenueUsd)}</strong></span>
              </div>))}
          </Card>
          <Card className="p-4">
            <h3 className="mb-3 font-semibold">Vendas por horário</h3>
            <div className="flex h-28 items-end gap-1">
              {data.byHour.map((h) => {
                const max = Math.max(1, ...data.byHour.map((x) => x.sales));
                return (
                  <div key={h.hour} className="flex flex-1 flex-col items-center gap-1" title={`${h.hour}h: ${h.sales} venda(s)`}>
                    <div className="w-full rounded-t bg-primary/80" style={{ height: `${(h.sales / max) * 100}%`, minHeight: h.sales ? 6 : 2 }} />
                    <span className="text-[9px] text-muted-foreground">{h.hour}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Horário de Brasília, vendas aprovadas via webhook.</p>
          </Card>
        </div>
        <p className="text-xs text-muted-foreground">
          Lucro = faturamento Hotmart − gasto − imposto Meta ({pct(taxRate)})
          {t.extraFees ? ` − taxas ${brl(t.extraFees)}` : ""}{t.productCosts ? ` − custo de produtos ${brl(t.productCosts)}` : ""}
          {t.expenses ? ` − despesas ${brl(t.expenses)}` : ""}. Cotação R$ {COTACAO_USD_BRL.toFixed(2)}/US$.
          {data.source === "fallback" ? ` Gasto dos dados gravados${data.metaError ? ` — Meta: ${data.metaError}` : ""}.` : " Gasto ao vivo do Meta (campanhas vinculadas)."}
          {data.linkedCampaigns?.length ? ` Vinculadas: ${data.linkedCampaigns.map((c) => c.name).join(" · ")}.` : " Sem campanhas do Meta vinculadas."}
        </p>
      </div>
    );
  }

  // ---------- Meta ----------
  function renderMeta() {
    return <MetaDashboard taxRate={taxRate} onToken={setTokenConfigured} period={period} onPeriodChange={setPeriod}
      customFrom={customFrom} customTo={customTo} onCustomChange={(f, t) => { setCustomFrom(f); setCustomTo(t); }} />;
  }

  // ---------- UTMs ----------
  const [utmGroup, setUtmGroup] = useState("utm_campaign");
  function renderUtms() {
    const keyOf = (e: EventRow) => (e[utmGroup as keyof EventRow] as string | null) || "Sem UTM";
    const map = new Map<string, { name: string; sales: number; revenueUsd: number; pending: number; refunded: number }>();
    for (const e of events) {
      const k = keyOf(e);
      const cur = map.get(k) ?? { name: k, sales: 0, revenueUsd: 0, pending: 0, refunded: 0 };
      if (e.event_type === "PURCHASE_APPROVED") { cur.sales += 1; cur.revenueUsd += e.currency === "USD" ? Number(e.value) || 0 : 0; }
      if (IC_EVENTS.includes(e.event_type)) cur.pending += 1;
      if (e.event_type === "PURCHASE_REFUNDED") cur.refunded += 1;
      map.set(k, cur);
    }
    const list = [...map.values()].sort((a, b) => b.revenueUsd - a.revenueUsd);
    return (
      <div className="space-y-4">
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <label className="text-xs font-medium text-muted-foreground">Agrupar por
            <select value={utmGroup} onChange={(e) => setUtmGroup(e.target.value)} className={`${selectCls} mt-1`}>
              {["utm_campaign", "utm_source", "utm_medium", "utm_content", "utm_term", "sck", "payment_type", "country"].map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <Button size="sm" variant="secondary" onClick={() => downloadCsv("utms.csv",
            [["Nome", "Vendas", "Faturamento US$", "Ticket médio US$", "Pendentes", "Reembolsadas", "Taxa reembolso"],
             ...list.map((r) => [r.name, r.sales, r.revenueUsd.toFixed(2), r.sales ? (r.revenueUsd / r.sales).toFixed(2) : "0", r.pending, r.refunded, r.sales ? pct(r.refunded / r.sales) : "0%"])])}>
            <Download className="mr-1 h-4 w-4" />Exportar CSV
          </Button>
        </Card>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] border-collapse">
            <thead className="border-b bg-muted/40"><tr>
              <th className={th}>Nome</th><th className={th}>Vendas</th><th className={th}>Faturamento</th>
              <th className={th}>Ticket médio</th><th className={th}>Pendentes</th><th className={th}>Reembolsadas</th><th className={th}>Taxa reembolso</th>
            </tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.name} className="border-b last:border-0">
                  <td className={`${td} max-w-[320px] truncate font-medium`} title={r.name}>{r.name}</td>
                  <td className={td}>{r.sales}</td><td className={td}>{usd(r.revenueUsd)}</td>
                  <td className={td}>{r.sales ? usd(r.revenueUsd / r.sales) : "—"}</td>
                  <td className={td}>{r.pending}</td><td className={td}>{r.refunded}</td>
                  <td className={td}>{r.sales ? pct(r.refunded / r.sales) : "—"}</td>
                </tr>
              ))}
              {list.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-muted-foreground">Sem eventos no período. As UTMs chegam com as vendas do webhook (script em Integrações).</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
    );
  }

  // ---------- Pedidos / Eventos ----------
  const [pedidoStatus, setPedidoStatus] = useState("todos");
  const [pedidoBusca, setPedidoBusca] = useState("");
  const [pedidoAberto, setPedidoAberto] = useState<string | null>(null);
  function renderPedidos() {
    const list = events.filter((e) =>
      (pedidoStatus === "todos" || e.event_type === pedidoStatus) &&
      (!pedidoBusca || `${e.transaction} ${e.buyer_name ?? ""} ${e.product_name ?? ""}`.toLowerCase().includes(pedidoBusca.toLowerCase())));
    return (
      <div className="space-y-4">
        <Card className="grid gap-3 p-4 sm:grid-cols-3">
          <label className="text-xs font-medium text-muted-foreground">Status
            <select value={pedidoStatus} onChange={(e) => setPedidoStatus(e.target.value)} className={`${selectCls} mt-1`}>
              <option value="todos">Todos</option>
              {Object.entries(EVENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-muted-foreground">Buscar (pedido, cliente, produto)
            <input value={pedidoBusca} onChange={(e) => setPedidoBusca(e.target.value)} className={`${selectCls} mt-1`} placeholder="Buscar…" />
          </label>
          <div className="flex items-end">
            <Button size="sm" variant="secondary" onClick={() => downloadCsv("pedidos.csv",
              [["Status", "Pedido", "Data", "Cliente", "Produto", "Tipo", "Valor", "Moeda", "UTM Source", "UTM Campaign", "UTM Content"],
               ...list.map((e) => [EVENT_LABEL[e.event_type] ?? e.event_type, e.transaction, timeOf(e.event_at ?? e.created_at),
                 e.buyer_name ?? "", e.product_name ?? "", KIND_LABEL[classifyProduct(e.product_name).kind],
                 e.value ?? "", e.currency ?? "", e.utm_source ?? "", e.utm_campaign ?? "", e.utm_content ?? ""])])}>
              <Download className="mr-1 h-4 w-4" />Exportar pedidos
            </Button>
          </div>
        </Card>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[980px] border-collapse">
            <thead className="border-b bg-muted/40"><tr>
              <th className={th}>Status</th><th className={th}>Pedido</th><th className={th}>Data</th>
              <th className={th}>Cliente</th><th className={th}>Produto</th><th className={th}>Valor líquido</th>
              <th className={th}>UTM Campaign</th><th className={th}>Detalhes</th>
            </tr></thead>
            <tbody>
              {list.map((e) => {
                const kind = classifyProduct(e.product_name).kind;
                return (
                  <Fragment key={e.id}>
                    <tr className="border-b last:border-0">
                      <td className={td}><EventBadge type={e.event_type} /></td>
                      <td className={td}>{e.transaction}</td>
                      <td className={td}>{timeOf(e.event_at ?? e.created_at)}</td>
                      <td className={td}>{e.buyer_name ?? "—"}<div className="text-xs text-muted-foreground">{e.buyer_email_masked ?? ""}</div></td>
                      <td className={`${td} max-w-[240px]`}>
                        <div className="truncate font-medium" title={e.product_name ?? ""}>{e.product_name ?? "—"}</div>
                        <span className="text-[11px] font-semibold text-violet-600">{kind === "order_bump" ? "ORDER BUMP" : kind === "upsell_downsell" ? "UPSELL/DOWNSELL" : ""}</span>
                      </td>
                      <td className={td}>{e.value !== null ? (e.currency === "USD" ? `${usd(e.value)} ≈ ${brl(e.value * COTACAO_USD_BRL)}` : brl(e.value)) : "—"}</td>
                      <td className={`${td} max-w-[200px] truncate`} title={e.utm_campaign ?? ""}>{e.utm_campaign ?? "Sem UTM"}</td>
                      <td className={td}>
                        <Button size="sm" variant="ghost" onClick={() => setPedidoAberto(pedidoAberto === e.id ? null : e.id)}>Ver</Button>
                      </td>
                    </tr>
                    {pedidoAberto === e.id && (
                      <tr key={`${e.id}-d`} className="border-b bg-muted/30">
                        <td colSpan={8} className="px-3 py-3 text-xs text-muted-foreground">
                          utm_source: {e.utm_source ?? "—"} · utm_medium: {e.utm_medium ?? "—"} · utm_content: {e.utm_content ?? "—"} ·
                          utm_term: {e.utm_term ?? "—"} · sck: {e.sck ?? "—"} · status: {e.status ?? "—"} · pagamento: {e.payment_type ?? "N/A"} · país: {e.country ?? "N/A"}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {list.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-sm text-muted-foreground">Nenhum pedido no período/filtro. Pedidos chegam em tempo real pelo webhook, incluindo order bumps.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
    );
  }

  function renderEventos() {
    const counts = [
      { label: "IC (aguardando pagamento)", value: events.filter((e) => IC_EVENTS.includes(e.event_type)).length },
      { label: "Vendas aprovadas", value: events.filter((e) => e.event_type === "PURCHASE_APPROVED").length },
      { label: "Compras completas", value: events.filter((e) => e.event_type === "PURCHASE_COMPLETE").length },
      { label: "Canceladas", value: events.filter((e) => ["PURCHASE_CANCELED", "PURCHASE_CANCELLED"].includes(e.event_type)).length },
      { label: "Reembolsadas", value: events.filter((e) => e.event_type === "PURCHASE_REFUNDED").length },
      { label: "Chargeback", value: events.filter((e) => e.event_type === "PURCHASE_CHARGEBACK").length },
    ];
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {counts.map((c) => (
            <Card key={c.label} className="p-4">
              <div className={`text-xs uppercase tracking-wide text-muted-foreground ${showCustomize ? "pl-16" : ""}`}>{c.label}</div>
              <div className="text-2xl font-bold">{c.value}</div>
            </Card>
          ))}
        </div>
        {renderPixelEvents()}
        <Card className="p-4">
          <h3 className="mb-2 flex items-center gap-2 font-semibold"><Radio className="h-4 w-4" />Eventos recebidos em tempo real<span className={`ml-1 flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${liveStatus === "ao vivo" ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}><span className={`h-1.5 w-1.5 rounded-full ${liveStatus === "ao vivo" ? "animate-pulse bg-emerald-500" : "bg-amber-500"}`} />{liveStatus === "ao vivo" ? "Ao vivo" : "Atualizando a cada 5s"}</span></h3>
          {events.length === 0 && <p className="text-sm text-muted-foreground">Nenhum evento ainda. O webhook já está ativo na Hotmart; o próximo IC ou venda aparece aqui na hora.</p>}
          {events.slice(0, 100).map((e) => (
            <div key={e.id} className={`flex flex-wrap items-center gap-2 border-b px-2 py-2 text-sm last:border-0 ${liveIds.has(`hm:${e.id}`) ? "animate-pulse rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/40" : ""}`}>
              <span className="text-muted-foreground">{timeOf(e.event_at ?? e.created_at)}</span>
              <EventBadge type={e.event_type} />
              <span className="font-medium">{e.product_name ?? "Produto"}</span>
              {classifyProduct(e.product_name).kind === "order_bump" && <span className="text-[11px] font-semibold text-violet-600">ORDER BUMP</span>}
              {e.value !== null && <span>{e.currency === "USD" ? `${usd(e.value)} ≈ ${brl(e.value * COTACAO_USD_BRL)}` : brl(e.value)}</span>}
              {e.utm_campaign && <span className="truncate text-xs text-muted-foreground">{e.utm_campaign}{e.utm_content ? ` · ${e.utm_content}` : ""}</span>}
            </div>
          ))}
        </Card>
      </div>
    );
  }

  function renderPixelEvents() {
    const list = data?.pixelEvents ?? [];
    return (
      <Card className="p-4">
        <h3 className="mb-2 font-semibold">Eventos enviados ao pixel Meta (CAPI)</h3>
        {list.length === 0 && <p className="text-sm text-muted-foreground">
          Nenhum evento de pixel ainda. Cadastre em Integrações &gt; Pixel e cole o código na página de vendas;
          PageView, ViewContent, InitiateCheckout e Purchase aparecem aqui com status de envio.</p>}
        {list.slice(0, 100).map((e) => (
          <div key={String(e.id)} className={`flex flex-wrap items-center gap-2 border-b px-2 py-2 text-sm last:border-0 ${liveIds.has(`px:${String(e.id)}`) ? "animate-pulse rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/40" : ""}`}>
            <span className="text-muted-foreground">{timeOf(String(e.created_at))}</span>
            <span className="font-medium">{String(e.event_name)}</span>
            <span className="text-xs text-muted-foreground">pixel {String(e.pixel_id ?? "—")}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${e.status === "sent" ? "bg-emerald-500/15 text-emerald-600" : e.status === "error" ? "bg-red-500/15 text-red-600" : "bg-muted text-muted-foreground"}`}>
              {e.status === "sent" ? "Enviado" : e.status === "error" ? "Erro" : String(e.status)}</span>
            <span className="truncate text-xs text-muted-foreground" title={String(e.detail ?? "")}>{String(e.detail ?? "")}</span>
          </div>
        ))}
      </Card>
    );
  }

  // ---------- Relatórios ----------
  const [reportGroup, setReportGroup] = useState("dia");
  function renderRelatorios() {
    const daily = data?.daily ?? [];
    const grouped = new Map<string, { label: string; revenueUsd: number; sales: number; spend: number; clicks: number; pageViews: number; ic: number }>();
    for (const d of daily) {
      const label = reportGroup === "mes" ? d.date.slice(0, 7)
        : reportGroup === "semana" ? `Semana de ${d.date}` : d.date;
      const key = reportGroup === "semana"
        ? (() => { const dt = new Date(`${d.date}T12:00:00Z`); dt.setUTCDate(dt.getUTCDate() - dt.getUTCDay()); return dt.toISOString().slice(0, 10); })()
        : label;
      const cur = grouped.get(key) ?? { label: reportGroup === "semana" ? `Semana de ${key}` : label, revenueUsd: 0, sales: 0, spend: 0, clicks: 0, pageViews: 0, ic: 0 };
      cur.revenueUsd += d.revenueUsd; cur.sales += d.sales; cur.spend += d.spend;
      cur.clicks += d.clicks; cur.pageViews += d.pageViews; cur.ic += d.ic;
      grouped.set(key, cur);
    }
    const list = [...grouped.values()];
    const rowCalc = (r: (typeof list)[number]) => {
      const revenueBrl = r.revenueUsd * COTACAO_USD_BRL;
      const profit = revenueBrl - r.spend * (1 + taxRate);
      return { revenueBrl, profit, roas: r.spend ? revenueBrl / r.spend : 0, cpa: r.sales ? r.spend / r.sales : null };
    };
    return (
      <div className="space-y-4">
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <label className="text-xs font-medium text-muted-foreground">Agrupar por
            <select value={reportGroup} onChange={(e) => setReportGroup(e.target.value)} className={`${selectCls} mt-1`}>
              <option value="dia">Dia</option><option value="semana">Semana</option><option value="mes">Mês</option>
            </select>
          </label>
          <Button size="sm" variant="secondary" onClick={() => downloadCsv("relatorio-traqueamento.csv",
            [["Data", "Faturamento US$", "Faturamento R$", "Gastos R$", "Lucro R$", "ROAS", "Vendas", "CPA R$", "Ticket US$", "Cliques", "Visitas", "IC"],
             ...list.map((r) => { const c = rowCalc(r); return [r.label, r.revenueUsd.toFixed(2), c.revenueBrl.toFixed(2), r.spend.toFixed(2), c.profit.toFixed(2), c.roas.toFixed(2), r.sales, c.cpa?.toFixed(2) ?? "", r.sales ? (r.revenueUsd / r.sales).toFixed(2) : "", r.clicks, r.pageViews, r.ic]; })])}>
            <Download className="mr-1 h-4 w-4" />Exportar CSV
          </Button>
        </Card>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] border-collapse">
            <thead className="border-b bg-muted/40"><tr>
              <th className={th}>Data</th><th className={th}>Faturamento</th><th className={th}>Gastos</th>
              <th className={th}>Lucro</th><th className={th}>ROAS</th><th className={th}>Margem</th>
              <th className={th}>Vendas</th><th className={th}>CPA</th><th className={th}>Ticket médio</th>
              <th className={th}>Cliques</th><th className={th}>Visitas</th><th className={th}>IC</th>
            </tr></thead>
            <tbody>
              {list.map((r) => { const c = rowCalc(r); return (
                <tr key={r.label} className="border-b last:border-0">
                  <td className={`${td} font-medium`}>{r.label}</td>
                  <td className={td}>{usd(r.revenueUsd)}<div className="text-xs text-muted-foreground">≈ {brl(c.revenueBrl)}</div></td>
                  <td className={td}>{brl(r.spend)}</td>
                  <td className={`${td} font-semibold ${c.profit < 0 ? "text-red-500" : "text-emerald-500"}`}>{brl(c.profit)}</td>
                  <td className={td}>{num2(c.roas)}</td>
                  <td className={td}>{c.revenueBrl ? pct(c.profit / c.revenueBrl) : "—"}</td>
                  <td className={td}>{r.sales}</td>
                  <td className={td}>{moneyOrDash(c.cpa)}</td>
                  <td className={td}>{r.sales ? usd(r.revenueUsd / r.sales) : "—"}</td>
                  <td className={td}>{r.clicks}</td><td className={td}>{r.pageViews}</td><td className={td}>{r.ic}</td>
                </tr> ); })}
              {list.length === 0 && <tr><td colSpan={12} className="px-3 py-8 text-center text-sm text-muted-foreground">Sem dados no período.</td></tr>}
            </tbody>
          </table>
        </Card>
        <ScheduledReports crud={crud} crudInsert={crudInsert} crudDelete={crudDelete} crudUpdate={crudUpdate} selectCls={selectCls} />
      </div>
    );
  }

  // ---------- CRUD genérico ----------
  async function crudInsert(table: string, values: Record<string, unknown>) {
    const supabase = createClient();
    const { error } = await supabase.from(table).insert({ workspace_id: workspaceId, ...values });
    if (error) { toast.error(`Não consegui salvar: ${error.message}`); return false; }
    toast.success("Salvo!"); loadCrud(table); loadData(); return true;
  }
  async function crudUpdate(table: string, id: string, values: Record<string, unknown>) {
    const supabase = createClient();
    const { error } = await supabase.from(table).update(values).eq("id", id);
    if (error) { toast.error(`Não consegui salvar: ${error.message}`); return false; }
    loadCrud(table); loadData(); return true;
  }
  async function crudDelete(table: string, id: string) {
    if (!window.confirm("Excluir este item?")) return;
    const supabase = createClient();
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) { toast.error(`Não consegui excluir: ${error.message}`); return; }
    toast.success("Excluído."); loadCrud(table); loadData();
  }
  const migrationNotice = crudError ? (
    <Card className="border-amber-500/40 p-3 text-sm">{crudError}</Card>
  ) : null;

  // ---------- Regras ----------
  const [ruleForm, setRuleForm] = useState({ name: "", level: "campaign", action: "pause", metric: "cpi", operator: ">", threshold: "", budget_percent: "20", period: "hoje", frequency_minutes: "60", logic: "E", metric2: "spend", operator2: ">", threshold2: "" });
  const [ruleResults, setRuleResults] = useState<Record<string, unknown>[] | null>(null);
  const [runningRules, setRunningRules] = useState(false);
  async function runRules(dryRun: boolean) {
    setRunningRules(true);
    try {
      const res = await fetch("/api/traqueamento/rules/run", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ dryRun }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao executar regras");
      setRuleResults(json.results ?? []);
      toast.success(json.dryRun ? "Avaliação concluída (dry-run, nada alterado no Facebook)." : "Regras executadas no Facebook.");
      loadCrud("tracking_rules"); loadCrud("tracking_rule_runs");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro nas regras"); }
    finally { setRunningRules(false); }
  }
  function renderRegras() {
    const rules = crud.tracking_rules ?? [];
    const runs = crud.tracking_rule_runs ?? [];
    const actionLabel: Record<string, string> = { pause: "Pausar", activate: "Ativar", budget_up: "Aumentar orçamento", budget_down: "Diminuir orçamento", duplicate: "Duplicar" };
    return (
      <div className="space-y-4">
        {migrationNotice}
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Nova regra (Meta)</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-medium text-muted-foreground">Nome
              <input value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} className={`${selectCls} mt-1`} placeholder="Ex.: Pausar CPI alto" /></label>
            <label className="text-xs font-medium text-muted-foreground">Aplicar a
              <select value={ruleForm.level} onChange={(e) => setRuleForm({ ...ruleForm, level: e.target.value })} className={`${selectCls} mt-1`}>
                <option value="campaign">Campanhas</option><option value="adset">Conjuntos</option><option value="ad">Anúncios</option></select></label>
            <label className="text-xs font-medium text-muted-foreground">Ação
              <select value={ruleForm.action} onChange={(e) => setRuleForm({ ...ruleForm, action: e.target.value })} className={`${selectCls} mt-1`}>
                {Object.entries(actionLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="text-xs font-medium text-muted-foreground">% orçamento
              <input type="number" value={ruleForm.budget_percent} onChange={(e) => setRuleForm({ ...ruleForm, budget_percent: e.target.value })} className={`${selectCls} mt-1`} /></label>
            <label className="text-xs font-medium text-muted-foreground">Métrica
              <select value={ruleForm.metric} onChange={(e) => setRuleForm({ ...ruleForm, metric: e.target.value })} className={`${selectCls} mt-1`}>
                {[["spend", "Gasto"], ["cpc", "CPC"], ["ctr", "CTR"], ["cpv", "CPV"], ["cpi", "CPI (custo por IC)"], ["cpa", "CPA"], ["roas", "ROAS"], ["roi", "ROI"], ["profit", "Lucro"], ["sales", "Vendas"], ["ic", "IC"]]
                  .map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="text-xs font-medium text-muted-foreground">Condição
              <select value={ruleForm.operator} onChange={(e) => setRuleForm({ ...ruleForm, operator: e.target.value })} className={`${selectCls} mt-1`}>
                {[">", ">=", "<", "<=", "="].map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
            <label className="text-xs font-medium text-muted-foreground">Valor
              <input type="number" step="0.01" value={ruleForm.threshold} onChange={(e) => setRuleForm({ ...ruleForm, threshold: e.target.value })} className={`${selectCls} mt-1`} placeholder="Ex.: 9.78" /></label>
            <label className="text-xs font-medium text-muted-foreground">Período / frequência
              <div className="mt-1 flex gap-2">
                <select value={ruleForm.period} onChange={(e) => setRuleForm({ ...ruleForm, period: e.target.value })} className={selectCls}>
                  <option value="hoje">Hoje</option><option value="ontem">Ontem</option><option value="7d">7 dias</option><option value="30d">30 dias</option></select>
                <select value={ruleForm.frequency_minutes} onChange={(e) => setRuleForm({ ...ruleForm, frequency_minutes: e.target.value })} className={selectCls}>
                  <option value="30">30 min</option><option value="60">1 hora</option><option value="360">6 horas</option><option value="1440">1 dia</option></select>
              </div></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-xs font-medium text-muted-foreground">Segunda condição (opcional)
              <select value={ruleForm.logic} onChange={(e) => setRuleForm({ ...ruleForm, logic: e.target.value })} className={`${selectCls} mt-1`}>
                <option value="E">E (todas)</option><option value="OU">OU (qualquer uma)</option></select></label>
            <label className="text-xs font-medium text-muted-foreground">Métrica 2
              <select value={ruleForm.metric2} onChange={(e) => setRuleForm({ ...ruleForm, metric2: e.target.value })} className={`${selectCls} mt-1`}>
                {[["spend","Gasto"],["impressions","Impressões"],["clicks","Cliques"],["page_views","Visitas"],["revenue","Faturamento"],["margin","Margem"],["cpa","CPA"],["sales","Vendas"],["ic","IC"]]
                  .map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="text-xs font-medium text-muted-foreground">Condição 2
              <select value={ruleForm.operator2} onChange={(e) => setRuleForm({ ...ruleForm, operator2: e.target.value })} className={`${selectCls} mt-1`}>
                {[">", ">=", "<", "<=", "="].map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
            <label className="text-xs font-medium text-muted-foreground">Valor 2
              <input type="number" step="0.01" value={ruleForm.threshold2}
                onChange={(e) => setRuleForm({ ...ruleForm, threshold2: e.target.value })}
                className={`${selectCls} mt-1`} placeholder="Vazio = sem 2ª condição" /></label>
          </div>
          <Button size="sm" onClick={async () => {
            if (!ruleForm.name.trim() || ruleForm.threshold === "") { toast.error("Preencha nome e valor da condição."); return; }
            const ok = await crudInsert("tracking_rules", {
              name: ruleForm.name.trim(), level: ruleForm.level, action: ruleForm.action,
              metric: ruleForm.metric, operator: ruleForm.operator, threshold: Number(ruleForm.threshold),
              budget_percent: Number(ruleForm.budget_percent) || null, period: ruleForm.period,
              logic: ruleForm.logic,
              conditions: [
                { metric: ruleForm.metric, operator: ruleForm.operator, threshold: Number(ruleForm.threshold) },
                ...(ruleForm.threshold2 !== "" ? [{ metric: ruleForm.metric2, operator: ruleForm.operator2, threshold: Number(ruleForm.threshold2) }] : []),
              ],
              frequency_minutes: Number(ruleForm.frequency_minutes), product: "Rebanadas de Pastel PRO",
            });
            if (ok) setRuleForm({ ...ruleForm, name: "", threshold: "" });
          }}><Plus className="mr-1 h-4 w-4" />Criar regra</Button>
        </Card>

        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">Suas regras</h3>
            <span className="ml-auto flex gap-2">
              <Button size="sm" variant="secondary" disabled={runningRules} onClick={() => runRules(true)}>
                <Play className="mr-1 h-4 w-4" />Avaliar (dry-run)</Button>
              <Button size="sm" disabled={runningRules || !tokenConfigured} title={tokenConfigured ? "" : "Conecte o Meta para executar de verdade"}
                onClick={() => { if (window.confirm("Executar as regras no Facebook agora?")) runRules(false); }}>
                <Zap className="mr-1 h-4 w-4" />Executar no Facebook</Button>
            </span>
          </div>
          {!tokenConfigured && <p className="text-xs text-muted-foreground">Sem o token do Meta, as regras só avaliam (dry-run) e registram o que fariam. Conecte em Integrações para executar de verdade.</p>}
          {rules.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma regra criada.</p>}
          {rules.map((r) => (
            <div key={String(r.id)} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
              <button type="button" role="switch" aria-checked={Boolean(r.active)}
                onClick={() => crudUpdate("tracking_rules", String(r.id), { active: !r.active })}
                className={`relative h-6 w-11 rounded-full ${r.active ? "bg-primary" : "bg-muted-foreground/30"}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${r.active ? "left-[22px]" : "left-0.5"}`} />
              </button>
              <span className="font-medium">{String(r.name)}</span>
              <span className="text-muted-foreground">
                {actionLabel[String(r.action)]} {String(r.level)} se {String(r.metric)} {String(r.operator)} {String(r.threshold)} ({String(r.period)})
              </span>
              {r.last_run_at ? <span className="text-xs text-muted-foreground">última avaliação {timeOf(String(r.last_run_at))}</span> : null}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_rules", String(r.id))}>
                <Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          {ruleResults !== null && (
            <div className="rounded-xl bg-muted/50 p-3 text-sm">
              <strong>Resultado da avaliação:</strong>
              {ruleResults.length === 0 ? " nenhuma campanha/conjunto/anúncio bateu nas condições." :
                ruleResults.map((r, i) => (
                  <div key={i} className="mt-1">
                    {String(r.rule)} → {String(r.entityName ?? r.error ?? "")}
                    {r.metricValue !== undefined ? ` (${String(r.metric)} = ${num2(Number(r.metricValue))})` : ""}
                    {" — "}{String(r.detail ?? "")}{r.executed ? " ✓ executado" : ""}
                  </div>
                ))}
            </div>
          )}
          {runs.length > 0 && (
            <div>
              <h4 className="mb-1 mt-3 text-sm font-semibold">Histórico de execuções</h4>
              {runs.slice(0, 20).map((r) => (
                <div key={String(r.id)} className="border-b py-1.5 text-xs text-muted-foreground last:border-0">
                  {timeOf(String(r.created_at))} · {String(r.rule_name)} → {String(r.entity_name)} · {String(r.action)}
                  {r.executed ? " · executado" : " · dry-run"} · {String(r.detail ?? "")}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    );
  }

  // ---------- Taxas ----------
  const [taxForm, setTaxForm] = useState({ metaTax: "", feeName: "", feePercent: "", feeAmount: "", costProduct: FATIAS_PRESET.products[0].name, costAmount: "", taxName: "", taxPercent: "", goalName: "", goalAmount: "" });
  function renderTaxas() {
    const fees = crud.tracking_fees ?? [];
    return (
      <div className="space-y-4">
        {migrationNotice}
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Imposto sobre gastos com anúncios (Meta Ads)</h3>
          <p className="text-sm text-muted-foreground">Aplicado no lucro: hoje <strong>{pct(taxRate)}</strong>. Ajuste quando o Gerenciador mostrar outro valor.</p>
          <div className="flex gap-2">
            <input type="number" step="0.01" value={taxForm.metaTax} onChange={(e) => setTaxForm({ ...taxForm, metaTax: e.target.value })}
              className={`${selectCls} max-w-[180px]`} placeholder="Ex.: 13,82" />
            <Button size="sm" onClick={async () => {
              const value = Number(taxForm.metaTax.replace(",", "."));
              if (!value && value !== 0) { toast.error("Informe o percentual."); return; }
              const existing = fees.find((f) => f.kind === "meta_tax");
              if (existing) await crudUpdate("tracking_fees", String(existing.id), { percent: value, active: true });
              else await crudInsert("tracking_fees", { kind: "meta_tax", name: "Imposto Meta Ads", percent: value });
            }}>Salvar imposto</Button>
          </div>
        </Card>
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Taxas adicionais</h3>
          <div className="grid gap-3 sm:grid-cols-4">
            <input value={taxForm.feeName} onChange={(e) => setTaxForm({ ...taxForm, feeName: e.target.value })} className={selectCls} placeholder="Nome da taxa" />
            <input type="number" step="0.01" value={taxForm.feePercent} onChange={(e) => setTaxForm({ ...taxForm, feePercent: e.target.value })} className={selectCls} placeholder="% do faturamento" />
            <input type="number" step="0.01" value={taxForm.feeAmount} onChange={(e) => setTaxForm({ ...taxForm, feeAmount: e.target.value })} className={selectCls} placeholder="Valor fixo R$" />
            <Button size="sm" onClick={async () => {
              if (!taxForm.feeName.trim()) { toast.error("Dê um nome à taxa."); return; }
              const ok = await crudInsert("tracking_fees", { kind: "fee", name: taxForm.feeName.trim(),
                percent: taxForm.feePercent ? Number(taxForm.feePercent) : null,
                amount: taxForm.feeAmount ? Number(taxForm.feeAmount) : null });
              if (ok) setTaxForm({ ...taxForm, feeName: "", feePercent: "", feeAmount: "" });
            }}><Plus className="mr-1 h-4 w-4" />Adicionar taxa</Button>
          </div>
          {fees.filter((f) => f.kind === "fee").map((f) => (
            <div key={String(f.id)} className="flex items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="font-medium">{String(f.name)}</span>
              <span className="text-muted-foreground">{f.percent ? `${f.percent}% do faturamento` : ""}{f.amount ? ` ${brl(Number(f.amount))}` : ""}</span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_fees", String(f.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </Card>
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Custo de produtos (por venda)</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <select value={taxForm.costProduct} onChange={(e) => setTaxForm({ ...taxForm, costProduct: e.target.value })} className={selectCls}>
              {FATIAS_PRESET.products.map((p) => <option key={p.name} value={p.name}>{p.name} ({KIND_LABEL[p.kind]})</option>)}
            </select>
            <input type="number" step="0.01" value={taxForm.costAmount} onChange={(e) => setTaxForm({ ...taxForm, costAmount: e.target.value })} className={selectCls} placeholder="Custo por venda R$" />
            <Button size="sm" onClick={async () => {
              if (!taxForm.costAmount) { toast.error("Informe o custo."); return; }
              const ok = await crudInsert("tracking_fees", { kind: "product_cost", name: `Custo ${taxForm.costProduct}`,
                product: taxForm.costProduct, amount: Number(taxForm.costAmount) });
              if (ok) setTaxForm({ ...taxForm, costAmount: "" });
            }}><Plus className="mr-1 h-4 w-4" />Salvar custo</Button>
          </div>
          {fees.filter((f) => f.kind === "product_cost").map((f) => (
            <div key={String(f.id)} className="flex items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="font-medium">{String(f.product)}</span>
              <span className="text-muted-foreground">{brl(Number(f.amount))} por venda</span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_fees", String(f.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </Card>
        {renderTaxasExtra()}
      </div>
    );
  }

  function renderTaxasExtra() {
    const fees = crud.tracking_fees ?? [];
    return (
      <>
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Impostos sobre faturamento</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <input value={taxForm.taxName} onChange={(e) => setTaxForm({ ...taxForm, taxName: e.target.value })} className={selectCls} placeholder="Nome (ex.: Simples Nacional)" />
            <input type="number" step="0.01" value={taxForm.taxPercent} onChange={(e) => setTaxForm({ ...taxForm, taxPercent: e.target.value })} className={selectCls} placeholder="% sobre faturamento" />
            <Button size="sm" onClick={async () => {
              if (!taxForm.taxName.trim() || !taxForm.taxPercent) { toast.error("Preencha nome e %."); return; }
              const ok = await crudInsert("tracking_fees", { kind: "tax", name: taxForm.taxName.trim(), percent: Number(taxForm.taxPercent) });
              if (ok) setTaxForm({ ...taxForm, taxName: "", taxPercent: "" });
            }}><Plus className="mr-1 h-4 w-4" />Adicionar imposto</Button>
          </div>
          {fees.filter((f) => f.kind === "tax").map((f) => (
            <div key={String(f.id)} className="flex items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="font-medium">{String(f.name)}</span>
              <span className="text-muted-foreground">{String(f.percent)}% do faturamento (entra no lucro)</span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_fees", String(f.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </Card>
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Metas (faturamento/lucro diário)</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <input value={taxForm.goalName} onChange={(e) => setTaxForm({ ...taxForm, goalName: e.target.value })} className={selectCls} placeholder="Nome da meta" />
            <input type="number" step="0.01" value={taxForm.goalAmount} onChange={(e) => setTaxForm({ ...taxForm, goalAmount: e.target.value })} className={selectCls} placeholder="Valor diário R$" />
            <Button size="sm" onClick={async () => {
              if (!taxForm.goalName.trim() || !taxForm.goalAmount) { toast.error("Preencha nome e valor."); return; }
              const ok = await crudInsert("tracking_fees", { kind: "goal", name: taxForm.goalName.trim(), amount: Number(taxForm.goalAmount) });
              if (ok) setTaxForm({ ...taxForm, goalName: "", goalAmount: "" });
            }}><Plus className="mr-1 h-4 w-4" />Adicionar meta</Button>
          </div>
          {fees.filter((f) => f.kind === "goal").map((f) => (
            <div key={String(f.id)} className="flex items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="font-medium">{String(f.name)}</span>
              <span className="text-muted-foreground">{brl(Number(f.amount))} por dia</span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_fees", String(f.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Metas diárias de faturamento/lucro também ficam em Integrações/Resumo (barra de progresso).</p>
        </Card>
      </>
    );
  }

  // ---------- Despesas ----------
  const [expenseForm, setExpenseForm] = useState({ description: "", category: "Ferramentas", amount: "", expense_date: new Date().toISOString().slice(0, 10), recurrence: "unica" });
  function renderDespesas() {
    const list = crud.tracking_expenses ?? [];
    const total = list.reduce((a, e) => a + (Number(e.amount) || 0), 0);
    return (
      <div className="space-y-4">
        {migrationNotice}
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Nova despesa</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} className={selectCls} placeholder="Descrição (ex.: Utmify)" />
            <select value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })} className={selectCls}>
              {["Ferramentas", "Equipe", "Impostos", "Escritório", "Outros"].map((c) => <option key={c}>{c}</option>)}
            </select>
            <input type="number" step="0.01" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} className={selectCls} placeholder="Valor R$" />
            <input type="date" value={expenseForm.expense_date} onChange={(e) => setExpenseForm({ ...expenseForm, expense_date: e.target.value })} className={selectCls} />
            <select value={expenseForm.recurrence} onChange={(e) => setExpenseForm({ ...expenseForm, recurrence: e.target.value })} className={selectCls}>
              <option value="unica">Única</option><option value="mensal">Mensal</option><option value="anual">Anual</option>
            </select>
          </div>
          <Button size="sm" onClick={async () => {
            if (!expenseForm.description.trim() || !expenseForm.amount) { toast.error("Preencha descrição e valor."); return; }
            const ok = await crudInsert("tracking_expenses", { ...expenseForm, amount: Number(expenseForm.amount) });
            if (ok) setExpenseForm({ ...expenseForm, description: "", amount: "" });
          }}><Plus className="mr-1 h-4 w-4" />Adicionar despesa</Button>
        </Card>
        <Card className="p-4">
          <div className="mb-2 flex justify-between"><h3 className="font-semibold">Despesas</h3><strong>Total: {brl(total)}</strong></div>
          {list.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma despesa cadastrada. Despesas do período entram no lucro do Resumo.</p>}
          {list.map((e) => (
            <div key={String(e.id)} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="font-medium">{String(e.description)}</span>
              <span className="text-muted-foreground">{String(e.category)} · {String(e.expense_date)} · {String(e.recurrence)}</span>
              <strong className="ml-auto">{brl(Number(e.amount))}</strong>
              <Button size="sm" variant="ghost" onClick={() => crudDelete("tracking_expenses", String(e.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </Card>
      </div>
    );
  }

  // ---------- Notificações ----------
  function renderNotificacoes() {
    const configs = crud.tracking_notifications ?? [];
    const channels = [["app", "No app (FocoFlow)"], ["email", "E-mail"], ["whatsapp", "WhatsApp"], ["push", "Push"]] as const;
    const evts = [["sale", "Nova venda aprovada"], ["pending", "Venda pendente (IC)"], ["refund", "Reembolso"],
      ["chargeback", "Chargeback"], ["goal", "Meta diária atingida"], ["rule", "Regra executada"], ["integration_error", "Erro de integração"]] as const;
    const isOn = (channel: string, event: string) =>
      configs.find((c) => c.channel === channel && c.event === event)?.active !== false &&
      configs.some((c) => c.channel === channel && c.event === event)
        ? Boolean(configs.find((c) => c.channel === channel && c.event === event)?.active)
        : channel === "app";
    async function toggleNotif(channel: string, event: string) {
      const supabase = createClient();
      const { error } = await supabase.from("tracking_notifications").upsert(
        { workspace_id: workspaceId, channel, event, active: !isOn(channel, event) },
        { onConflict: "workspace_id,channel,event" });
      if (error) toast.error(`Não consegui salvar: ${error.message}`);
      else loadCrud("tracking_notifications");
    }
    return (
      <div className="space-y-4">
        <PushActivate workspaceId={workspaceId} />
        {migrationNotice}
        <Card className="overflow-x-auto p-4">
          <h3 className="mb-3 font-semibold">Canais e eventos</h3>
          <table className="w-full min-w-[640px] border-collapse">
            <thead><tr><th className={th}>Evento</th>{channels.map(([k, v]) => <th key={k} className={th}>{v}</th>)}</tr></thead>
            <tbody>
              {evts.map(([event, label]) => (
                <tr key={event} className="border-b last:border-0">
                  <td className={`${td} font-medium`}>{label}</td>
                  {channels.map(([channel]) => (
                    <td key={channel} className={td}>
                      <button type="button" role="switch" aria-checked={isOn(channel, event)}
                        aria-label={`${label} via ${channel}`} onClick={() => toggleNotif(channel, event)}
                        className={`relative h-6 w-11 rounded-full ${isOn(channel, event) ? "bg-primary" : "bg-muted-foreground/30"}`}>
                        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${isOn(channel, event) ? "left-[22px]" : "left-0.5"}`} />
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted-foreground">
            No app: os eventos aparecem em tempo real nas abas Eventos/Pedidos e nos alertas do Análise de Campanha.
            Push: só venda aprovada vibra no celular ativado acima (IC não notifica), respeitando o interruptor Push.
            E-mail/WhatsApp ficam configurados aqui; o envio externo é ligado com o provedor que você escolher.
          </p>
        </Card>
        <Card className="p-4">
          <h3 className="mb-2 font-semibold">Histórico recente</h3>
          {events.slice(0, 20).map((e) => (
            <div key={e.id} className="flex flex-wrap gap-2 border-b py-2 text-sm last:border-0">
              <span className="text-muted-foreground">{timeOf(e.event_at ?? e.created_at)}</span>
              <EventBadge type={e.event_type} />
              <span>{e.product_name ?? ""}</span>
              {e.value !== null && <strong>{e.currency === "USD" ? usd(e.value) : brl(e.value)}</strong>}
            </div>
          ))}
          {events.length === 0 && <p className="text-sm text-muted-foreground">Sem eventos ainda.</p>}
        </Card>
      </div>
    );
  }

  // ---------- Integrações ----------
  const [importMsg, setImportMsg] = useState<string | null>(null);
  async function importHotmartCsv(file: File) {
    setImportMsg("Importando histórico da Hotmart…");
    try {
      const csv = await file.text();
      const res = await fetch("/api/traqueamento/importar-hotmart", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      const json = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (!res.ok || !json.ok) throw new Error(String(json.error ?? `Falha na importação (HTTP ${res.status}). Tente de novo; reimportar não duplica.`));
      const extras = [json.warning, ...(Array.isArray(json.errors) ? json.errors : [])].filter(Boolean).join(" ");
      setImportMsg(`Histórico importado: ${json.imported} pedido(s) novo(s), ${json.duplicates} já existiam, ${json.ignored} linha(s) ignorada(s). IC e faturamento líquido atualizados.${extras ? ` Atenção: ${extras}` : ""}`);
      loadData();
    } catch (e) {
      setImportMsg(e instanceof Error ? e.message : "Falha na importação.");
    }
  }
  function renderIntegracoes() {
    return (<div className="space-y-4">
      <div className="rounded-2xl border p-4">
        <h3 className="font-semibold">Importar histórico da Hotmart (CSV)</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Na Hotmart: Relatórios de vendas → exportar CSV (inclua pendentes e cancelados, período máximo).
          Isso fecha o IC antigo e o faturamento líquido em R$ real por venda, igual à Utmify. Reimportar não duplica.
        </p>
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
          Escolher CSV da Hotmart
          <input type="file" accept=".csv,text/csv" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void importHotmartCsv(f); e.target.value = ""; }} />
        </label>
        {importMsg && <p className="mt-2 text-sm">{importMsg}</p>}
      </div>
      <Integracoes tokenConfigured={tokenConfigured} />
    </div>);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-xl border">
          {(["fatias", "principal"] as const).map((d) => (
            <button key={d} type="button" onClick={() => { setDashboard(d); savePrefs({ dashboard: d === "fatias" ? FATIAS_PRESET.dashboard : "Principal" }); }}
              className={`px-3.5 py-2 text-sm font-semibold ${dashboard === d ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
              {d === "fatias" ? "FATIAS DE BOLO 01" : "Principal"}
            </button>
          ))}
        </div>
        <select value={period} onChange={(e) => setPeriod(e.target.value)} className="rounded-xl border bg-background px-3 py-2 text-sm" aria-label="Período">
          <option value="hoje">Hoje</option><option value="ontem">Ontem</option>
          <option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option>
          <option value="mes">Este mês</option><option value="mes_passado">Mês passado</option>
          <option value="maximo">Máximo</option><option value="personalizado">Personalizado</option>
        </select>
        {period === "personalizado" && (<>
          <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="rounded-xl border bg-background px-2 py-2 text-sm" aria-label="De" />
          <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="rounded-xl border bg-background px-2 py-2 text-sm" aria-label="Até" />
        </>)}
        {data && <span className="text-xs text-muted-foreground">{data.from.split("-").reverse().join("/")} – {data.to.split("-").reverse().join("/")}</span>}
        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${tokenConfigured ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
            {tokenConfigured ? "Meta ao vivo" : "Hotmart ao vivo · Meta pendente"}
          </span>
          <Button size="sm" onClick={() => { loadData(); if (tab === "meta") loadMeta(); }} disabled={loading}>
            <RefreshCw className={`mr-1 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar
          </Button>
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((tb) => (
          <button key={tb.key} type="button" onClick={() => setTab(tb.key)}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${tab === tb.key ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
            <tb.icon className="h-4 w-4" />{tb.label}
          </button>
        ))}
      </div>

      {tab === "resumo" && (
        <div className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-white dark:bg-slate-800">
          <span className="font-semibold">Dashboard - {dashboard === "fatias" ? "FATIAS DE BOLO 01" : "Principal"}</span>
          <span className="ml-auto flex items-center gap-1">
            <button type="button" title={resumoLayout.hideValues ? "Mostrar valores" : "Ocultar valores"} aria-label="Ocultar ou mostrar valores"
              onClick={() => saveResumoLayout({ ...resumoLayout, hideValues: !resumoLayout.hideValues })}
              className="rounded-full p-1.5 hover:bg-white/15">
              {resumoLayout.hideValues ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
            <button type="button" title="Cor dos cartões" aria-label="Trocar cor dos cartões"
              onClick={() => { const order = ["primary", "violet", "sky", "emerald", "amber", "rose"];
                const next = order[(order.indexOf(resumoLayout.accent ?? "primary") + 1) % order.length];
                saveResumoLayout({ ...resumoLayout, accent: next }); }}
              className="rounded-full p-1.5 hover:bg-white/15"><Palette className="h-5 w-5" /></button>
            <button type="button" title="Personalizar Resumo (adicionar métricas)" aria-label="Personalizar Resumo"
              onClick={() => { if (!showCustomize) setLayoutSnapshot(resumoLayout); setShowCustomize((v) => !v); }}
              className={`rounded-full p-1.5 hover:bg-white/15 ${showCustomize ? "bg-white/20" : ""}`}><Pencil className="h-5 w-5" /></button>
          </span>
        </div>
      )}

      {tab === "resumo" && renderResumo()}
      {tab === "meta" && renderMeta()}
      {tab === "utms" && renderUtms()}
      {tab === "pedidos" && renderPedidos()}
      {tab === "eventos" && renderEventos()}
      {tab === "relatorios" && renderRelatorios()}
      {tab === "regras" && renderRegras()}
      {tab === "taxas" && renderTaxas()}
      {tab === "despesas" && renderDespesas()}
      {tab === "notificacoes" && renderNotificacoes()}
      {tab === "integracoes" && renderIntegracoes()}
    </div>
  );
}

const FUNNEL_PRESETS = [
  { label: "Azul → roxo", from: "#2563eb", to: "#ec4899" },
  { label: "Verde", from: "#059669", to: "#84cc16" },
  { label: "Laranja", from: "#ea580c", to: "#facc15" },
  { label: "Rosa", from: "#db2777", to: "#f9a8d4" },
  { label: "Vermelho", from: "#dc2626", to: "#f97316" },
  { label: "Turquesa", from: "#0891b2", to: "#2dd4bf" },
  { label: "Dourado", from: "#b45309", to: "#fde047" },
];

/** Funil igual ao da Utmify: forma afunilando com gradiente
 * azul → roxo → rosa, % relativos à maior etapa entre Cliques e
 * Vis. Página (100% nela) dentro de cada etapa, contagem embaixo
 * e divisórias verticais. */
function ConversionFunnel({ stages, compact = false, hideValues = false, from = "#2563eb", to = "#ec4899" }: {
  stages: { label: string; value: number }[]; compact?: boolean; hideValues?: boolean; from?: string; to?: string;
}) {
  const W = 1000, H = compact ? 190 : 240, TOP = 34, BOTTOM = 30;
  const mid = TOP + (H - TOP - BOTTOM) / 2;
  const maxH = H - TOP - BOTTOM;
  // Igual à Utmify: 100% é a maior etapa entre Cliques e Vis. Página
  // (ex.: visitas 12 = 100%, cliques 5 = 41,7%).
  const base = Math.max(stages[0]?.value ?? 0, stages[1]?.value ?? 0);
  const heights = stages.map((s) => Math.max(3, Math.min(1, base ? s.value / base : 0) * maxH));
  const colW = W / stages.length;
  // Fronteiras: etapa i afunila da altura dela para a da próxima.
  const bounds = [...heights, heights[heights.length - 1]];
  const topPts = bounds.map((h, i) => [i * colW, mid - h / 2] as const);
  const botPts = bounds.map((h, i) => [i * colW, mid + h / 2] as const);
  const smooth = (pts: readonly (readonly [number, number])[]) => {
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
      const cx = (x0 + x1) / 2;
      d += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
    }
    return d;
  };
  const path = `${smooth(topPts)} L ${W} ${botPts[botPts.length - 1][1]} ${smooth([...botPts].reverse()).replace(/^M [^C]+/, "")} Z`;
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Funil de Conversão">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={from} />
          <stop offset="50%" stopColor={`color-mix(in srgb, ${from} 50%, ${to})`} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      <path d={path} fill={`url(#${gid})`} style={{ transition: "all .6s ease" }} />
      {stages.map((s, i) => {
        const cx = i * colW + colW / 2;
        const pctVal = base ? (s.value / base) * 100 : 0;
        return (
          <g key={s.label}>
            {i > 0 && <line x1={i * colW} y1={TOP - 8} x2={i * colW} y2={H - BOTTOM + 6} stroke="#64748b" strokeOpacity="0.55" strokeWidth="1.5" />}
            <text x={cx} y={20} textAnchor="middle" fill="#e2e8f0" fontSize={compact ? 15 : 17} fontWeight="600">{s.label}</text>
            <text x={cx} y={mid + 6} textAnchor="middle" fill="#ffffff" fontSize={compact ? 17 : 20} fontWeight="700">
              {hideValues ? "•••" : `${pctVal % 1 === 0 ? pctVal.toFixed(0) : pctVal.toFixed(1).replace(".", ",")}%`}
            </text>
            <text x={cx} y={H - 8} textAnchor="middle" fill="#e2e8f0" fontSize={compact ? 15 : 17} fontWeight="600">
              {hideValues ? "•••" : s.value.toLocaleString("pt-BR")}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function GoalBar({ label, ratio }: { label: string; ratio: number }) {
  return (
    <div>
      <div className="flex justify-between text-sm"><span>{label}</span><strong>{pct(Math.min(ratio, 9.99))}</strong></div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full transition-all ${ratio >= 1 ? "bg-emerald-500" : "bg-primary"}`}
          style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%` }} />
      </div>
    </div>
  );
}

function EventBadge({ type }: { type: string }) {
  const isSale = APPROVED_EVENTS.includes(type);
  const isIc = IC_EVENTS.includes(type);
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${isSale ? "bg-emerald-500/15 text-emerald-600" : isIc ? "bg-amber-500/15 text-amber-600" : "bg-red-500/15 text-red-600"}`}>
      {EVENT_LABEL[type] ?? type}
    </span>
  );
}

function ScheduledReports({ crud, crudInsert, crudDelete, crudUpdate, selectCls }: {
  crud: Record<string, Record<string, unknown>[]>;
  crudInsert: (t: string, v: Record<string, unknown>) => Promise<boolean>;
  crudDelete: (t: string, id: string) => Promise<void>;
  crudUpdate: (t: string, id: string, v: Record<string, unknown>) => Promise<boolean>;
  selectCls: string;
}) {
  const list = crud.tracking_scheduled_reports ?? [];
  const [form, setForm] = useState({ name: "", channel: "email", destination: "", frequency: "diario", send_time: "08:00" });
  return (
    <Card className="space-y-3 p-4">
      <h3 className="font-semibold">Relatórios automáticos agendados</h3>
      <p className="text-sm text-muted-foreground">
        Resumo diário/semanal/mensal por e-mail, WhatsApp ou no app. A configuração fica salva;
        o envio externo liga com o provedor escolhido (e-mail/WhatsApp).
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={selectCls} placeholder="Nome (ex.: Resumo diário)" />
        <select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} className={selectCls}>
          <option value="email">E-mail</option><option value="whatsapp">WhatsApp</option><option value="app">No app</option>
        </select>
        <input value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} className={selectCls} placeholder="Destino (e-mail/número)" />
        <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className={selectCls}>
          <option value="diario">Diário</option><option value="semanal">Semanal</option><option value="mensal">Mensal</option>
        </select>
        <input type="time" value={form.send_time} onChange={(e) => setForm({ ...form, send_time: e.target.value })} className={selectCls} />
        <Button size="sm" onClick={async () => {
          if (!form.name.trim()) { toast.error("Dê um nome ao relatório."); return; }
          const ok = await crudInsert("tracking_scheduled_reports", { ...form, metrics: ["faturamento", "gasto", "lucro", "vendas"] });
          if (ok) setForm({ ...form, name: "", destination: "" });
        }}><Plus className="mr-1 h-4 w-4" />Criar relatório</Button>
      </div>
      {list.map((r) => (
        <div key={String(r.id)} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
          <button type="button" role="switch" aria-checked={Boolean(r.active)}
            onClick={() => crudUpdate("tracking_scheduled_reports", String(r.id), { active: !r.active })}
            className={`relative h-6 w-11 rounded-full ${r.active ? "bg-primary" : "bg-muted-foreground/30"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${r.active ? "left-[22px]" : "left-0.5"}`} />
          </button>
          <span className="font-medium">{String(r.name)}</span>
          <span className="text-muted-foreground">{String(r.frequency)} às {String(r.send_time)} · {String(r.channel)}{r.destination ? ` · ${String(r.destination)}` : ""}</span>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_scheduled_reports", String(r.id))}>
            <Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      {list.length === 0 && <p className="text-sm text-muted-foreground">Nenhum relatório agendado.</p>}
    </Card>
  );
}
