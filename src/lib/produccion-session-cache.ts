/**
 * Caché en memoria de la pestaña Producción (solo vive en la pestaña actual).
 * - Aislada por usuario y rol (uid:role) para nunca compartir información entre sesiones.
 * - Deduplica consultas concurrentes para evitar lecturas duplicadas.
 */
export const MANUAL_WORKS_TTL_MS = 45 * 1000;       // 45 s para reflejar cambios de otros dispositivos
export const PROD_ENTRIES_TTL_MS = 5 * 60 * 1000;   // 5 min para ventana de entradas de cruce de lotes
export const MANUAL_CATALOG_TTL_MS = 10 * 60 * 1000; // 10 min para catálogo de manualidades

interface PeriodCache {
  items: any[];
  fetchedAt: number;
}

interface ProduccionMemoryCache {
  key: string;
  periods: Record<string, PeriodCache>;
  entriesByKey: Record<string, PeriodCache>;
  manualCatalog: string[] | null;
  manualCatalogAt: number;
}

let cache: ProduccionMemoryCache | null = null;
const inflight = new Map<string, Promise<any>>();

const makeUserKey = (uid?: string | null, role?: string | null) =>
  uid ? `${uid}:${role || ""}` : "";

function ensureCache(uid?: string | null, role?: string | null): ProduccionMemoryCache | null {
  const key = makeUserKey(uid, role);
  if (!key) return null;
  if (cache && cache.key !== key) {
    cache = null;
    inflight.clear();
  }
  if (!cache) {
    cache = {
      key,
      periods: {},
      entriesByKey: {},
      manualCatalog: null,
      manualCatalogAt: 0,
    };
  }
  return cache;
}

export function getCachedManualWorks(uid: string | undefined | null, role: string | undefined | null, periodKey: string) {
  const c = ensureCache(uid, role);
  return c?.periods[periodKey] ?? null;
}

export function setCachedManualWorks(uid: string | undefined | null, role: string | undefined | null, periodKey: string, items: any[]) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.periods[periodKey] = { items, fetchedAt: Date.now() };
}

export function invalidateManualWorksCache(uid?: string | null, role?: string | null) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.periods = {};
}

export function getCachedProdEntries(uid: string | undefined | null, role: string | undefined | null, rangeKey: string) {
  const c = ensureCache(uid, role);
  return c?.entriesByKey[rangeKey] ?? null;
}

export function setCachedProdEntries(uid: string | undefined | null, role: string | undefined | null, rangeKey: string, items: any[]) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.entriesByKey[rangeKey] = { items, fetchedAt: Date.now() };
}

export function getCachedManualCatalog(uid?: string | null, role?: string | null) {
  const c = ensureCache(uid, role);
  if (!c || !c.manualCatalog) return null;
  return { items: c.manualCatalog, fetchedAt: c.manualCatalogAt };
}

export function setCachedManualCatalog(uid: string | undefined | null, role: string | undefined | null, items: string[]) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.manualCatalog = items;
  c.manualCatalogAt = Date.now();
}

export function fetchProduccionOnce<T>(
  uid: string | undefined | null,
  role: string | undefined | null,
  reqKey: string,
  fetcher: () => Promise<T>
): Promise<T> {
  const fullKey = `${makeUserKey(uid, role)}|${reqKey}`;
  const existing = inflight.get(fullKey);
  if (existing) return existing as Promise<T>;
  const promise = fetcher().finally(() => {
    if (inflight.get(fullKey) === promise) inflight.delete(fullKey);
  });
  inflight.set(fullKey, promise);
  return promise;
}
