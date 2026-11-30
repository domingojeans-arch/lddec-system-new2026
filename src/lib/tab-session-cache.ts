/**
 * Caché en memoria genérica por pestaña/namespace (solo vive en la pestaña del navegador).
 * - Aislada por usuario y rol (uid:role): si cambia usuario o rol, se limpia automáticamente.
 * - Deduplica consultas concurrentes (fetchTabOnce) para evitar lecturas duplicadas.
 */
interface Entry {
  data: any;
  fetchedAt: number;
}

let activeUserKey = "";
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<any>>();

function ensureUser(uid?: string | null, role?: string | null): string | null {
  if (!uid) return null;
  const userKey = `${uid}:${role || ""}`;
  if (activeUserKey && activeUserKey !== userKey) {
    store.clear();
    inflight.clear();
  }
  activeUserKey = userKey;
  return userKey;
}

export function getTabCache<T>(
  uid: string | undefined | null,
  role: string | undefined | null,
  cacheKey: string
): { data: T; fetchedAt: number } | null {
  const userKey = ensureUser(uid, role);
  if (!userKey) return null;
  const hit = store.get(`${userKey}|${cacheKey}`);
  return hit ? (hit as { data: T; fetchedAt: number }) : null;
}

export function setTabCache<T>(
  uid: string | undefined | null,
  role: string | undefined | null,
  cacheKey: string,
  data: T
) {
  const userKey = ensureUser(uid, role);
  if (!userKey) return;
  store.set(`${userKey}|${cacheKey}`, { data, fetchedAt: Date.now() });
}

export function invalidateTabCachePrefix(
  uid: string | undefined | null,
  role: string | undefined | null,
  prefix: string
) {
  const userKey = ensureUser(uid, role);
  if (!userKey) return;
  const fullPrefix = `${userKey}|${prefix}`;
  for (const k of Array.from(store.keys())) {
    if (k.startsWith(fullPrefix)) store.delete(k);
  }
}

export function fetchTabOnce<T>(
  uid: string | undefined | null,
  role: string | undefined | null,
  reqKey: string,
  fetcher: () => Promise<T>
): Promise<T> {
  const userKey = ensureUser(uid, role) || "anon";
  const fullKey = `${userKey}|${reqKey}`;
  const existing = inflight.get(fullKey);
  if (existing) return existing as Promise<T>;
  const promise = fetcher().finally(() => {
    if (inflight.get(fullKey) === promise) inflight.delete(fullKey);
  });
  inflight.set(fullKey, promise);
  return promise;
}
