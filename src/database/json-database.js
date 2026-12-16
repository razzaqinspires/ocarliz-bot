import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { brotliCompress, brotliDecompress, constants as zc } from 'node:zlib';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { promisify as promisifyNode } from 'node:util';

const compress = promisify(brotliCompress);
const decompress = promisify(brotliDecompress);
const execFileAsync = promisifyNode(execFile);
const DELETED = '__OCARLIZ_DELETED__';

function digest(record) {
  return crypto.createHash('sha256').update(JSON.stringify(record)).digest('hex');
}

async function exists(file) {
  try { await fs.access(file); return true; } catch { return false; }
}

export class JsonDatabase {
  constructor({ name, directory, archiveThresholdBytes = 1024 ** 3, checkpointEvery = 100, logger }) {
    this.name = name;
    this.directory = directory;
    this.file = path.join(directory, `${name}.json`);
    this.walFile = path.join(directory, `${name}.jsonl`);
    this.archiveDir = path.join(directory, 'archives', name);
    this.archiveThresholdBytes = archiveThresholdBytes;
    this.checkpointEvery = checkpointEvery;
    this.logger = logger;
    this.data = new Map();
    this.dirty = new Map();
    this.active = new Map();
    this.sequence = 0;
    this.pending = Promise.resolve();
    this.operations = 0;
    this.opened = false;
    this.metrics = { reads: 0, writes: 0, walReplays: 0, corruptWalLines: 0, checkpoints: 0, archives: 0 };
  }

  async open() {
    if (this.opened) return this;
    await fs.mkdir(this.directory, { recursive: true });
    await fs.mkdir(this.archiveDir, { recursive: true });
    await this.#loadArchives();
    if (await exists(this.file)) {
      try {
        const parsed = JSON.parse(await fs.readFile(this.file, 'utf8'));
        if (!Number.isInteger(parsed.sequence) || !parsed.data || typeof parsed.data !== 'object') throw new Error('Invalid snapshot envelope');
        if (this.sequence === 0 || parsed.sequence > this.sequence) {
          this.data.clear(); this.active.clear();
          for (const [key, value] of Object.entries(parsed.data || {})) this.#applySnapshotEntry(key, value);
          this.sequence = parsed.sequence;
        }
      } catch (error) {
        const quarantine = `${this.file}.corrupt-${Date.now()}`;
        await fs.rename(this.file, quarantine).catch(() => {});
        this.logger?.error({ db: this.name, err: error, quarantine }, 'Snapshot damaged; recovered from archive/WAL where possible');
      }
    }
    await this.#replayWal();
    this.opened = true;
    return this;
  }

