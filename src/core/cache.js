export class MetricsCache {
  constructor() { this.map = new Map(); this.hits = 0; this.misses = 0; this.writes = 0; }
  get(key) { if (this.map.has(key)) { this.hits++; return this.map.get(key); } this.misses++; return undefined; }
  set(key, value) { this.writes++; this.map.set(key, value); return value; }
  delete(key) { return this.map.delete(key); }
  get size() { return this.map.size; }
  stats() { return { entries: this.map.size, hits: this.hits, misses: this.misses, writes: this.writes, hitRate: this.hits + this.misses ? Number((this.hits / (this.hits + this.misses) * 100).toFixed(1)) : 0 }; }
}
