// Lightweight in-memory TTL cache to prevent redundant Firestore reads across tab/component switches
const memoryCache = new Map();

export function getCached(key) {
  const entry = memoryCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return undefined;
  }
  return entry.value;
}

export function setCached(key, value, ttlMs = 120000) {
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

export function invalidateCache(keyOrPrefix) {
  if (!keyOrPrefix) {
    memoryCache.clear();
    return;
  }
  for (const key of memoryCache.keys()) {
    if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
      memoryCache.delete(key);
    }
  }
}
