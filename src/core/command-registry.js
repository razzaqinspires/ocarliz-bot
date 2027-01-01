import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export class CommandRegistry {
  constructor({ directory, policyManager, logger }) {
    this.directory = directory;
    this.policyManager = policyManager;
    this.logger = logger;
    this.commands = new Map();
    this.aliases = new Map();
    this.files = new Map();
    this.importVersion = 0;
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
    if (!plugin || typeof plugin.name !== 'string' || !/^[a-z0-9_-]{1,32}$/i.test(plugin.name)) {
      throw new Error('Plugin must export a valid name');
    }
    if (typeof plugin.execute !== 'function') throw new Error(`Plugin ${plugin.name} must export execute(ctx)`);
    if (!plugin.category) throw new Error(`Plugin ${plugin.name} is missing category`);
    plugin.aliases = Array.isArray(plugin.aliases) ? plugin.aliases : [];
    plugin.capabilities = Array.isArray(plugin.capabilities) ? plugin.capabilities : [];
    plugin.usage ||= '';
    plugin.description ||= 'Tidak ada deskripsi.';
    plugin.ownerOnly = Boolean(plugin.ownerOnly);
    plugin.adminOnly = Boolean(plugin.adminOnly);
    plugin.groupOnly = Boolean(plugin.groupOnly);
    plugin.hidden = Boolean(plugin.hidden);
    return plugin;
  }

  async loadAll() {
    const files = await this.#scan(this.directory);
    const active = new Set(files);
    let removed = 0;
    for (const file of [...this.files.keys()]) {
      if (!active.has(file)) {
        await this.removeFile(file);
        removed++;
      }
    }
    for (const file of files) await this.loadFile(file);
    this.logger.info({ commands: this.commands.size, removed }, 'Plugin registry synchronized');
    return { loaded: files.length, removed };
  }

  async loadFile(file) {
    const url = `${pathToFileURL(file).href}?v=${++this.importVersion}`;
    const module = await import(url);
    const plugin = this.#validate(module.default);
    const previousName = this.files.get(file);
    const previousPlugin = previousName ? this.commands.get(previousName) : null;
    const existingByName = this.commands.get(plugin.name);

    if (existingByName && existingByName !== previousPlugin) {
      throw new Error(`Duplicate command name: ${plugin.name}`);
    }

    const nextAliases = [...new Set([
      plugin.name,
      ...plugin.aliases.map(alias => String(alias).toLowerCase())
    ])];
    for (const alias of nextAliases) {
      const owner = this.aliases.get(alias);
      if (owner && owner !== plugin.name && owner !== previousName) {
        throw new Error(`Duplicate command alias: ${alias}`);
      }
    }

    const needsPolicy = !existingByName;
    if (needsPolicy) await this.policyManager.ensureCommandPolicy(plugin);

    if (previousPlugin && previousName !== plugin.name) {
      this.commands.delete(previousName);
      for (const alias of [previousName, ...previousPlugin.aliases.map(value => String(value).toLowerCase())]) {
        if (this.aliases.get(alias) === previousName) this.aliases.delete(alias);
      }
    } else if (existingByName) {
      for (const alias of [existingByName.name, ...existingByName.aliases.map(value => String(value).toLowerCase())]) {
        if (this.aliases.get(alias) === existingByName.name) this.aliases.delete(alias);
      }
    }

    this.commands.set(plugin.name, plugin);
    this.files.set(file, plugin.name);
    for (const alias of nextAliases) this.aliases.set(alias, plugin.name);

    this.logger.info({
      command: plugin.name,
      previousCommand: previousName || null,
      changed: Boolean(previousPlugin || existingByName),
      file
    }, previousPlugin || existingByName ? 'Plugin hot-reloaded' : 'Plugin registered');
    return plugin;
  }

  async removeFile(file) {
    const name = this.files.get(file);
    if (!name) return false;
    const plugin = this.commands.get(name);
    this.commands.delete(name);
    this.files.delete(file);
    for (const alias of [name, ...(plugin?.aliases || []).map(value => String(value).toLowerCase())]) {
      if (this.aliases.get(alias) === name) this.aliases.delete(alias);
    }
    this.logger.warn({ command: name, file }, 'Plugin removed from registry');
    return true;
  }

  registerExternal(plugin, file) {
    if (!plugin || typeof plugin.name !== 'string' || typeof plugin.execute !== 'function') throw new Error('Invalid external adapter');
    const keys = [plugin.name, ...(plugin.aliases || [])].map(value => String(value).toLowerCase());
    if (keys.some(key => this.aliases.has(key))) throw new Error('Duplicate external command: ' + plugin.name);
    this.commands.set(plugin.name, plugin); this.files.set(file, plugin.name);
    for (const key of keys) this.aliases.set(key, plugin.name);
    return plugin;
  }
  unregisterExternal(name) {
    const plugin = this.commands.get(name); if (!plugin || plugin.runtime !== 'blood') return false;
    this.commands.delete(name);
    for (const key of [name, ...(plugin.aliases || [])].map(value => String(value).toLowerCase())) if (this.aliases.get(key) === name) this.aliases.delete(key);
    this.files.delete(plugin.file); return true;
  }

  get(name) {
    const canonical = this.aliases.get(String(name).toLowerCase());
    return canonical ? this.commands.get(canonical) : undefined;
  }

  list({ includeHidden = false, includeOwner = true } = {}) {
    return [...this.commands.values()]
      .filter(plugin => (includeHidden || !plugin.hidden) && (includeOwner || !plugin.ownerOnly))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async reloadAll() {
    return this.loadAll();
  }
}
