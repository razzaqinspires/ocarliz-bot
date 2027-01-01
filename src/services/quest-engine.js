const DAILY = [
  { id: 'daily_tasks', title: 'Operator Konsisten', description: 'Selesaikan 4 aktivitas yang memenuhi syarat.', metric: 'tasks', goal: 4, category: 'activity', difficulty: 'NORMAL', quality: 4 },
  { id: 'daily_commands', title: 'Pengendali Perintah', description: 'Jalankan 5 perintah yang berbeda atau berulang.', metric: 'commands', goal: 5, category: 'activity', difficulty: 'NORMAL', quality: 3 },
  { id: 'daily_ai', title: 'Ruang Diskusi', description: 'Selesaikan 3 interaksi AI.', metric: 'ai', goal: 3, category: 'knowledge', difficulty: 'NORMAL', quality: 4 },
  { id: 'daily_group', title: 'Warga Aktif', description: 'Kirim 3 pesan non-command minimal 12 karakter di grup.', metric: 'groupContributions', goal: 3, category: 'community', difficulty: 'NORMAL', quality: 4 },
  { id: 'daily_variety', title: 'Penjelajah Fitur', description: 'Gunakan 3 perintah berbeda.', metric: 'uniqueCommands', goal: 3, category: 'exploration', difficulty: 'HARD', quality: 4 },
  { id: 'daily_game', title: 'Masuk Arena', description: 'Selesaikan 1 pertandingan.', metric: 'games', goal: 1, category: 'game', difficulty: 'NORMAL', quality: 4 },
  { id: 'daily_win', title: 'Kemenangan Hari Ini', description: 'Menangkan 1 pertandingan.', metric: 'gameWins', goal: 1, category: 'game', difficulty: 'HARD', quality: 5 },
  { id: 'daily_claim', title: 'Pengumpul Hadiah', description: 'Klaim 1 item drop yang tersedia.', metric: 'claims', goal: 1, category: 'collection', difficulty: 'NORMAL', quality: 4 },
  { id: 'daily_commands_variety', title: 'Rotasi Strategis', description: 'Jalankan 4 jenis perintah berbeda.', metric: 'uniqueCommands', goal: 4, category: 'exploration', difficulty: 'ELITE', quality: 5 },
  { id: 'daily_social', title: 'Pembangun Komunitas', description: 'Kirim 5 pesan non-command minimal 12 karakter di grup.', metric: 'groupContributions', goal: 5, category: 'community', difficulty: 'HARD', quality: 5 }
];

const WEEKLY = [
  { id: 'weekly_tasks', title: 'Produktivitas Terukur', description: 'Selesaikan 25 aktivitas yang memenuhi syarat.', metric: 'tasks', goal: 25, category: 'activity', difficulty: 'HARD', quality: 5 },
  { id: 'weekly_commands', title: 'Operator Andal', description: 'Jalankan 35 perintah.', metric: 'commands', goal: 35, category: 'activity', difficulty: 'HARD', quality: 4 },
  { id: 'weekly_ai', title: 'Arsip Pengetahuan', description: 'Selesaikan 15 interaksi AI.', metric: 'ai', goal: 15, category: 'knowledge', difficulty: 'HARD', quality: 5 },
  { id: 'weekly_group', title: 'Pilar Komunitas', description: 'Kirim 20 pesan non-command minimal 12 karakter di grup.', metric: 'groupContributions', goal: 20, category: 'community', difficulty: 'ELITE', quality: 5 },
  { id: 'weekly_games', title: 'Petarung Arena', description: 'Selesaikan 8 pertandingan.', metric: 'games', goal: 8, category: 'game', difficulty: 'HARD', quality: 5 },
  { id: 'weekly_wins', title: 'Dominasi Arena', description: 'Menangkan 5 pertandingan.', metric: 'gameWins', goal: 5, category: 'game', difficulty: 'ELITE', quality: 5 },
  { id: 'weekly_claims', title: 'Kolektor Mingguan', description: 'Klaim 5 item drop.', metric: 'claims', goal: 5, category: 'collection', difficulty: 'HARD', quality: 5 },
  { id: 'weekly_variety', title: 'Eksplorator Sistem', description: 'Gunakan 10 perintah berbeda.', metric: 'uniqueCommands', goal: 10, category: 'exploration', difficulty: 'ELITE', quality: 5 },
  { id: 'weekly_tasks_40', title: 'Mesin Produktivitas', description: 'Selesaikan 40 aktivitas yang memenuhi syarat.', metric: 'tasks', goal: 40, category: 'activity', difficulty: 'ELITE', quality: 5 },
  { id: 'weekly_community_30', title: 'Penggerak Komunitas', description: 'Kirim 30 pesan non-command minimal 12 karakter di grup.', metric: 'groupContributions', goal: 30, category: 'community', difficulty: 'ELITE', quality: 5 }
];

