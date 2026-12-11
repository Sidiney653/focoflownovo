-- =====================================================================
-- FocoFlow · 0008 · Radar: tradução automática para português
-- =====================================================================
alter table public.radar_items
  add column if not exists lang text,
  add column if not exists translated boolean not null default false,
  add column if not exists title_original text,
  add column if not exists summary_original text;
