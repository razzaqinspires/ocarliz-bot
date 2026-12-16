export class EnergyMiddleware {
  constructor({ policyManager, users, diagnostics, logger }) { this.policyManager = policyManager; this.users = users; this.diagnostics = diagnostics; this.logger = logger; }
  async preview(userId, kind, text, plugin) {
    const systemLoad = Math.min(1, (this.diagnostics.cpuPercent || 0) / 100);
    const decision = await this.policyManager.decideUsage({ kind, text, plugin: { ...(plugin || {}), freeEnergy: Boolean(plugin?.freeEnergy) }, systemLoad });
    const user = await this.users.getStatus(userId);
    const available = user.energy || 0;
    return { allowed: available >= decision.energyCost, decision, available, user };
  }
  async commit(userId, decision, { ai = false } = {}) {
    return this.users.reward(userId, decision, { ai });
  }
  async apply(userId, kind, text, plugin) {
    const preview = await this.preview(userId, kind, text, plugin);
    if (!preview.allowed) return preview;
    const user = await this.commit(userId, preview.decision, { ai: kind === 'ai' });
    return { ...preview, user, available: user.energy };
  }
}
