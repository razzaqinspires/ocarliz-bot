import { JsonDatabase } from './json-database.js';

export const DATABASE_NAMES = [
  'users', 'command-stats', 'cooldown-policies', 'group-metadata', 'contacts', 'contact-index',
  'muridbot-registrations', 'referral-members', 'affiliate-members', 'affiliate-campaigns', 'affiliate-links', 'affiliate-events', 'affiliate-wallets', 'affiliate-ledger', 'affiliate-withdrawals', 'affiliate-settings',
  'moderation', 'economy', 'games', 'group-private-delivery', 'menfess-sessions', 'menfess-preferences', 'owner-config', 'checkpoints', 'ai-history', 'ai-memory', 'ai-provider-state', 'owner-flow-state', 'feature-provider-state', 'quest-state', 'jid-mappings', 'dashboard-links', 'user-preferences', 'premium-orders', 'payment-config', 'payment-setup-sessions', 'bank', 'fizzo-chapter-index', 'player-inventory'
];

export class DatabaseManager {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.databases = new Map();
  }
  async openAll() {
    for (const name of DATABASE_NAMES) {
      const db = new JsonDatabase({
        name,
        directory: this.config.dataDir,
        archiveThresholdBytes: this.config.archiveThresholdBytes,
        checkpointEvery: this.config.checkpointEvery,
        logger: this.logger
      });
      await db.open();
      this.databases.set(name, db);
    }
    this.logger.info({ databases: this.databases.size }, 'JSON database library ready');
    return this;
  }
  get(name) {
    const db = this.databases.get(name);
    if (!db) throw new Error(`Database not registered: ${name}`);
    return db;
  }
  async closeAll() { await Promise.all([...this.databases.values()].map(db => db.close())); }
  stats() { return [...this.databases.values()].map(db => db.stats()); }
}
