import { EventEmitter } from 'node:events';

export class PolicyManager extends EventEmitter {
  constructor({ workerPool, databases, logger }) {
    super();
    this.workerPool = workerPool;
    this.databases = databases;
    this.logger = logger;
  }
  async ensureCommandPolicy(plugin) {
    const db = this.databases.get('cooldown-policies');
    const existing = db.get(plugin.name);
    if (existing) return existing;
    const decision = await this.workerPool.run('command-policy', {
      name: plugin.name,
      category: plugin.category,
      capabilities: plugin.capabilities || [],
      complexity: plugin.complexity || 1
    });
    await db.set(plugin.name, decision);
    this.emit('policy:created', { command: plugin.name, ...decision });
    return decision;
  }
  async decideUsage({ kind, text, plugin, systemLoad = 0 }) {
    return this.workerPool.run('energy-decision', {
      kind,
      text,
      capabilities: plugin?.capabilities || [],
      freeEnergy: Boolean(plugin?.freeEnergy),
      systemLoad
    });
  }
  async evaluateAiTurn(text) {
    return this.workerPool.run('ai-turn', { text });
  }
  async evaluateTaskReward(input) {
    return this.workerPool.run('task-reward', input);
  }
}
