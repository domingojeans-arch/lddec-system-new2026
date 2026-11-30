import type { Entry } from "@/types/entry";

/**
 * Caché en memoria de la pestaña Ingresos (solo vive en la pestaña actual).
 * - Aislada por usuario y rol (uid:role) para nunca compartir datos entre sesiones.
 * - Deduplica consultas concurrentes para evitar lecturas duplicadas.
 */
export const ENTRIES_TTL_MS = 2 * 60 * 1000;   // 2 minutos para el rango de ingresos
export const CATALOGS_TTL_MS = 10 * 60 * 1000; // 10 minutos para clientes y catálogos del formulario

interface EntriesRangeCache {
  entries: Entry[];
  fetchedAt: number;
}

interface IngresosMemoryCache {
  key: string;
  ranges: Record<string, EntriesRangeCache>;
  clients: any[] | null;
  clientsAt: number;
  garmentCatalog: string[] | null;
  processCatalog: string[] | null;
  catalogsAt: number;
}

let cache: IngresosMemoryCache | null = null;
const inflight = new Map<string, Promise<any>>();

const makeUserKey = (uid?: string | null, role?: string | null) =>
  uid ? `${uid}:${role || ""}` : "";

function ensureCache(uid?: string | null, role?: string | null): IngresosMemoryCache | null {
  const key = makeUserKey(uid, role);
  if (!key) return null;
  if (cache && cache.key !== key) {
    cache = null;
    inflight.clear();
  }
  if (!cache) {
    cache = {
      key,
      ranges: {},
      clients: null,
      clientsAt: 0,
      garmentCatalog: null,
      processCatalog: null,
      catalogsAt: 0,
    };
  }
  return cache;
}

export function getCachedEntriesRange(
  uid: string | undefined | null,
  role: string | undefined | null,
  rangeKey: string
): EntriesRangeCache | null {
  const c = ensureCache(uid, role);
  if (!c) return null;
  return c.ranges[rangeKey] ?? null;
}

export function setCachedEntriesRange(
  uid: string | undefined | null,
  role: string | undefined | null,
  rangeKey: string,
  entries: Entry[]
) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.ranges[rangeKey] = { entries, fetchedAt: Date.now() };
}

export function invalidateEntriesCache(uid?: string | null, role?: string | null) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.ranges = {};
}

export function getCachedFormData(uid?: string | null, role?: string | null) {
  const c = ensureCache(uid, role);
  if (!c) return null;
  return {
    clients: c.clients,
    clientsAt: c.clientsAt,
    garmentCatalog: c.garmentCatalog,
    processCatalog: c.processCatalog,
    catalogsAt: c.catalogsAt,
  };
}

export function setCachedFormData(
  uid: string | undefined | null,
  role: string | undefined | null,
  patch: Partial<Pick<IngresosMemoryCache, "clients" | "clientsAt" | "garmentCatalog" | "processCatalog" | "catalogsAt">>
) {
  const c = ensureCache(uid, role);
  if (!c) return;
  Object.assign(c, patch);
}

export function invalidateClientsCache(uid?: string | null, role?: string | null) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.clients = null;
  c.clientsAt = 0;
}

export function fetchOnce<T>(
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
