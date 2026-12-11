"use client";

import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/shared/form-field";
import { UserAvatar } from "@/components/shared/user-avatar";
import { ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/permissions";
import type { TeamMember, WorkspaceRole } from "@/types/domain";
import { inviteMemberAction, updateMemberAction } from "../actions";
import { inviteMemberSchema, updateMemberSchema, type InviteMemberInput, type UpdateMemberInput } from "../schemas";

const ROLES: WorkspaceRole[] = ["admin", "manager", "member"];

function RoleSelect({ value, onChange }: { value: WorkspaceRole; onChange: (v: WorkspaceRole) => void }) {
  return (
    <>
      <Select value={value} onValueChange={(v) => onChange(v as WorkspaceRole)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {ROLES.map((r) => (
            <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{ROLE_DESCRIPTION[value]}</p>
    </>
  );
}

export function InviteMemberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const form = useForm<InviteMemberInput>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { fullName: "", email: "", role: "member", jobTitle: "", phone: "" },
  });
  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = form;

  useEffect(() => {
    if (open) reset();
  }, [open, reset]);

  async function onSubmit(values: InviteMemberInput) {
    const res = await inviteMemberAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const { outcome, emailSent } = res.data;
    if (outcome === "already_member") toast.info("Essa pessoa já faz parte da equipe.");
    else if (outcome === "added") toast.success(`${values.fullName} foi adicionado à equipe.`);
    else
      toast.success("Convite registrado.", {
        description: emailSent
          ? "Enviamos um e-mail com o link de acesso."
          : "Ao criar a conta com este e-mail, a pessoa entra automaticamente na equipe.",
      });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adicionar membro</DialogTitle>
          <DialogDescription>Se a pessoa já tiver conta, ela entra na hora. Se não, fica um convite pendente.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
          <FormField label="Nome" htmlFor="m-name" error={errors.fullName?.message} required className="sm:col-span-2">
            <Input id="m-name" placeholder="Ex.: João Silva" aria-invalid={!!errors.fullName} {...register("fullName")} />
          </FormField>
          <FormField label="E-mail" htmlFor="m-email" error={errors.email?.message} required className="sm:col-span-2">
            <Input id="m-email" type="email" placeholder="joao@empresa.com" aria-invalid={!!errors.email} {...register("email")} />
          </FormField>
          <FormField label="Cargo" htmlFor="m-job" error={errors.jobTitle?.message}>
            <Input id="m-job" placeholder="Ex.: Designer" {...register("jobTitle")} />
          </FormField>
          <FormField label="Telefone" htmlFor="m-phone" error={errors.phone?.message}>
            <Input id="m-phone" type="tel" placeholder="(11) 90000-0000" {...register("phone")} />
          </FormField>
          <FormField label="Perfil de acesso" className="sm:col-span-2">
            <Controller control={control} name="role" render={({ field }) => <RoleSelect value={field.value} onChange={field.onChange} />} />
          </FormField>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" loading={isSubmitting}>Adicionar membro</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface EditMemberDialogProps {
  member: TeamMember | null;
  onOpenChange: (o: boolean) => void;
  isSelf: boolean;
}

export function EditMemberDialog({ member, onOpenChange, isSelf }: EditMemberDialogProps) {
  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<UpdateMemberInput>({
    resolver: zodResolver(updateMemberSchema),
  });

  useEffect(() => {
    if (member)
      reset({
        membershipId: member.membershipId,
        role: member.role,
        jobTitle: member.jobTitle ?? "",
        phone: member.phone ?? "",
        status: member.status,
        joinedAt: member.joinedAt,
      });
  }, [member, reset]);

  async function onSubmit(values: UpdateMemberInput) {
    const res = await updateMemberAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Alterações salvas.");
    onOpenChange(false);
  }

  return (
    <Dialog open={!!member} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar membro</DialogTitle>
          {member && (
            <div className="mt-2 flex items-center gap-3">
              <UserAvatar name={member.fullName} src={member.avatarUrl} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{member.fullName}</p>
                <DialogDescription className="truncate">{member.email}</DialogDescription>
              </div>
            </div>
          )}
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
          <FormField label="Cargo" htmlFor="e-job" error={errors.jobTitle?.message}>
            <Input id="e-job" {...register("jobTitle")} />
          </FormField>
          <FormField label="Telefone" htmlFor="e-phone" error={errors.phone?.message}>
            <Input id="e-phone" type="tel" {...register("phone")} />
          </FormField>
          <FormField label="Perfil de acesso" className="sm:col-span-2" hint={isSelf ? "Cuidado: ao rebaixar a si mesmo você perde acesso à gestão da equipe." : undefined}>
            <Controller control={control} name="role" render={({ field }) => <RoleSelect value={field.value} onChange={field.onChange} />} />
          </FormField>
          <FormField label="Status">
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Ativo</SelectItem>
                    <SelectItem value="inactive">Inativo</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Data de entrada" htmlFor="e-joined" error={errors.joinedAt?.message}>
            <Input id="e-joined" type="date" {...register("joinedAt")} />
          </FormField>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" loading={isSubmitting}>Salvar alterações</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
