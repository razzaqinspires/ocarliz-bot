import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseManager } from '../database/database-manager.js';
import { WorkerPool } from '../workers/worker-pool.js';
import { PolicyManager } from '../workers/policy-manager.js';
import { CommandRegistry } from './command-registry.js';
import { BloodCommandLoader } from './blood-command-loader.js';
import { HotReloader } from './hot-reloader.js';
import { CooldownMiddleware } from '../middleware/cooldown-middleware.js';
import { EnergyMiddleware } from '../middleware/energy-middleware.js';
import { UserService } from '../services/user-service.js';
import { ProgressionRewardService } from '../services/progression-reward-service.js';
import { PlayerInventoryService } from '../services/player-inventory-service.js';
import { QuestEngine } from '../services/quest-engine.js';
import { AIService } from '../services/ai-service.js';
import { OwnerFlowEngine } from '../services/owner-flow-engine.js';
import { OllamaRuntimeManager } from '../services/ollama-runtime-manager.js';
import { WeatherService } from '../services/weather-service.js';
import { SystemDiagnostics } from '../services/system-diagnostics.js';
import { CanvasService } from '../services/canvas-service.js';
import { PlayerFeatureCanvas } from '../services/player-feature-canvas.js';
import { MenfessService } from '../services/menfess-service.js';
import { GameService } from '../services/game-service.js';
import { PremiumService } from '../services/premium-service.js';
import { MuridBotReferralService } from '../services/muridbot-service.js';
import { AffiliateMarketingService } from '../services/affiliate-marketing-service.js';
import { BankService } from '../services/bank-service.js';
import { StoreService } from '../services/store-service.js';
import { LevelNotificationService } from '../services/level-notification-service.js';
import { GroupService } from '../services/group-service.js';
import { ContactService } from '../services/contact-service.js';
import { ModerationService } from '../services/moderation-service.js';
import { LeaderboardService } from '../services/leaderboard-service.js';
import { ItemDropScheduler } from '../services/item-drop-scheduler.js';
import { CloudflareTunnelService } from '../services/cloudflare-tunnel.js';
import { WebServer } from '../web/web-server.js';
import { SocketManager } from '../socket/socket-manager.js';
import { NexoraInstagramService } from '../services/nexora-instagram-service.js';
import { FeatureProviderEngine } from '../services/feature-provider-engine.js';
import { rankForLevel as resolveRankForLevel } from '../systems/progression/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loggerFor(logger, component) {
  return typeof logger?.child === 'function' ? logger.child({ component }) : logger;
}


export class OcarlizApplication {
  constructor({ config, logger }) {
    this.config = config;
    this.logger = logger;
    this.publicBaseUrl = config.publicBaseUrl;
    this.startedAt = Date.now();
    this.sockets = [];
    this.databases = new DatabaseManager(config, loggerFor(logger, 'database'));
    this.workerPool = new WorkerPool({ size: config.workerCount, logger: loggerFor(logger, 'workers') });
    this.policyManager = null;
    this.registry = null;
    this.featureProviders = null;
    this.hotReloader = null;
    this.web = null;
    this.socketManager = null;
    this.cloudflareTunnel = null;
  }

  isOwner(senderId, senderPn = null) {
    const candidates = [senderId, senderPn].filter(Boolean).map(value => String(value).split('@')[0].replace(/\D/g, ''));
    return candidates.some(number => this.config.ownerNumbers.includes(number));
  }

  rankForLevel(level) {
    return resolveRankForLevel(level);
  }

