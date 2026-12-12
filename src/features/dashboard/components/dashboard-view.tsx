"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlarmClock, ArrowUpRight, CalendarCheck, CheckCircle2, Clock3, Flame, Repeat, Target, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CountUp } from "@/components/shared/count-up";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { UserAvatar } from "@/components/shared/user-avatar";
import { describeHistory } from "@/features/tasks/components/history-panel";
import { DueLabel, PriorityBadge, StatusBadge } from "@/features/tasks/components/task-badges";
import { involvesUser, isOpen, isOverdue, todayPriorities } from "@/features/tasks/utils/filters";
import { cn } from "@/lib/utils";
import type { ActivityEntry, Task } from "@/types/domain";
import { timeAgo, todayKey } from "@/utils/date";
import { firstName } from "@/utils/format";

interface DashboardViewProps {
  name: string;
  userId: string;
  tasks: Task[];
  activity: ActivityEntry[];
  counters: { goalsInProgress: number; activeHabits: number; habitLogDates: string[] };
  /** Card de notícias de anúncios (vem do módulo Radar). */
  radar?: React.ReactNode;
}

function greeting(hour: number) {
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

interface StatProps {
  label: string;
  value: React.ReactNode;
  icon: LucideIcon;
  href?: string;
  tone?: "default" | "danger" | "success";
  hint?: string;
  /** Posição na grade — define o atraso da entrada em cascata (55ms cada). */
  index?: number;
  /** Quando verdadeiro, o número fica vermelho (ex.: há atrasadas). */
  dangerWhen?: boolean;
}

function Stat({ label, value, icon: Icon, href, tone = "default", hint, index = 0, dangerWhen }: StatProps) {
  const accent = index % 6;
  const body = (
    <Card
      className={cn("cascade card-lift stat-lift h-full p-4 transition-colors", `stat-accent-${accent}`, href && "hover:border-primary/40")}
      style={{ animationDelay: `${Math.min(index, 10) * 55}ms` }}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{label}</span>
        <Icon className={cn("h-4 w-4", tone === "danger" ? "text-destructive" : tone === "success" ? "text-success" : `stat-icon-${accent}`)} />
      </div>
      <p className={cn("mt-2 text-3xl font-bold tabular-nums", tone === "danger" && dangerWhen && "text-destructive")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
  return href ? <Link href={href} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{body}</Link> : body;
}

export function DashboardView({ name, userId, tasks, activity, counters, radar }: DashboardViewProps) {
  // Data/hora local do navegador (evita divergência de fuso do servidor)
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const mine = useMemo(() => tasks.filter((t) => involvesUser(t, userId)), [tasks, userId]);

  if (!now) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  const today = todayKey();
  const dueToday = mine.filter((t) => t.due_date === today && isOpen(t)).length;
  const pending = mine.filter(isOpen).length;
  const overdue = mine.filter((t) => isOverdue(t, today)).length;
  const done = mine.filter((t) => t.status === "done").length;
  const habitsDone = counters.habitLogDates.filter((d) => d === today).length;
  const priorities = todayPriorities(mine, now);

  return (
    <div className="space-y-6">
      {/* Banner ilustrado igual ao da prévia: gradiente vibrante, raio
          flutuando e brilho varrendo. */}
      <header className="hero-banner cascade rounded-2xl p-5 text-white shadow-[0_18px_44px_rgb(240_81_46/0.35)] sm:p-6">
        <svg viewBox="0 0 200 120" aria-hidden="true" className="pointer-events-none absolute -right-4 -top-2 h-32 w-52 opacity-90 sm:right-6">
          <circle cx="150" cy="26" r="16" fill="rgb(255 255 255 / 0.16)" />
          <circle cx="178" cy="66" r="9" fill="rgb(255 255 255 / 0.2)" />
          <circle cx="112" cy="86" r="6" fill="rgb(255 255 255 / 0.22)" />
          <path d="M20 96 C 60 96, 70 44, 112 44 S 168 78, 192 30" fill="none" stroke="rgb(255 255 255 / 0.75)" strokeWidth="2.4" strokeDasharray="1 7" strokeLinecap="round" />
          <circle cx="20" cy="96" r="4.5" fill="#fff" />
          <circle cx="112" cy="44" r="4.5" fill="#fff" />
          <circle cx="192" cy="30" r="4.5" fill="#fff" />
        </svg>
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight drop-shadow-sm sm:text-3xl">
              {greeting(now.getHours())}, {firstName(name)}
            </h1>
            <p className="mt-1 text-sm capitalize text-white/85">{format(now, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR })}</p>
            <p className="mt-3 max-w-md text-sm font-medium text-white/90">
              {dueToday > 0
                ? `Você tem ${dueToday} ${dueToday === 1 ? "tarefa" : "tarefas"} para hoje. Bora focar e vender.`
                : "Nenhuma tarefa vencendo hoje. Dia livre para testar criativo e oferta nova."}
            </p>
          </div>
          <svg viewBox="0 0 32 32" aria-hidden="true" className="hero-float h-14 w-14 shrink-0 drop-shadow-[0_10px_24px_rgb(0_0_0/0.35)] sm:h-16 sm:w-16">
            <rect width="32" height="32" rx="9" fill="rgb(255 255 255 / 0.18)" />
            <path d="M18.6 4 8.8 18.2h6.1L13.4 28 23.2 13.8h-6.1z" fill="#fff" />
          </svg>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Stat label="Tarefas de hoje" value={<CountUp value={dueToday} />} icon={CalendarCheck} href="/tarefas?atalho=today" index={0} />
        <Stat label="Pendentes" value={<CountUp value={pending} />} icon={Clock3} href="/tarefas?atalho=mine" index={1} />
        <Stat label="Atrasadas" value={<CountUp value={overdue} />} icon={AlarmClock} tone="danger" href="/tarefas?atalho=overdue" index={2} dangerWhen={overdue > 0} />
        <Stat label="Concluídas" value={<CountUp value={done} />} icon={CheckCircle2} tone="success" href="/tarefas?atalho=done" index={3} />
        <Stat label="Metas em andamento" value={<CountUp value={counters.goalsInProgress} />} icon={Target} href="/metas" index={4} />
        <Stat label="Hábitos do dia" value={<><CountUp value={habitsDone} />/<CountUp value={counters.activeHabits} /></>} icon={Repeat} href="/habitos" index={5} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="cascade card-lift" style={{ animationDelay: "330ms" }}>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2"><Flame className="h-4 w-4 text-primary" /> Prioridades de hoje</CardTitle>
            <Link href="/tarefas?atalho=mine" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Ver todas <ArrowUpRight className="h-4 w-4" />
            </Link>
          </CardHeader>
          <CardContent>
            {priorities.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="Nada urgente por agora" description="Sem tarefas atrasadas, vencendo hoje ou com prioridade alta atribuídas a você." className="py-8" />
            ) : (
              <ul className="divide-y">
                {priorities.map((t) => (
                  <li key={t.id}>
                    <Link href={`/tarefas?tarefa=${t.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 hover:opacity-90">
                      <span className="min-w-0 flex-1 basis-48 truncate font-medium">{t.title}</span>
                      <PriorityBadge priority={t.priority} />
                      <StatusBadge status={t.status} />
                      <DueLabel date={t.due_date} time={t.due_time} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {radar}
        <Card className={cn("cascade card-lift", radar ? "lg:col-span-2" : undefined)} style={{ animationDelay: "385ms" }}>
          <CardHeader>
            <CardTitle>Atividades recentes</CardTitle>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">As movimentações da equipe aparecerão aqui.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {activity.map((a) => {
                  const actor = a.actor?.full_name || a.actor?.email || "Alguém";
                  const { label, detail } = describeHistory(a);
                  return (
                    <li key={a.id} className="flex gap-3">
                      <UserAvatar name={actor} src={a.actor?.avatar_url} size="sm" />
                      <div className="min-w-0 text-sm">
                        <p className="leading-snug">
                          <span className="font-semibold">{actor}</span> <span className="text-muted-foreground">{label}</span>{" "}
                          {a.task && (
                            <Link href={`/tarefas?tarefa=${a.task.id}`} className="font-medium hover:text-primary">“{a.task.title}”</Link>
                          )}
                        </p>
                        {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
                        <p className="text-xs text-muted-foreground/80">{timeAgo(a.created_at)}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
