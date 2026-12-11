"use client";

import { useEffect, useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/form-field";
import { can } from "@/lib/permissions";
import { PRIORITY_META, STATUS_META, TASK_PRIORITIES, TASK_STATUSES } from "../constants";
import { taskFormSchema, type TaskFormValues } from "../schemas";
import { AssigneeSelect, CollaboratorsSelect } from "./member-select";
import { TagInput } from "./tag-input";
import { useTasksContext } from "./tasks-context";

interface TaskFormProps {
  defaultValues: TaskFormValues;
  submitLabel: string;
  onSubmit: (values: TaskFormValues) => Promise<boolean>;
  onCancel?: () => void;
  /** Quando true, reseta o formulário sempre que defaultValues mudar (edição). */
  syncDefaults?: boolean;
  extraActions?: React.ReactNode;
}

export function TaskForm({ defaultValues, submitLabel, onSubmit, onCancel, syncDefaults, extraActions }: TaskFormProps) {
  const uid = useId();
  const { members, membersById, currentUserId, role, suggestions } = useTasksContext();
  const canAssignOthers = can(role, "tasks.assignOthers");

  const { register, control, handleSubmit, watch, reset, setValue, formState: { errors, isSubmitting, isDirty } } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues,
  });

  useEffect(() => {
    if (syncDefaults) reset(defaultValues);
  }, [defaultValues, reset, syncDefaults]);

  const assigneeId = watch("assigneeId");
  const activeMembers = members.filter((m) => m.status === "active");
  const assignable = canAssignOthers ? activeMembers : activeMembers.filter((m) => m.userId === currentUserId);

  async function submit(values: TaskFormValues) {
    const ok = await onSubmit(values);
    if (ok && syncDefaults) reset(values);
  }

  const f = (name: string) => `${uid}-${name}`;

  return (
    <form onSubmit={handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
      <FormField label="Título" htmlFor={f("title")} error={errors.title?.message} required>
        <Input id={f("title")} placeholder="O que precisa ser feito?" aria-invalid={!!errors.title} autoFocus={!syncDefaults} {...register("title")} />
      </FormField>

      <FormField label="Descrição" htmlFor={f("desc")} error={errors.description?.message}>
        <Textarea id={f("desc")} rows={3} placeholder="Contexto, links e detalhes" {...register("description")} />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Status">
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TASK_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        <FormField label="Prioridade">
          <Controller
            control={control}
            name="priority"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger aria-label="Prioridade"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TASK_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{PRIORITY_META[p].label}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </div>

      <FormField
        label="Responsável"
        htmlFor={f("assignee")}
        hint={canAssignOthers ? undefined : "Como membro, você só pode atribuir tarefas a si mesmo."}
      >
        <Controller
          control={control}
          name="assigneeId"
          render={({ field }) => (
            <AssigneeSelect
              id={f("assignee")}
              value={field.value}
              onChange={(id) => {
                field.onChange(id);
                if (id) setValue("collaboratorIds", watch("collaboratorIds").filter((c) => c !== id), { shouldDirty: true });
              }}
              members={assignable}
              current={field.value ? membersById.get(field.value) : undefined}
            />
          )}
        />
      </FormField>

      <FormField label="Colaboradores" error={errors.collaboratorIds?.message}>
        <Controller
          control={control}
          name="collaboratorIds"
          render={({ field }) => (
            <CollaboratorsSelect value={field.value} onChange={field.onChange} members={activeMembers} excludeId={assigneeId} membersById={membersById} />
          )}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Início" htmlFor={f("start")} error={errors.startDate?.message}>
          <Input id={f("start")} type="date" {...register("startDate")} />
        </FormField>
        <FormField label="Entrega" htmlFor={f("due")} error={errors.dueDate?.message}>
          <Input id={f("due")} type="date" {...register("dueDate")} />
        </FormField>
        <FormField label="Horário" htmlFor={f("time")} error={errors.dueTime?.message}>
          <Input id={f("time")} type="time" {...register("dueTime")} />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Projeto" htmlFor={f("project")} error={errors.project?.message}>
          <Input id={f("project")} list={f("projects")} placeholder="Opcional" {...register("project")} />
          <datalist id={f("projects")}>{suggestions.projects.map((p) => <option key={p} value={p} />)}</datalist>
        </FormField>
        <FormField label="Categoria" htmlFor={f("category")} error={errors.category?.message}>
          <Input id={f("category")} list={f("categories")} placeholder="Opcional" {...register("category")} />
          <datalist id={f("categories")}>{suggestions.categories.map((c) => <option key={c} value={c} />)}</datalist>
        </FormField>
      </div>

      <FormField label="Tags" htmlFor={f("tags")} error={errors.tags?.message}>
        <Controller
          control={control}
          name="tags"
          render={({ field }) => <TagInput id={f("tags")} value={field.value} onChange={field.onChange} suggestions={suggestions.tags} />}
        />
      </FormField>

      <FormField label="Observações" htmlFor={f("notes")} error={errors.notes?.message}>
        <Textarea id={f("notes")} rows={2} placeholder="Anotações internas" {...register("notes")} />
      </FormField>

      <div className="sticky bottom-0 -mx-1 flex flex-col-reverse gap-2 border-t bg-card px-1 pt-4 sm:flex-row sm:items-center">
        {extraActions}
        <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
          {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>}
          <Button type="submit" loading={isSubmitting} disabled={syncDefaults && !isDirty}>{submitLabel}</Button>
        </div>
      </div>
    </form>
  );
}