  async start() {
    await this.databases.openAll();
    this.inventory = new PlayerInventoryService({ databases: this.databases, logger: loggerFor(this.logger, 'inventory') });
    const ownerConfig = this.databases.get('owner-config');
    if (!ownerConfig.has('global')) await ownerConfig.set('global', { autoReaction: this.config.autoReactionDefault, antiTypo: true, updatedAt: Date.now() });
    if (!ownerConfig.has('access-mode')) await ownerConfig.set('access-mode', { mode: 'self', ebotEnabled: true, updatedAt: Date.now() });
    await this.workerPool.start();
    this.policyManager = new PolicyManager({ workerPool: this.workerPool, databases: this.databases, logger: loggerFor(this.logger, 'policy') });
    this.progressionRewards = new ProgressionRewardService({ databases: this.databases, policyManager: this.policyManager, inventory: this.inventory, timezone: this.config.timezone, logger: loggerFor(this.logger, 'progression') });
    this.questEngine = new QuestEngine({ databases: this.databases, progressionRewards: this.progressionRewards, timezone: this.config.timezone, logger: loggerFor(this.logger, 'quests') });
    this.contacts = new ContactService({ databases: this.databases, logger: this.logger });
    await this.contacts.rebuildIndex();
    this.users = new UserService(this.databases, this.policyManager, this.logger);
    this.ownerFlow = new OwnerFlowEngine({ databases: this.databases, logger: loggerFor(this.logger, 'owner-flow') });
    this.ollamaRuntime = new OllamaRuntimeManager({ config: this.config, databases: this.databases, logger: loggerFor(this.logger, 'ollama-runtime') });
    this.ai = new AIService(this.config, this.databases, loggerFor(this.logger, 'ai'), { ollamaRuntime: this.ollamaRuntime });
    this.weather = new WeatherService(this.config, this.logger);
    this.groups = new GroupService({ databases: this.databases, logger: this.logger, config: this.config, contacts: this.contacts });
    this.diagnostics = new SystemDiagnostics(this.config, this.databases, this.workerPool, this.logger);
    this.canvas = new CanvasService();
    this.featureCanvas = new PlayerFeatureCanvas();
    this.menfess = new MenfessService(this.databases, loggerFor(this.logger, 'menfess'));
    await this.menfess.pruneExpired();
    this.games = new GameService(this.databases, this.logger, this.progressionRewards, this.questEngine);
    this.premium = new PremiumService(this.databases, this.logger);
    this.muridbotReferral = new MuridBotReferralService(this.databases, loggerFor(this.logger, 'muridbot-referral'));
    this.affiliateMarketing = new AffiliateMarketingService(this.databases, loggerFor(this.logger, 'affiliate-marketing'));
    this.bank = new BankService(this.databases, this.logger);
    this.store = new StoreService({ databases: this.databases, canvas: this.canvas, bank: this.bank, logger: this.logger });
    await this.bank.recoverPending();
    await this.store.recoverPending().catch(error => this.logger.warn({ err: error }, 'Store recovery deferred; install profile assets to complete pending skin grants'));
    this.levelNotifications = new LevelNotificationService({ databases: this.databases, canvas: this.canvas, logger: this.logger });
    this.moderation = new ModerationService({ databases: this.databases, users: this.users, logger: this.logger });
    this.leaderboard = new LeaderboardService(this.databases);
    this.nexoraInstagram = new NexoraInstagramService({ config: this.config, logger: loggerFor(this.logger, 'nexora') });
    this.featureProviders = new FeatureProviderEngine({ directory: path.join(ROOT, 'providers'), databases: this.databases, logger: loggerFor(this.logger, 'feature-providers') });
    await this.featureProviders.loadAll();
    this.featureProviders.startWatcher();
    this.cooldown = new CooldownMiddleware({ databases: this.databases, logger: this.logger });
    this.energy = new EnergyMiddleware({ policyManager: this.policyManager, users: this.users, diagnostics: this.diagnostics, logger: this.logger });
    this.registry = new CommandRegistry({ directory: path.join(ROOT, 'plugins'), policyManager: this.policyManager, logger: loggerFor(this.logger, 'plugins') });
    await this.registry.loadAll();
    this.bloodLoader = new BloodCommandLoader({ directory: path.join(ROOT, 'plugins', 'blood-plugins'), policyManager: this.policyManager, logger: loggerFor(this.logger, 'blood-plugins') });
    await this.bloodLoader.loadAll(this.registry);
    this.hotReloader = new HotReloader({ directory: path.join(ROOT, 'plugins'), registry: this.registry, bloodLoader: this.bloodLoader, logger: loggerFor(this.logger, 'plugins') }).start();
    this.web = new WebServer(this);
    await this.web.start();

    this.cloudflareTunnel = new CloudflareTunnelService(this);
    await this.cloudflareTunnel.start();

    this.socketManager = new SocketManager(this);
    await this.socketManager.startAll();
    this.itemDrops = new ItemDropScheduler({ app: this, databases: this.databases, groups: this.groups, canvas: this.canvas, config: this.config, logger: this.logger });
    this.itemDrops.start(() => [...this.socketManager.sockets.values()]);
    this.logger.info({ bot: this.config.botName, owner: this.config.ownerName, sessions: this.config.sessionIds }, 'Ocarliz BOT fully initialized');
    return this;
  }

  async close() {
    this.logger.info('Ocarliz BOT shutting down…');
    const steps = [
      ['item-drop scheduler', () => this.itemDrops?.close()],
      ['NEXORA Instagram service', () => this.nexoraInstagram?.close()],
      ['Cloudflare tunnel', () => this.cloudflareTunnel?.close()],
      ['WhatsApp socket manager', () => this.socketManager?.close()],
      ['feature provider watcher', () => this.featureProviders?.close()],
      ['plugin hot reloader', () => this.hotReloader?.close()],
      ['Blood command loader', () => this.bloodLoader?.close()],
      ['web server', () => this.web?.close()],
      ['system diagnostics', () => this.diagnostics?.close()],
      ['worker pool', () => this.workerPool?.close()],
      ['databases', () => this.databases?.closeAll()]
    ];
    const failures = [];

    // A failed close operation must not prevent the remaining resources from
    // being shut down. The process-level watchdog is the final safety net for
    // operations that never settle.
    for (const [service, close] of steps) {
      try {
        await close();
      } catch (error) {
        failures.push(error);
        this.logger.error({ component: 'application-shutdown', service, err: error }, 'Shutdown step failed; continuing cleanup');
      }
    }

    if (failures.length) {
      throw new AggregateError(failures, 'One or more OCARLIZ services failed to close cleanly.');
    }
  }
}
