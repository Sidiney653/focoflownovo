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
