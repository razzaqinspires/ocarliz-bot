import chokidar from 'chokidar';

export class HotReloader {
  constructor({ directory, registry, logger }) { this.directory = directory; this.registry = registry; this.logger = logger; this.watcher = null; this.debounce = new Map(); }
  start() {
    this.watcher = chokidar.watch(this.directory, { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 250, pollInterval: 50 }, atomic: true });
    const queue = (file, action) => {
      clearTimeout(this.debounce.get(file));
      const timer = setTimeout(async () => {
        this.debounce.delete(file);
        try { if (action === 'unlink') await this.registry.removeFile(file); else await this.registry.loadFile(file); }
        catch (error) { this.logger.error({ file, action, err: error }, 'Hot reload rejected; last valid plugin stays active'); }
      }, 150);
      this.debounce.set(file, timer);
    };
    this.watcher.on('add', file => queue(file, 'add'));
    this.watcher.on('change', file => queue(file, 'change'));
    this.watcher.on('unlink', file => queue(file, 'unlink'));
    this.watcher.on('error', error => this.logger.error({ err: error }, 'Plugin watcher error'));
    this.logger.info('Plugin hot reloader active');
    return this;
  }
  async close() { await this.watcher?.close(); for (const timer of this.debounce.values()) clearTimeout(timer); }
}
