function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class RateLimiter {
  constructor({ minDelayMs = 1200, jitterMs = 300 } = {}) {
    this.minDelayMs = Math.max(0, minDelayMs);
    this.jitterMs = Math.max(0, jitterMs);
    this.lastRun = 0;
    this.pending = Promise.resolve();
  }

  wait() {
    const current = this.pending.then(async () => {
      const elapsed = Date.now() - this.lastRun;
      const jitter = this.jitterMs ? Math.floor(Math.random() * this.jitterMs) : 0;
      const delay = Math.max(0, this.minDelayMs + jitter - elapsed);
      if (delay) await sleep(delay);
      this.lastRun = Date.now();
    });
    this.pending = current.catch(() => {});
    return current;
  }
}

export async function retryWithBackoff(fn, {
  retries = 1, baseDelayMs = 500, maxDelayMs = 3000, jitterMs = 250
} = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (attempt >= retries || error?.noRetry || error?.name === 'AbortError') break;
      const delay = Math.min(maxDelayMs, baseDelayMs * (2 ** attempt));
      await sleep(delay + (jitterMs ? Math.floor(Math.random() * jitterMs) : 0));
    }
  }
  throw lastError;
}
