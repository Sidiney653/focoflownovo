"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PRIORITY_META, STATUS_META, TASK_PRIORITIES, TASK_STATUSES } from "../constants";
import { countActiveFilters, EMPTY_FILTERS, type TaskFilters } from "../utils/filters";
import { useTasksContext } from "./tasks-context";

const ALL = "__all__";

interface TaskFiltersPopoverProps {
  value: TaskFilters;
  onChange: (f: TaskFilters) => void;
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
        <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Todos</SelectItem>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export function TaskFiltersPopover({ value, onChange }: TaskFiltersPopoverProps) {
  const { members, suggestions } = useTasksContext();
  const active = countActiveFilters(value);
  const set = <K extends keyof TaskFilters>(k: K, v: TaskFilters[K]) => onChange({ ...value, [k]: v });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="relative">
          <SlidersHorizontal /> Filtros
          {active > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] text-primary-foreground">{active}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(380px,calc(100vw-1.5rem))]">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold">Filtrar tarefas</p>
          {active > 0 && (
            <Button variant="ghost" size="sm" onClick={() => onChange({ ...EMPTY_FILTERS, search: value.search })}>
              <X /> Limpar
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <FilterSelect
              label="Responsável"
              value={value.assigneeId}
              onChange={(v) => set("assigneeId", v)}
              options={[{ value: "none", label: "Sem responsável" }, ...members.map((m) => ({ value: m.userId, label: m.fullName }))]}
            />
          </div>
          <FilterSelect label="Status" value={value.status} onChange={(v) => set("status", v as TaskFilters["status"])} options={TASK_STATUSES.map((s) => ({ value: s, label: STATUS_META[s].label }))} />
          <FilterSelect label="Prioridade" value={value.priority} onChange={(v) => set("priority", v as TaskFilters["priority"])} options={TASK_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-from" className="text-xs text-muted-foreground">Entrega de</Label>
            <Input id="f-from" type="date" className="h-9" value={value.dateFrom} onChange={(e) => set("dateFrom", e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-to" className="text-xs text-muted-foreground">Entrega até</Label>
            <Input id="f-to" type="date" className="h-9" value={value.dateTo} onChange={(e) => set("dateTo", e.target.value)} />
          </div>
          <FilterSelect label="Categoria" value={value.category} onChange={(v) => set("category", v)} options={suggestions.categories.map((c) => ({ value: c, label: c }))} />
          <FilterSelect label="Projeto" value={value.project} onChange={(v) => set("project", v)} options={suggestions.projects.map((p) => ({ value: p, label: p }))} />
          <div className="col-span-2">
            <FilterSelect label="Tag" value={value.tag} onChange={(v) => set("tag", v)} options={suggestions.tags.map((t) => ({ value: t, label: `#${t}` }))} />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
