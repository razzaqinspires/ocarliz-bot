import { EventEmitter } from 'node:events';

export class ProtectedEventBus extends EventEmitter {
  constructor({ logger, maxListeners = 100 } = {}) {
    super({ captureRejections: true });
    this.logger = logger;
    this.setMaxListeners(maxListeners);
    this.on('error', error => this.logger?.error({ err: error }, 'Protected event bus error'));
  }

  bind(source, event, handler, label = event) {
    const wrapped = (...args) => {
      Promise.resolve().then(() => handler(...args)).catch(error => {
        this.logger?.error({ event, label, err: error }, 'Event handler isolated failure');
        this.emit('handler:error', { event, label, error });
      });
    };
    source.on(event, wrapped);
    return () => source.off(event, wrapped);
  }

  async emitSafe(event, payload) {
    const listeners = this.listeners(event);
    const results = await Promise.allSettled(listeners.map(listener => Promise.resolve().then(() => listener(payload))));
    for (const result of results) {
      if (result.status === 'rejected') this.logger?.error({ event, err: result.reason }, 'Async event listener failed');
    }
    return results;
  }
}
