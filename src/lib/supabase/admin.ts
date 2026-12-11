import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Cliente com Service Role. SOMENTE no servidor e apenas para operações
 * administrativas pontuais (ex.: enviar e-mail de convite). Retorna null
 * quando a chave não está configurada.
 */
export function createAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey || !publicEnv.supabaseUrl) return null;
  return createClient(publicEnv.supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
