# Fluxo de ofertas do Muse no FocoFlow

Regra do Sidiney (2026-12-13 19:21 -03): **toda oferta minerada sobe
automaticamente para Ofertas Validadas → Do Muse**, sem ele aprovar
nem tocar link para entrar. A aprovação dele é para **modelar**.
Oferta excluída no card não volta no próximo garimpo
(`excluded_offers`, migração 0025).

## Caminho principal: POST automático do Minerador

`POST https://focoflownovo.vercel.app/api/muse/ofertas`
com `Authorization: Bearer <segredo>`. O segredo fica fora do repo
(arquivo oculto do workspace do Minerador); no banco só o hash
SHA-256 (`muse_import_config`, migração 0025) — ou
`MUSE_IMPORT_SECRET` na Vercel, se configurado.

```bash
SECRET=$(cat ~/workspace/goals/low-ticket-infoproduct-pipeline/hidden_files/muse-import-secret.txt)
# Oferta nova (entra em Do Muse) ou já cadastrada (atualiza contagem
# e grava observação de hoje — o gráfico sobe/desce):
curl -X POST https://focoflownovo.vercel.app/api/muse/ofertas \
  -H "Authorization: Bearer $SECRET" -H "Content-Type: application/json" \
  -d '{"tipo":"validada","link":"https://www.facebook.com/ads/library/?...view_all_page_id=...",
       "nome":"...","preco":"US$ 14.90","paginaVendas":"https://...",
       "facebookPerfil":"https://www.facebook.com/profile.php?id=...",
       "anuncios":210,"desde":"2026-10-01"}'

# Só atualizar a contagem de uma oferta já cadastrada:
curl -X POST https://focoflownovo.vercel.app/api/muse/ofertas \
  -H "Authorization: Bearer $SECRET" -H "Content-Type: application/json" \
  -d '{"tipo":"observacao","link":"https://www.facebook.com/ads/library/?...","anuncios":250}'

# Dedupe do garimpo: ofertas Do Muse + excluídas pelo Sidiney
curl https://focoflownovo.vercel.app/api/muse/ofertas -H "Authorization: Bearer $SECRET"
```

Respostas: `criada:true` (nova), `existente:true` (contagem
atualizada), `excluida:true` (ele excluiu; não reinserir). Dados que
faltarem são puxados da Biblioteca/página de vendas; nada é inventado.

Pré-requisito único: rodar a migração
`supabase/migrations/20261008000025_minerador_automatico_do_claude.sql`
no SQL Editor do Supabase (cria `facebook_profile_url`,
`excluded_offers` e o hash do segredo). Antes disso o POST responde
401 e o app continua funcionando (perfil derivado do link).

## Reserva: link de importação (entra sozinho ao abrir logado)

Se o POST falhar, gerar o link com a oferta dentro (JSON base64url);
ao abrir logado ela entra em Do Muse sem toque de confirmação:

`https://focoflownovo.vercel.app/ofertas-validadas?importar=<código>`

Payload `validada`: `link` (Biblioteca), `nome`, `preco`,
`paginaVendas`, `facebookPerfil`, `anuncios`, `desde`.
Formato: `src/lib/offers/import-code.ts`.

Oferta modelada pronta → sub-aba **Ofertas Validadas** (aguardando
revisão dele): `?aba=validadas&importar=<código>`, payload `pronta`
(`nome`, `pagina`, `copyPagina`, `copiesCriativos`, `criativos`,
`original`, `notas`), ou POST `{"tipo":"pronta",...}`.

## Card em Do Muse

Gráfico em linha do histórico de anúncios com datas (sobe/desce
conforme as observações), cadastrada em, rodando desde, dias
rodando, contagem atual, prévia da página de vendas no card,
botões Perfil no Facebook (criativos), Biblioteca de Anúncios,
Página de vendas, Aprovar oferta (para modelar) e Excluir (com
confirmação; registra exclusão anti-reinserção).

<!-- histórico do fluxo anterior abaixo -->
# Fluxo de ofertas do Muse no FocoFlow

Como uma oferta minerada/modelada entra no FocoFlow sem enfraquecer a
segurança (RLS) e sem o Muse precisar da senha/sessão do Sidiney.

## Caminho principal (funciona hoje, sem nenhuma chave): link de 1 toque

O Muse gera um link com a oferta dentro (JSON em base64url) e manda no
chat. O Sidiney abre logado no FocoFlow e toca em **Adicionar** — a
gravação acontece com a sessão dele, nas regras normais do workspace.

- Oferta minerada aprovada → aba **Ofertas Validadas → Do Muse**
  (`origin = 'muse'`, já marcada como aprovada, dados puxados da
  Biblioteca automaticamente):
  `https://focoflownovo.vercel.app/ofertas-validadas?importar=<código>`
