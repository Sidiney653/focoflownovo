"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CountUp } from "@/components/shared/count-up";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { contractTotal, type Client } from "@/services/finance.service";
import { createGestorClientAction, deleteGestorClientAction, updateGestorClientAction } from "../actions";

function brl(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
}

export function CentralDoGestorView({ clients: initial }: { clients: Client[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<Client | null>(null);
  const [name, setName] = useState("");
  const [contractValue, setContractValue] = useState("");
  const [months, setMonths] = useState("");
  const [recurrence, setRecurrence] = useState("mensal");
  const [startDate, setStartDate] = useState("");

  const totalContracts = initial.reduce((s, c) => s + contractTotal(c), 0);
  const monthlyTotal = initial.reduce((s, c) => s + c.contractValue, 0);
  const previewTotal =
    contractValue !== "" && months !== "" ? Number(contractValue) * Number(months) : 0;

  function refresh() {
    startTransition(() => router.refresh());
  }

  function focusForm() { const el=document.getElementById("client-name"); el?.scrollIntoView({behavior:"smooth",block:"center"}); window.setTimeout(()=>el?.focus(),350); }
  function openNew() {
    focusForm();
    setEditing(null);
    setName(""); setContractValue(""); setMonths(""); setRecurrence("mensal"); setStartDate("");
  }

  function openEdit(client: Client) {
    focusForm();
    setEditing(client);
    setName(client.name);
    setContractValue(String(client.contractValue));
    setMonths(String(client.months));
    setRecurrence(client.recurrence);
    setStartDate(client.startDate ?? "");
  }

  async function save() {
    if (!name.trim()) { toast.error("Informe o nome do cliente."); return; }
    if (!contractValue || !months) { toast.error("Informe o valor do contrato e a quantidade de meses."); return; }
    const values = {
      name: name.trim(),
      contractValue: Number(contractValue),
      months: Number(months),
      recurrence,
      startDate: startDate || null,
    };
    setSaving(true);
    const res = editing
      ? await updateGestorClientAction({ ...values, clientId: editing.id })
      : await createGestorClientAction(values);
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editing ? "Cliente atualizado." : "Cliente adicionado.");
    openNew();
    refresh();
  }

  async function remove() {
    if (!deleteId) return false;
    const res = await deleteGestorClientAction(deleteId);
    if (!res.ok) { toast.error(res.error); return false; }
    toast.success("Cliente excluído.");
    refresh();
    return true;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Central do Gestor"
        description="Todos os seus clientes em um só lugar: valor do contrato, recorrência, meses e total — os mesmos clientes de Finanças."
        actions={<Button onClick={openNew}><Plus /> Novo cliente</Button>}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "0ms" }}>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Users className="h-4 w-4" /> Clientes</p>
          <p className="mt-1 text-2xl font-bold"><CountUp value={initial.length} /></p>
        </Card>
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "55ms" }}>
          <p className="text-sm text-muted-foreground">Total em contratos</p>
          <p className="mt-1 text-2xl font-bold"><CountUp value={totalContracts} format={brl} /></p>
        </Card>
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "110ms" }}>
          <p className="text-sm text-muted-foreground">Recorrência mensal</p>
          <p className="mt-1 text-2xl font-bold"><CountUp value={monthlyTotal} format={(n) => `${brl(n)} / mês`} /></p>
        </Card>
      </div>

      <Card className="p-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{editing ? "Editar cliente" : "Novo cliente"}</h2>
            {(editing || name) && (
              <Button variant="ghost" size="sm" onClick={openNew}><X /> Limpar</Button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="client-name">Nome do cliente</Label>
              <Input id="client-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Maria Silva" maxLength={120} />
            </div>
            <div className="space-y-1.5">
              <Label>Recorrência</Label>
              <Select value={recurrence} onValueChange={setRecurrence}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="mensal">Mensal</SelectItem>
                  <SelectItem value="trimestral">Trimestral</SelectItem>
                  <SelectItem value="anual">Anual</SelectItem>
                  <SelectItem value="única">Única</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="client-value">Valor do contrato (por mês)</Label>
              <Input id="client-value" type="number" min="0" step="0.01" inputMode="decimal" value={contractValue} onChange={(e) => setContractValue(e.target.value)} placeholder="Ex.: 500" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="client-months">Quantidade de meses</Label>
              <Input id="client-months" type="number" min="1" max="120" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="Ex.: 12" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="client-start">Início do contrato</Label>
              <Input id="client-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
          </div>
          {previewTotal > 0 && (
            <p className="text-sm text-muted-foreground">
              Total do contrato: <b className="text-foreground">{brl(previewTotal)}</b> ({brl(Number(contractValue))} × {months} {Number(months) === 1 ? "mês" : "meses"})
            </p>
          )}
          <Button onClick={save} loading={saving}>{editing ? "Salvar alterações" : "Adicionar cliente"}</Button>
        </div>
      </Card>

      {initial.length === 0 ? (
        <EmptyState icon={Briefcase} title="Nenhum cliente ainda" description="Adicione seu primeiro cliente no formulário acima." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {initial.map((client, i) => (
            <Card key={client.id} className="cascade card-lift" style={{ animationDelay: `${Math.min(i, 10) * 55}ms` }}>
              <CardContent className="flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold leading-snug">{client.name}</h3>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(client)} aria-label="Editar cliente"><Pencil /></Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteId(client.id)} aria-label="Excluir cliente"><Trash2 className="text-destructive" /></Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">{client.recurrence}</Badge>
                  <Badge variant="outline">{brl(client.contractValue)} / mês · {client.months} {client.months === 1 ? "mês" : "meses"}</Badge>
                  {client.startDate && <Badge variant="outline">desde {fmtDate(client.startDate)}</Badge>}
                </div>
                <p className="text-sm">
                  Total do contrato: <b>{brl(contractTotal(client))}</b>
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Excluir cliente?"
        description="O cliente será apagado da Central do Gestor e de Finanças. Lançamentos vinculados a ele ficam sem cliente."
        onConfirm={remove}
      />
    </div>
  );
}
