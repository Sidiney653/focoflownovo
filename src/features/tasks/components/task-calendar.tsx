"use client";

import { useMemo, useState } from "react";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek, subMonths,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/domain";
import { formatDateKey, toDateKey, todayKey } from "@/utils/date";
import { PRIORITY_META, STATUS_META } from "../constants";
import { AssigneeChip } from "./task-badges";
import { useTasksContext } from "./tasks-context";

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const MAX_PER_DAY = 3;

interface TaskCalendarProps {
  tasks: Task[];
  onOpen: (task: Task) => void;
  onCreateOn: (dateKey: string) => void;
}

export function TaskCalendar({ tasks, onOpen, onCreateOn }: TaskCalendarProps) {
  const { membersById } = useTasksContext();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const today = todayKey();

  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) }),
    [month],
  );

  const byDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.due_date) continue;
      const list = map.get(t.due_date) ?? [];
      list.push(t);
      map.set(t.due_date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.due_time ?? "99").localeCompare(b.due_time ?? "99") || PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank);
    }
    return map;
  }, [tasks]);

  const monthKeyPrefix = format(month, "yyyy-MM");
  const agenda = [...byDay.entries()].filter(([k]) => k.startsWith(monthKeyPrefix)).sort(([a], [b]) => a.localeCompare(b));
  const withoutDate = tasks.filter((t) => !t.due_date).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold capitalize">{format(month, "MMMM 'de' yyyy", { locale: ptBR })}</h2>
        <Button variant="outline" size="sm" onClick={() => setMonth(startOfMonth(new Date()))}>Hoje</Button>
        <Button variant="outline" size="icon" onClick={() => setMonth((m) => subMonths(m, 1))} aria-label="Mês anterior"><ChevronLeft /></Button>
        <Button variant="outline" size="icon" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Próximo mês"><ChevronRight /></Button>
      </div>

      {/* Desktop/tablet: grade mensal */}
      <Card className="hidden overflow-hidden md:block">
        <div className="grid grid-cols-7 border-b bg-surface text-center text-xs font-medium text-muted-foreground">
          {WEEKDAYS.map((d) => <div key={d} className="py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const key = toDateKey(day);
            const list = byDay.get(key) ?? [];
            const inMonth = isSameMonth(day, month);
            return (
              <div key={key} className={cn("group min-h-[118px] border-b border-r p-1.5 [&:nth-child(7n)]:border-r-0", !inMonth && "bg-surface/60")}>
                <div className="mb-1 flex items-center justify-between">
                  <span className={cn("flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold", key === today ? "bg-primary text-primary-foreground" : inMonth ? "" : "text-muted-foreground/50")}>
                    {format(day, "d")}
                  </span>
                  <button onClick={() => onCreateOn(key)} className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-secondary hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100" aria-label={`Nova tarefa em ${formatDateKey(key, "dd/MM")}`}>
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex flex-col gap-1">
                  {list.slice(0, MAX_PER_DAY).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => onOpen(t)}
                      className={cn(
                        "flex items-center gap-1.5 truncate rounded-md border-l-2 bg-secondary/60 px-1.5 py-1 text-left text-[11px] font-medium hover:bg-secondary",
                        t.status === "done" ? "border-l-success text-muted-foreground line-through" : t.priority === "urgent" ? "border-l-destructive" : t.priority === "high" ? "border-l-warning" : "border-l-primary/60",
                      )}
                      title={t.title}
                    >
                      {t.due_time && <span className="shrink-0 text-muted-foreground">{t.due_time.slice(0, 5)}</span>}
                      <span className="truncate">{t.title}</span>
                    </button>
                  ))}
                  {list.length > MAX_PER_DAY && (
                    <button onClick={() => onOpen(list[MAX_PER_DAY])} className="px-1.5 text-left text-[11px] font-semibold text-primary hover:underline">
                      +{list.length - MAX_PER_DAY} mais
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Mobile: agenda do mês */}
      <div className="flex flex-col gap-3 md:hidden">
        {agenda.length === 0 ? (
          <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">Nenhuma tarefa com prazo neste mês.</p>
        ) : (
          agenda.map(([key, list]) => (
            <Card key={key} className="overflow-hidden">
              <div className={cn("border-b px-4 py-2 text-sm font-semibold capitalize", key === today && "text-primary")}>
                {formatDateKey(key, "EEEE, dd 'de' MMMM")}
              </div>
              <ul className="divide-y">
                {list.map((t) => (
                  <li key={t.id}>
                    <button onClick={() => onOpen(t)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", STATUS_META[t.status].dot)} />
                      <span className={cn("min-w-0 flex-1 truncate text-sm", t.status === "done" && "text-muted-foreground line-through")}>{t.title}</span>
                      {t.due_time && <span className="text-xs text-muted-foreground">{t.due_time.slice(0, 5)}</span>}
                      <AssigneeChip compact assigneeId={t.assignee_id} member={t.assignee_id ? membersById.get(t.assignee_id) : undefined} />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          ))
        )}
      </div>
      {withoutDate > 0 && <p className="text-xs text-muted-foreground">{withoutDate} tarefa(s) sem prazo não aparecem no calendário.</p>}
    </div>
  );
}
