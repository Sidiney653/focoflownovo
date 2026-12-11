"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { UserAvatar } from "@/components/shared/user-avatar";
import { renameWorkspaceAction } from "@/features/workspace/actions";
import { createClient } from "@/lib/supabase/client";
import { ROLE_LABEL } from "@/lib/permissions";
import type { Profile, WorkspaceRole } from "@/types/domain";
import { toUserMessage } from "@/utils/errors";
import { updateAvatarAction, updateProfileAction } from "../actions";
import { profileSchema, type ProfileInput } from "../schemas";

const MAX_AVATAR = 5 * 1024 * 1024;

export function ProfileSettings({ profile }: { profile: Profile }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [avatar, setAvatar] = useState(profile.avatar_url);
  const [uploading, setUploading] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: profile.full_name, jobTitle: profile.job_title ?? "", phone: profile.phone ?? "" },
  });

  async function onSubmit(values: ProfileInput) {
    const res = await updateProfileAction(values);
    if (!res.ok) return toast.error(res.error);
    toast.success("Perfil salvo.");
    reset(values);
    router.refresh();
  }

  async function uploadAvatar(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Escolha um arquivo de imagem.");
    if (file.size > MAX_AVATAR) return toast.error("A imagem deve ter no máximo 5 MB.");
    setUploading(true);
    const supabase = createClient();
    const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const path = `${profile.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type, upsert: true });
    if (error) {
      setUploading(false);
      return toast.error(toUserMessage(error));
    }
    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    const res = await updateAvatarAction(data.publicUrl);
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    if (!res.ok) return toast.error(res.error);
    setAvatar(data.publicUrl);
    toast.success("Foto atualizada.");
    router.refresh();
  }

  async function removeAvatar() {
    const res = await updateAvatarAction(null);
    if (!res.ok) return toast.error(res.error);
    setAvatar(null);
    toast.success("Foto removida.");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Meu perfil</CardTitle>
        <CardDescription>Essas informações aparecem para sua equipe em tarefas e comentários.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-4">
          <UserAvatar name={profile.full_name || profile.email} src={avatar} size="xl" />
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => uploadAvatar(e.target.files?.[0])} />
            <Button variant="secondary" onClick={() => fileRef.current?.click()} loading={uploading}><Camera /> Alterar foto</Button>
            {avatar && <Button variant="ghost" onClick={removeAvatar}><Trash2 /> Remover</Button>}
          </div>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
          <FormField label="Nome" htmlFor="p-name" error={errors.fullName?.message} required className="sm:col-span-2">
            <Input id="p-name" {...register("fullName")} aria-invalid={!!errors.fullName} />
          </FormField>
          <FormField label="E-mail" htmlFor="p-email" hint="O e-mail é usado para entrar e não pode ser alterado aqui.">
            <Input id="p-email" value={profile.email} disabled readOnly />
          </FormField>
          <FormField label="Cargo" htmlFor="p-job" error={errors.jobTitle?.message}>
            <Input id="p-job" placeholder="Ex.: Gerente de projetos" {...register("jobTitle")} />
          </FormField>
          <FormField label="Telefone" htmlFor="p-phone" error={errors.phone?.message}>
            <Input id="p-phone" type="tel" placeholder="Opcional" {...register("phone")} />
          </FormField>
          <div className="flex items-end justify-end sm:col-span-2">
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>Salvar perfil</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function WorkspaceSettings({ name, role }: { name: string; role: WorkspaceRole }) {
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  const isAdmin = role === "admin";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await renameWorkspaceAction({ name: value });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Workspace renomeado.");
    router.refresh();
  }

  return (
    <Card id="workspace">
      <CardHeader>
        <CardTitle>Workspace</CardTitle>
        <CardDescription>Seu perfil neste workspace: {ROLE_LABEL[role]}.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <FormField label="Nome do workspace" htmlFor="w-name" className="flex-1" hint={isAdmin ? undefined : "Apenas administradores podem alterar."}>
            <Input id="w-name" value={value} onChange={(e) => setValue(e.target.value)} disabled={!isAdmin} maxLength={80} />
          </FormField>
          {isAdmin && <Button type="submit" loading={saving} disabled={value.trim() === name || value.trim().length < 2}>Salvar nome</Button>}
        </form>
      </CardContent>
    </Card>
  );
}
