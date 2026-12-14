-- FocoFlow · 0033 · Valor bruto Hotmart (faturamento bruto x líquido)
-- Utmify: faturamento bruto = preço pago pelo comprador; líquido =
-- comissão do produtor (já descontadas taxas/impostos da Hotmart).
-- hotmart_events.value guarda o líquido (comissão); gross_value passa
-- a guardar o preço cheio para o card Faturamento Bruto bater.
alter table public.hotmart_events
  add column if not exists gross_value numeric,
  add column if not exists gross_currency text;
