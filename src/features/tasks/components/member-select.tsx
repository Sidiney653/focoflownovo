"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { UserAvatar } from "@/components/shared/user-avatar";
import { cn } from "@/lib/utils";
import type { TeamMember } from "@/types/domain";

interface MemberOptionProps {
  member: TeamMember;
}

function MemberOption({ member }: MemberOptionProps) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <UserAvatar name={member.fullName} src={member.avatarUrl} size="sm" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{member.fullName}</span>
        <span className="block truncate text-xs text-muted-foreground">{member.jobTitle ?? member.email}</span>
      </span>
    </span>
  );
}

interface AssigneeSelectProps {
  value: string | null;
  onChange: (id: string | null) => void;
  members: TeamMember[];
  /** Membro selecionado que pode estar inativo/fora da lista selecionável. */
  current?: TeamMember;
  disabled?: boolean;
  id?: string;
}

/** Seletor de responsável: avatar + nome + cargo, com opção "Sem responsável". */
export function AssigneeSelect({ value, onChange, members, current, disabled, id }: AssigneeSelectProps) {
  const [open, setOpen] = useState(false);
  const selected = members.find((m) => m.userId === value) ?? current;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} disabled={disabled} className="h-auto min-h-10 w-full justify-between bg-surface px-3 py-1.5 font-normal">
          {selected ? (
            <MemberOption member={selected} />
          ) : (
            <span className="flex items-center gap-2 text-muted-foreground"><UserX /> Sem responsável</span>
          )}
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0">
        <Command>
          <CommandInput placeholder="Buscar membro..." />
          <CommandList>
            <CommandEmpty>Nenhum membro encontrado.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__none__ sem responsável" onSelect={() => { onChange(null); setOpen(false); }}>
                <UserX className="text-muted-foreground" />
                Sem responsável
                <Check className={cn("ml-auto text-primary", value === null ? "opacity-100" : "opacity-0")} />
              </CommandItem>
              {members.map((m) => (
                <CommandItem key={m.userId} value={`${m.fullName} ${m.email} ${m.jobTitle ?? ""}`} onSelect={() => { onChange(m.userId); setOpen(false); }}>
                  <MemberOption member={m} />
                  <Check className={cn("ml-auto text-primary", value === m.userId ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

interface CollaboratorsSelectProps {
  value: string[];
  onChange: (ids: string[]) => void;
  members: TeamMember[];
  excludeId: string | null;
  membersById: Map<string, TeamMember>;
}

/** Seleção múltipla de colaboradores (o responsável principal não aparece). */
export function CollaboratorsSelect({ value, onChange, members, excludeId, membersById }: CollaboratorsSelectProps) {
  const [open, setOpen] = useState(false);
  const options = members.filter((m) => m.userId !== excludeId);
  const selected = value.filter((id) => id !== excludeId);

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id]);
  }

  return (
    <div className="flex flex-col gap-2">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((id) => {
            const m = membersById.get(id);
            const name = m?.fullName ?? "Ex-membro";
            return (
              <span key={id} className="inline-flex items-center gap-1.5 rounded-full border bg-surface py-0.5 pl-0.5 pr-2 text-xs">
                <UserAvatar name={name} src={m?.avatarUrl} size="xs" />
                {name}
                <button type="button" onClick={() => toggle(id)} className="ml-0.5 text-muted-foreground hover:text-destructive" aria-label={`Remover ${name}`}>×</button>
              </span>
            );
          })}
        </div>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="self-start">
            + Adicionar colaborador
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-0">
          <Command>
            <CommandInput placeholder="Buscar membro..." />
            <CommandList>
              <CommandEmpty>Nenhum membro disponível.</CommandEmpty>
              <CommandGroup>
                {options.map((m) => (
                  <CommandItem key={m.userId} value={`${m.fullName} ${m.email}`} onSelect={() => toggle(m.userId)}>
                    <MemberOption member={m} />
                    <Check className={cn("ml-auto text-primary", selected.includes(m.userId) ? "opacity-100" : "opacity-0")} />
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
