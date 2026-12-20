import { EventEmitter } from 'node:events';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export class DownloadQueue extends EventEmitter {
  constructor({ concurrency = 2, maxRetries = 1, retryDelayMs = 1200 } = {}) {
    super();
    this.concurrency = Math.max(1, Math.trunc(concurrency));
    this.maxRetries = Math.max(0, Math.trunc(maxRetries));
    this.retryDelayMs = Math.max(0, retryDelayMs);
    this.active = 0;
    this.pending = [];
  }

  enqueue(task, meta = {}) {
    if (typeof task !== 'function') return Promise.reject(new TypeError('Queue task must be a function.'));
    return new Promise((resolve, reject) => {
      const job = {
        id: meta.id || 'job_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        meta, task, resolve, reject
      };
      this.pending.push(job);
      this.emit('queued', { id: job.id, meta, queueSize: this.pending.length });
      this.drain();
    });
  }

  drain() {
    while (this.active < this.concurrency && this.pending.length) {
      const job = this.pending.shift();
      this.active += 1;
      this.runJob(job).finally(() => {
        this.active -= 1;
        this.drain();
      });
    }
  }

  async runJob(job) {
    this.emit('start', { id: job.id, meta: job.meta });
    let lastError;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        const result = await job.task(attempt);
        this.emit('complete', { id: job.id, meta: job.meta, result });
        job.resolve(result);
        return;
      } catch (error) {
        lastError = error;
        if (attempt >= this.maxRetries || error?.noRetry) break;
        this.emit('retry', { id: job.id, meta: job.meta, attempt: attempt + 1, error: error.message });
        await sleep(this.retryDelayMs * (attempt + 1));
      }
    }
    this.emit('jobError', { id: job.id, meta: job.meta, error: lastError });
    job.reject(lastError);
  }

  get stats() {
    return { active: this.active, pending: this.pending.length, concurrency: this.concurrency };
  }
}
