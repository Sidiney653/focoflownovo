// Cache de servidor p/ não esgotar o pool do Supabase (plano NANO):
// payload por workspace+dashboard+período, dedupe de requisições
// simultâneas (in-flight) e fallback p/ o último payload bom quando
// a recarga demora (>8s) ou falha. Sem retry agressivo: quem chama
// de novo dentro do TTL recebe o cache, não uma nova fan-out.

type Entry = { value: unknown; at: number };

const g = globalThis as unknown as {
  __traqCache?: Map<string, Entry>;
  __traqInFlight?: Map<string, Promise<unknown>>;
  __wsCache?: Map<string, { workspaceId: string; at: number }>;
  __wsInFlight?: Map<string, Promise<string | null>>;
};
const cache = (g.__traqCache ??= new Map());
const inFlight = (g.__traqInFlight ??= new Map());
const wsCache = (g.__wsCache ??= new Map());
const wsInFlight = (g.__wsInFlight ??= new Map());

const MAX_ENTRIES = 200;

export async function cachedPayload<T extends Record<string, unknown>>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<T> {
  const hit = cache.get(key) as { value: T; at: number } | undefined;
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;

  let pending = inFlight.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = (async () => {
      const value = await loader();
      if (cache.size >= MAX_ENTRIES) {
        // Descarta os mais antigos p/ não crescer sem limite.
        for (const k of [...cache.keys()].slice(0, 50)) cache.delete(k);
      }
      cache.set(key, { value, at: Date.now() });
      return value;
    })();
    inFlight.set(key, pending);
    pending.catch(() => {}).finally(() => {
      if (inFlight.get(key) === pending) inFlight.delete(key);
    });
  }

  // Com payload anterior: se a recarga passar de 8s (pool lento),
  // entrega o último bom em vez de segurar a tela até o 504.
  if (hit) {
    const timeout = new Promise<"timeout">((resolve) =>
      setTimeout(() => resolve("timeout"), 8_000));
    const raced = await Promise.race([
      pending.then((v) => ({ v })).catch(() => "erro" as const),
      timeout,
    ]);
    if (raced === "timeout" || raced === "erro") {
      return { ...hit.value, cacheStale: true };
    }
    return raced.v;
  }
  return pending;
}

/** workspace_members repetido em toda rota: cache 10 min por usuário. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function workspaceForUser(supabase: any, userId: string): Promise<string | null> {
  const hit = wsCache.get(userId);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.workspaceId;
  let pending = wsInFlight.get(userId);
  if (!pending) {
    pending = (async () => {
      const { data } = await supabase.from("workspace_members")
        .select("workspace_id").eq("user_id", userId).eq("status", "active")
        .order("created_at").limit(1).maybeSingle();
      const workspaceId = (data?.workspace_id as string | undefined) ?? null;
      if (workspaceId) wsCache.set(userId, { workspaceId, at: Date.now() });
      return workspaceId;
    })();
    wsInFlight.set(userId, pending);
    pending.catch(() => {}).finally(() => {
      if (wsInFlight.get(userId) === pending) wsInFlight.delete(userId);
    });
  }
  return pending;
}
