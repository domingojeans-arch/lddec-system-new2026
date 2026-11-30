/**
 * Caché en memoria del Dashboard (solo vive en la pestaña del navegador; no se persiste).
 * - Aislada por usuario y rol: si cambia uid o rol, se descarta por completo.
 * - Evita relecturas al volver al Dashboard y deduplica la lectura de dashboard_cache.
 */
export const DASHBOARD_STATS_TTL_MS = 5 * 60 * 1000;

interface DashboardMemoryCache {
  key: string;
  stats: any | null;
  statsAt: number;
  ingresos: number[] | null;
  typo: any | null;
}

let cache: DashboardMemoryCache | null = null;
let inflight: { key: string; promise: Promise<any> } | null = null;

const makeKey = (uid?: string | null, role?: string | null) => (uid ? `${uid}:${role || ""}` : "");

export function getDashboardCache(uid?: string | null, role?: string | null): DashboardMemoryCache | null {
  const key = makeKey(uid, role);
  if (!key) return null;
  if (cache && cache.key !== key) cache = null; // otro usuario/rol: nunca compartir
  return cache;
}

export function setDashboardCache(
  uid: string | undefined | null,
  role: string | undefined | null,
  patch: Partial<Omit<DashboardMemoryCache, "key">>
) {
  const key = makeKey(uid, role);
  if (!key) return;
  const base: DashboardMemoryCache =
    cache && cache.key === key ? cache : { key, stats: null, statsAt: 0, ingresos: null, typo: null };
  cache = { ...base, ...patch };
}

/** Ejecuta `fetcher` una sola vez por usuario mientras haya una lectura en curso (evita duplicados, p. ej. Strict Mode). */
export function fetchOnce<T>(uid: string, role: string, fetcher: () => Promise<T>): Promise<T> {
  const key = makeKey(uid, role);
  if (inflight && inflight.key === key) return inflight.promise as Promise<T>;
  const promise = fetcher().finally(() => {
    if (inflight && inflight.promise === promise) inflight = null;
  });
  inflight = { key, promise };
  return promise;
}

export function clearDashboardCache() {
  cache = null;
  inflight = null;
}
