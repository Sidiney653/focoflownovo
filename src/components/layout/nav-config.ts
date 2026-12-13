import {
  BarChart3, Brain, CalendarRange, CheckSquare, Clapperboard, CreditCard, LayoutDashboard, NotebookPen,
  Radar, Repeat, Settings, Target, Timer, Users, Wallet, Briefcase, BadgeCheck, Workflow, Megaphone, Crosshair, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Módulos ainda não implementados ficam visíveis, mas desabilitados (sem telas falsas). */
  available: boolean;
}

// Ordem pedida pelo Sidiney (2026-12-12): Dashboard, Tarefas, Finanças,
// Dívidas e Central do Gestor primeiro; o resto depois. Não existe aba
// separada de ofertas modeladas: elas vivem dentro de Ofertas Validadas,
// na sub-aba "Ofertas Validadas" (ao lado de Minhas e Do Muse).
export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, available: true },
  { label: "Tarefas", href: "/tarefas", icon: CheckSquare, available: true },
  { label: "Finanças", href: "/financas", icon: Wallet, available: true },
  { label: "Dívidas", href: "/dividas", icon: CreditCard, available: true },
  { label: "Central do Gestor", href: "/central-do-gestor", icon: Briefcase, available: true },
  { label: "Ofertas Mineradas", href: "/ofertas-validadas", icon: BadgeCheck, available: true },
  { label: "Mapa de Funil", href: "/mapa-de-funil", icon: Workflow, available: true },
  { label: "Radar de Anúncios", href: "/radar", icon: Radar, available: true },
  { label: "Metas", href: "/metas", icon: Target, available: true },
  { label: "Criação de Conteúdo", href: "/conteudo", icon: Clapperboard, available: true },
  { label: "Planejamento", href: "/planejamento", icon: CalendarRange, available: true },
  { label: "Hábitos", href: "/habitos", icon: Repeat, available: true },
  { label: "Notas", href: "/notas", icon: NotebookPen, available: true },
  { label: "Relatórios", href: "/relatorios", icon: BarChart3, available: true },
  { label: "Gasto em tráfego infoproduto", href: "/gasto-trafego-infoproduto", icon: Megaphone, available: true },
  { label: "Traqueamento", href: "/traqueamento", icon: Crosshair, available: true },
  { label: "Modo Foco", href: "/foco", icon: Timer, available: true },
  { label: "Memória", href: "/memoria", icon: Brain, available: true },
  { label: "Equipe", href: "/equipe", icon: Users, available: true },
  { label: "Configurações", href: "/configuracoes", icon: Settings, available: true },
];
