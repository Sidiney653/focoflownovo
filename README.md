# FocoFlow

Web app de produtividade, gestão de tarefas e organização de equipe.
Next.js 15 (App Router) · TypeScript · Tailwind · shadcn/ui · Supabase (Postgres, Auth, Storage, Realtime).

Funciona no navegador do computador, tablet e celular, e pode ser **instalado como aplicativo** (PWA):
ícone na tela inicial, abre em tela cheia, sem barra do navegador.

---

## Colocar o app no ar (cerca de 20 minutos, planos gratuitos)

Você precisa de 3 contas gratuitas: **GitHub**, **Supabase** e **Vercel**.

### 1. Banco de dados (Supabase)
1. Crie um projeto em https://supabase.com.
2. No menu **SQL Editor**, abra e execute, **nesta ordem**, cada arquivo de `supabase/migrations/`:
   1. `20261006000001_core_workspaces.sql`
   2. `20261006000002_tasks_notifications.sql`
   3. `20261006000003_modules.sql`
   4. `20261006000004_storage_realtime.sql`
   5. `20261008000005_radar_enum.sql`
   6. `20261008000006_radar.sql`
   7. `20261008000007_radar_ads.sql`
   8. `20261008000008_radar_translation.sql`
   9. `20261008000009_radar_whatsapp_direct.sql`
   10. `20261008000010_ofertas_validadas.sql` — tabelas `offers` e `offer_observations` (Ofertas Validadas, com RLS por workspace)
   11. `20261008000011_notas_financas_dividas.sql` — tabela nova `clients` e colunas novas nas tabelas já existentes da 0003 (`notes`, `financial_transactions` e `debts`, com RLS por workspace; dívidas geram a saída correspondente em Finanças). Não recria essas tabelas, que já existem desde a 0003.
   12. `20261008000012_radar_lowticket.sql` — fontes de notícias sobre o mercado low ticket no Radar
   13. `20261008000013_ofertas_auto_pull.sql` — estado da verificação automática das ofertas (`check_status`, `last_checked_at`, `last_check_error`): ao cadastrar só o link da Biblioteca, o sistema tenta puxar nome, preço, página de vendas, quantidade de anúncios e desde quando a oferta roda; se a Biblioteca bloquear, o card mostra o erro e os dados podem ser editados manualmente
   14. `20261008000014_conteudo_metas_planejamento_habitos.sql` — tabelas novas `content_types` (tipos de conteúdo) e `plans` (planejamentos com datas), e coluna `content_type_id` em `content_items`. Não recria `goals`, `habits`, `habit_logs` e `content_items`, que já existem desde a 0003. A Central do Gestor reutiliza a tabela `clients` da 0011 (a mesma de Finanças): não existe aba "Clientes" na lateral, os clientes vivem só na Central do Gestor.

   Alternativa via terminal: `npx supabase link --project-ref SEU_REF` e depois `npx supabase db push`.
3. Em **Project Settings → API**, copie: `Project URL`, `anon public key` e `service_role key`.

### 2. Código (GitHub)
Descompacte o projeto e envie para um repositório **privado** no GitHub
(pelo site: *New repository → uploading an existing file*, ou via `git push`).

### 3. Hospedagem (Vercel)
1. Em https://vercel.com → **Add New → Project** → importe o repositório.
2. Em **Environment Variables**, cadastre:

   | Variável | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL do Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key |
   | `NEXT_PUBLIC_SITE_URL` | endereço do app, ex.: `https://focoflow.vercel.app` |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key (necessária para o Radar Meta Ads e para os convites por e-mail) |
   | `CRON_SECRET` | um texto aleatório longo, inventado por você (protege a coleta agendada do Radar) |

3. Clique em **Deploy**. Ao final você recebe o endereço do seu app.

### 4. Ligar o login ao endereço do app (Supabase)
Em **Authentication → URL Configuration**:
- **Site URL**: o endereço da Vercel (ex.: `https://focoflow.vercel.app`)
- **Redirect URLs**: adicione `https://focoflow.vercel.app/auth/callback` e `https://focoflow.vercel.app/auth/confirm`
  (e `http://localhost:3000/**` se for rodar localmente).

Pronto. Acesse o endereço e crie sua conta: você vira **Administrador** do seu workspace.
Depois adicione a equipe em **Equipe**.

### 5. Instalar como aplicativo
- **Android (Chrome):** menu ⋮ → *Instalar app* ou *Adicionar à tela inicial*.
- **iPhone (Safari):** botão Compartilhar → *Adicionar à Tela de Início*.
- **Computador (Chrome/Edge):** ícone de instalar na barra de endereço.

---

## Radar de Anúncios — Meta, Google, YouTube, WhatsApp e resposta direta (gratuito)

A aba **Radar de Anúncios** reúne notícias e mudanças sobre anúncios online na **Meta**, no **Google** e no **YouTube**
a partir de 15 feeds RSS gratuitos: Google Notícias (PT e EN) para Meta Ads, Google Ads e YouTube Ads, Meta Newsroom,
Meta for Developers, Google Ads & Commerce Blog, Google Ads Developer Blog, YouTube Official Blog, Jon Loomer,
Search Engine Land, PPC Land e Social Media Today. Cada notícia recebe a etiqueta da plataforma (Meta, Google, YouTube)
e pode ser filtrada por ela. Também acompanha **campanhas de WhatsApp** (click-to-WhatsApp, WhatsApp Business) e
**resposta direta** (copy, funil, VSL, oferta, leads, remarketing), com 6 fontes extras, e o **mercado low ticket** (ofertas de baixo ticket / tripwire), com 3 fontes extras e o tema "Low ticket" no filtro. Notícias em inglês são **traduzidas automaticamente para o português** (serviço gratuito
MyMemory; cerca de 25 por coleta). Para traduzir também os resumos e aumentar a cota diária, preencha `TRANSLATE_EMAIL`
na Vercel com o seu e-mail.
Cada notícia é classificada por tema (Instabilidade, Políticas, API, Mensuração, IA/Advantage+, Formatos,
Entrega e custos, Mercado), com resumo das últimas 24 horas, filtros, busca, "não lidas" e "salvas".
Uma vez por dia chega uma notificação no sino com o total de novidades e alertas.
O **Dashboard** também mostra o card **Anúncios hoje** com os 5 destaques das últimas 24 horas (alertas primeiro);
ao abrir o Dashboard, o app já busca novidades.

