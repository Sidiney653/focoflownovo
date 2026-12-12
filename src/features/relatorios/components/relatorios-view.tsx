"use client";

import { useMemo } from "react";
import { BarChart3, PieChart as PieIcon } from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CountUp } from "@/components/shared/count-up";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { summarizeFinance, type Client, type Debt, type FinanceEntry } from "@/services/finance.service";

function brl(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const PIE_COLORS = ["#FF7A2F", "#F43F5E", "#8B5CF6", "#0EA5E9", "#22C55E", "#EAB308", "#64748B", "#EC4899"];

interface Props {
  entries: FinanceEntry[];
  clients: Client[];
  debts: Debt[];
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  return `${m}/${y.slice(2)}`;
}

export function RelatoriosView({ entries, clients, debts }: Props) {
  const summary = useMemo(() => summarizeFinance(entries, debts), [entries, debts]);

  // Pizza: gastos (saídas) por categoria
  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) {
      if (e.type !== "saida") continue;
      map.set(e.category, (map.get(e.category) ?? 0) + e.amount);
    }
    return [...map.entries()]
      .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
      .sort((a, b) => b.value - a.value);
  }, [entries]);

  // Coluna + linha: entradas vs saídas por mês, e evolução do saldo
  const byMonth = useMemo(() => {
    const map = new Map<string, { entradas: number; saidas: number }>();
    for (const e of entries) {
      const key = e.entryDate.slice(0, 7);
      const row = map.get(key) ?? { entradas: 0, saidas: 0 };
      if (e.type === "entrada") row.entradas += e.amount;
      else row.saidas += e.amount;
      map.set(key, row);
    }
    let saldo = 0;
    // Acumula desde o primeiro mês e só depois corta para os últimos 12,
    // senão o saldo acumulado recomeçava do zero com mais de 1 ano de dados.
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, row]) => {
        saldo += row.entradas - row.saidas;
        return {
          mes: monthLabel(key),
          entradas: Math.round(row.entradas * 100) / 100,
          saidas: Math.round(row.saidas * 100) / 100,
          saldo: Math.round(saldo * 100) / 100,
        };
      })
      .slice(-12);
  }, [entries]);

  const topCategory = byCategory[0];
  const totalContratos = useMemo(
    () => clients.reduce((s, c) => s + c.contractValue * c.months, 0),
    [clients],
  );
  const hasData = entries.length > 0 || debts.length > 0 || clients.length > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Relatórios"
        description="Tudo que envolve gasto — finanças e dívidas — em gráficos. Os gráficos são montados com os seus dados reais de Finanças e Dívidas."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "0ms" }}><p className="text-sm text-muted-foreground">Entradas</p><p className="mt-1 text-2xl font-bold text-success"><CountUp value={summary.totalEntradas} format={brl} /></p></Card>
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "55ms" }}><p className="text-sm text-muted-foreground">Saídas</p><p className="mt-1 text-2xl font-bold text-destructive"><CountUp value={summary.totalSaidas} format={brl} /></p></Card>
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "110ms" }}><p className="text-sm text-muted-foreground">Saldo</p><p className="mt-1 text-2xl font-bold"><CountUp value={summary.saldo} format={brl} /></p></Card>
        <Card className="cascade card-lift stat-lift p-4" style={{ animationDelay: "165ms" }}><p className="text-sm text-muted-foreground">Dívidas pendentes</p><p className="mt-1 text-2xl font-bold"><CountUp value={summary.totalDebtsPendente} format={brl} /></p></Card>
      </div>

      {!hasData ? (
        <EmptyState
          icon={BarChart3}
          title="Sem dados para relatar ainda"
          description="Cadastre entradas, saídas, clientes ou dívidas em Finanças e Dívidas que os gráficos aparecem aqui."
        />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="cascade card-lift" style={{ animationDelay: "220ms" }}>
              <CardHeader><CardTitle className="flex items-center gap-2"><PieIcon className="h-4 w-4 text-primary" /> Gastos por categoria (pizza)</CardTitle></CardHeader>
              <CardContent>
                {byCategory.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhuma saída registrada ainda.</p>
                ) : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={byCategory} dataKey="value" nameKey="name" outerRadius={100} label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}>
                          {byCategory.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                        </Pie>
                        <Tooltip formatter={(v) => brl(Number(v))} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="cascade card-lift" style={{ animationDelay: "275ms" }}>
              <CardHeader><CardTitle>Entradas vs saídas por mês (colunas)</CardTitle></CardHeader>
              <CardContent>
                {byMonth.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum lançamento registrado ainda.</p>
                ) : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={byMonth}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="mes" />
                        <YAxis tickFormatter={(v) => `R$ ${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`} />
                        <Tooltip formatter={(v) => brl(Number(v))} />
                        <Legend />
                        <Bar dataKey="entradas" name="Entradas" fill="#22C55E" />
                        <Bar dataKey="saidas" name="Saídas" fill="#F43F5E" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="cascade card-lift" style={{ animationDelay: "330ms" }}>
            <CardHeader><CardTitle>Evolução do saldo (linha)</CardTitle></CardHeader>
            <CardContent>
              {byMonth.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum lançamento registrado ainda.</p>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={byMonth}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="mes" />
                      <YAxis tickFormatter={(v) => `R$ ${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`} />
                      <Tooltip formatter={(v) => brl(Number(v))} />
                      <Legend />
                      <Line type="monotone" dataKey="saldo" name="Saldo acumulado" stroke="#FF7A2F" strokeWidth={2} />
                      <Line type="monotone" dataKey="entradas" name="Entradas" stroke="#22C55E" strokeWidth={2} />
                      <Line type="monotone" dataKey="saidas" name="Saídas" stroke="#F43F5E" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="cascade card-lift" style={{ animationDelay: "385ms" }}>
            <CardHeader><CardTitle>Resumo</CardTitle></CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <p>Maior categoria de gasto: <b>{topCategory ? `${topCategory.name} (${brl(topCategory.value)})` : "—"}</b></p>
              <p>Valor total em contratos com clientes: <b>{brl(totalContratos)}</b> ({clients.length} {clients.length === 1 ? "cliente" : "clientes"})</p>
              <p>Dívidas pagas: <b>{brl(summary.totalDebtsPaga)}</b> · Dívidas pendentes: <b>{brl(summary.totalDebtsPendente)}</b> ({debts.length} {debts.length === 1 ? "dívida" : "dívidas"})</p>
              <p>Lançamentos registrados: <b>{entries.length}</b></p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
