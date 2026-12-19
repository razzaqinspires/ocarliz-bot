import chokidar from 'chokidar';

export class HotReloader {
  constructor({ directory, registry, logger, stabilityThreshold = 350, debounceMs = 200 }) {
    this.directory = directory;
    this.registry = registry;
    this.logger = logger;
    this.stabilityThreshold = stabilityThreshold;
    this.debounceMs = debounceMs;
    this.watcher = null;
    this.debounce = new Map();
    this.processing = new Map();
    this.closed = false;
  }

  start() {
    if (this.watcher) return this;
    this.closed = false;
    this.watcher = chokidar.watch(this.directory, {
      ignoreInitial: true,
      persistent: true,
      atomic: 500,
      awaitWriteFinish: {
        stabilityThreshold: this.stabilityThreshold,
        pollInterval: 60
      },
      ignored: file => file !== this.directory && !String(file).endsWith('.js')
    });

    const queue = (file, action) => {
      if (this.closed || !String(file).endsWith('.js')) return;
      clearTimeout(this.debounce.get(file));
      const timer = setTimeout(() => {
        this.debounce.delete(file);
        const previous = this.processing.get(file) || Promise.resolve();
        const task = previous.catch(() => {}).then(async () => {
          if (this.closed) return;
          try {
            if (action === 'unlink') {
              await this.registry.removeFile(file);
              this.logger.info({ file }, 'Plugin removed by hot reload');
            } else {
              const plugin = await this.registry.loadFile(file);
              this.logger.info({ file, command: plugin.name }, 'Plugin hot reload completed');
            }
          } catch (error) {
            this.logger.error({ file, action, err: error }, 'Hot reload rejected; last valid plugin stays active');
          }
        });
        this.processing.set(file, task);
        void task.finally(() => {
          if (this.processing.get(file) === task) this.processing.delete(file);
        });
      }, this.debounceMs);
      this.debounce.set(file, timer);
    };

    this.watcher.on('add', file => queue(file, 'add'));
    this.watcher.on('change', file => queue(file, 'change'));
    this.watcher.on('unlink', file => queue(file, 'unlink'));
    this.watcher.on('error', error => this.logger.error({ err: error }, 'Plugin watcher error'));
    this.watcher.on('ready', () => this.logger.info({ directory: this.directory }, 'Plugin watcher ready'));
    this.logger.info({ directory: this.directory }, 'Plugin hot reloader started');
    return this;
  }

  async reloadAll() {
    if (this.closed) throw new Error('Hot reloader is closed.');
    await Promise.all([...this.debounce.values()].map(timer => new Promise(resolve => {
      const poll = () => {
        if (![...this.debounce.values()].includes(timer)) return resolve();
        setTimeout(poll, 25).unref?.();
      };
      poll();
    })));
    await Promise.all([...this.processing.values()]);
    const result = await this.registry.reloadAll();
    const loaded = Number(result?.loaded ?? this.registry.list({ includeHidden: true, includeOwner: true }).length);
    const removed = Number(result?.removed ?? 0);
    this.logger.info({ loaded, removed }, 'Plugin registry synchronized');
    return { loaded, removed };
  }

  async close() {
    this.closed = true;
    const watcher = this.watcher;
    this.watcher = null;
    await watcher?.close();
    for (const timer of this.debounce.values()) clearTimeout(timer);
    this.debounce.clear();
    await Promise.allSettled([...this.processing.values()]);
  }
}
