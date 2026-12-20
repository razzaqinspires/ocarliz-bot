export class TtlCache {
  constructor({ ttlMs = 10 * 60_000, maxItems = 200 } = {}) {
    this.ttlMs = ttlMs;
    this.maxItems = maxItems;
    this.store = new Map();
  }
  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }
  set(key, value, customTtlMs = this.ttlMs) {
    if (this.store.has(key)) this.store.delete(key);
    while (this.store.size >= this.maxItems) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: Date.now() + customTtlMs });
  }
  clear() { this.store.clear(); }
}
