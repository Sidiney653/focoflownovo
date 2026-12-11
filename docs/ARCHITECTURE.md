# Arquitetura do FocoFlow

## Camadas
```
src/
  app/            Rotas (App Router). (auth) = públicas, (app) = privadas. Páginas são finas.
  components/
    ui/           Primitivos no padrão shadcn/ui (Radix + Tailwind)
    shared/       Reutilizáveis: avatar, empty state, confirmação, campo de formulário
    layout/       Shell: sidebar, drawer mobile, topo, busca global, PWA
  features/<mod>/ Por módulo: actions.ts (Server Actions + Zod), schemas.ts, constants.ts, utils/, components/
  services/       Acesso a dados (recebem um SupabaseClient)
  lib/            Supabase (client/server/admin/middleware), sessão, permissões, env
  hooks/ types/ utils/
supabase/migrations/  Schema, RLS, triggers, Storage, Realtime
tests/sql/            Testes de comportamento do banco
```

## Decisões principais
1. **Workspace = equipe.** "teams"/"team_members" da especificação são `workspaces`/`workspace_members`.
   Todo dado relevante tem `workspace_id`. Um usuário pode participar de vários workspaces; o atual fica no
   cookie `ff_workspace` e é trocado pelo menu do perfil.
2. **Regras no banco.** RLS define quem vê o quê; triggers geram histórico e notificações. Nenhum evento
   depende do frontend lembrar de registrá-lo, e as regras valem também para acesso direto à API.
3. **Papéis:** administrador (tudo), gestor (todas as tarefas, atribui a qualquer pessoa), membro (tarefas que
   criou, em que é responsável ou colaborador; só atribui a si mesmo). A matriz está em `src/lib/permissions.ts`,
   ponto único para evoluir para permissões personalizadas.
4. **Mutações via Server Actions**, com validação Zod no servidor e RLS no banco (defesa em camadas).
   Uploads vão direto do navegador para o Storage, protegidos por políticas que exigem acesso à tarefa.
5. **Filtros de tarefas no cliente** sobre até 2.000 tarefas por workspace (resposta instantânea). Acima disso,
   mover filtros para consultas paginadas em `services/tasks.service.ts`.
6. **Datas:** "hoje" é calculado no navegador (fuso do usuário). Alertas de prazo gerados no banco usam a data
   do servidor (UTC).
7. **PWA:** manifesto em `src/app/manifest.ts`; `public/sw.js` só mostra uma tela offline e não guarda dados
   privados em cache.

## Status dos módulos
Implementados: Autenticação, Layout/PWA, Equipe, Tarefas (lista, kanban, calendário, detalhes, checklist,
comentários, anexos, histórico), Notificações em tempo real, Busca global (Ctrl+K), Dashboard, Configurações, Radar Meta Ads (RSS gratuito, coleta no servidor com Service Role; usuários não conseguem inserir notícias).

Tabelas e RLS prontas, interface pendente: Metas, Hábitos, Planejamento, Notas, Criação de Conteúdo, Finanças,
Central do Gestor, Dívidas, Modo Foco, Memória, Relatórios. No menu aparecem como "Em breve", desabilitados.
