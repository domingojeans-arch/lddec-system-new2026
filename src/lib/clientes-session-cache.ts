import type { Client } from "@/types/client";

/**
 * Caché en memoria de la pestaña Clientes (solo vive en la pestaña actual).
 * - Aislada por usuario y rol (uid:role) para no compartir información entre sesiones.
 * - Deduplica consultas concurrentes para evitar lecturas duplicadas.
 */
export const CLIENTES_TTL_MS = 60 * 1000; // 60 segundos para revalidación en segundo plano

interface ClientesMemoryCache {
  key: string;
  clients: Client[];
  fetchedAt: number;
}

let cache: ClientesMemoryCache | null = null;
let inflight: { key: string; promise: Promise<Client[]> } | null = null;

const makeKey = (uid?: string | null, role?: string | null) =>
  uid ? `${uid}:${role || ""}` : "";

export function getClientesCache(uid?: string | null, role?: string | null): ClientesMemoryCache | null {
  const key = makeKey(uid, role);
  if (!key) return null;
  if (cache && cache.key !== key) {
    cache = null;
    inflight = null;
  }
  return cache;
}

export function setClientesCache(
  uid: string | undefined | null,
  role: string | undefined | null,
  clients: Client[]
) {
  const key = makeKey(uid, role);
  if (!key) return;
  cache = { key, clients, fetchedAt: Date.now() };
}

export function invalidateClientesCache() {
  cache = null;
  inflight = null;
}

export function fetchClientesOnce(
  uid: string | undefined | null,
  role: string | undefined | null,
  fetcher: () => Promise<Client[]>
): Promise<Client[]> {
  const key = makeKey(uid, role);
  if (inflight && inflight.key === key) return inflight.promise;
  const promise = fetcher().finally(() => {
    if (inflight && inflight.promise === promise) inflight = null;
  });
  inflight = { key, promise };
  return promise;
}
