-- =====================================================================
-- FocoFlow · 0037 · Produtos Prontos: links de referência
-- Pedido do Sidiney 16/12/2026: no card do produto pronto, guardar
-- também o link da página original que ele modelou/copiou e o link
-- da Biblioteca de Anúncios do produto modelado.
-- =====================================================================

alter table public.finished_products
  add column if not exists reference_sales_url text not null default ''
    check (char_length(reference_sales_url) <= 2000),
  add column if not exists reference_library_url text not null default ''
    check (char_length(reference_library_url) <= 2000);
