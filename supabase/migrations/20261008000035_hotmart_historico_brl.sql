-- FocoFlow · 0035 · Histórico Hotmart + BRL real por venda
-- Utmify converte cada venda pela cotação do dia; câmbio fixo divergia
-- (30d: R$ 305,21 x R$ 302,76). revenue_brl guarda o líquido REAL em
-- reais de cada venda (webhook quando a Hotmart manda em BRL, ou CSV
-- importado do relatório Hotmart). IC histórico entra como eventos
-- pendentes/cancelados importados, sem inventar pedido.
alter table public.hotmart_events
  add column if not exists revenue_brl numeric,
  add column if not exists gross_brl numeric;
alter table public.hotmart_sales
  add column if not exists revenue_brl numeric;
