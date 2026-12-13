// Preset FATIAS DE BOLO 01 (dashboard padrão do traqueamento) e
// classificação de produtos: front, order bump, upsell/downsell.
// Order bumps e upsell/downsell são transações separadas na Hotmart
// (transaction própria) e entram no faturamento/lucro, rastreados
// separadamente por produto — nunca somados dentro do front.

export type ProductKind = "front" | "order_bump" | "upsell_downsell" | "outro";

export interface PresetProduct {
  name: string;
  kind: ProductKind;
  match: string[]; // trechos normalizados do nome na Hotmart
}

export const FATIAS_PRESET = {
  dashboard: "FATIAS DE BOLO 01",
  accountId: "1666047994959738",
  accountName: "CA 02 - BOLO FATIAS",
  products: [
    { name: "Rebanadas de Pastel PRO", kind: "front", match: ["rebanadas de pastel pro"] },
    { name: "Bases de Pastelería Profesional", kind: "front", match: ["bases de pasteleria"] },
    { name: "20 Recetas de Cheesecakes para Vender", kind: "order_bump", match: ["cheesecake"] },
    { name: "30 Recetas de Brownies para Vender", kind: "order_bump", match: ["brownie"] },
    { name: "50 Recetas de Postres en Vaso para Vender", kind: "order_bump", match: ["postres en vaso"] },
    { name: "25 Rellenos y Coberturas Profesionales", kind: "order_bump", match: ["rellenos"] },
    { name: "Vitrina de Rebanadas", kind: "order_bump", match: ["vitrina"] },
    { name: "Taller en Video: Rebanadas de Pastel de Principio a Fin", kind: "upsell_downsell", match: ["taller en video", "taller rebanadas"] },
  ] as PresetProduct[],
};

export const normName = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

export function classifyProduct(productName: string | null | undefined): { kind: ProductKind; presetName: string | null } {
  if (!productName) return { kind: "outro", presetName: null };
  const n = normName(productName);
  for (const p of FATIAS_PRESET.products) {
    if (p.match.some((m) => n.includes(normName(m)))) return { kind: p.kind, presetName: p.name };
  }
  return { kind: "outro", presetName: null };
}

export const KIND_LABEL: Record<ProductKind, string> = {
  front: "Produto principal",
  order_bump: "Order bump",
  upsell_downsell: "Upsell/Downsell",
  outro: "Outro produto",
};
