"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const PRESETS = [
  { label: "25 min", minutes: 25 },
  { label: "50 min", minutes: 50 },
  { label: "90 min", minutes: 90 },
  { label: "5 min pausa", minutes: 5 },
];

function format(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function ModoFocoView() {
  const [total, setTotal] = useState(25 * 60);
  const [left, setLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessions, setSessions] = useState(0);
  const intervalRef = useRef<number | null>(null);

  useEffect(() => {
    const saved = Number(localStorage.getItem("focoflow-foco-sessoes") ?? "0");
    if (Number.isFinite(saved)) setSessions(saved);
  }, []);

  useEffect(() => {
    if (!running) return;
    intervalRef.current = window.setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setSessions((n) => {
            const next = n + 1;
            localStorage.setItem("focoflow-foco-sessoes", String(next));
            return next;
          });
          try {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            osc.frequency.value = 880;
            osc.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.6);
          } catch {
            /* sem som, sem problema */
          }
          if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [running]);

  function choose(minutes: number) {
    setRunning(false);
    setTotal(minutes * 60);
    setLeft(minutes * 60);
  }

  const pct = total > 0 ? ((total - left) / total) * 100 : 0;

  return (
    <Card className="mx-auto max-w-xl p-6 text-center">
      <div className="mb-2 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Timer className="h-4 w-4" /> Sessões concluídas: <strong className="text-foreground">{sessions}</strong>
      </div>
      <div className={cn("my-6 text-7xl font-bold tabular-nums tracking-tight", running && "text-primary")}>
        {format(left)}
      </div>
      <div className="mx-auto mb-6 h-2.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mb-6 flex flex-wrap justify-center gap-2">
        {PRESETS.map((p) => (
          <Button
            key={p.label}
            type="button"
            variant={total === p.minutes * 60 ? "default" : "outline"}
            onClick={() => choose(p.minutes)}
          >
            {p.label}
          </Button>
        ))}
      </div>
      <div className="flex justify-center gap-3">
        <Button type="button" size="lg" onClick={() => setRunning((r) => !r)} disabled={left === 0}>
          {running ? <Pause className="mr-2 h-5 w-5" /> : <Play className="mr-2 h-5 w-5" />}
          {running ? "Pausar" : left < total ? "Continuar" : "Começar"}
        </Button>
        <Button type="button" size="lg" variant="outline" onClick={() => choose(total / 60)}>
          <RotateCcw className="mr-2 h-5 w-5" /> Reiniciar
        </Button>
      </div>
      {left === 0 && <p className="mt-4 font-medium text-primary">Sessão concluída. Bora pra próxima!</p>}
    </Card>
  );
}
