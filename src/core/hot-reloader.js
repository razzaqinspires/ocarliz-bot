import chokidar from 'chokidar';

export class HotReloader {
  constructor({ directory, registry, bloodLoader = null, logger, stabilityThreshold = 350, debounceMs = 200 }) {
    this.directory = directory;
    this.registry = registry;
    this.bloodLoader = bloodLoader;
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
    });

    const queue = (file, action) => {
      if (this.closed || !(/\.js$|\.blood$/i.test(String(file)))) return;
      clearTimeout(this.debounce.get(file));
      const timer = setTimeout(() => {
        this.debounce.delete(file);
        const previous = this.processing.get(file) || Promise.resolve();
        const task = previous.catch(() => {}).then(async () => {
          if (this.closed) return;
          try {
            if (String(file).endsWith('.blood')) {
              await this.bloodLoader?.syncFile(file, action, this.registry);
              this.logger.info({ file, action }, 'Blood plugin hot reload synchronized');
            } else if (action === 'unlink') {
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
    // A full registry scan is authoritative after git pull. Drop queued file
    // events because the scan reconciles additions, changes, and deletions.
    for (const timer of this.debounce.values()) clearTimeout(timer);
    this.debounce.clear();
    await Promise.all([...this.processing.values()]);
    const result = await this.registry.reloadAll();
    await this.bloodLoader?.loadAll(this.registry);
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
