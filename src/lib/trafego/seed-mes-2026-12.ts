// Relatório do mês 01-13/12/2026 (Utmify, dia a dia) — sobe sozinho na aba, sem toque.
import type { TrafficRowInput } from "./import-code";

export const SEED_MES_FLAG = "focoflow-seed-mes-2026-12-v2";

// [data, produto, campanha, gasto, impostoMeta, cliques, visitas, ctr, ic, compras, faturamento]
const RAW: [string,string,string,number,number,number,number,number,number,number,number][] = [
  ["2026-12-06", "Rebanadas de Pastel PRO", "Campanha 02 Fatias de bolo", 22.39, 3.09, 37, 34, 5.67, 2, 0, 0.0],
  ["2026-12-06", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo", 26.7, 3.69, 26, 24, 6.81, 4, 0, 0.0],
  ["2026-12-06", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo", 18.9, 2.61, 30, 23, 2.76, 1, 0, 0.0],
  ["2026-12-07", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo", 47.01, 6.5, 41, 34, 3.48, 4, 3, 141.74],
  ["2026-12-07", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo", 28.14, 3.89, 14, 13, 3.89, 3, 0, 0.0],
  ["2026-12-07", "Rebanadas de Pastel PRO", "Campanha 02 Fatias de bolo", 25.45, 3.52, 21, 17, 3.7, 0, 0, 0.0],
  ["2026-12-08", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo", 34.14, 4.72, 46, 31, 3.11, 5, 1, 35.49],
  ["2026-12-08", "Rebanadas de Pastel PRO", "[BID] Campanha 01 Fatias de bolo", 0.03, 0.0, 1, 1, 3.7, 0, 0, 0.0],
  ["2026-12-08", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo", 23.81, 3.29, 30, 23, 8.82, 1, 0, 0.0],
  ["2026-12-08", "Rebanadas de Pastel PRO", "Campanha 02 Fatias de bolo", 16.84, 2.33, 11, 10, 3.13, 0, 0, 0.0],
  ["2026-12-09", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo - VSL - 09/10", 48.52, 6.71, 61, 56, 1.68, 1, 0, 0.0],
  ["2026-12-09", "Rebanadas de Pastel PRO", "Campanha 02 Fatias de bolo - VSL - 09/10", 56.26, 7.78, 51, 45, 2.19, 1, 0, 0.0],
  ["2026-12-09", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo - VSL - 09/10", 54.26, 7.5, 60, 50, 2.04, 1, 0, 0.0],
  ["2026-12-09", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo - SEM VSL - 09/10", 37.82, 5.23, 31, 30, 4.53, 6, 0, 0.0],
  ["2026-12-09", "Rebanadas de Pastel PRO", "Campanha 02 Fatias de bolo - SEM VSL - 09/10", 32.76, 4.53, 18, 16, 2.76, 4, 0, 0.0],
  ["2026-12-09", "Rebanadas de Pastel PRO", "[BID] Campanha 01 Fatias de bolo", 0.07, 0.01, 0, 0, 0.0, 0, 0, 0.0],
  ["2026-12-09", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo", 2.84, 0.39, 4, 5, 0.96, 0, 0, 0.0],
  ["2026-12-10", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo - SEM VSL - 09/10", 43.93, 6.07, 29, 24, 2.71, 4, 1, 24.99],
  ["2026-12-10", "Rebanadas de Pastel PRO", "Campanha 02 Fatias de bolo - SEM VSL - 09/10", 51.6, 7.13, 38, 30, 6.74, 4, 0, 0.0],
  ["2026-12-10", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo - VSL - 09/10", 21.18, 2.93, 13, 9, 4.05, 0, 0, 0.0],
  ["2026-12-10", "Rebanadas de Pastel PRO", "Campanha 02 Fatias de bolo - VSL - 09/10", 14.03, 1.94, 7, 7, 2.45, 0, 0, 0.0],
  ["2026-12-10", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo - VSL - 09/10", 33.02, 4.56, 20, 16, 2.07, 3, 0, 0.0],
  ["2026-12-10", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo", 4.91, 0.68, 5, 5, 2.37, 0, 0, 0.0],
  ["2026-12-10", "Mundo de las Cápsulas", "Campanha Capsula cha 02 - 10/12", 34.51, 4.77, 32, 25, 6.39, 3, 1, 61.18],
  ["2026-12-10", "Mundo de las Cápsulas", "Campanha Capsula cha 03 - 10/12", 33.34, 4.61, 20, 18, 5.13, 1, 0, 0.0],
  ["2026-12-10", "Mundo de las Cápsulas", "Campanha Capsula cha 01 - 10/12", 34.75, 4.8, 23, 18, 4.29, 2, 0, 0.0],
  ["2026-12-11", "Rebanadas de Pastel PRO", "Campanha 07 Fatias de bolo - 11/12", 20.17, 2.79, 12, 10, 3.5, 3, 2, 50.9],
  ["2026-12-11", "Rebanadas de Pastel PRO", "Campanha 05 Fatias de bolo - 11/12", 27.21, 3.76, 15, 11, 2.63, 6, 2, 49.64],
  ["2026-12-11", "Rebanadas de Pastel PRO", "Campanha 02 Fatias de bolo - SEM VSL - 09/10", 9.22, 1.27, 4, 4, 3.17, 0, 0, 0.0],
  ["2026-12-11", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo - SEM VSL - 09/10", 20.04, 2.77, 14, 15, 3.2, 1, 0, 0.0],
  ["2026-12-11", "Rebanadas de Pastel PRO", "Campanha 08 Fatias de bolo - 11/12", 17.56, 2.43, 14, 13, 1.52, 2, 0, 0.0],
  ["2026-12-11", "Rebanadas de Pastel PRO", "Campanha 06 Fatias de bolo - 11/12", 20.39, 2.82, 14, 12, 2.32, 3, 0, 0.0],
  ["2026-12-11", "Rebanadas de Pastel PRO", "Campanha 04 Fatias de bolo - 11/12", 22.03, 3.04, 12, 11, 3.63, 4, 0, 0.0],
  ["2026-12-11", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo", 11.72, 1.62, 13, 11, 4.5, 1, 0, 0.0],
  ["2026-12-11", "Mundo de las Cápsulas", "Campanha Capsula cha 03 - 10/12", 14.17, 1.96, 3, 3, 2.13, 0, 0, 0.0],
  ["2026-12-11", "Mundo de las Cápsulas", "Campanha Capsula cha 02 - 10/12", 25.54, 3.53, 25, 18, 5.98, 4, 0, 0.0],
  ["2026-12-11", "Mundo de las Cápsulas", "Campanha Capsula cha 01 - 10/12", 7.44, 1.03, 3, 4, 3.8, 0, 0, 0.0],
  ["2026-12-12", "Rebanadas de Pastel PRO", "Campanha 03 Fatias de bolo - SEM VSL - 09/10", 2.7, 0.37, 1, 1, 2.7, 0, 0, 0.0],
  ["2026-12-12", "Rebanadas de Pastel PRO", "Campanha 08 Fatias de bolo - 11/12", 11.6, 1.6, 5, 3, 1.02, 0, 0, 0.0],
  ["2026-12-12", "Rebanadas de Pastel PRO", "Campanha 07 Fatias de bolo - 11/12", 10.78, 1.49, 7, 5, 2.24, 2, 0, 0.0],
  ["2026-12-12", "Rebanadas de Pastel PRO", "Campanha 06 Fatias de bolo - 11/12", 11.06, 1.53, 14, 11, 3.46, 1, 0, 0.0],
  ["2026-12-12", "Rebanadas de Pastel PRO", "Campanha 05 Fatias de bolo - 11/12", 16.92, 2.34, 11, 9, 3.23, 3, 0, 0.0],
  ["2026-12-12", "Rebanadas de Pastel PRO", "Campanha 04 Fatias de bolo - 11/12", 7.29, 1.01, 8, 7, 7.34, 1, 0, 0.0],
  ["2026-12-12", "Mundo de las Cápsulas", "Campanha Capsula cha 02 - 10/12", 0.85, 0.12, 3, 3, 25.0, 1, 1, 26.31],
  ["2026-12-13", "Rebanadas de Pastel PRO", "Campanha 10 Fatias de bolo - 13/12", 15.32, 2.12, 11, 8, 2.12, 0, 0, 0.0],
  ["2026-12-13", "Rebanadas de Pastel PRO", "Campanha 09 Fatias de bolo - 13/12", 15.29, 2.11, 15, 14, 3.47, 1, 0, 0.0],
  ["2026-12-13", "Rebanadas de Pastel PRO", "Campanha 11 Fatias de bolo - 13/12", 17.23, 2.38, 12, 12, 2.6, 1, 0, 0.0],
  ["2026-12-13", "Rebanadas de Pastel PRO", "Campanha 01 Fatias de bolo", 11.19, 1.55, 13, 7, 2.94, 0, 0, 0.0],
];

export const SEED_MES_2026_12: TrafficRowInput[] = RAW.map(([data,produto,campanha,gasto,impostoMeta,cliques,visitas,ctr,ic,compras,faturamento]) => ({
  data, produto, campanha, gasto, impostoMeta, cliques, visitas, ctr, ic, compras, faturamento,
  custoPorVisita: visitas > 0 ? Math.round((gasto / visitas) * 10000) / 10000 : null,
  moeda: "BRL", notas: "Utmify mês 01-13/12; imposto Meta estimado 13,82%",
}));

// Hotmart mês 01-13/12/2026 (vendas/faturamento vêm da Hotmart, não da Utmify)
export const HOTMART_MES_2026_12 = { vendas: 35, usd: 198.51, brl: 1141.43, cotacao: 5.75 };

// Hotmart dia a dia por produto 01-13/12/2026 (vendas/faturamento da Hotmart)
export const HOTMART_SEED_FLAG = "focoflow-seed-hotmart-2026-12-v2";
export const COTACAO_USD_BRL = 5.75;
export interface HotmartSaleInput { data: string; produto: string; vendas: number; usd: number; }
const HOTMART_RAW: [string,string,number,number][] = [
  ["2026-12-01", "Atelier de Tabletas - Recetario Edición Premium", 2, 12.56],
  ["2026-12-01", "Bombones y Trufas - Recetario", 1, 4.41],
  ["2026-12-01", "Moldes de Cajas - Plantillas para Imprimir", 1, 4.41],
  ["2026-12-02", "Atelier de Tabletas - Recetario Edición Premium", 4, 24.99],
  ["2026-12-02", "Barras Rellenas - Recetario", 3, 13.31],
  ["2026-12-02", "Bombones y Trufas - Recetario", 1, 4.40],
  ["2026-12-02", "Colección Navidad - Recetario", 1, 4.42],
  ["2026-12-02", "Moldes de Cajas - Plantillas para Imprimir", 1, 4.42],
  ["2026-12-03", "Atelier de Tabletas - Recetario Edición Premium", 2, 12.43],
  ["2026-12-03", "Moldes de Cajas - Plantillas para Imprimir", 1, 4.45],
  ["2026-12-04", "Atelier de Tabletas - Recetario Edición Premium", 1, 6.27],
  ["2026-12-05", "Atelier de Tabletas - Recetario Edición Premium", 2, 12.46],
  ["2026-12-06", "Atelier de Tabletas - Recetario Edición Premium", 2, 12.45],
  ["2026-12-07", "20 Recetas de Cheesecakes para Vender", 1, 4.38],
  ["2026-12-07", "Bases de Pastelería Profesional", 1, 6.20],
  ["2026-12-07", "Rebanadas de Pastel PRO", 1, 14.33],
  ["2026-12-08", "Bases de Pastelería Profesional", 1, 6.22],
  ["2026-12-10", "Mundo de las Cápsulas", 1, 10.71],
  ["2026-12-10", "Rebanadas de Pastel PRO", 1, 4.40],
  ["2026-12-11", "20 Recetas de Cheesecakes para Vender", 1, 4.34],
  ["2026-12-11", "Rebanadas de Pastel PRO", 3, 13.21],
  ["2026-12-12", "Bebidas Frías", 1, 4.58],
  ["2026-12-12", "Cajas y Regalos", 1, 4.58],
  ["2026-12-12", "Mundo de las Cápsulas", 1, 4.58],
];
export const HOTMART_SEED_2026_12: HotmartSaleInput[] = HOTMART_RAW.map(([data,produto,vendas,usd]) => ({ data, produto, vendas, usd }));