const ACHIEVEMENTS = [
  { id: 'first_steps', title: 'Langkah Pertama', description: 'Selesaikan aktivitas pertama.', metric: 'tasks', goal: 1, rarity: 'COMMON', category: 'activity' },
  { id: 'command_runner', title: 'Operator Terampil', description: 'Jalankan 100 perintah.', metric: 'commands', goal: 100, rarity: 'RARE', category: 'activity' },
  { id: 'quest_hunter', title: 'Pemburu Misi', description: 'Selesaikan 25 quest.', metric: 'questCompletions', goal: 25, rarity: 'RARE', category: 'quest' },
  { id: 'daily_perfect', title: 'Hari Sempurna', description: 'Selesaikan seluruh misi harian dalam satu hari.', metric: 'dailyPerfects', goal: 1, rarity: 'RARE', category: 'quest' },
  { id: 'weekly_master', title: 'Master Mingguan', description: 'Selesaikan seluruh misi mingguan dalam satu pekan.', metric: 'weeklyPerfects', goal: 1, rarity: 'EPIC', category: 'quest' },
  { id: 'community_pillar', title: 'Pilar Komunitas', description: 'Kirim 50 pesan non-command minimal 12 karakter di grup.', metric: 'groupContributions', goal: 50, rarity: 'RARE', category: 'community' },
  { id: 'community_legend', title: 'Legenda Komunitas', description: 'Kirim 250 pesan non-command minimal 12 karakter di grup.', metric: 'groupContributions', goal: 250, rarity: 'LEGENDARY', category: 'community' },
  { id: 'conversation_partner', title: 'Rekan Diskusi', description: 'Selesaikan 50 interaksi AI.', metric: 'ai', goal: 50, rarity: 'RARE', category: 'knowledge' },
  { id: 'game_champion', title: 'Juara Arena', description: 'Menangkan 25 pertandingan.', metric: 'gameWins', goal: 25, rarity: 'EPIC', category: 'game' },
  { id: 'collector', title: 'Kolektor Andal', description: 'Klaim 25 item drop.', metric: 'claims', goal: 25, rarity: 'RARE', category: 'collection' },
  { id: 'feature_explorer', title: 'Penjelajah Sistem', description: 'Gunakan 20 perintah berbeda.', metric: 'uniqueCommands', goal: 20, rarity: 'EPIC', category: 'exploration' },
  { id: 'chain_builder', title: 'Perangkai Tugas', description: 'Selesaikan 5 rangkaian kerja.', metric: 'workChains', goal: 5, rarity: 'LEGENDARY', category: 'mastery' },
  { id: 'veteran', title: 'Veteran Ocarliz', description: 'Selesaikan 500 aktivitas yang memenuhi syarat.', metric: 'tasks', goal: 500, rarity: 'LEGENDARY', category: 'mastery' }
];

const CHAIN = ['command', 'ai', 'game', 'claim'];
const KINDS = new Set(['command', 'ai', 'game', 'claim', 'item-drop']);
const QUEST_COUNT = 3;
const WORK_CHAIN_WINDOW_MS = 12 * 60 * 60 * 1000;
const GROUP_COOLDOWN_MS = 60 * 1000;
const EVENT_HISTORY_LIMIT = 1000;
const ACTIVITY_HISTORY_LIMIT = 30;
const REWARD_HISTORY_LIMIT = 40;

