# Fluxo de relatórios de tráfego do Muse no FocoFlow

Aba **Gasto em tráfego infoproduto** (`/gasto-trafego-infoproduto`),
pedida pelo Sidiney em 2026-12-13: toda vez que o Muse mandar um
relatório de campanhas no chat, alimenta esta aba também — produto,
campanha, gasto, **imposto do Meta**, cliques, visitas na página,
custo por visita, CTR, IC, **custo por IC** (gasto ÷ IC; — quando
IC é 0), compras e faturamento/retorno, com filtro
de data e totais do período. Métricas vêm da **Utmify** (regra dele).

Dados na tabela `traffic_reports` (Supabase, RLS por workspace).
Uma linha por (data, produto, campanha): reenviar o mesmo dia
**atualiza** a linha (upsert), não duplica. Campo não apurado vai
`null` — nunca inventar número (inclusive imposto do Meta: só lançar
quando apurado, sem presumir alíquota).

## Caminho principal (funciona hoje, sem nenhuma chave): link de 1 toque

O Muse gera um link com as linhas dentro (JSON em base64url) e manda
junto do relatório no chat. O Sidiney abre logado e toca em
**Adicionar ao relatório** — gravação com a sessão dele, RLS normal.
Também dá para colar o link no campo da aba.

```bash
python3 - <<'EOF'
import base64, json
payload = {"v": 1, "tipo": "trafego", "linhas": [
  {"data": "2026-12-13", "produto": "Rebanadas de Pastel",
   "campanha": "Campanha 09 Fatias de bolo - 13/12",
   "gasto": 10.20, "impostoMeta": None, "cliques": None,
   "visitas": None, "ctr": None, "ic": 1, "compras": 0,
   "faturamento": None, "notas": "Parcial até 09:06 (Utmify)"},
]}
code = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
print(f"https://focoflownovo.vercel.app/gasto-trafego-infoproduto?importar={code}")
EOF
```

**Produto = página de venda ativa na campanha** (regra do Sidiney,
2026-12-13): definir `produto` pela página de vendas para onde a
campanha aponta e **sempre preencher** — é assim que ele filtra e vê
quais produtos estão no período. Na aba há filtro por produto
(chips com os produtos presentes no período), nome do produto em
destaque por linha e **resumo/subtotal por produto** (gasto,
imposto, cliques, visitas, IC, custo/IC, compras, faturamento).

Campos da linha: `data` (yyyy-MM-dd, America/Sao_Paulo) e `produto`
obrigatórios; `campanha`, `conta`, `gasto`, `impostoMeta`, `cliques`,
`visitas`, `custoPorVisita` (calculado se ausente e houver
gasto+visitas), `ctr` (em %, ex. 2.35), `ic`, `compras`,
`faturamento`, `moeda` (padrão BRL), `notas`. `custoPorIc` não vai
no payload: a aba calcula gasto ÷ IC por linha e nos totais
(null/— quando IC é 0 ou não apurado), sem coluna nova no banco.
No relatório do chat, mostrar custo por IC sempre, por campanha e
no total. Validação em
`src/lib/trafego/import-code.ts`.

## Caminho automático (opcional, desligado por padrão): API com segredo

`POST /api/muse/trafego` grava direto, sem toque, **somente** se
existirem na Vercel `MUSE_IMPORT_SECRET` (segredo do Sidiney, guardado
no cofre do Muse, nunca no chat/código) e
`SUPABASE_SERVICE_ROLE_KEY`. Sem elas responde `503`.

```bash
curl -X POST https://focoflownovo.vercel.app/api/muse/trafego \
  -H "Authorization: Bearer $MUSE_IMPORT_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"linhas":[{"data":"2026-12-13","produto":"Rebanadas de Pastel","campanha":"Campanha 09","gasto":10.20,"impostoMeta":null,"ic":1,"compras":0}]}'
```

## Totais na aba

Gasto, imposto do Meta, **custo total = gasto + imposto**, cliques,
visitas, custo por visita, CTR médio, IC, **custo por IC**
(gasto ÷ IC do período), compras, faturamento,
lucro (faturamento − custo total) e ROAS (faturamento ÷ custo
total), sempre do período filtrado, com linha TOTAL DO PERÍODO
embaixo da tabela.

## Vendas Hotmart por produto (2026-12-13)
Resumo por produto mostra vendas de cada produto em US$ e R$ (cotação rotulada, R$ 5,75), direto da Hotmart — nunca compras/faturamento da Utmify. Dados dia a dia em `hotmart_sales` (migration 0020; seed embutido sobe sozinho no load, flag v2; sem a tabela, exibe o embutido). O filtro de data filtra TUDO na aba: linhas de tráfego, totais, resumo por produto, vendas/faturamento Hotmart e lucro. Lucro do período = faturamento Hotmart (R$) do período − (gasto + imposto Meta do período). Produtos só-Hotmart (sem campanha) também aparecem no resumo.