  #applySnapshotEntry(key, value) {
    if (value && value.__ocarlizDeleted === true) { this.data.delete(key); this.active.set(key, value); }
    else { this.data.set(key, value); this.active.set(key, value); }
  }

  async #loadArchives() {
    const files = (await fs.readdir(this.archiveDir))
      .filter(name => name.endsWith('.json.br') || name.endsWith('.rar'))
      .sort();
    let newest = null;
    for (const filename of files) {
      const full = path.join(this.archiveDir, filename);
      try {
        let bytes;
        if (filename.endsWith('.json.br')) {
          bytes = await decompress(await fs.readFile(full));
        } else {
          // RAR support requires a locally installed rar/unrar executable.
          const result = await execFileAsync('unrar', ['p', '-inul', full], { maxBuffer: 1024 * 1024 * 1024 })
            .catch(async () => execFileAsync('rar', ['p', '-inul', full], { maxBuffer: 1024 * 1024 * 1024 }));
          bytes = Buffer.from(result.stdout);
        }
        const payload = JSON.parse(bytes.toString('utf8'));
        if (!payload || !Number.isInteger(payload.sequence) || !payload.data || typeof payload.data !== 'object') {
          throw new Error('Invalid archive envelope');
        }
        if (!newest || payload.sequence > newest.sequence) newest = payload;
      } catch (error) {
        this.logger?.error({ db: this.name, archive: filename, err: error }, 'Archive could not be validated; retained for manual recovery');
      }
    }
    if (newest) {
      for (const [key, value] of Object.entries(newest.data)) {
        if (value && value.__ocarlizDeleted === true) { this.data.delete(key); this.active.set(key, value); }
        else { this.data.set(key, value); this.active.set(key, value); }
      }
      this.sequence = Math.max(this.sequence, newest.sequence);
      this.logger?.info({ db: this.name, sequence: newest.sequence }, 'Restored newest valid archive generation');
    }
  }

  async #replayWal() {
    if (!(await exists(this.walFile))) return;
    const raw = await fs.readFile(this.walFile, 'utf8');
    const lines = raw.split('\n');
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const envelope = JSON.parse(line);
        const { record, checksum } = envelope;
        if (!record || digest(record) !== checksum || !Number.isInteger(record.sequence)) throw new Error('checksum/sequence mismatch');
        if (record.sequence <= this.sequence) continue;
        this.sequence = record.sequence;
        this.#applyRecord(record);
        this.metrics.walReplays++;
      } catch (error) {
        this.metrics.corruptWalLines++;
        this.logger?.warn({ db: this.name, err: error }, 'Skipped invalid WAL record; later records will still be examined');
      }
    }
  }

  #applyRecord(record) {
    if (record.type === 'set') {
      this.data.set(record.key, record.value);
      this.dirty.set(record.key, record.value);
      this.active.set(record.key, record.value);
    } else if (record.type === 'delete') {
      this.data.delete(record.key);
      this.dirty.set(record.key, { __ocarlizDeleted: true });
      this.active.set(record.key, { __ocarlizDeleted: true });
    }
  }

  get(key, fallback = undefined) {
    this.metrics.reads++;
    return this.data.has(key) ? this.data.get(key) : fallback;
  }
  has(key) { return this.data.has(key); }
  values() { this.metrics.reads++; return [...this.data.values()]; }
  entries() { this.metrics.reads++; return [...this.data.entries()]; }
  keys() { return [...this.data.keys()]; }
  get size() { return this.data.size; }

  set(key, value) {
    if (typeof key !== 'string' || !key) throw new TypeError('Database key must be a non-empty string');
    return this.#serialize(async () => {
      const record = { sequence: ++this.sequence, type: 'set', key, value, timestamp: Date.now() };
      await this.#appendWal(record);
      this.#applyRecord(record);
      this.metrics.writes++;
      this.operations++;
      if (this.operations >= this.checkpointEvery) await this.#checkpointNow();
      return value;
    });
  }

  delete(key) {
    return this.#serialize(async () => {
      if (!this.data.has(key)) return false;
      const record = { sequence: ++this.sequence, type: 'delete', key, timestamp: Date.now() };
      await this.#appendWal(record);
      this.#applyRecord(record);
      this.metrics.writes++;
      this.operations++;
      if (this.operations >= this.checkpointEvery) await this.#checkpointNow();
      return true;
    });
  }

  update(key, updater, fallback = {}) {
    return this.#serialize(async () => {
      const current = this.get(key, fallback);
      const next = await updater(structuredClone(current));
      const record = { sequence: ++this.sequence, type: 'set', key, value: next, timestamp: Date.now() };
      await this.#appendWal(record);
      this.#applyRecord(record);
      this.metrics.writes++;
      this.operations++;
      if (this.operations >= this.checkpointEvery) await this.#checkpointNow();
      return next;
    });
  }

  #serialize(task) {
    const result = this.pending.then(task);
    this.pending = result.catch(error => this.logger?.error({ db: this.name, err: error }, 'Serialized DB operation failed'));
    return result;
  }

  async #appendWal(record) {
    const line = JSON.stringify({ record, checksum: digest(record) }) + '\n';
    const handle = await fs.open(this.walFile, 'a');
    try { await handle.writeFile(line); await handle.sync(); } finally { await handle.close(); }
  }

  async checkpoint() {
    return this.#serialize(async () => this.#checkpointNow());
  }

  async #checkpointNow() {
    const payload = { version: 1, database: this.name, sequence: this.sequence, data: Object.fromEntries(this.active) };
    const temp = `${this.file}.${process.pid}.tmp`;
    const handle = await fs.open(temp, 'w');
    try { await handle.writeFile(JSON.stringify(payload)); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(temp, this.file);
    await fs.writeFile(this.walFile, '');
    this.dirty.clear();
    this.operations = 0;
    this.metrics.checkpoints++;
    await this.#maybeArchive();
  }

  async #maybeArchive() {
    const [snapshot, wal] = await Promise.all([
      fs.stat(this.file).catch(() => ({ size: 0 })),
      fs.stat(this.walFile).catch(() => ({ size: 0 }))
    ]);
    if (snapshot.size + wal.size < this.archiveThresholdBytes) return;
    const payload = Buffer.from(JSON.stringify({ version: 1, database: this.name, sequence: this.sequence, archivedAt: new Date().toISOString(), data: Object.fromEntries(this.data) }));
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const plainFile = path.join(this.archiveDir, `${this.name}-${stamp}.json`);
    await fs.writeFile(plainFile, payload);
    let archived = false;
    try {
      await execFileAsync('rar', ['a', '-m5', '-ep1', `${plainFile}.rar`, plainFile], { timeout: 120000, maxBuffer: 10 * 1024 * 1024 });
      await fs.unlink(plainFile);
      archived = true;
      this.logger?.info({ db: this.name, archive: `${plainFile}.rar` }, 'Database archived using RAR compression');
    } catch {
      const compressed = await compress(payload, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } });
      await fs.writeFile(`${plainFile}.br`, compressed);
      await fs.unlink(plainFile);
      archived = true;
      this.logger?.warn({ db: this.name }, 'RAR binary unavailable; used Brotli-11 archive instead');
    }
    if (archived) {
      await fs.writeFile(this.file, JSON.stringify({ version: 1, database: this.name, sequence: this.sequence, data: {} }));
      await fs.writeFile(this.walFile, '');
      this.dirty.clear();
      this.active.clear();
      this.operations = 0;
      this.metrics.archives++;
    }
  }

  async close() {
    await this.pending;
    if (this.dirty.size || this.operations) await this.#checkpointNow();
  }

  stats() {
    return { name: this.name, records: this.data.size, sequence: this.sequence, ...this.metrics };
  }
}