const metrics = () => ({
  tasks: 0,
  commands: 0,
  ai: 0,
  games: 0,
  gameWins: 0,
  claims: 0,
  groupContributions: 0,
  uniqueCommands: []
});

const blankState = () => ({
  schemaVersion: 2,
  daily: { key: '', metrics: metrics(), quests: [], perfectRecordedAt: 0 },
  weekly: { key: '', metrics: metrics(), quests: [], perfectRecordedAt: 0 },
  allTime: {
    ...metrics(),
    questCompletions: 0,
    workChains: 0,
    dailyPerfects: 0,
    weeklyPerfects: 0
  },
  achievements: [],
  recentEvents: [],
  recentActivity: [],
  pendingRewards: [],
  rewardHistory: [],
  groupCooldowns: {},
  workChain: { steps: [], startedAt: 0, lastAt: 0, rewardDay: '', lastCompletedAt: 0 }
});

function hash(value) {
  let result = 2166136261;
  for (const character of String(value)) result = Math.imul(result ^ character.charCodeAt(0), 16777619);
  return result >>> 0;
}

function dayKey(timestamp, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

function weekKey(dateKey) {
  const date = new Date(dateKey + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + 3);
  const year = date.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(year, 0, 4));
  firstThursday.setUTCDate(firstThursday.getUTCDate() - ((firstThursday.getUTCDay() + 6) % 7) + 3);
  return year + '-W' + String(1 + Math.round((date - firstThursday) / 604800000)).padStart(2, '0');
}

function choose(pool, seed, count = QUEST_COUNT) {
  const sorted = [...pool].sort((left, right) => hash(seed + ':' + left.id) - hash(seed + ':' + right.id));
  const selected = [];
  const categories = new Set();
  for (const quest of sorted) {
    if (selected.length >= count) break;
    if (!categories.has(quest.category)) {
      selected.push(quest);
      categories.add(quest.category);
    }
  }
  for (const quest of sorted) {
    if (selected.length >= count) break;
    if (!selected.some(item => item.id === quest.id)) selected.push(quest);
  }
  return selected.map(quest => ({ ...quest, progress: 0, completedAt: 0 }));
}

function numeric(value) {
  const result = Number(value);
  return Number.isFinite(result) ? Math.max(0, result) : 0;
}

function metricValue(source, key) {
  if (key === 'uniqueCommands') return new Set(Array.isArray(source?.uniqueCommands) ? source.uniqueCommands : []).size;
  return numeric(source?.[key]);
}

function normalizeMetrics(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    ...metrics(),
    ...source,
    tasks: numeric(source.tasks),
    commands: numeric(source.commands),
    ai: numeric(source.ai),
    games: numeric(source.games),
    gameWins: numeric(source.gameWins),
    claims: numeric(source.claims),
    groupContributions: numeric(source.groupContributions),
    uniqueCommands: [...new Set(Array.isArray(source.uniqueCommands) ? source.uniqueCommands.map(String).filter(Boolean) : [])].slice(-200)
  };
}

function normalizeQuestList(value, catalog, periodMetrics) {
  if (!Array.isArray(value)) return [];
  return value.map(saved => {
    const definition = catalog.find(item => item.id === saved?.id);
    if (!definition) return null;
    const progress = Math.min(definition.goal, metricValue(periodMetrics, definition.metric));
    return {
      ...definition,
      progress,
      completedAt: progress >= definition.goal ? numeric(saved.completedAt) || 0 : 0
    };
  }).filter(Boolean);
}

function isPerfect(period) {
  return Array.isArray(period?.quests) && period.quests.length > 0 && period.quests.every(quest => numeric(quest.completedAt) > 0);
}

function progressSummary(period) {
  const quests = Array.isArray(period?.quests) ? period.quests : [];
  const completed = quests.filter(quest => numeric(quest.completedAt) > 0).length;
  const total = quests.length;
  return { completed, total, percent: total ? Math.round(completed / total * 100) : 0 };
}