- Oferta modelada pronta → sub-aba **Ofertas Validadas** dentro de Ofertas Validadas (aguardando revisão):
  `https://focoflownovo.vercel.app/ofertas-validadas?aba=validadas&importar=<código>`

Também dá para colar o link no campo "Importar do Muse" de cada aba.

### Gerar o código (Muse, no terminal)

```bash
python3 - <<'EOF'
import base64, json
payload = {"v": 1, "tipo": "validada",
           "link": "https://www.facebook.com/ads/library/?...view_all_page_id=...",
           "nome": "Nome da oferta"}
code = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
print(f"https://focoflownovo.vercel.app/ofertas-validadas?importar={code}")
EOF
```

Oferta pronta:

```bash
python3 - <<'EOF'
import base64, json
payload = {"v": 1, "tipo": "pronta", "nome": "Nome da oferta",
           "pagina": "https://pagina-construida.vercel.app",
           "copyPagina": "Headline...\nBullets...",
           "copiesCriativos": "Criativo 1: ...\nCriativo 2: ...",
           "criativos": [{"label": "UGC 1", "url": "https://.../video.mp4"}],
           "original": "https://www.facebook.com/ads/library/?...",
           "notas": "US$ 5 · estrutura 1-1-3"}
code = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
print(f"https://focoflownovo.vercel.app/ofertas-validadas?aba=validadas&importar={code}")
EOF
```

Formato do payload: `src/lib/offers/import-code.ts` (validação no app;
link inválido é recusado na tela, nada é gravado).

## Caminho automático (opcional, desligado por padrão): API com segredo

`POST /api/muse/ofertas` grava direto, sem toque, **somente** se estas
variáveis existirem na Vercel (Project → Settings → Environment Variables):

- `MUSE_IMPORT_SECRET` — segredo criado pelo Sidiney e guardado no cofre
  do Muse (nunca no chat, nunca no código).
- `SUPABASE_SERVICE_ROLE_KEY` — a mesma que o Radar já usa.

Sem elas a rota responde `503` e nada é gravado. Com elas:

```bash
curl -X POST https://focoflownovo.vercel.app/api/muse/ofertas \
  -H "Authorization: Bearer $MUSE_IMPORT_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"tipo":"validada","link":"https://www.facebook.com/ads/library/?...","nome":"..."}'

curl -X POST https://focoflownovo.vercel.app/api/muse/ofertas \
  -H "Authorization: Bearer $MUSE_IMPORT_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"tipo":"pronta","nome":"...","pagina":"https://...","copyPagina":"...",
       "copiesCriativos":"...","criativos":[{"label":"UGC 1","url":"https://..."}],
       "original":"https://...","notas":"..."}'
```

## Passo a passo quando o Sidiney aprova uma oferta minerada

1. Muse confirma a aprovação no chat (Minerador/main).
2. Muse gera o link de importação `tipo: "validada"` com o link da
   Biblioteca da oferta e manda para o Sidiney tocar (ou, se a API
   estiver ligada, faz o POST acima).
3. A oferta aparece em **Ofertas Validadas → Do Muse**, aprovada, com
   nome/preço/página/anúncios puxados automaticamente.
4. Modelagem pronta → link `tipo: "pronta"` → sub-aba **Ofertas Validadas**.
5. Ele revisa e toca **Aprovar e subir campanha** → status
   "Aprovada para campanha". A campanha é montada depois em **rascunho**
   (Muse/Metinha); quem publica é sempre o Sidiney.

## Limites honestos

- Sem a API ligada, a entrada depende de 1 toque dele no link — é o
  preço de não enfraquecer a RLS nem compartilhar sessão/chave.
- Sub-aba Ofertas Validadas/Memória/Modo Foco/Mapa de Funil só sincronizam na
  nuvem depois de rodar `supabase/SQL-PARA-RODAR-AGORA.sql` uma vez no
  SQL Editor do Supabase. Antes disso salvam no aparelho, avisam na
  tela e sobem sozinhos quando as tabelas existirem.

## Aprovadas → Webdesigner (automático, 2026-12-13)

`GET /api/muse/ofertas` (Bearer) retorna `ofertasDoClaude` (não aprovadas),
`ofertasAprovadas` (approved=true, qualquer origem, com sales_link/price/
facebook_profile_url) e `excluidas`. Cron `focoflow-aprovadas-webdesigner`
a cada 5 min lê `ofertasAprovadas`, dedupe por id+link em
`hidden_files/aprovadas-webdesigner.md` e entrega cada aprovada nova ao
espaço Webdesigner via `receiveapprovedoffer`, avisando o Sidiney.
Sem aprovada nova: silêncio. Aprovação continua sendo só dele, no card.
