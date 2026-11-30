import type { LaundryProcess } from "@/types/process";

/**
 * Caché en memoria del catálogo de procesos técnicos para Revisión Lote.
 * - Aislada por usuario y rol (uid:role).
 * - Deduplica la carga inicial para evitar lecturas duplicadas.
 */
export const PROCESSES_TTL_MS = 10 * 60 * 1000; // 10 minutos

interface ProcessesCache {
  key: string;
  items: LaundryProcess[];
  fetchedAt: number;
}

let cache: ProcessesCache | null = null;
let inflight: { key: string; promise: Promise<LaundryProcess[]> } | null = null;

const makeKey = (uid?: string | null, role?: string | null) =>
  uid ? `${uid}:${role || ""}` : "";

export function getProcessesCache(uid?: string | null, role?: string | null): ProcessesCache | null {
  const key = makeKey(uid, role);
  if (!key) return null;
  if (cache && cache.key !== key) {
    cache = null;
    inflight = null;
  }
  return cache;
}

export function setProcessesCache(
  uid: string | undefined | null,
  role: string | undefined | null,
  items: LaundryProcess[]
) {
  const key = makeKey(uid, role);
  if (!key) return;
  cache = { key, items, fetchedAt: Date.now() };
}

export function fetchProcessesOnce(
  uid: string | undefined | null,
  role: string | undefined | null,
  fetcher: () => Promise<LaundryProcess[]>
): Promise<LaundryProcess[]> {
  const key = makeKey(uid, role);
  if (inflight && inflight.key === key) return inflight.promise;
  const promise = fetcher().finally(() => {
    if (inflight && inflight.promise === promise) inflight = null;
  });
  inflight = { key, promise };
  return promise;
}
