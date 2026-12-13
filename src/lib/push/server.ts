import "server-only";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Web Push do Traqueamento (alertas de venda/IC no celular do Sidiney).
 * Chaves VAPID ficam na tabela push_config, acessível só pela service
 * role (RLS sem policies). A chave privada NUNCA vai para o cliente:
 * só a pública é exposta, para o pushManager.subscribe().
 */

const VAPID_SUBJECT = "mailto:sidineysilva777@gmail.com";

export interface VapidKeys { publicKey: string; privateKey: string }

/** Lê as chaves VAPID; gera e grava na primeira vez (migration 0023). */
export async function getOrCreateVapid(admin: SupabaseClient): Promise<VapidKeys | null> {
  const { data, error } = await admin
    .from("push_config").select("vapid_public_key,vapid_private_key").eq("id", 1).maybeSingle();
  if (error) return null; // migration 0023 ainda não rodada
  if (data?.vapid_public_key && data?.vapid_private_key) {
    return { publicKey: data.vapid_public_key, privateKey: data.vapid_private_key };
  }
  const keys = webpush.generateVAPIDKeys();
  const { error: insertError } = await admin.from("push_config").insert({
    id: 1, vapid_public_key: keys.publicKey, vapid_private_key: keys.privateKey,
  });
  if (insertError) {
    // Corrida: outra requisição gravou primeiro — lê a que vale.
    const { data: again } = await admin
      .from("push_config").select("vapid_public_key,vapid_private_key").eq("id", 1).maybeSingle();
    if (again?.vapid_public_key && again?.vapid_private_key) {
      return { publicKey: again.vapid_public_key, privateKey: again.vapid_private_key };
    }
    return null;
  }
  return { publicKey: keys.publicKey, privateKey: keys.privateKey };
}

export interface PushPayload { title: string; body: string; url?: string; tag?: string }

/**
 * Envia push para todos os aparelhos do workspace.
 * eventKey ("sale" | "pending") respeita o interruptor Push da aba
 * Notificações (tracking_notifications): só bloqueia se estiver
 * explicitamente desligado. Inscrições mortas (404/410) são apagadas.
 * Nunca lança: push não pode derrubar o webhook.
 */
export async function sendPushToWorkspace(
  admin: SupabaseClient,
  workspaceId: string,
  payload: PushPayload,
  eventKey?: "sale" | "pending",
): Promise<{ sent: number; failed: number; skipped?: string }> {
  try {
    if (eventKey) {
      const { data: cfg } = await admin.from("tracking_notifications")
        .select("active").eq("workspace_id", workspaceId)
        .eq("channel", "push").eq("event", eventKey).maybeSingle();
      if (cfg && cfg.active === false) return { sent: 0, failed: 0, skipped: "desligado" };
    }
    const vapid = await getOrCreateVapid(admin);
    if (!vapid) return { sent: 0, failed: 0, skipped: "sem-vapid" };
    const { data: subs } = await admin.from("push_subscriptions")
      .select("id,endpoint,p256dh,auth").eq("workspace_id", workspaceId).limit(50);
    if (!subs?.length) return { sent: 0, failed: 0, skipped: "sem-aparelhos" };

    webpush.setVapidDetails(VAPID_SUBJECT, vapid.publicKey, vapid.privateKey);
    const message = JSON.stringify({ url: "/traqueamento", icon: "https://focoflownovo.vercel.app/api/push/icon?v=4&size=192", badge: "https://focoflownovo.vercel.app/api/push/badge?v=3", ...payload });
    let sent = 0; let failed = 0;
    await Promise.all(subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          message,
          { TTL: 3600, urgency: "high" },
        );
        sent += 1;
      } catch (e) {
        failed += 1;
        const status = (e as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    }));
    return { sent, failed };
  } catch {
    return { sent: 0, failed: 0, skipped: "erro" };
  }
}
