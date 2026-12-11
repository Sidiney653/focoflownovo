-- =====================================================================
-- FocoFlow · 0013 · Ofertas Validadas: puxar dados só com o link
-- Regra: ao cadastrar uma oferta, o usuário coloca SOMENTE o link da
-- Biblioteca de Anúncios (link do perfil). Nada mais é obrigatório.
-- O sistema tenta puxar automaticamente, a partir só desse link:
-- nome da oferta, preço (visto na página de vendas), link da página
-- de vendas, quantidade de anúncios ativos e desde quando a oferta
-- está rodando. Enquanto a verificação roda, o card mostra
-- "buscando dados..."; se a Biblioteca bloquear a leitura, o card
-- mostra o erro honestamente e os campos podem ser editados
-- manualmente — nunca se inventa nome, preço, data ou contagem.
-- O mesmo fluxo vale para ofertas colocadas pelo Muse (aba Do Muse).
-- =====================================================================

alter table public.offers
  add column if not exists check_status text not null default 'pendente'
    check (check_status in ('pendente', 'buscando', 'ok', 'erro')),
  add column if not exists last_checked_at timestamptz,
  add column if not exists last_check_error text;

-- Ofertas já cadastradas (ex.: sementes) ficam como "ok": os dados
-- delas já foram conferidos na Biblioteca quando foram cadastradas.
update public.offers set check_status = 'ok' where check_status = 'pendente';
