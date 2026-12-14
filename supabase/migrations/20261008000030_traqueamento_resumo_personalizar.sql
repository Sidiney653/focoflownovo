-- 0030: personalização do Resumo do Traqueamento (lápis estilo Utmify).
-- Guarda cartões escolhidos/ordem por dashboard, cor e ocultar valores.
alter table public.tracking_preferences
  add column if not exists resumo_layout jsonb not null default '{}'::jsonb;