export class QuestEngine {
  constructor({ databases, progressionRewards, timezone = 'UTC', logger, now = () => Date.now() }) {
    this.db = databases;
    this.rewards = progressionRewards;
    this.timezone = timezone;
    this.logger = logger;
    this.now = now;
    this.locks = new Map();
    this.groupLocks = new Map();
  }

  async #lockWith(map, id, operation) {
    const key = String(id);
    const previous = map.get(key) || Promise.resolve();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    map.set(key, gate);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (map.get(key) === gate) map.delete(key);
    }
  }

  async #lock(id, operation) {
    return this.#lockWith(this.locks, id, operation);
  }

  async #groupLock(id, operation) {
    return this.#lockWith(this.groupLocks, id, operation);
  }

  #recordLegacyPerfect(state, period, metric) {
    if (!isPerfect(period) || period.perfectRecordedAt) return;
    state.allTime[metric] = numeric(state.allTime[metric]) + 1;
    period.perfectRecordedAt = this.now();
  }

  #normalizeState(raw, id, now) {
    const base = blankState();
    const source = raw && typeof raw === 'object' ? raw : {};
    const state = {
      ...base,
      ...source,
      allTime: { ...base.allTime, ...normalizeMetrics(source.allTime) },
      achievements: Array.isArray(source.achievements) ? source.achievements.filter(item => item && item.id) : [],
      recentEvents: Array.isArray(source.recentEvents) ? source.recentEvents.map(String).slice(-EVENT_HISTORY_LIMIT) : [],
      recentActivity: Array.isArray(source.recentActivity) ? source.recentActivity.filter(item => item && item.id).slice(0, ACTIVITY_HISTORY_LIMIT) : [],
      pendingRewards: Array.isArray(source.pendingRewards) ? source.pendingRewards.filter(item => item?.eventId) : [],
      rewardHistory: Array.isArray(source.rewardHistory) ? source.rewardHistory.slice(0, REWARD_HISTORY_LIMIT) : [],
      groupCooldowns: source.groupCooldowns && typeof source.groupCooldowns === 'object' ? { ...source.groupCooldowns } : {},
      workChain: { ...base.workChain, ...(source.workChain || {}) }
    };
    state.daily = {
      ...(source.daily || {}),
      key: String(source.daily?.key || ''),
      metrics: normalizeMetrics(source.daily?.metrics),
      quests: normalizeQuestList(source.daily?.quests, DAILY, normalizeMetrics(source.daily?.metrics)),
      perfectRecordedAt: numeric(source.daily?.perfectRecordedAt)
    };
    state.weekly = {
      ...(source.weekly || {}),
      key: String(source.weekly?.key || ''),
      metrics: normalizeMetrics(source.weekly?.metrics),
      quests: normalizeQuestList(source.weekly?.quests, WEEKLY, normalizeMetrics(source.weekly?.metrics)),
      perfectRecordedAt: numeric(source.weekly?.perfectRecordedAt)
    };
    state.workChain.steps = Array.isArray(state.workChain.steps)
      ? state.workChain.steps.filter((step, index) => step === CHAIN[index]).slice(0, CHAIN.length)
      : [];
    state.workChain.startedAt = numeric(state.workChain.startedAt);
    state.workChain.lastAt = numeric(state.workChain.lastAt);
    state.workChain.lastCompletedAt = numeric(state.workChain.lastCompletedAt);

    const today = dayKey(now, this.timezone);
    const currentWeek = weekKey(today);
    if (state.daily.key && state.daily.key !== today) this.#recordLegacyPerfect(state, state.daily, 'dailyPerfects');
    if (state.weekly.key && state.weekly.key !== currentWeek) this.#recordLegacyPerfect(state, state.weekly, 'weeklyPerfects');
    if (state.daily.key !== today) {
      state.daily = { key: today, metrics: metrics(), quests: choose(DAILY, id + ':' + today), perfectRecordedAt: 0 };
    }
    if (state.weekly.key !== currentWeek) {
      state.weekly = { key: currentWeek, metrics: metrics(), quests: choose(WEEKLY, id + ':' + currentWeek), perfectRecordedAt: 0 };
    }
    if (state.workChain.lastAt && now - state.workChain.lastAt > WORK_CHAIN_WINDOW_MS) {
      state.workChain.steps = [];
      state.workChain.startedAt = 0;
      state.workChain.lastAt = 0;
    }
    state.schemaVersion = 2;
    return state;
  }

  async #load(id, now) {
    const db = this.db.get('quest-state');
    const state = this.#normalizeState(db.get(String(id), blankState()), String(id), now);
    return { db, state };
  }

  #recordPerfectPeriods(state, now) {
    if (isPerfect(state.daily) && !state.daily.perfectRecordedAt) {
      state.daily.perfectRecordedAt = now;
      state.allTime.dailyPerfects = numeric(state.allTime.dailyPerfects) + 1;
    }
    if (isPerfect(state.weekly) && !state.weekly.perfectRecordedAt) {
      state.weekly.perfectRecordedAt = now;
      state.allTime.weeklyPerfects = numeric(state.allTime.weeklyPerfects) + 1;
    }
  }

  #achievementProgress(state) {
    const unlocked = new Set(state.achievements.map(achievement => achievement.id));
    return ACHIEVEMENTS.map(achievement => ({
      ...achievement,
      progress: Math.min(achievement.goal, metricValue(state.allTime, achievement.metric)),
      unlocked: unlocked.has(achievement.id)
    }));
  }

  async getOverview(userId) {
    return this.#lock(userId, async () => {
      const now = this.now();
      const { db, state } = await this.#load(userId, now);
      await db.set(String(userId), state);
      await this.#flushPendingRewards(userId, db, state);
      const result = {
        daily: state.daily,
        weekly: state.weekly,
        dailySummary: progressSummary(state.daily),
        weeklySummary: progressSummary(state.weekly),
        achievements: state.achievements,
        achievementProgress: this.#achievementProgress(state),
        workChain: {
          ...state.workChain,
          nextStep: CHAIN[state.workChain.steps.length] || CHAIN[0],
          expiresAt: state.workChain.lastAt ? state.workChain.lastAt + WORK_CHAIN_WINDOW_MS : 0,
          remainingMs: state.workChain.lastAt ? Math.max(0, state.workChain.lastAt + WORK_CHAIN_WINDOW_MS - now) : 0,
          percent: Math.round(state.workChain.steps.length / CHAIN.length * 100)
        },
        allTime: state.allTime,
        recentActivity: state.recentActivity,
        rewardHistory: state.rewardHistory,
        pendingRewardCount: state.pendingRewards.length
      };
      return structuredClone(result);
    });
  }

  async getGroupStats(groupId) {
    const key = 'group:' + String(groupId);
    const group = this.db.get('quest-state').get(key, {});
    return {
      totalContributions: numeric(group.totalContributions) || Object.values(group.contributions || {}).reduce((sum, value) => sum + numeric(value), 0),
      uniqueContributors: Object.keys(group.contributions || {}).length,
      daily: group.daily || { key: '', count: 0 },
      weekly: group.weekly || { key: '', count: 0 }
    };
  }

  async getGroupLeaderboard(groupId, limit = 5, scope = 'allTime') {
    const group = this.db.get('quest-state').get('group:' + String(groupId), { contributions: {} });
    const source = scope === 'daily'
      ? group.daily?.contributions
      : scope === 'weekly'
        ? group.weekly?.contributions
        : group.contributions;
    return Object.entries(source || {})
      .map(([id, count]) => ({
        id,
        contributions: numeric(count),
        allTime: numeric(group.contributions?.[id])
      }))
      .sort((left, right) => right.contributions - left.contributions || right.allTime - left.allTime || left.id.localeCompare(right.id))
      .slice(0, Math.max(1, Math.min(10, Math.floor(numeric(limit)) || 5)));
  }

  #increment(target, kind, command, metadata = {}) {
    if (kind === 'group-contribution') {
      target.groupContributions = numeric(target.groupContributions) + 1;
      return;
    }
    if (!KINDS.has(kind)) return;
    const normalizedKind = kind === 'item-drop' ? 'claim' : kind;
    target.tasks = numeric(target.tasks) + 1;
    if (normalizedKind === 'command') {
      target.commands = numeric(target.commands) + 1;
      if (command) {
        target.uniqueCommands = [...new Set([...(target.uniqueCommands || []), String(command).slice(0, 40)])].slice(-200);
      }
    }
    if (normalizedKind === 'ai') target.ai = numeric(target.ai) + 1;
    if (normalizedKind === 'game') {
      target.games = numeric(target.games) + 1;
      if (metadata.won === true) target.gameWins = numeric(target.gameWins) + 1;
    }
    if (normalizedKind === 'claim') target.claims = numeric(target.claims) + 1;
  }

  #advanceWorkChain(state, kind, now, today) {
    const normalizedKind = kind === 'item-drop' ? 'claim' : kind;
    if (!CHAIN.includes(normalizedKind)) return { completed: false, rewarded: false };
    const chain = state.workChain;
    if (chain.lastAt && now - chain.lastAt > WORK_CHAIN_WINDOW_MS) {
      chain.steps = [];
      chain.startedAt = 0;
    }

    const expected = CHAIN[chain.steps.length];
    if (normalizedKind === expected) {
      if (!chain.steps.length) chain.startedAt = now;
      chain.steps.push(normalizedKind);
    } else if (normalizedKind === 'command') {
      chain.steps = ['command'];
      chain.startedAt = now;
    } else {
      chain.steps = [];
      chain.startedAt = 0;
    }
    chain.lastAt = now;

    if (chain.steps.length !== CHAIN.length) return { completed: false, rewarded: false };
    const rewarded = chain.rewardDay !== today;
    chain.rewardDay = rewarded ? today : chain.rewardDay;
    chain.lastCompletedAt = now;
    state.allTime.workChains = numeric(state.allTime.workChains) + 1;
    chain.steps = [];
    chain.startedAt = 0;
    chain.lastAt = 0;
    return { completed: true, rewarded };
  }

  #refresh(period, now) {
    const completed = [];
    for (const quest of period.quests) {
      quest.progress = Math.min(quest.goal, metricValue(period.metrics, quest.metric));
      if (quest.progress >= quest.goal && !quest.completedAt) {
        quest.completedAt = now;
        completed.push(quest);
      }
    }
    return completed;
  }

  #unlockAchievements(state, now) {
    const unlockedIds = new Set(state.achievements.map(achievement => achievement.id));
    const unlocked = [];
    for (const achievement of ACHIEVEMENTS) {
      if (unlockedIds.has(achievement.id)) continue;
      if (metricValue(state.allTime, achievement.metric) < achievement.goal) continue;
      const record = {
        id: achievement.id,
        title: achievement.title,
        description: achievement.description,
        category: achievement.category,
        rarity: achievement.rarity,
        unlockedAt: now
      };
      state.achievements.push(record);
      unlocked.push(record);
    }
    return unlocked;
  }

  #queueReward(state, job) {
    if (state.pendingRewards.some(item => item.eventId === job.eventId)
      || state.rewardHistory.some(item => item.eventId === job.eventId)) return;
    state.pendingRewards.push(job);
  }

  #queueQuestRewards(userId, state, dailyCompleted, weeklyCompleted, unlocked, chainResult) {
    for (const quest of dailyCompleted) {
      this.#queueReward(state, {
        eventId: 'quest:' + userId + ':daily:' + quest.id + ':' + state.daily.key,
        rewardKind: 'quest',
        name: 'daily-' + quest.id,
        quality: quest.quality || 4,
        complexity: quest.difficulty === 'ELITE' ? 4 : 3
      });
    }
    for (const quest of weeklyCompleted) {
      this.#queueReward(state, {
        eventId: 'quest:' + userId + ':weekly:' + quest.id + ':' + state.weekly.key,
        rewardKind: 'quest',
        name: 'weekly-' + quest.id,
        quality: quest.quality || 5,
        complexity: quest.difficulty === 'ELITE' ? 5 : 4
      });
    }
    for (const achievement of unlocked) {
      this.#queueReward(state, {
        eventId: 'achievement:' + userId + ':' + achievement.id,
        rewardKind: 'achievement',
        name: 'achievement-' + achievement.id,
        quality: achievement.rarity === 'LEGENDARY' ? 5 : 4,
        complexity: achievement.rarity === 'LEGENDARY' ? 5 : 4
      });
    }
    if (chainResult.rewarded) {
      this.#queueReward(state, {
        eventId: 'work-chain:' + userId + ':' + state.daily.key,
        rewardKind: 'work-chain',
        name: 'work-chain',
        quality: 5,
        complexity: 5
      });
    }
  }

  async #flushPendingRewards(userId, db, state) {
    if (!this.rewards || !state.pendingRewards.length) return;
    for (const job of [...state.pendingRewards]) {
      try {
        const result = await this.rewards.award({
          userId,
          eventId: job.eventId,
          kind: job.rewardKind,
          plugin: {
            name: job.name,
            category: 'GAME',
            capabilities: ['database-heavy', 'performance'],
            complexity: job.complexity
          },
          quality: job.quality
        });
        state.pendingRewards = state.pendingRewards.filter(item => item.eventId !== job.eventId);
        state.rewardHistory.unshift({
          eventId: job.eventId,
          kind: job.rewardKind,
          name: job.name,
          xp: numeric(result?.reward?.xp),
          coins: numeric(result?.reward?.coins),
          points: numeric(result?.reward?.points),
          duplicate: Boolean(result?.duplicate),
          deliveredAt: this.now()
        });
        state.rewardHistory = state.rewardHistory.slice(0, REWARD_HISTORY_LIMIT);
        await db.set(String(userId), state);
      } catch (error) {
        this.logger?.warn?.({ err: error, userId, eventId: job.eventId }, 'Quest reward remains pending for retry');
        break;
      }
    }
  }

  #appendActivity(state, { id, kind, command, now, groupId }) {
    state.recentActivity.unshift({
      id,
      kind,
      ...(command ? { command: String(command).slice(0, 40) } : {}),
      ...(groupId ? { groupId: String(groupId) } : {}),
      at: now
    });
    state.recentActivity = state.recentActivity.slice(0, ACTIVITY_HISTORY_LIMIT);
  }

  async recordEvent({ userId, eventId, kind, command = '', metadata = {} }) {
    if (!userId) throw new Error('Quest event requires userId.');
    if (!KINDS.has(kind)) return { ignored: true };
    return this.#lock(userId, async () => {
      const now = this.now();
      const { db, state } = await this.#load(userId, now);
      const id = String(eventId || kind + ':' + userId + ':' + now).slice(0, 240);
      if (state.recentEvents.includes(id)) return { duplicate: true };

      this.#increment(state.daily.metrics, kind, command, metadata);
      this.#increment(state.weekly.metrics, kind, command, metadata);
      this.#increment(state.allTime, kind, command, metadata);
      const chainResult = this.#advanceWorkChain(state, kind, now, state.daily.key);
      const dailyCompleted = this.#refresh(state.daily, now);
      const weeklyCompleted = this.#refresh(state.weekly, now);
      state.allTime.questCompletions = numeric(state.allTime.questCompletions) + dailyCompleted.length + weeklyCompleted.length;
      this.#recordPerfectPeriods(state, now);
      const unlocked = this.#unlockAchievements(state, now);
      state.recentEvents = [...state.recentEvents, id].slice(-EVENT_HISTORY_LIMIT);
      this.#appendActivity(state, { id, kind, command, now });
      this.#queueQuestRewards(userId, state, dailyCompleted, weeklyCompleted, unlocked, chainResult);

      await db.set(String(userId), state);
      await this.#flushPendingRewards(userId, db, state);
      return { duplicate: false, dailyCompleted, weeklyCompleted, unlocked, chainCompleted: chainResult.completed, chainRewarded: chainResult.rewarded };
    });
  }

  async #writeGroupContribution(groupId, userId, eventId, now) {
    return this.#groupLock(groupId, async () => {
      const db = this.db.get('quest-state');
      const key = 'group:' + String(groupId);
      const group = db.get(key, { groupId: String(groupId), contributions: {}, recentEvents: [] });
      group.contributions ||= {};
      group.recentEvents = Array.isArray(group.recentEvents) ? group.recentEvents : [];
      if (group.recentEvents.includes(eventId)) return { duplicate: true };

      const today = dayKey(now, this.timezone);
      const currentWeek = weekKey(today);
      if (group.daily?.key !== today) group.daily = { key: today, count: 0, contributions: {} };
      if (group.weekly?.key !== currentWeek) group.weekly = { key: currentWeek, count: 0, contributions: {} };
      group.daily.contributions ||= {};
      group.weekly.contributions ||= {};
      const legacyTotal = Object.values(group.contributions).reduce((sum, value) => sum + numeric(value), 0);
      group.contributions[userId] = numeric(group.contributions[userId]) + 1;
      group.daily.contributions[userId] = numeric(group.daily.contributions[userId]) + 1;
      group.weekly.contributions[userId] = numeric(group.weekly.contributions[userId]) + 1;
      group.daily.count = numeric(group.daily.count) + 1;
      group.weekly.count = numeric(group.weekly.count) + 1;
      group.totalContributions = (Number.isFinite(Number(group.totalContributions)) ? numeric(group.totalContributions) : legacyTotal) + 1;
      group.recentEvents = [...group.recentEvents, eventId].slice(-EVENT_HISTORY_LIMIT);
      group.updatedAt = now;
      await db.set(key, group);
      return { duplicate: false };
    });
  }

  async recordContribution({ userId, groupId, eventId, textLength = 0 }) {
    if (!userId || !groupId || Number(textLength) < 12) return { ignored: true };
    return this.#lock(userId, async () => {
      const now = this.now();
      const { db, state } = await this.#load(userId, now);
      const id = String(eventId || 'group:' + groupId + ':' + userId + ':' + now).slice(0, 240);
      if (state.recentEvents.includes(id)) return { duplicate: true };
      if (now - numeric(state.groupCooldowns[groupId]) < GROUP_COOLDOWN_MS) {
        state.recentEvents = [...state.recentEvents, id].slice(-EVENT_HISTORY_LIMIT);
        await db.set(String(userId), state);
        return { throttled: true };
      }

      const groupWrite = await this.#writeGroupContribution(String(groupId), String(userId), id, now);
      state.groupCooldowns[groupId] = now;
      this.#increment(state.daily.metrics, 'group-contribution');
      this.#increment(state.weekly.metrics, 'group-contribution');
      this.#increment(state.allTime, 'group-contribution');
      const dailyCompleted = this.#refresh(state.daily, now);
      const weeklyCompleted = this.#refresh(state.weekly, now);
      state.allTime.questCompletions = numeric(state.allTime.questCompletions) + dailyCompleted.length + weeklyCompleted.length;
      this.#recordPerfectPeriods(state, now);
      const unlocked = this.#unlockAchievements(state, now);
      state.recentEvents = [...state.recentEvents, id].slice(-EVENT_HISTORY_LIMIT);
      this.#appendActivity(state, { id, kind: 'group-contribution', now, groupId });
      this.#queueQuestRewards(userId, state, dailyCompleted, weeklyCompleted, unlocked, { rewarded: false });
      const milestone = numeric(state.allTime.groupContributions) % 5 === 0;
      if (milestone) {
        this.#queueReward(state, {
          eventId: 'community:' + userId + ':' + state.allTime.groupContributions,
          rewardKind: 'community',
          name: 'community-contribution',
          quality: 4,
          complexity: 4
        });
      }

      await db.set(String(userId), state);
      await this.#flushPendingRewards(userId, db, state);
      return { duplicate: false, groupDuplicate: groupWrite.duplicate, dailyCompleted, weeklyCompleted, unlocked, communityMilestone: milestone };
    });
  }

  static getCatalog() {
    return {
      daily: DAILY.map(quest => ({ ...quest })),
      weekly: WEEKLY.map(quest => ({ ...quest })),
      achievements: ACHIEVEMENTS.map(achievement => ({ ...achievement }))
    };
  }
}
