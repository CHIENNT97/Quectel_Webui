// ============================================================================
// Lightweight In-Memory SWR Cache + In-Flight Request Deduplication
// Prevents redundant CGI forks & AT-mutex contention on single-core modems.
// ============================================================================

interface CacheEntry<T = unknown> {
  data: T;
  updatedAt: number;
}

const store = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

export function readCache<T>(key: string): T | null {
  const entry = store.get(key);
  return entry ? (entry.data as T) : null;
}

export function writeCache<T>(key: string, data: T): void {
  store.set(key, { data, updatedAt: Date.now() });
}

export function clearCache(prefix?: string): void {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const k of store.keys()) {
    if (k.startsWith(prefix)) store.delete(k);
  }
}

export async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { maxAgeMs?: number; force?: boolean } = {},
): Promise<T> {
  const { maxAgeMs = 30_000, force = false } = options;

  if (!force) {
    const hit = store.get(key);
    if (hit && Date.now() - hit.updatedAt < maxAgeMs) {
      return hit.data as T;
    }
  }

  const running = inflight.get(key);
  if (running) {
    return running as Promise<T>;
  }

  const promise = fetcher()
    .then((data) => {
      store.set(key, { data, updatedAt: Date.now() });
      return data;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}
