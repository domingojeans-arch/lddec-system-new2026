/**
 * Caché en memoria de catálogos para la pestaña Manualidades (solo vive en la pestaña actual).
 * - Aislada por usuario y rol (uid:role).
 * - Deduplica consultas concurrentes para evitar lecturas duplicadas.
 * - NO cachea validaciones de duplicados ni registros de trabajos.
 */
export const MANUALIDADES_CATALOGS_TTL_MS = 10 * 60 * 1000; // 10 min para catálogos maestros

interface ManualidadesCatalogsCache {
  key: string;
  manualidadesCatalog: string[];
  manualWorkers: string[];
  especificaciones: string[];
  fetchedAt: number;
}

let catalogsCache: ManualidadesCatalogsCache | null = null;
const inflight = new Map<string, Promise<any>>();

const makeKey = (uid?: string | null, role?: string | null) =>
  uid ? `${uid}:${role || ""}` : "";

export function getManualidadesCatalogsCache(
  uid?: string | null,
  role?: string | null
): ManualidadesCatalogsCache | null {
  const key = makeKey(uid, role);
  if (!key) return null;
  if (catalogsCache && catalogsCache.key !== key) {
    catalogsCache = null;
    inflight.clear();
  }
  return catalogsCache;
}

export function setManualidadesCatalogsCache(
  uid: string | undefined | null,
  role: string | undefined | null,
  data: Omit<ManualidadesCatalogsCache, "key" | "fetchedAt">
) {
  const key = makeKey(uid, role);
  if (!key) return;
  catalogsCache = { key, ...data, fetchedAt: Date.now() };
}

export function fetchManualidadesOnce<T>(
  uid: string | undefined | null,
  role: string | undefined | null,
  reqKey: string,
  fetcher: () => Promise<T>
): Promise<T> {
  const fullKey = `${makeKey(uid, role)}|${reqKey}`;
  const existing = inflight.get(fullKey);
  if (existing) return existing as Promise<T>;
  const promise = fetcher().finally(() => {
    if (inflight.get(fullKey) === promise) inflight.delete(fullKey);
  });
  inflight.set(fullKey, promise);
  return promise;
}
