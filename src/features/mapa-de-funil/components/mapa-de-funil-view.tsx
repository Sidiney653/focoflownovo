"use client";

// Mapa de Funil: canvas livre estilo mapa mental (fundo escuro, grade
// pontilhada, cards ligados por linhas pontilhadas com rótulo), igual às
// referências que o Sidiney mandou. Arrastar o fundo move a tela, roda do
// mouse / pinça dá zoom, arrastar o card move o bloco, tocar na bolinha
// do card e depois em outro card cria a ligação.
// Persistência: tabela public.funnel_maps no Supabase (sincroniza celular
// e notebook). Se a tabela ainda não existir (migration 0015 não rodada),
// salva no navegador e avisa na tela — nada quebra.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Cloud, CloudOff, Copy, Link2, Maximize, Minus, Plus, Save, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  NODE_TYPE_META, emptyMapData, newId, normalizeMapData, seedRebanadasMap,
  type FunnelEdge, type FunnelMap, type FunnelNode, type FunnelNodeType,
} from "../types";

const NODE_W = 240;
const LOCAL_KEY = "focoflow:mapa-de-funil:v1";

interface Props {
  workspaceId: string;
  userId: string;
}

type SaveState = "idle" | "saving" | "saved" | "local" | "error";

export function MapaDeFunilView({ workspaceId, userId }: Props) {
  const [maps, setMaps] = useState<FunnelMap[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cloud, setCloud] = useState<boolean | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [view, setView] = useState({ x: 24, y: 24, scale: 0.72 });
  const [addOpen, setAddOpen] = useState(false);

  const canvasRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<
    | { kind: "pan"; startX: number; startY: number; viewX: number; viewY: number }
    | { kind: "node"; id: string; dx: number; dy: number; moved: boolean }
    | { kind: "pinch"; dist: number; scale: number; cx: number; cy: number; viewX: number; viewY: number }
    | null
  >(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mapsRef = useRef<FunnelMap[]>([]);
  mapsRef.current = maps;
  const cloudRef = useRef<boolean | null>(null);
  cloudRef.current = cloud;

  const active = useMemo(() => maps.find((m) => m.id === activeId) ?? null, [maps, activeId]);
  const nodeById = useMemo(() => {
    const map = new Map<string, FunnelNode>();
    active?.data.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [active]);

  // ---------- persistência ----------
  const persistLocal = useCallback((list: FunnelMap[]) => {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
    } catch {
      /* armazenamento cheio/indisponível: segue sem travar */
    }
  }, []);

  const loadLocal = useCallback((): FunnelMap[] => {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as FunnelMap[];
      return Array.isArray(parsed)
        ? parsed.map((m) => ({ ...m, data: normalizeMapData(m.data) }))
        : [];
    } catch {
      return [];
    }
  }, []);

  const saveMap = useCallback(
    async (map: FunnelMap) => {
      if (cloudRef.current) {
        setSaveState("saving");
        const supabase = createClient();
        const { data: updated, error } = await supabase
          .from("funnel_maps")
          .update({ name: map.name, data: map.data })
          .eq("id", map.id)
          .select("id");
        if (error || !updated || updated.length === 0) {
          setSaveState("error");
          persistLocal(mapsRef.current);
          return;
        }
        setSaveState("saved");
      } else {
        persistLocal(mapsRef.current);
        setSaveState("local");
      }
    },
    [persistLocal],
  );

  const scheduleSave = useCallback(
    (map: FunnelMap) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void saveMap(map), 650);
    },
    [saveMap],
  );

  const updateActive = useCallback(
    (updater: (map: FunnelMap) => FunnelMap, save = true) => {
      setMaps((prev) => {
        const next = prev.map((m) => (m.id === activeId ? updater(m) : m));
        const changed = next.find((m) => m.id === activeId);
        if (changed && save) scheduleSave(changed);
        if (!cloudRef.current) persistLocal(next);
        return next;
      });
    },
    [activeId, scheduleSave, persistLocal],
  );

  // ---------- carga inicial ----------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("funnel_maps")
        .select("id, name, data, updated_at")
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        // Tabela ainda não existe (migration 0015 pendente): modo local.
        setCloud(false);
        const local = loadLocal();
        const list = local.length
          ? local
          : [{ id: newId(), name: "Funil Rebanadas de Pastel", data: seedRebanadasMap(), updatedAt: new Date().toISOString() }];
        setMaps(list);
        setActiveId(list[0].id);
        persistLocal(list);
        setSaveState("local");
        setLoading(false);
        return;
      }

      setCloud(true);
      let list: FunnelMap[] = (data ?? []).map((row) => ({
        id: row.id as string,
        name: row.name as string,
        data: normalizeMapData(row.data),
        updatedAt: row.updated_at as string,
      }));

      // Sobe para a nuvem os mapas salvos neste aparelho enquanto a
      // tabela não existia — nada fica preso no aparelho.
      const localOnly = loadLocal().filter((m) => !list.some((c) => c.id === m.id));
      if (localOnly.length) {
        const { error: upError } = await supabase.from("funnel_maps").upsert(
          localOnly.map((m) => ({
            id: m.id,
            workspace_id: workspaceId,
            created_by: userId,
            name: m.name,
            data: m.data,
          })),
          { onConflict: "id" },
        );
        if (!upError) {
          list = [...localOnly, ...list];
          persistLocal([]);
          toast.success("Mapas deste aparelho foram enviados para a nuvem.");
        }
      }

      if (list.length === 0) {
        const seed = {
          workspace_id: workspaceId,
          created_by: userId,
          name: "Funil Rebanadas de Pastel",
          data: seedRebanadasMap(),
        };
        const { data: inserted, error: insertError } = await supabase
          .from("funnel_maps")
          .insert(seed)
          .select("id, name, data, updated_at")
          .single();
        if (!insertError && inserted) {
          list = [{
            id: inserted.id as string,
            name: inserted.name as string,
            data: normalizeMapData(inserted.data),
            updatedAt: inserted.updated_at as string,
          }];
        } else {
          // Insert falhou: modo local honesto, sem fingir que salvou na nuvem.
          setCloud(false);
          list = [{ id: newId(), name: seed.name, data: seed.data, updatedAt: new Date().toISOString() }];
          persistLocal(list);
          setSaveState("local");
        }
      }

      if (cancelled) return;
      setMaps(list);
      setActiveId(list[0].id);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, userId, loadLocal, persistLocal]);

  // ---------- mapas ----------
  async function createMap() {
    const name = `Novo funil ${maps.length + 1}`;
    if (cloud) {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("funnel_maps")
        .insert({ workspace_id: workspaceId, created_by: userId, name, data: emptyMapData() })
        .select("id, name, data, updated_at")
        .single();
      if (error || !data) {
        toast.error("Não consegui criar o mapa na nuvem.");
        return;
      }
      const map: FunnelMap = { id: data.id as string, name, data: emptyMapData(), updatedAt: data.updated_at as string };
      setMaps((prev) => [map, ...prev]);
      setActiveId(map.id);
    } else {
      const map: FunnelMap = { id: newId(), name, data: emptyMapData(), updatedAt: new Date().toISOString() };
      const next = [map, ...maps];
      setMaps(next);
      persistLocal(next);
      setActiveId(map.id);
    }
    setSelectedNode(null);
    setSelectedEdge(null);
  }

  async function duplicateMap() {
    if (!active) return;
    const name = `${active.name} (cópia)`;
    const dataCopy = JSON.parse(JSON.stringify(active.data)) as FunnelMap["data"];
    if (cloud) {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("funnel_maps")
        .insert({ workspace_id: workspaceId, created_by: userId, name, data: dataCopy })
        .select("id, name, data, updated_at")
        .single();
      if (error || !data) {
        toast.error("Não consegui duplicar o mapa.");
        return;
      }
      const map: FunnelMap = { id: data.id as string, name, data: dataCopy, updatedAt: data.updated_at as string };
      setMaps((prev) => [map, ...prev]);
      setActiveId(map.id);
    } else {
      const map: FunnelMap = { id: newId(), name, data: dataCopy, updatedAt: new Date().toISOString() };
      const next = [map, ...maps];
      setMaps(next);
      persistLocal(next);
      setActiveId(map.id);
    }
  }

  async function deleteMap() {
    if (!active) return;
    if (!window.confirm(`Excluir o mapa "${active.name}"?`)) return;
    if (cloud) {
      const supabase = createClient();
      const { error } = await supabase.from("funnel_maps").delete().eq("id", active.id);
      if (error) {
        toast.error("Não consegui excluir o mapa.");
        return;
      }
    }
    const next = maps.filter((m) => m.id !== active.id);
    setMaps(next);
    if (!cloud) persistLocal(next);
    setActiveId(next[0]?.id ?? null);
    setSelectedNode(null);
    setSelectedEdge(null);
  }

  // ---------- nós e ligações ----------
  function addNode(type: FunnelNodeType) {
    if (!active) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    const cx = rect ? (rect.width / 2 - view.x) / view.scale - NODE_W / 2 : 120;
    const cy = rect ? (rect.height / 2 - view.y) / view.scale - 60 : 120;
    const jitter = (active.data.nodes.length % 5) * 28;
    const node: FunnelNode = {
      id: newId(),
      type,
      title: NODE_TYPE_META[type].label,
      price: "",
      notes: "",
      x: Math.round(cx + jitter),
      y: Math.round(cy + jitter),
    };
    updateActive((m) => ({ ...m, data: { ...m.data, nodes: [...m.data.nodes, node] } }));
    setSelectedNode(node.id);
    setSelectedEdge(null);
    setAddOpen(false);
  }

  function patchNode(id: string, patch: Partial<FunnelNode>) {
    updateActive((m) => ({
      ...m,
      data: { ...m.data, nodes: m.data.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) },
    }));
  }

  function deleteNode(id: string) {
    updateActive((m) => ({
      ...m,
      data: {
        nodes: m.data.nodes.filter((n) => n.id !== id),
        edges: m.data.edges.filter((e) => e.from !== id && e.to !== id),
      },
    }));
    setSelectedNode(null);
  }

  function patchEdge(id: string, patch: Partial<FunnelEdge>) {
    updateActive((m) => ({
      ...m,
      data: { ...m.data, edges: m.data.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)) },
    }));
  }

  function deleteEdge(id: string) {
    updateActive((m) => ({ ...m, data: { ...m.data, edges: m.data.edges.filter((e) => e.id !== id) } }));
    setSelectedEdge(null);
  }

  function connectTo(targetId: string) {
    if (!connectFrom || connectFrom === targetId || !active) {
      setConnectFrom(null);
      return;
    }
    const exists = active.data.edges.some((e) => e.from === connectFrom && e.to === targetId);
    if (!exists) {
      const edge: FunnelEdge = { id: newId(), from: connectFrom, to: targetId, label: "" };
      updateActive((m) => ({ ...m, data: { ...m.data, edges: [...m.data.edges, edge] } }));
      setSelectedEdge(edge.id);
      setSelectedNode(null);
    }
    setConnectFrom(null);
  }

  // ---------- canvas: pan, zoom, arrastar ----------
  function toCanvas(clientX: number, clientY: number) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - view.x) / view.scale,
      y: (clientY - rect.top - view.y) / view.scale,
    };
  }

  function onPointerDown(e: React.PointerEvent) {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      dragRef.current = {
        kind: "pinch",
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        scale: view.scale,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        viewX: view.x,
        viewY: view.y,
      };
      return;
    }

    const nodeEl = (e.target as HTMLElement).closest<HTMLElement>("[data-node-id]");
    const portEl = (e.target as HTMLElement).closest<HTMLElement>("[data-port-id]");
    if (portEl) {
      e.stopPropagation();
      setConnectFrom(portEl.dataset.portId ?? null);
      dragRef.current = null;
      return;
    }
    if (nodeEl) {
      const id = nodeEl.dataset.nodeId!;
      if (connectFrom) {
        connectTo(id);
        dragRef.current = null;
        return;
      }
      const node = nodeById.get(id);
      if (!node) return;
      const p = toCanvas(e.clientX, e.clientY);
      dragRef.current = { kind: "node", id, dx: p.x - node.x, dy: p.y - node.y, moved: false };
      setSelectedNode(id);
      setSelectedEdge(null);
      return;
    }
    dragRef.current = { kind: "pan", startX: e.clientX, startY: e.clientY, viewX: view.x, viewY: view.y };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === "pinch" && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect || drag.dist === 0) return;
      const scale = Math.min(1.8, Math.max(0.25, drag.scale * (dist / drag.dist)));
      const px = drag.cx - rect.left;
      const py = drag.cy - rect.top;
      setView({
        scale,
        x: px - ((px - drag.viewX) / drag.scale) * scale,
        y: py - ((py - drag.viewY) / drag.scale) * scale,
      });
      return;
    }
    if (drag.kind === "pan") {
      setView((v) => ({ ...v, x: drag.viewX + (e.clientX - drag.startX), y: drag.viewY + (e.clientY - drag.startY) }));
      return;
    }
    if (drag.kind === "node") {
      const p = toCanvas(e.clientX, e.clientY);
      drag.moved = true;
      const x = Math.round(p.x - drag.dx);
      const y = Math.round(p.y - drag.dy);
      setMaps((prev) =>
        prev.map((m) =>
          m.id === activeId
            ? { ...m, data: { ...m.data, nodes: m.data.nodes.map((n) => (n.id === drag.id ? { ...n, x, y } : n)) } }
            : m,
        ),
      );
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    const drag = dragRef.current;
    if (drag?.kind === "node" && drag.moved && active) {
      const current = mapsRef.current.find((m) => m.id === activeId);
      if (current) scheduleSave(current);
      if (!cloudRef.current) persistLocal(mapsRef.current);
    }
    if (drag?.kind === "pan" && Math.abs(e.clientX - drag.startX) < 4 && Math.abs(e.clientY - drag.startY) < 4) {
      setSelectedNode(null);
      setSelectedEdge(null);
      setConnectFrom(null);
    }
    if (pointers.current.size === 0) dragRef.current = null;
  }

  function onWheel(e: React.WheelEvent) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    setView((v) => {
      const scale = Math.min(1.8, Math.max(0.25, v.scale * (e.deltaY < 0 ? 1.1 : 0.9)));
      return { scale, x: px - ((px - v.x) / v.scale) * scale, y: py - ((py - v.y) / v.scale) * scale };
    });
  }

  function fitView() {
    if (!active || active.data.nodes.length === 0) {
      setView({ x: 24, y: 24, scale: 0.72 });
      return;
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xs = active.data.nodes.map((n) => n.x);
    const ys = active.data.nodes.map((n) => n.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs) + NODE_W;
    const maxY = Math.max(...ys) + 170;
    const scale = Math.min(1.1, Math.max(0.25, Math.min(rect.width / (maxX - minX + 80), rect.height / (maxY - minY + 80))));
    setView({ scale, x: 40 - minX * scale, y: 40 - minY * scale });
  }

  useEffect(() => {
    if (!loading && active) fitView();
    // só ao trocar de mapa / primeira carga
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, activeId]);

  const selectedNodeObj = selectedNode ? nodeById.get(selectedNode) ?? null : null;
  const selectedEdgeObj = selectedEdge ? active?.data.edges.find((e) => e.id === selectedEdge) ?? null : null;

  function edgePath(edge: FunnelEdge) {
    const a = nodeById.get(edge.from);
    const b = nodeById.get(edge.to);
    if (!a || !b) return null;
    const x1 = a.x + NODE_W;
    const y1 = a.y + 44;
    const x2 = b.x;
    const y2 = b.y + 44;
    const bend = Math.max(50, Math.abs(x2 - x1) / 2);
    return {
      d: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`,
      mx: (x1 + x2) / 2,
      my: (y1 + y2) / 2,
      x1, y1, x2, y2,
    };
  }

  if (loading) {
    return <div className="flex h-[60dvh] items-center justify-center text-sm text-muted-foreground">Carregando seus mapas…</div>;
  }

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight">Mapa de Funil</h1>
          <p className="text-sm text-muted-foreground">
            Monte o funil inteiro visualmente: anúncio, página, oferta, bumps, upsell e downsell.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-muted-foreground">
          {cloud && saveState !== "error" ? <Cloud className="h-3.5 w-3.5 text-success" /> : <CloudOff className="h-3.5 w-3.5 text-warning" />}
          {saveState === "saving"
            ? "Salvando…"
            : saveState === "error"
              ? "Erro ao salvar na nuvem — salvo neste aparelho"
              : cloud
                ? "Salvo na nuvem · sincroniza celular e notebook"
                : "Salvo neste aparelho"}
        </span>
      </header>

      {cloud === false && (
        <div className="rounded-xl border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          <strong>Falta rodar o SQL no Supabase</strong> para os mapas salvarem na nuvem e
          sincronizarem celular e notebook. Por enquanto ficam neste aparelho — e sobem sozinhos
          quando o SQL for rodado (arquivo <code className="font-mono text-xs">supabase/SQL-PARA-RODAR-AGORA.sql</code>, um arquivo só).
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Mapa atual"
          className="h-9 max-w-[220px] rounded-md border bg-background px-2 text-sm"
          value={activeId ?? ""}
          onChange={(e) => {
            setActiveId(e.target.value);
            setSelectedNode(null);
            setSelectedEdge(null);
          }}
        >
          {maps.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
        {active && (
          <Input
            aria-label="Nome do mapa"
            className="h-9 w-52"
            value={active.name}
            onChange={(e) => updateActive((m) => ({ ...m, name: e.target.value }))}
          />
        )}
        <Button size="sm" variant="outline" onClick={createMap}><Plus className="mr-1 h-4 w-4" /> Novo mapa</Button>
        <Button size="sm" variant="outline" onClick={duplicateMap} disabled={!active}><Copy className="mr-1 h-4 w-4" /> Duplicar</Button>
        <Button size="sm" variant="outline" onClick={deleteMap} disabled={!active}><Trash2 className="mr-1 h-4 w-4" /> Excluir mapa</Button>
        <div className="relative ml-auto">
          <Button size="sm" onClick={() => setAddOpen((v) => !v)} disabled={!active}>
            <Plus className="mr-1 h-4 w-4" /> Adicionar bloco
          </Button>
          {addOpen && (
            <div className="absolute right-0 z-30 mt-2 w-60 rounded-xl border bg-popover p-1.5 shadow-xl">
              {(Object.keys(NODE_TYPE_META) as FunnelNodeType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => addNode(type)}
                  className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-accent"
                >
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: NODE_TYPE_META[type].color }} />
                  <span>
                    <span className="block text-sm font-medium">{NODE_TYPE_META[type].label}</span>
                    <span className="block text-xs text-muted-foreground">{NODE_TYPE_META[type].hint}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {connectFrom && (
        <div className="flex items-center gap-2 rounded-xl border border-primary/50 bg-primary/10 px-3 py-2 text-sm">
          <Link2 className="h-4 w-4 text-primary" />
          Agora toque no bloco de destino para ligar.
          <button type="button" className="ml-auto inline-flex items-center gap-1 text-muted-foreground hover:text-foreground" onClick={() => setConnectFrom(null)}>
            <X className="h-4 w-4" /> Cancelar
          </button>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[1fr_300px]">
        <div
          ref={canvasRef}
          className="relative h-[68dvh] min-h-[440px] touch-none select-none overflow-hidden rounded-2xl border border-white/10 bg-[#0a0a0c] shadow-inner"
          style={{
            backgroundImage: "radial-gradient(circle, rgb(255 255 255 / 0.14) 1px, transparent 1px)",
            backgroundSize: `${26 * view.scale}px ${26 * view.scale}px`,
            backgroundPosition: `${view.x}px ${view.y}px`,
            cursor: connectFrom ? "crosshair" : "grab",
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, width: 1, height: 1 }}
          >
            <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1">
              {active?.data.edges.map((edge) => {
                const p = edgePath(edge);
                if (!p) return null;
                const selected = edge.id === selectedEdge;
                return (
                  <g key={edge.id}>
                    <path
                      d={p.d}
                      fill="none"
                      stroke={selected ? "#FF7A2F" : "rgb(255 255 255 / 0.55)"}
                      strokeWidth={selected ? 2.4 : 1.6}
                      strokeDasharray="1 7"
                      strokeLinecap="round"
                      className="funnel-edge-flow"
                    />
                    <path
                      d={p.d}
                      fill="none"
                      stroke={selected ? "#FFB37E" : "#FF7A2F"}
                      strokeWidth={selected ? 3.2 : 2.6}
                      strokeDasharray="1 63"
                      strokeLinecap="round"
                      opacity={0.9}
                      className="funnel-edge-glow"
                    />
                    <path
                      d={p.d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={18}
                      className="pointer-events-auto cursor-pointer"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedEdge(edge.id);
                        setSelectedNode(null);
                      }}
                    />
                    <circle cx={p.x1} cy={p.y1} r={5} fill="#0a0a0c" stroke="rgb(255 255 255 / 0.7)" strokeWidth={1.6} />
                    <circle cx={p.x2} cy={p.y2} r={5} fill="#0a0a0c" stroke="rgb(255 255 255 / 0.7)" strokeWidth={1.6} />
                  </g>
                );
              })}
            </svg>

            {active?.data.edges.map((edge) => {
              const p = edgePath(edge);
              if (!p || !edge.label) return null;
              return (
                <button
                  key={`label-${edge.id}`}
                  type="button"
                  className={cn(
                    "absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                    edge.id === selectedEdge
                      ? "border-primary bg-primary text-white"
                      : "border-white/25 bg-[#17171b] text-white/85",
                  )}
                  style={{ left: p.mx, top: p.my }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedEdge(edge.id);
                    setSelectedNode(null);
                  }}
                >
                  {edge.label}
                </button>
              );
            })}

            {active?.data.nodes.map((node) => {
              const meta = NODE_TYPE_META[node.type];
              const selected = node.id === selectedNode;
              const isSource = node.id === connectFrom;
              return (
                <div
                  key={node.id}
                  data-node-id={node.id}
                  className={cn(
                    "absolute rounded-2xl border bg-[#17171b]/95 text-white shadow-[0_18px_40px_rgb(0_0_0/0.45)]",
                    selected || isSource ? "border-primary ring-2 ring-primary/40" : "border-white/15",
                  )}
                  style={{ left: node.x, top: node.y, width: NODE_W, cursor: "grab" }}
                >
                  <div className="flex items-center gap-2 px-3.5 pt-3">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: meta.color }} />
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-white/55">{meta.label}</span>
                  </div>
                  <div className="px-3.5 pb-3.5 pt-1">
                    <p className="text-[15px] font-semibold leading-snug">{node.title || "Sem título"}</p>
                    {node.price && <p className="mt-1 text-xl font-extrabold" style={{ color: meta.color }}>{node.price}</p>}
                    {node.notes && (
                      <ul className="mt-1.5 space-y-0.5 text-xs leading-relaxed text-white/65">
                        {node.notes.split("\n").filter(Boolean).map((line, i) => (
                          <li key={i}>• {line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    type="button"
                    data-port-id={node.id}
                    aria-label={`Ligar a partir de ${node.title}`}
                    title="Ligar a outro bloco"
                    className="absolute -right-3 top-9 flex h-6 w-6 items-center justify-center rounded-full border border-white/40 bg-[#0a0a0c] text-white/80 transition hover:border-primary hover:text-primary"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}

            {active && active.data.nodes.length === 0 && (
              <div className="absolute left-10 top-10 w-72 rounded-2xl border border-dashed border-white/25 bg-[#17171b]/90 p-4 text-sm text-white/75">
                Mapa vazio. Toque em <b className="text-white">Adicionar bloco</b> e comece pelo anúncio,
                depois página de vendas, oferta principal, bumps, upsell e downsell.
              </div>
            )}
          </div>

          <div
            className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full border border-white/15 bg-[#17171b]/95 p-1 text-white shadow-lg"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button type="button" aria-label="Diminuir zoom" className="rounded-full p-1.5 hover:bg-white/10" onClick={() => setView((v) => ({ ...v, scale: Math.max(0.25, v.scale * 0.85) }))}>
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-11 text-center text-xs tabular-nums">{Math.round(view.scale * 100)}%</span>
            <button type="button" aria-label="Aumentar zoom" className="rounded-full p-1.5 hover:bg-white/10" onClick={() => setView((v) => ({ ...v, scale: Math.min(1.8, v.scale * 1.18) }))}>
              <Plus className="h-4 w-4" />
            </button>
            <button type="button" aria-label="Enquadrar tudo" className="rounded-full p-1.5 hover:bg-white/10" onClick={fitView}>
              <Maximize className="h-4 w-4" />
            </button>
          </div>
          <p className="pointer-events-none absolute bottom-3 left-3 hidden rounded-full bg-black/50 px-2.5 py-1 text-[11px] text-white/60 sm:block">
            Arraste o fundo para mover · roda do mouse ou pinça para zoom · bolinha + liga os blocos
          </p>
        </div>

        <aside className="rounded-2xl border bg-card p-4">
          {selectedNodeObj ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Editar bloco</h2>
                <span className="rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ background: NODE_TYPE_META[selectedNodeObj.type].color }}>
                  {NODE_TYPE_META[selectedNodeObj.type].label}
                </span>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="node-type">Tipo</Label>
                <select
                  id="node-type"
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  value={selectedNodeObj.type}
                  onChange={(e) => patchNode(selectedNodeObj.id, { type: e.target.value as FunnelNodeType })}
                >
                  {(Object.keys(NODE_TYPE_META) as FunnelNodeType[]).map((type) => (
                    <option key={type} value={type}>{NODE_TYPE_META[type].label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="node-title">Título</Label>
                <Input id="node-title" value={selectedNodeObj.title} onChange={(e) => patchNode(selectedNodeObj.id, { title: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="node-price">Valor (ex.: US$ 5)</Label>
                <Input id="node-price" value={selectedNodeObj.price} onChange={(e) => patchNode(selectedNodeObj.id, { price: e.target.value })} placeholder="US$ 0" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="node-notes">Detalhes (um por linha)</Label>
                <textarea
                  id="node-notes"
                  className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={selectedNodeObj.notes}
                  onChange={(e) => patchNode(selectedNodeObj.id, { notes: e.target.value })}
                  placeholder={"O que acontece aqui\nAceitou: ...\nRecusou: ..."}
                />
              </div>
              <Button variant="outline" className="w-full" onClick={() => setConnectFrom(selectedNodeObj.id)}>
                <Link2 className="mr-1 h-4 w-4" /> Ligar a outro bloco
              </Button>
              <Button variant="destructive" className="w-full" onClick={() => deleteNode(selectedNodeObj.id)}>
                <Trash2 className="mr-1 h-4 w-4" /> Excluir bloco
              </Button>
            </div>
          ) : selectedEdgeObj ? (
            <div className="space-y-3">
              <h2 className="font-semibold">Editar ligação</h2>
              <p className="text-sm text-muted-foreground">
                {nodeById.get(selectedEdgeObj.from)?.title ?? "?"} → {nodeById.get(selectedEdgeObj.to)?.title ?? "?"}
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="edge-label">Rótulo da ligação</Label>
                <Input
                  id="edge-label"
                  value={selectedEdgeObj.label}
                  onChange={(e) => patchEdge(selectedEdgeObj.id, { label: e.target.value })}
                  placeholder="aceitou, recusou, clicou…"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["aceitou", "recusou", "clicou", "comprou", "viu a oferta"].map((label) => (
                  <button
                    key={label}
                    type="button"
                    className="rounded-full border px-2.5 py-1 text-xs hover:border-primary hover:text-primary"
                    onClick={() => patchEdge(selectedEdgeObj.id, { label })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Button variant="destructive" className="w-full" onClick={() => deleteEdge(selectedEdgeObj.id)}>
                <Trash2 className="mr-1 h-4 w-4" /> Excluir ligação
              </Button>
            </div>
          ) : (
            <div className="space-y-3 text-sm text-muted-foreground">
              <h2 className="font-semibold text-foreground">Como montar seu funil</h2>
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>Toque em <b>Adicionar bloco</b> e escolha o tipo: anúncio, página, oferta, bump, upsell…</li>
                <li>Arraste os blocos para organizar o caminho do cliente.</li>
                <li>Toque na bolinha <b>+</b> de um bloco e depois no bloco de destino para ligar.</li>
                <li>Toque numa ligação para escrever o rótulo: aceitou, recusou, clicou…</li>
                <li>Crie um mapa para cada oferta (fatias, cápsulas…) no seletor acima.</li>
              </ol>
              <p className="inline-flex items-center gap-1.5">
                <Save className="h-4 w-4" /> Tudo salva sozinho enquanto você mexe.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
