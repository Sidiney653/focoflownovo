// Mapa de Funil: tipos e mapa de exemplo com o funil real das fatias.

export type FunnelNodeType =
  | "anuncio"
  | "pagina"
  | "oferta"
  | "bump"
  | "upsell"
  | "downsell"
  | "checkout"
  | "obrigado"
  | "livre";

export interface FunnelNode {
  id: string;
  type: FunnelNodeType;
  title: string;
  /** Valor/preço exibido no card (texto livre, ex.: "US$ 5"). */
  price: string;
  /** Detalhes, um por linha. */
  notes: string;
  x: number;
  y: number;
}

export interface FunnelEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface FunnelMapData {
  nodes: FunnelNode[];
  edges: FunnelEdge[];
}

export interface FunnelMap {
  id: string;
  name: string;
  data: FunnelMapData;
  updatedAt: string;
}

export const NODE_TYPE_META: Record<
  FunnelNodeType,
  { label: string; color: string; hint: string }
> = {
  anuncio: { label: "Anúncio", color: "#38BDF8", hint: "Criativo que traz o clique" },
  pagina: { label: "Página de vendas", color: "#A78BFA", hint: "Onde a oferta é apresentada" },
  oferta: { label: "Oferta principal", color: "#FF7A2F", hint: "Produto principal com valor" },
  bump: { label: "Order bump", color: "#34D399", hint: "Oferta extra no checkout" },
  upsell: { label: "Upsell", color: "#F472B6", hint: "Oferta depois da compra" },
  downsell: { label: "Downsell", color: "#FBBF24", hint: "Oferta se recusar o upsell" },
  checkout: { label: "Checkout", color: "#60A5FA", hint: "Página de pagamento" },
  obrigado: { label: "Página de obrigado", color: "#2DD4BF", hint: "Confirmação da compra" },
  livre: { label: "Bloco livre", color: "#94A3B8", hint: "Anotação ou etapa qualquer" },
};

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyMapData(): FunnelMapData {
  return { nodes: [], edges: [] };
}

export function normalizeMapData(raw: unknown): FunnelMapData {
  const data = (raw ?? {}) as Partial<FunnelMapData>;
  const nodes = Array.isArray(data.nodes) ? data.nodes : [];
  const edges = Array.isArray(data.edges) ? data.edges : [];
  return {
    nodes: nodes
      .filter((n): n is FunnelNode => !!n && typeof n === "object" && typeof (n as FunnelNode).id === "string")
      .map((n) => ({
        id: n.id,
        type: (n.type in NODE_TYPE_META ? n.type : "livre") as FunnelNodeType,
        title: String(n.title ?? ""),
        price: String(n.price ?? ""),
        notes: String(n.notes ?? ""),
        x: Number(n.x) || 0,
        y: Number(n.y) || 0,
      })),
    edges: edges
      .filter((e): e is FunnelEdge => !!e && typeof e === "object" && typeof (e as FunnelEdge).id === "string")
      .map((e) => ({ id: e.id, from: String(e.from), to: String(e.to), label: String(e.label ?? "") })),
  };
}

/** Exemplo com o funil real do Rebanadas de Pastel PRO (valores reais). */
export function seedRebanadasMap(): FunnelMapData {
  const n = (
    id: string,
    type: FunnelNodeType,
    title: string,
    price: string,
    notes: string,
    x: number,
    y: number,
  ): FunnelNode => ({ id, type, title, price, notes, x, y });

  const nodes: FunnelNode[] = [
    n("anuncio", "anuncio", "Anúncio UGC", "", "Criativo em vídeo 9:16\nEstrutura 1-1-3", 40, 260),
    n("pagina", "pagina", "Página de vendas", "", "Rebanadas de Pastel PRO", 360, 260),
    n("oferta", "oferta", "Rebanadas de Pastel PRO", "US$ 5", "Produto principal (eBook)", 680, 260),
    n("checkout", "checkout", "Checkout Hotmart", "", "Order bumps aparecem aqui", 1000, 260),
    n("bump1", "bump", "20 Recetas de Cheesecakes", "US$ 4,90", "Order bump 1", 1000, 40),
    n("bump2", "bump", "30 Recetas de Brownies", "US$ 6,90", "Order bump 2", 1000, 480),
    n("bump3", "bump", "50 Recetas de Postres en Vaso", "US$ 8,90", "Order bump 3", 1000, 640),
    n("upsell", "upsell", "Taller en Video", "US$ 19,90", "Videoaulas de princípio a fim", 1340, 120),
    n("downsell", "downsell", "Taller en Video (downsell)", "US$ 10", "Mesmo taller, preço menor", 1340, 420),
    n("obrigado", "obrigado", "Página de obrigado", "", "Confirmação da compra", 1680, 260),
  ];

  const e = (id: string, from: string, to: string, label: string): FunnelEdge => ({ id, from, to, label });
  const edges: FunnelEdge[] = [
    e("e1", "anuncio", "pagina", "clicou no anúncio"),
    e("e2", "pagina", "oferta", "viu a oferta"),
    e("e3", "oferta", "checkout", "clicou em comprar"),
    e("e4", "checkout", "bump1", "aceitou o bump"),
    e("e5", "checkout", "bump2", "aceitou o bump"),
    e("e6", "checkout", "bump3", "aceitou o bump"),
    e("e7", "checkout", "upsell", "comprou"),
    e("e8", "upsell", "downsell", "recusou o upsell"),
    e("e9", "upsell", "obrigado", "aceitou o upsell"),
    e("e10", "downsell", "obrigado", "aceitou ou recusou"),
  ];

  return { nodes, edges };
}