**Como a atualização acontece (sem custo):**
1. Sempre que alguém abre a aba, e a cada 15 minutos enquanto ela estiver aberta, o app busca novidades
   (no máximo uma coleta a cada 10 minutos por workspace). O botão **Atualizar agora** força a busca.
2. A Vercel roda uma coleta automática por dia (`vercel.json`, 6h de Brasília) — limite do plano gratuito.
3. **De hora em hora, mesmo com o app fechado (opcional, gratuito):** no Supabase, ative as extensões
   `pg_cron` e `pg_net` (Database → Extensions) e rode no SQL Editor, trocando o endereço e o segredo:
   ```sql
   select cron.schedule('focoflow-radar', '0 * * * *', $$
     select net.http_get(
       url := 'https://SEU-APP.vercel.app/api/radar/cron',
       headers := jsonb_build_object('Authorization', 'Bearer SEU_CRON_SECRET')
     );
   $$);
   ```

**Fontes:** o administrador gerencia em **Radar → Fontes**: ativar/desativar, editar palavras-chave
(filtram fontes gerais para manter só o que for sobre Meta) e adicionar qualquer feed RSS/Atom — o app testa a
fonte na hora e mostra se está funcionando. Se algum site mudar o endereço do feed, a fonte aparece com erro
e as demais continuam funcionando.

## Notas, Finanças, Dívidas e Relatórios

- **Notas:** bloco de anotações com várias notas (criar, editar, excluir, buscar). Salvas no Supabase, por workspace.
- **Finanças:** o cérebro total das finanças — entradas e saídas com valor, data, categoria e descrição, totais, saldo e totais do mês. **Clientes:** cada cliente tem valor mensal do contrato e duração em meses; o total do contrato é calculado sozinho (valor × meses).
- **Dívidas:** botão para inserir dívidas (água, energia, aluguel, etc.) com valor, vencimento, status e recorrência. Cada dívida cadastrada cria automaticamente uma **saída em Finanças** vinculada à dívida — é assim que as dívidas aparecem nos totais de Finanças e nos Relatórios. Editar a dívida atualiza a saída; excluir a dívida remove a saída; marcar como paga não apaga a saída.
- **Relatórios:** gráficos montados com os dados reais de Finanças e Dívidas — pizza (gastos por categoria), colunas (entradas vs saídas por mês) e linha (evolução do saldo), além de resumo com maior categoria de gasto, total em contratos e dívidas.

## Ofertas Validadas — só o link da Biblioteca

Para cadastrar uma oferta, basta colar **somente o link da Biblioteca de Anúncios** (link do perfil). O sistema tenta puxar sozinho o nome da oferta, o preço (visto na página de vendas), o link da página de vendas, a quantidade de anúncios ativos e desde quando a oferta está rodando, e mostra "buscando dados..." no card enquanto verifica. A Meta bloqueia a leitura automática com frequência — nesse caso o card mostra o erro honestamente e os campos podem ser preenchidos manualmente, sem inventar nenhum dado. O Muse coloca ofertas na aba Do Muse do mesmo jeito: só o link, tudo automático.

## Rodar localmente
```bash
cp .env.example .env.local   # preencha com os dados do Supabase
npm install
npm run dev                  # http://localhost:3000
```

Scripts: `npm run typecheck` · `npm run lint` · `npm run build` · `npm run db:types` (gera tipos do banco).

## Opcional
- **E-mails de convite:** com `SUPABASE_SERVICE_ROLE_KEY` configurada, a pessoa convidada recebe e-mail.
  Sem ela, o convite fica pendente e a pessoa entra automaticamente ao se cadastrar com o e-mail convidado.
  No template **Invite user** do Supabase, use o link:
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/reset-password`
- **Alertas de prazo agendados:** o app já gera alertas de prazo ao ser aberto. Para gerá-los mesmo com o app
  fechado, ative a extensão `pg_cron` no Supabase e rode:
  `select cron.schedule('focoflow-prazos', '0 * * * *', 'select public.sync_all_deadline_notifications()');`
- **Confirmação de e-mail no cadastro:** controlada em *Authentication → Providers → Email*.

## Testes do banco
`tests/sql/run.sh` aplica as migrations num PostgreSQL local (com o ambiente Supabase simulado) e roda
32 verificações de RLS, permissões, convites, histórico, notificações e Storage.

## Segurança
- A `SUPABASE_SERVICE_ROLE_KEY` só é usada no servidor (`src/lib/supabase/admin.ts`, marcado com `server-only`).
  Nunca coloque o prefixo `NEXT_PUBLIC_` nela.
- Todas as tabelas têm Row Level Security: ninguém acessa dados de outro workspace.

Arquitetura e decisões técnicas: `docs/ARCHITECTURE.md`.
