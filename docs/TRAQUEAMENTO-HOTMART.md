# Traqueamento próprio (Hotmart)

Plataforma de traqueamento do Sidiney dentro do FocoFlow, sem depender
de pixel: a Hotmart avisa cada IC/venda/cancelamento por webhook.

## Peças
- Aba **Traqueamento** (`/traqueamento`): eventos ao vivo, totais do dia
  em US$ e R$, por produto, por campanha (UTM) e lucro vs gasto do Meta.
- Webhook: `POST https://focoflownovo.vercel.app/api/hotmart/webhook`
  (`GET` = health check). Grava em `hotmart_events` (migration 0021) e
  alimenta o agregado diário `hotmart_sales` da aba de tráfego.
- Script de UTM na aba: cole nas páginas de venda para a venda voltar
  com `utm_campaign`/`utm_content` (via parâmetro `sck` do checkout).

## Configuração (uma vez)
1. Rodar o bloco 0021 de `supabase/SQL-PARA-RODAR-AGORA.sql` no Supabase.
2. Na Hotmart: Ferramentas → Webhook → cadastrar a URL acima, marcando
   compra aprovada, aguardando pagamento, cancelada e reembolsada.
3. Recomendado: copiar o **hottok** que a Hotmart mostra e criar a
   variável `HOTMART_HOTTOK` na Vercel (Production). Sem ela o webhook
   aceita qualquer POST bem formado; com ela, rejeita hottok errado.
   `SUPABASE_SERVICE_ROLE_KEY` já existe na Vercel (usada pelo Radar).

## Regras
- Evento duplicado (mesma transação + tipo) é ignorado.
- Eventos de teste (`TEST` no tipo/transação) gravam marcados e nunca
  entram nos totais.
- Valor = comissão do produtor quando presente; senão preço cheio.
- E-mail do comprador só mascarado; payload bruto sem dados pessoais.
- Reembolso/chargeback/cancelamento abatem o agregado do dia.

## Fase 2 — estrutura completa (2026-12-13)
Abas em /traqueamento: Resumo | Meta (Contas/Campanhas/Conjuntos/Anúncios,
colunas personalizáveis persistidas) | UTMs | Pedidos | Eventos |
Relatórios (CSV) | Regras | Taxas | Despesas | Notificações | Integrações.
Só Meta + Hotmart. Dashboard padrão FATIAS DE BOLO 01: front PRO + Bases,
order bumps (Cheesecakes, Brownies, Postres en Vaso, Rellenos, Vitrina) e
upsell/downsell Taller rastreados separados por produto (transação própria
na Hotmart), somados no faturamento/lucro. PURCHASE_COMPLETE não soma de
novo no agregado (só PURCHASE_APPROVED).
Migration 0022 (tracking_rules/rule_runs/expenses/fees/notifications/
preferences + payment_type/country em hotmart_events): rodar o bloco 0022
de supabase/SQL-PARA-RODAR-AGORA.sql no SQL Editor.
Regras: POST /api/traqueamento/rules/run {dryRun} — sem META_ACCESS_TOKEN
só avalia e registra; com token executa pausar/ativar/orçamento no Facebook.
Script UTM: colar nas páginas de venda (rebanadasdepastel, cápsulas) antes
de </body> — snippet copiável na aba Integrações.
