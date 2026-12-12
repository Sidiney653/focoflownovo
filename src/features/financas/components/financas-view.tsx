"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownCircle, ArrowUpCircle, Pencil, Plus, Trash2, Users, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CountUp } from "@/components/shared/count-up";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { contractTotal, summarizeFinance, type Client, type Debt, type FinanceEntry } from "@/services/finance.service";
import { createClientAction, createFinanceEntryAction, deleteClientAction, deleteFinanceEntryAction, updateClientAction, updateFinanceEntryAction } from "../actions";

function brl(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
}

function todayKey(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

const ENTRY_CATEGORIES = ["Vendas", "Serviços", "Dívidas", "Moradia", "Alimentação", "Transporte", "Ferramentas", "Anúncios", "Outros"];

interface Props {
  entries: FinanceEntry[];
  clients: Client[];
  debts: Debt[];
}

export function FinancasView({ entries: initialEntries, clients: initialClients, debts }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [entries, setEntries] = useState(initialEntries);
  const [clients, setClients] = useState(initialClients);
  useEffect(() => setEntries(initialEntries), [initialEntries]);
  useEffect(() => setClients(initialClients), [initialClients]);

  // Formulário de lançamento
  const [type, setType] = useState<"entrada" | "saida">("entrada");
  const [amount, setAmount] = useState("");
  const [entryDate, setEntryDate] = useState(todayKey());
  const [category, setCategory] = useState("Vendas");
  const [description, setDescription] = useState("");
  const [clientId, setClientId] = useState("");

  // Formulário de cliente
  const [clientName, setClientName] = useState("");
  const [contractValue, setContractValue] = useState("");
  const [months, setMonths] = useState("");
  const [recurrence, setRecurrence] = useState("mensal");
  const [startDate, setStartDate] = useState("");

  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null);
  const [deleteClientId, setDeleteClientId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const summary = useMemo(() => summarizeFinance(entries, debts), [entries, debts]);
  const previewTotal = useMemo(() => {
    const v = Number(contractValue);
    const m = Number(months);
    return v > 0 && m >= 1 ? Math.round((v * m + Number.EPSILON) * 100) / 100 : null;
  }, [contractValue, months]);

  const monthKey = todayKey().slice(0, 7);
  const monthEntries = entries.filter((e) => e.entryDate.startsWith(monthKey));
  const monthIn = monthEntries.filter((e) => e.type === "entrada").reduce((s, e) => s + e.amount, 0);
  const monthOut = monthEntries.filter((e) => e.type === "saida").reduce((s, e) => s + e.amount, 0);

  async function saveEntry() {
    const value = Number(amount);
    if (!(value > 0)) { toast.error("Informe um valor maior que zero."); return; }
    if (!entryDate) { toast.error("Informe a data."); return; }
    setSaving(true);
    const payload = { type, amount: value, entryDate, category, description, clientId: clientId || null };
    const res = editingEntryId
      ? await updateFinanceEntryAction({ ...payload, entryId: editingEntryId })
      : await createFinanceEntryAction(payload);
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editingEntryId ? "Lançamento atualizado." : "Lançamento registrado.");
    setEditingEntryId(null);
    setAmount(""); setDescription(""); setClientId("");
    startTransition(() => router.refresh());
  }

  async function saveClient() {
    const value = Number(contractValue);
    const m = Number(months);
    if (!clientName.trim()) { toast.error("Informe o nome do cliente."); return; }
    if (!(value > 0)) { toast.error("Informe o valor mensal do contrato."); return; }
    if (!(m >= 1)) { toast.error("Informe a duração do contrato em meses."); return; }
    setSaving(true);
    const payload = {
      name: clientName.trim(), contractValue: value, months: m,
      recurrence, startDate: startDate || null,
    };
    const res = editingClientId
      ? await updateClientAction({ ...payload, clientId: editingClientId })
      : await createClientAction(payload);
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editingClientId ? "Cliente atualizado." : "Cliente cadastrado.");
    setEditingClientId(null);
    setClientName(""); setContractValue(""); setMonths(""); setStartDate("");
    startTransition(() => router.refresh());
  }

  function startEditEntry(e: FinanceEntry) {
    setEditingEntryId(e.id);
    setType(e.type);
    setAmount(String(e.amount));
    setEntryDate(e.entryDate);
    setCategory(ENTRY_CATEGORIES.includes(e.category) ? e.category : "Outros");
    setDescription(e.description ?? "");
    setClientId(e.clientId ?? "");
    document.getElementById("form-lancamento")?.scrollIntoView({ behavior: "smooth" });
  }

  function startEditClient(c: Client) {
    setEditingClientId(c.id);
    setClientName(c.name);
    setContractValue(String(c.contractValue));
    setMonths(String(c.months));
    setRecurrence(c.recurrence || "mensal");
    setStartDate(c.startDate ?? "");
    document.getElementById("form-cliente")?.scrollIntoView({ behavior: "smooth" });
  }

  async function removeEntry() {
    if (!deleteEntryId) return false;
    const res = await deleteFinanceEntryAction(deleteEntryId);
    if (!res.ok) { toast.error(res.error); return false; }
    setEntries((list) => list.filter((e) => e.id !== deleteEntryId));
    toast.success("Lançamento excluído.");
    startTransition(() => router.refresh());
    return true;
  }

  async function removeClient() {
    if (!deleteClientId) return false;
    const res = await deleteClientAction(deleteClientId);
    if (!res.ok) { toast.error(res.error); return false; }
    setClients((list) => list.filter((c) => c.id !== deleteClientId));
    toast.success("Cliente excluído.");
    startTransition(() => router.refresh());
    return true;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Finanças"
        description="O cérebro total das suas finanças: tudo que entra e tudo que sai — incluindo as dívidas, que aparecem aqui como saídas."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "0ms" }}><p className="text-sm text-muted-foreground">Entradas (total)</p><p className="mt-1 text-2xl font-bold text-success"><CountUp value={summary.totalEntradas} format={brl} /></p></Card>
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "55ms" }}><p className="text-sm text-muted-foreground">Saídas (total)</p><p className="mt-1 text-2xl font-bold text-destructive"><CountUp value={summary.totalSaidas} format={brl} /></p></Card>
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "110ms" }}><p className="text-sm text-muted-foreground">Saldo</p><p className={cn("mt-1 text-2xl font-bold", summary.saldo >= 0 ? "text-success" : "text-destructive")}><CountUp value={summary.saldo} format={brl} /></p></Card>
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "165ms" }}><p className="text-sm text-muted-foreground">Dívidas pendentes</p><p className="mt-1 text-2xl font-bold"><CountUp value={summary.totalDebtsPendente} format={brl} /></p><p className="text-xs text-muted-foreground">Pagas: {brl(summary.totalDebtsPaga)}</p></Card>
      </div>
      <p className="text-sm text-muted-foreground">
        Neste mês: entradas {brl(monthIn)} · saídas {brl(monthOut)} · saldo {brl(monthIn - monthOut)}.
      </p>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5" id="form-lancamento">
          <h2 className="font-semibold">{editingEntryId ? "Editar lançamento" : "Novo lançamento"}</h2>
          <div className="mt-3 space-y-3">
            <div className="flex gap-2">
              <Button variant={type === "entrada" ? "default" : "outline"} className="flex-1" onClick={() => { setType("entrada"); setCategory("Vendas"); }}>
                <ArrowUpCircle /> Entrada
              </Button>
              <Button variant={type === "saida" ? "default" : "outline"} className="flex-1" onClick={() => { setType("saida"); setCategory("Dívidas"); }}>
                <ArrowDownCircle /> Saída
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="fin-amount">Valor (R$)</Label><Input id="fin-amount" type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" /></div>
              <div className="space-y-1.5"><Label htmlFor="fin-date">Data</Label><Input id="fin-date" type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Categoria</Label>
                <Select value={category} onValueChange={setCategory}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{ENTRY_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
              </div>
              <div className="space-y-1.5"><Label>Cliente (opcional)</Label>
                <Select value={clientId || "none"} onValueChange={(v) => setClientId(v === "none" ? "" : v)}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">Nenhum</SelectItem>{clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
              </div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="fin-desc">Descrição</Label><Input id="fin-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Venda do curso, pagamento do cliente..." maxLength={200} /></div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={saveEntry} loading={saving}><Plus /> {editingEntryId ? "Salvar alterações" : `Registrar ${type === "entrada" ? "entrada" : "saída"}`}</Button>
              {editingEntryId && (
                <Button variant="outline" onClick={() => { setEditingEntryId(null); setAmount(""); setDescription(""); setClientId(""); }}>
                  <X /> Cancelar edição
                </Button>
              )}
            </div>
          </div>
        </Card>

        <Card className="p-5" id="form-cliente">
          <h2 className="flex items-center gap-2 font-semibold"><Users className="h-4 w-4 text-primary" /> {editingClientId ? "Editar cliente / contrato" : "Novo cliente / contrato"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">O total do contrato é calculado sozinho: valor mensal × quantidade de meses.</p>
          <div className="mt-3 space-y-3">
            <div className="space-y-1.5"><Label htmlFor="cli-name">Cliente</Label><Input id="cli-name" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Nome do cliente ou empresa" maxLength={120} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="cli-value">Valor mensal (R$)</Label><Input id="cli-value" type="number" min="0" step="0.01" inputMode="decimal" value={contractValue} onChange={(e) => setContractValue(e.target.value)} placeholder="0,00" /></div>
              <div className="space-y-1.5"><Label htmlFor="cli-months">Duração (meses)</Label><Input id="cli-months" type="number" min="1" max="120" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="12" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Recorrência</Label>
                <Select value={recurrence} onValueChange={setRecurrence}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="mensal">Mensal</SelectItem><SelectItem value="trimestral">Trimestral</SelectItem><SelectItem value="anual">Anual</SelectItem><SelectItem value="única">Única</SelectItem></SelectContent></Select>
              </div>
              <div className="space-y-1.5"><Label htmlFor="cli-start">Início do contrato</Label><Input id="cli-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
            </div>
            {previewTotal !== null && (
              <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm">
                Total do contrato: <b>{brl(previewTotal)}</b> ({brl(Number(contractValue))} × {months} {Number(months) === 1 ? "mês" : "meses"})
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={saveClient} loading={saving}><Plus /> {editingClientId ? "Salvar alterações" : "Cadastrar cliente"}</Button>
              {editingClientId && (
                <Button variant="outline" onClick={() => { setEditingClientId(null); setClientName(""); setContractValue(""); setMonths(""); setStartDate(""); }}>
                  <X /> Cancelar edição
                </Button>
              )}
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Clientes e contratos</CardTitle></CardHeader>
        <CardContent>
          {clients.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum cliente cadastrado ainda.</p>
          ) : (
            <ul className="divide-y">
              {clients.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="font-semibold">{c.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {brl(c.contractValue)} / mês · {c.months} {c.months === 1 ? "mês" : "meses"} · {c.recurrence}
                      {c.startDate && <> · desde {fmtDate(c.startDate)}</>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="default">Total: {brl(contractTotal(c))}</Badge>
                    <Button variant="ghost" size="icon" onClick={() => startEditClient(c)} aria-label="Editar cliente"><Pencil /></Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteClientId(c.id)} aria-label="Excluir cliente"><Trash2 className="text-destructive" /></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Lançamentos</CardTitle></CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <EmptyState icon={Wallet} title="Nenhum lançamento ainda" description="Registre sua primeira entrada ou saída no formulário acima. Dívidas cadastradas na aba Dívidas aparecem aqui automaticamente como saídas." />
          ) : (
            <ul className="divide-y">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-3">
                    {e.type === "entrada" ? <ArrowUpCircle className="h-5 w-5 text-success" /> : <ArrowDownCircle className="h-5 w-5 text-destructive" />}
                    <div>
                      <p className="font-medium">{e.description || e.category}{e.clientName && <span className="text-muted-foreground"> · {e.clientName}</span>}</p>
                      <p className="text-sm text-muted-foreground">{fmtDate(e.entryDate)} · {e.category}{e.debtId && " · veio de uma dívida"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={cn("font-semibold", e.type === "entrada" ? "text-success" : "text-destructive")}>
                      {e.type === "entrada" ? "+" : "−"} {brl(e.amount)}
                    </span>
                    {!e.debtId && (
                      <>
                        <Button variant="ghost" size="icon" onClick={() => startEditEntry(e)} aria-label="Editar lançamento"><Pencil /></Button>
                        <Button variant="ghost" size="icon" onClick={() => setDeleteEntryId(e.id)} aria-label="Excluir lançamento"><Trash2 className="text-destructive" /></Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteEntryId !== null}
        onOpenChange={(o) => !o && setDeleteEntryId(null)}
        title="Excluir lançamento?"
        description="O lançamento será apagado e os totais serão recalculados."
        onConfirm={removeEntry}
      />
      <ConfirmDialog
        open={deleteClientId !== null}
        onOpenChange={(o) => !o && setDeleteClientId(null)}
        title="Excluir cliente?"
        description="O cliente será apagado. Os lançamentos vinculados a ele continuam, sem o vínculo."
        onConfirm={removeClient}
      />
    </div>
  );
}
