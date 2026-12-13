"use client";

// Ativação do Web Push neste aparelho (Traqueamento > Notificações).
// Pede permissão, inscreve no pushManager com a chave pública VAPID do
// servidor e salva a inscrição. iPhone: só funciona com o FocoFlow
// adicionado à Tela de Início (iOS 16.4+).

import { useCallback, useEffect, useState } from "react";
import { Bell, BellRing, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

type Status = "checking" | "unsupported" | "denied" | "off" | "on";

export function PushActivate({ workspaceId }: { workspaceId: string }) {
  const [status, setStatus] = useState<Status>("checking");
  const [busy, setBusy] = useState(false);
  const isIos = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = typeof window !== "undefined" &&
    (window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true);

  const refresh = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setStatus("unsupported"); return;
    }
    if (Notification.permission === "denied") { setStatus("denied"); return; }
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setStatus(sub && Notification.permission === "granted" ? "on" : "off");
    } catch { setStatus("off"); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  async function activate() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error("Permissão negada. Libere as notificações do FocoFlow nos ajustes do celular.");
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const setup = await fetch("/api/push/setup", { method: "POST" });
      const setupJson = await setup.json().catch(() => ({}));
      if (!setup.ok || !setupJson.publicKey) {
        throw new Error(setupJson.error ?? "Não consegui preparar o push no servidor.");
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(setupJson.publicKey) as BufferSource,
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...sub.toJSON(), userAgent: navigator.userAgent }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Não consegui salvar a inscrição.");
      // Liga só o interruptor Push de venda (IC não notifica, decisão dele).
      const supabase = createClient();
      await supabase.from("tracking_notifications").upsert([
        { workspace_id: workspaceId, channel: "push", event: "sale", active: true },
        { workspace_id: workspaceId, channel: "push", event: "pending", active: false },
      ], { onConflict: "workspace_id,channel,event" });
      setStatus("on");
      toast.success("Notificações ativadas neste celular! Cada venda aprovada chega aqui.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui ativar o push.");
    } finally { setBusy(false); }
  }

  async function updateNotifications() {
    setBusy(true);
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const r of regs) {
        const sub = await r.pushManager.getSubscription().catch(() => null);
        if (sub) await sub.unsubscribe().catch(() => false);
        await r.unregister();
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      toast.success("Notificações atualizadas! Toque em ativar de novo.");
      setStatus("off");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui atualizar.");
    } finally { setBusy(false); }
  }

  async function test() {
    setBusy(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Teste não enviado.");
      toast.success("Teste enviado! Deve vibrar aí no celular.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Teste não enviado.");
    } finally { setBusy(false); }
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {status === "on" ? <BellRing className="h-5 w-5 text-emerald-500" /> : <Bell className="h-5 w-5" />}
        <h3 className="font-semibold">Push no celular — venda aprovada em tempo real</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
          status === "on" ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
          {status === "on" ? "Ativado neste aparelho"
            : status === "denied" ? "Bloqueado nos ajustes"
            : status === "unsupported" ? "Não suportado aqui"
            : status === "checking" ? "Verificando…" : "Desativado"}
        </span>
      </div>
      {isIos && !standalone && (
        <p className="rounded-lg bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
          No iPhone, primeiro adicione o FocoFlow à <strong>Tela de Início</strong>:
          toque em <strong>Compartilhar</strong> no Safari → <strong>Adicionar à Tela de Início</strong>,
          abra o app por lá e volte aqui para ativar. Sem isso o iOS não entrega push.
        </p>
      )}
      {status === "unsupported" && !isIos && (
        <p className="text-sm text-muted-foreground">
          Este navegador não suporta push. Abra o FocoFlow no Chrome do celular
          (e instale na tela inicial) para ativar.
        </p>
      )}
      {status === "denied" && (
        <p className="text-sm text-muted-foreground">
          As notificações estão bloqueadas para o FocoFlow. Libere nos ajustes
          do celular/navegador e toque em ativar de novo.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={activate} disabled={busy || status === "unsupported"}>
          <Bell className="mr-1 h-4 w-4" />
          {status === "on" ? "Reativar notificações neste celular" : "Ativar notificações neste celular"}
        </Button>
        <Button size="sm" variant="outline" onClick={updateNotifications} disabled={busy}>
          <RefreshCw className="mr-1 h-4 w-4" />Atualizar notificações
        </Button>
        <Button size="sm" variant="secondary" onClick={test} disabled={busy || status !== "on"}>
          <Send className="mr-1 h-4 w-4" />Enviar notificação de teste
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Chega só “Venda Aprovada” + valor em R$ (dólar convertido), com o raio do FocoFlow. Cada celular ativa uma vez; IC não notifica.
      </p>
    </Card>
  );
}
