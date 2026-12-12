"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, CreditCard, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import type { Debt } from "@/services/finance.service";
import { createDebtAction, deleteDebtAction, toggleDebtPaidAction, updateDebtAction } from "../actions";

function brl(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDate(iso: string): string {
  if (!iso) return "—";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
}

const DEBT_CATEGORIES = ["Dívidas", "Moradia", "Água", "Energia", "Aluguel", "Internet", "Telefone", "Outros"];

export function DividasView({ debts: initial }: { debts: Debt[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [debts, setDebts] = useState(initial);
  useEffect(() => setDebts(initial), [initial]);
  const formRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<Debt | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [recurrence, setRecurrence] = useState("única");
  const [category, setCategory] = useState("Dívidas");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const totalPendente = useMemo(() => debts.filter((d) => d.status === "pendente").reduce((s, d) => s + d.amount, 0), [debts]);
  const totalPaga = useMemo(() => debts.filter((d) => d.status === "paga").reduce((s, d) => s + d.amount, 0), [debts]);
  const overdue = useMemo(() => {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    return debts.filter((d) => d.status === "pendente" && d.dueDate !== "" && d.dueDate < today).length;
  }, [debts]);

  function openEdit(d: Debt) {
    setEditing(d);
    setName(d.name);
    setAmount(String(d.amount));
    setDueDate(d.dueDate);
    setRecurrence(d.recurrence);
    setCategory(d.category);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function clearForm() {
    setEditing(null);
    setName("");
    setAmount("");
    setDueDate("");
    setRecurrence("única");
    setCategory("Dívidas");
  }

  async function save() {
    const value = Number(amount);
    if (!name.trim()) { toast.error("Informe o nome da dívida."); return; }
    if (!(value > 0)) { toast.error("Informe um valor maior que zero."); return; }
    if (!dueDate) { toast.error("Informe a data de vencimento."); return; }
    setSaving(true);
    const res = editing
      ? await updateDebtAction({ debtId: editing.id, name: name.trim(), amount: value, dueDate, recurrence, category })
      : await createDebtAction({ name: name.trim(), amount: value, dueDate, recurrence, category });
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editing ? "Dívida atualizada." : "Dívida cadastrada — já aparece como saída em Finanças.");
    clearForm();
    startTransition(() => router.refresh());
  }

  async function togglePaid(d: Debt) {
    const res = await toggleDebtPaidAction(d.id);
    if (!res.ok) { toast.error(res.error); return; }
    setDebts((list) => list.map((x) => (x.id === d.id ? { ...x, status: x.status === "paga" ? "pendente" : "paga" } : x)));
    startTransition(() => router.refresh());
  }

  async function remove() {
    if (!deleteId) return false;
    const res = await deleteDebtAction(deleteId);
    if (!res.ok) { toast.error(res.error); return false; }
    setDebts((list) => list.filter((d) => d.id !== deleteId));
    toast.success("Dívida excluída — a saída vinculada em Finanças também foi removida.");
    startTransition(() => router.refresh());
    return true;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dívidas"
        description="Todas as suas dívidas em um lugar: água, energia, aluguel e o que mais for. Cada dívida cadastrada aqui vira uma saída em Finanças automaticamente."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-sm text-muted-foreground">Pendentes</p><p className="mt-1 text-2xl font-bold text-destructive">{brl(totalPendente)}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted-foreground">Pagas</p><p className="mt-1 text-2xl font-bold text-success">{brl(totalPaga)}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted-foreground">Vencidas (pendentes)</p><p className={cn("mt-1 text-2xl font-bold", overdue > 0 && "text-destructive")}>{overdue}</p></Card>
      </div>

      <Card className="p-5" ref={formRef}>
        <h2 className="font-semibold">{editing ? "Editar dívida" : "Nova dívida"}</h2>
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="debt-name">O que é</Label><Input id="debt-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Conta de água, aluguel..." maxLength={120} /></div>
            <div className="space-y-1.5"><Label htmlFor="debt-amount">Valor (R$)</Label><Input id="debt-amount" type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" /></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="debt-due">Vencimento</Label><Input id="debt-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Categoria</Label>
              <Select value={category} onValueChange={setCategory}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{DEBT_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="space-y-1.5"><Label>Recorrência</Label>
              <Select value={recurrence} onValueChange={setRecurrence}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="única">Única</SelectItem><SelectItem value="mensal">Mensal</SelectItem><SelectItem value="trimestral">Trimestral</SelectItem><SelectItem value="anual">Anual</SelectItem></SelectContent></Select>
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={save} loading={saving}><Plus /> {editing ? "Salvar alterações" : "Adicionar dívida"}</Button>
            {editing && <Button variant="outline" onClick={clearForm}>Cancelar edição</Button>}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader><CardTitle>Suas dívidas</CardTitle></CardHeader>
        <CardContent>
          {debts.length === 0 ? (
            <EmptyState icon={CreditCard} title="Nenhuma dívida cadastrada" description="Use o botão acima para inserir uma dívida: conta de água, energia, aluguel e outras." />
          ) : (
            <ul className="divide-y">
              {debts.map((d) => {
                const isOverdue = d.status === "pendente" && d.dueDate !== "" && d.dueDate < new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
                return (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                    <div>
                      <p className="font-semibold">{d.name}</p>
                      <p className="text-sm text-muted-foreground">
                        Vence em {fmtDate(d.dueDate)} · {d.category} · {d.recurrence}
                        {isOverdue && <span className="font-semibold text-destructive"> · vencida</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{brl(d.amount)}</span>
                      <Badge variant={d.status === "paga" ? "success" : "destructive"}>{d.status === "paga" ? "Paga" : "Pendente"}</Badge>
                      <Button variant="outline" size="sm" onClick={() => togglePaid(d)}>
                        <Check /> {d.status === "paga" ? "Voltar para pendente" : "Marcar como paga"}
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => openEdit(d)} aria-label="Editar dívida"><Pencil /></Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleteId(d.id)} aria-label="Excluir dívida"><Trash2 className="text-destructive" /></Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Excluir dívida?"
        description="A dívida será apagada e a saída vinculada em Finanças também será removida."
        onConfirm={remove}
      />
    </div>
  );
}
