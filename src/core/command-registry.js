import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export class CommandRegistry {
  constructor({ directory, policyManager, logger }) {
    this.directory = directory; this.policyManager = policyManager; this.logger = logger;
    this.commands = new Map(); this.aliases = new Map(); this.files = new Map();
  }
  async loadAll() {
    const files = await this.#scan(this.directory);
    for (const file of files) await this.loadFile(file);
    this.logger.info({ commands: this.commands.size }, 'Plugin registry loaded');
    return this;
  }
  async #scan(directory) {
    const output = [];
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) output.push(...await this.#scan(full));
      else if (entry.isFile() && entry.name.endsWith('.js')) output.push(full);
    }
    return output.sort();
  }
  #validate(plugin) {
    if (!plugin || typeof plugin.name !== 'string' || !/^[a-z0-9_-]{1,32}$/i.test(plugin.name)) throw new Error('Plugin must export a valid name');
    if (typeof plugin.execute !== 'function') throw new Error(`Plugin ${plugin.name} must export execute(ctx)`);
    if (!plugin.category) throw new Error(`Plugin ${plugin.name} is missing category`);
    plugin.aliases ||= [];
    plugin.capabilities ||= [];
    plugin.usage ||= '';
    plugin.description ||= 'Tidak ada deskripsi.';
    plugin.ownerOnly = Boolean(plugin.ownerOnly);
    plugin.adminOnly = Boolean(plugin.adminOnly);
    plugin.groupOnly = Boolean(plugin.groupOnly);
    plugin.hidden = Boolean(plugin.hidden);
    return plugin;
  }
  async loadFile(file) {
    const url = `${pathToFileURL(file).href}?v=${Date.now()}`;
    const module = await import(url);
    const plugin = this.#validate(module.default);
    const old = this.commands.get(plugin.name);
    const nextAliases = [plugin.name, ...plugin.aliases.map(alias => alias.toLowerCase())];
    for (const alias of nextAliases) {
      const owner = this.aliases.get(alias);
      if (owner && owner !== plugin.name) throw new Error(`Duplicate command alias: ${alias}`);
    }
    if (old) for (const alias of [old.name, ...old.aliases.map(value => value.toLowerCase())]) this.aliases.delete(alias);
    this.commands.set(plugin.name, plugin);
    this.files.set(file, plugin.name);
    for (const alias of nextAliases) this.aliases.set(alias, plugin.name);
    if (!old) await this.policyManager.ensureCommandPolicy(plugin);
    this.logger.info({ command: plugin.name, changed: Boolean(old), file }, old ? 'Plugin hot-reloaded' : 'Plugin registered');
    return plugin;
  }
  async removeFile(file) {
    const name = this.files.get(file);
    if (!name) return;
    const plugin = this.commands.get(name);
    this.commands.delete(name); this.files.delete(file);
    for (const alias of [name, ...(plugin?.aliases || [])]) this.aliases.delete(alias);
    this.logger.warn({ command: name }, 'Plugin removed from registry');
  }
  get(name) { const canonical = this.aliases.get(String(name).toLowerCase()); return canonical ? this.commands.get(canonical) : undefined; }
  list({ includeHidden = false, includeOwner = true } = {}) {
    return [...this.commands.values()].filter(plugin => (includeHidden || !plugin.hidden) && (includeOwner || !plugin.ownerOnly)).sort((a,b) => a.name.localeCompare(b.name));
  }
  async reloadAll() { await this.loadAll(); }
}
