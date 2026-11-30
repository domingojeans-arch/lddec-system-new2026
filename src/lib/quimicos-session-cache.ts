/**
 * Caché en memoria de la pestaña Bodega Químicos (solo vive en la pestaña actual).
 * - Aislada por usuario y rol (uid:role).
 * - Deduplica consultas concurrentes para evitar lecturas duplicadas.
 * - NO cachea quimicos_stock (se mantiene en tiempo real para existencias y cupos).
 */
export const QUIMICOS_ANNUAL_TTL_MS = 60 * 1000;       // 60 s para kardex anual
export const QUIMICOS_MAESTRO_TTL_MS = 10 * 60 * 1000; // 10 min para procesos maestro

interface YearCache {
  items: any[];
  fetchedAt: number;
}

interface QuimicosMemoryCache {
  key: string;
  annualByYear: Record<string, YearCache>;
  maestro: any[] | null;
  maestroAt: number;
}

let cache: QuimicosMemoryCache | null = null;
const inflight = new Map<string, Promise<any>>();

const makeUserKey = (uid?: string | null, role?: string | null) =>
  uid ? `${uid}:${role || ""}` : "";

function ensureCache(uid?: string | null, role?: string | null): QuimicosMemoryCache | null {
  const key = makeUserKey(uid, role);
  if (!key) return null;
  if (cache && cache.key !== key) {
    cache = null;
    inflight.clear();
  }
  if (!cache) {
    cache = { key, annualByYear: {}, maestro: null, maestroAt: 0 };
  }
  return cache;
}

export function getCachedAnnualKardex(uid: string | undefined | null, role: string | undefined | null, year: string) {
  const c = ensureCache(uid, role);
  return c?.annualByYear[year] ?? null;
}

export function setCachedAnnualKardex(uid: string | undefined | null, role: string | undefined | null, year: string, items: any[]) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.annualByYear[year] = { items, fetchedAt: Date.now() };
}

export function invalidateQuimicosAnnualCache(uid?: string | null, role?: string | null) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.annualByYear = {};
}

export function getCachedChemMaestro(uid?: string | null, role?: string | null) {
  const c = ensureCache(uid, role);
  if (!c || !c.maestro) return null;
  return { items: c.maestro, fetchedAt: c.maestroAt };
}

export function setCachedChemMaestro(uid: string | undefined | null, role: string | undefined | null, items: any[]) {
  const c = ensureCache(uid, role);
  if (!c) return;
  c.maestro = items;
  c.maestroAt = Date.now();
}

export function fetchQuimicosOnce<T>(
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
