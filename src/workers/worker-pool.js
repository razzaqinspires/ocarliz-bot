import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';

export class WorkerPool extends EventEmitter {
  constructor({ size = 2, logger }) {
    super();
    this.size = size;
    this.logger = logger;
    this.workers = [];
    this.queue = [];
    this.pending = new Map();
    this.closed = false;
  }
  async start() {
    for (let i = 0; i < this.size; i++) this.#spawn(i);
    return this;
  }
  #spawn(index) {
    const worker = new Worker(new URL('./policy.worker.js', import.meta.url));
    const slot = { worker, index, busy: false, currentId: null };
    this.workers[index] = slot;
    worker.on('message', message => {
      const task = this.pending.get(message.id);
      if (!task) return;
      this.pending.delete(message.id);
      slot.busy = false;
      slot.currentId = null;
      if (message.error) task.reject(Object.assign(new Error(message.error.message), { stack: message.error.stack }));
      else task.resolve(message.result);
      this.#drain();
    });
    worker.on('error', error => {
      this.logger?.error({ component: 'workers', index, err: error }, 'Worker thread crashed');
      if (slot.currentId) {
        const task = this.pending.get(slot.currentId);
        task?.reject(error);
        this.pending.delete(slot.currentId);
      }
      slot.busy = false;
      slot.currentId = null;
      if (!this.closed) this.#replace(index);
    });
    worker.on('exit', code => {
      if (code && !this.closed) this.logger?.warn({ component: 'workers', index, code }, 'Worker exited unexpectedly');
      if (!this.closed && this.workers[index] === slot) this.#replace(index);
    });
    this.emit('worker:online', { index });
    this.#drain();
  }
  #replace(index) {
    const existing = this.workers[index];
    if (existing?.restarting) return;
    if (existing) existing.restarting = true;
    setTimeout(() => { if (!this.closed) this.#spawn(index); }, 250).unref?.();
  }
  run(type, payload, { timeoutMs = 30000 } = {}) {
    if (this.closed) return Promise.reject(new Error('Worker pool is closed'));
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      const timer = setTimeout(() => {
        this.pending.delete(id);
        const queuedIndex = this.queue.findIndex(item => item.id === id);
        if (queuedIndex !== -1) this.queue.splice(queuedIndex, 1);
        const slot = this.workers.find(item => item?.currentId === id);
        if (slot) { slot.busy = false; slot.currentId = null; slot.worker.terminate().catch(() => {}); this.#replace(slot.index); }
        reject(new Error(`Worker task timed out: ${type}`));
      }, timeoutMs);
      timer.unref?.();
      this.pending.set(id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); }
      });
      this.queue.push({ id, type, payload });
      this.#drain();
    });
  }
  #drain() {
    for (const slot of this.workers) {
      if (!slot || slot.busy || !this.queue.length) continue;
      const task = this.queue.shift();
      slot.busy = true;
      slot.currentId = task.id;
      try {
        slot.worker.postMessage(task);
      } catch (error) {
        slot.busy = false;
        slot.currentId = null;
        const pending = this.pending.get(task.id);
        this.pending.delete(task.id);
        pending?.reject(error);
      }
    }
  }
  async close() {
    this.closed = true;
    for (const task of this.pending.values()) task.reject(new Error('Worker pool closing'));
    this.pending.clear();
    await Promise.all(this.workers.filter(Boolean).map(slot => slot.worker.terminate().catch(() => {})));
  }
  stats() {
    return { threads: this.workers.length, busy: this.workers.filter(x => x?.busy).length, queued: this.queue.length, pending: this.pending.size };
  }
}
