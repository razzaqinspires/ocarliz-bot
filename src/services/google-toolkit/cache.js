import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export class TtlCache {
  constructor({ ttlMs = 15 * 60_000, diskDir = null, maxMemoryItems = 200 } = {}) {
    this.ttlMs = ttlMs;
    this.diskDir = diskDir;
    this.maxMemoryItems = maxMemoryItems;
    this.memory = new Map();
    if (diskDir) { try { fs.mkdirSync(diskDir, { recursive: true }); } catch { this.diskDir = null; } }
  }

  key(rawKey) {
    return crypto.createHash('sha256').update(String(rawKey)).digest('hex');
  }

  diskPath(key) { return path.join(this.diskDir, key + '.json'); }

  get(rawKey) {
    const key = this.key(rawKey);
    const now = Date.now();
    const memoryEntry = this.memory.get(key);
    if (memoryEntry) {
      if (memoryEntry.expiresAt > now) return memoryEntry.value;
      this.memory.delete(key);
    }
    if (!this.diskDir) return null;
    const file = this.diskPath(key);
    try {
      const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (entry.expiresAt > now) {
        this.setMemory(key, entry);
        return entry.value;
      }
      fs.unlinkSync(file);
    } catch {}
    return null;
  }

  set(rawKey, value, customTtlMs = this.ttlMs) {
    const key = this.key(rawKey);
    const entry = { expiresAt: Date.now() + customTtlMs, value };
    this.setMemory(key, entry);
    if (this.diskDir) {
      try {
        fs.mkdirSync(this.diskDir, { recursive: true });
        const temp = this.diskPath(key) + '.' + process.pid + '.tmp';
        fs.writeFileSync(temp, JSON.stringify(entry), 'utf8');
        fs.renameSync(temp, this.diskPath(key));
      } catch {}
    }
  }

  setMemory(key, entry) {
    if (this.memory.has(key)) this.memory.delete(key);
    while (this.memory.size >= this.maxMemoryItems) {
      const oldest = this.memory.keys().next().value;
      if (oldest === undefined) break;
      this.memory.delete(oldest);
    }
    this.memory.set(key, entry);
  }

  clear() {
    this.memory.clear();
  }
}
