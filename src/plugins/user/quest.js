const RARITY_ORDER = { LEGENDARY: 0, EPIC: 1, RARE: 2, COMMON: 3 };
const QUEST_MENU_FOOTER = 'OCARLIZ BOT · QUEST JOURNAL';

const CATEGORY_LABELS = {
  activity: 'ACTIVITY',
  knowledge: 'KNOWLEDGE',
  community: 'COMMUNITY',
  exploration: 'EXPLORATION',
  game: 'GAME',
  collection: 'COLLECTION',
  mastery: 'MASTERY',
  quest: 'QUEST'
};

function progressBar(progress, goal, width = 10) {
  const ratio = goal > 0 ? Math.max(0, Math.min(1, progress / goal)) : 0;
  const filled = Math.round(ratio * width);
  return '[' + '█'.repeat(filled) + '░'.repeat(width - filled) + ']';
}

function formatQuest(quest) {
  const done = Boolean(quest.completedAt);
  const category = CATEGORY_LABELS[quest.category] || String(quest.category || 'QUEST').toUpperCase();
  const difficulty = String(quest.difficulty || 'NORMAL');
  const progress = Math.min(Number(quest.progress) || 0, Number(quest.goal) || 0);
  return [
    (done ? '✓' : '◇') + ' *' + quest.title + '*',
    '  ' + (quest.description || 'Selesaikan target misi ini.'),
    '  ' + progressBar(progress, quest.goal) + ' ' + progress + '/' + quest.goal,
    '  ' + category + ' · ' + difficulty
  ].join('\n');
}

function formatPeriod(title, period, summary) {
  return [
    '*' + title + '* · ' + period.key,
    'Selesai: ' + summary.completed + '/' + summary.total + ' (' + summary.percent + '%)',
    ...period.quests.map(formatQuest)
  ];
}

function questListButton() {
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Buka Quest Journal',
      sections: [
        {
          title: '01 · QUEST & MISSIONS',
          highlight_label: 'Aktif',
          rows: [
            { header: 'DAILY · MISSION BOARD', title: '.quest daily', description: 'Buka tiga misi harian, target, kategori, dan progress terkini.', id: '.quest daily' },
            { header: 'WEEKLY · MISSION BOARD', title: '.quest weekly', description: 'Pantau tiga misi mingguan, tingkat kesulitan, dan progresnya.', id: '.quest weekly' },
            { header: 'CATALOG · DAILY', title: '.quest catalog daily', description: 'Lihat katalog kandidat misi harian yang dapat dipilih sistem.', id: '.quest catalog daily' },
            { header: 'CATALOG · WEEKLY', title: '.quest catalog weekly', description: 'Lihat katalog kandidat misi mingguan dan targetnya.', id: '.quest catalog weekly' }
          ]
        },
        {
          title: '02 · PLAYER PROGRESSION',
          highlight_label: 'Progress',
          rows: [
            { header: 'ACHIEVEMENT · MILESTONES', title: '.quest achievements', description: 'Lihat achievement terbuka, rarity, dan milestone berikutnya.', id: '.quest achievements' },
            { header: 'WORK CHAIN · 4 STEPS', title: '.quest chain', description: 'Pantau urutan COMMAND, AI, GAME, CLAIM dan batas waktunya.', id: '.quest chain' },
            { header: 'REWARD · LEDGER', title: '.quest rewards', description: 'Periksa ledger reward, XP, coins, points, dan pengiriman tertunda.', id: '.quest rewards' },
            { header: 'PLAYER · LIFETIME STATS', title: '.quest stats', description: 'Buka statistik lifetime, aktivitas, kemenangan, dan kontribusi.', id: '.quest stats' }
          ]
        },
        {
          title: '03 · COMMUNITY & HELP',
          highlight_label: 'Komunitas',
          rows: [
            { header: 'GROUP · LEADERBOARD', title: '.quest group', description: 'Buka leaderboard kontribusi komunitas pada grup aktif.', id: '.quest group' },
            { header: 'GUIDE · COMMANDS', title: '.quest help', description: 'Baca panduan Quest Journal dan seluruh subperintah.', id: '.quest help' }
          ]
        }
      ]
    })
  };
}

function rarityLabel(rarity) {
  return String(rarity || 'COMMON').toUpperCase();
}

export default {
  name: 'quest',
  aliases: ['quests', 'mission', 'missions'],
  category: 'GAME',
  usage: '[daily|weekly|achievements|chain|group|rewards|stats|catalog|help]',
  description: 'Quest Journal terstruktur: misi harian/mingguan, achievement, work chain, kontribusi komunitas, dan riwayat reward.',
  capabilities: ['database-heavy', 'performance'],
  complexity: 4,
  freeEnergy: true,

  async execute(ctx) {
    const action = String(ctx.args?.[0] || 'overview').toLowerCase();
    const subAction = String(ctx.args?.[1] || '').toLowerCase();
    const engine = ctx.app.questEngine;
    const overview = await engine.getOverview(ctx.senderId);

    if (['help', 'bantuan'].includes(action)) {
      return ctx.reply([
        '*QUEST JOURNAL · COMMAND GUIDE*',
        '.quest — ringkasan progression',
        '.quest daily — misi harian',
        '.quest weekly — misi mingguan',
        '.quest achievements — pencapaian dan target berikutnya',
        '.quest chain — rangkaian command → AI → game → claim',
        '.quest group — leaderboard kontribusi mingguan (khusus grup)',
        '.quest group all — leaderboard kontribusi lifetime',
        '.quest rewards — riwayat reward dan antrean tertunda',
        '.quest stats — statistik aktivitas lifetime',
        '.quest catalog daily — katalog kandidat misi harian',
        '.quest catalog weekly — katalog kandidat misi mingguan',
        '',
        'Progress misi dihitung otomatis dari aktivitas yang tervalidasi. Reward dikirim otomatis saat target tercapai.'
      ].join('\n'), { footer: QUEST_MENU_FOOTER, nativeButtons: [questListButton()] });
    }

    if (['daily', 'harian'].includes(action)) {
      return ctx.reply(formatPeriod('DAILY QUESTS', overview.daily, overview.dailySummary).join('\n\n'), {
        footer: QUEST_MENU_FOOTER,
        nativeButtons: [questListButton()]
      });
    }

    if (['weekly', 'mingguan'].includes(action)) {
      return ctx.reply(formatPeriod('WEEKLY QUESTS', overview.weekly, overview.weeklySummary).join('\n\n'), {
        footer: QUEST_MENU_FOOTER,
        nativeButtons: [questListButton()]
      });
    }

    if (['achievement', 'achievements', 'badge'].includes(action)) {
      const unlocked = overview.achievements.slice(-10).reverse();
      const targets = overview.achievementProgress
        .filter(item => !item.unlocked)
        .sort((left, right) => (RARITY_ORDER[left.rarity] ?? 9) - (RARITY_ORDER[right.rarity] ?? 9)
          || (right.progress / right.goal) - (left.progress / left.goal))
        .slice(0, 8);
      const lines = [
        '*ACHIEVEMENT ARCHIVE*',
        'Unlocked: ' + overview.achievements.length + '/' + overview.achievementProgress.length,
        '',
        '*UNLOCKED*',
        ...(unlocked.length
          ? unlocked.map(item => '◆ *' + item.title + '* [' + rarityLabel(item.rarity) + ']\n  ' + (item.description || 'Achievement unlocked.'))
          : ['Belum ada achievement yang terbuka.']),
        '',
        '*NEXT MILESTONES*',
        ...(targets.length
          ? targets.map(item => '◇ *' + item.title + '* [' + rarityLabel(item.rarity) + '] — ' + item.progress + '/' + item.goal)
          : ['Seluruh achievement telah terbuka.'])
      ];
      return ctx.reply(lines.join('\n'), { footer: QUEST_MENU_FOOTER, nativeButtons: [questListButton()] });
    }

    if (['chain', 'workchain', 'work-chain'].includes(action)) {
      const chain = overview.workChain;
      const labels = ['Command', 'AI', 'Game', 'Claim'];
      const lines = [
        '*WORK CHAIN PROTOCOL*',
        'Urutan wajib: COMMAND → AI → GAME → CLAIM',
        '',
        ...labels.map((label, index) => {
          const completed = chain.steps[index] === ['command', 'ai', 'game', 'claim'][index];
          const current = index === chain.steps.length && chain.steps.length < 4;
          return (completed ? '✓ ' : current ? '› ' : '· ') + label;
        }),
        '',
        'Progress: ' + chain.steps.length + '/4 (' + chain.percent + '%)',
        'Tahap berikutnya: ' + (chain.nextStep || 'command').toUpperCase(),
        chain.remainingMs > 0
          ? 'Sisa waktu: ' + Math.ceil(chain.remainingMs / 3600000) + ' jam'
          : 'Status: menunggu aktivitas pertama',
        'Total rangkaian selesai: ' + overview.allTime.workChains,
        'Bonus rangkaian maksimal satu kali per hari.'
      ];
      return ctx.reply(lines.join('\n'), { footer: QUEST_MENU_FOOTER, nativeButtons: [questListButton()] });
    }

    if (['group', 'community'].includes(action)) {
      if (!ctx.group) return ctx.reply('Leaderboard kontribusi hanya tersedia di dalam grup.', {
        footer: QUEST_MENU_FOOTER,
        nativeButtons: [questListButton()]
      });
      const scope = ['daily', 'weekly', 'all', 'lifetime'].includes(subAction) ? subAction : 'weekly';
      const normalizedScope = scope === 'all' || scope === 'lifetime' ? 'allTime' : scope;
      const title = normalizedScope === 'daily' ? 'HARI INI' : normalizedScope === 'weekly' ? 'MINGGU INI' : 'LIFETIME';
      const [stats, leaders] = await Promise.all([
        engine.getGroupStats(ctx.chatId),
        engine.getGroupLeaderboard(ctx.chatId, 10, normalizedScope)
      ]);
      const users = ctx.app.databases.get('users');
      const ranking = leaders.length
        ? leaders.map((item, index) => {
          const user = users.get(item.id, {});
          const name = String(user.name || user.notify || ('Member ' + (index + 1))).replace(/[\r\n]/g, ' ').slice(0, 28);
          return (index + 1) + '. ' + name + ' — ' + item.contributions + (normalizedScope !== 'allTime' ? ' · total ' + item.allTime : '');
        })
        : ['Belum ada kontribusi tercatat.'];
      return ctx.reply([
        '*COMMUNITY CONTRIBUTION BOARD*',
        'Periode: ' + title,
        'Total grup: ' + stats.totalContributions,
        'Kontributor unik: ' + stats.uniqueContributors,
        'Hari ini: ' + (stats.daily?.count || 0) + ' · Minggu ini: ' + (stats.weekly?.count || 0),
        '',
        '*TOP CONTRIBUTORS*',
        ...ranking
      ].join('\n'), { footer: QUEST_MENU_FOOTER, nativeButtons: [questListButton()] });
    }

    if (['reward', 'rewards', 'history'].includes(action)) {
      const history = overview.rewardHistory.slice(0, 12);
      const lines = [
        '*REWARD TRANSACTION LOG*',
        'Pending delivery: ' + overview.pendingRewardCount,
        'Reward tercatat: ' + overview.rewardHistory.length,
        '',
        '*RECENT REWARDS*',
        ...(history.length
          ? history.map(item => {
            const date = new Date(item.deliveredAt).toLocaleString('id-ID', { timeZone: ctx.app.config.timezone || 'Asia/Jakarta' });
            return '• ' + item.kind + ' · ' + item.name + '\n  +' + item.xp + ' XP · +' + item.coins + ' coins · +' + item.points + ' points · ' + date
              + (item.duplicate ? ' · deduplicated' : '');
          })
          : ['Belum ada transaksi reward.']),
        '',
        'Reward tertunda akan dicoba kembali saat Quest Journal dibuka atau aktivitas quest berikutnya tercatat.'
      ];
      return ctx.reply(lines.join('\n'), { footer: QUEST_MENU_FOOTER, nativeButtons: [questListButton()] });
    }

    if (['stats', 'statistics'].includes(action)) {
      const total = overview.allTime;
      return ctx.reply([
        '*PLAYER QUEST STATISTICS*',
        'Total aktivitas: ' + total.tasks,
        'Perintah berhasil: ' + total.commands,
        'Interaksi AI: ' + total.ai,
        'Pertandingan selesai: ' + total.games,
        'Kemenangan: ' + total.gameWins,
        'Item diklaim: ' + total.claims,
        'Kontribusi komunitas: ' + total.groupContributions,
        'Jenis perintah unik: ' + total.uniqueCommands.length,
        '',
        'Quest diselesaikan: ' + total.questCompletions,
        'Perfect daily: ' + total.dailyPerfects,
        'Perfect weekly: ' + total.weeklyPerfects,
        'Work chain selesai: ' + total.workChains
      ].join('\n'), { footer: QUEST_MENU_FOOTER, nativeButtons: [questListButton()] });
    }

    if (['catalog', 'list'].includes(action)) {
      const catalog = engine.constructor.getCatalog();
      const type = subAction === 'weekly' ? 'weekly' : 'daily';
      const items = catalog[type];
      return ctx.reply([
        '*QUEST CATALOG · ' + type.toUpperCase() + '*',
        'Kandidat tersedia: ' + items.length + ' · dipilih aktif: 3',
        '',
        ...items.map((item, index) => (index + 1) + '. *' + item.title + '* — ' + item.goal + ' ' + item.metric + '\n   ' + item.difficulty + ' · ' + (CATEGORY_LABELS[item.category] || item.category.toUpperCase()) + '\n   ' + item.description)
      ].join('\n'), { footer: QUEST_MENU_FOOTER, nativeButtons: [questListButton()] });
    }

    const chain = overview.workChain;
    const nextTargets = overview.achievementProgress
      .filter(item => !item.unlocked)
      .sort((left, right) => (RARITY_ORDER[left.rarity] ?? 9) - (RARITY_ORDER[right.rarity] ?? 9)
        || (right.progress / right.goal) - (left.progress / left.goal))
      .slice(0, 3);
    const lines = [
      '*OCARLIZ QUEST JOURNAL*',
      'Player: ' + ctx.senderName,
      'Timezone: ' + (ctx.app.config.timezone || 'Asia/Jakarta'),
      '',
      ...formatPeriod('DAILY · ' + overview.dailySummary.completed + '/' + overview.dailySummary.total, overview.daily, overview.dailySummary),
      '',
      ...formatPeriod('WEEKLY · ' + overview.weeklySummary.completed + '/' + overview.weeklySummary.total, overview.weekly, overview.weeklySummary),
      '',
      '*WORK CHAIN*',
      chain.steps.length + '/4 · next: ' + chain.nextStep.toUpperCase() + ' · total: ' + overview.allTime.workChains,
      '',
      '*ACHIEVEMENT PROGRESS*',
      'Unlocked: ' + overview.achievements.length + '/' + overview.achievementProgress.length,
      ...(nextTargets.length ? nextTargets.map(item => '◇ ' + item.title + ' — ' + item.progress + '/' + item.goal) : ['Semua achievement terbuka.']),
      '',
      '*LIFETIME*',
      'Quest selesai: ' + overview.allTime.questCompletions,
      'Kontribusi grup: ' + overview.allTime.groupContributions,
      'Pending reward: ' + overview.pendingRewardCount
    ];

    if (ctx.group) {
      const top = await engine.getGroupLeaderboard(ctx.chatId, 5, 'weekly');
      lines.push('', '*TOP KONTRIBUTOR MINGGU INI*',
        ...(top.length
          ? top.map((item, index) => {
            const user = ctx.app.databases.get('users').get(item.id, {});
            return (index + 1) + '. ' + String(user.name || ('Member ' + (index + 1))).slice(0, 28) + ' — ' + item.contributions;
          })
          : ['Belum ada data kontribusi.']));
    }

    let dashboardImage = null;
    try {
      if (typeof ctx.app.canvas?.questJournal === 'function') {
        dashboardImage = await ctx.app.canvas.questJournal({
          name: ctx.senderName,
          timezone: ctx.app.config.timezone || 'Asia/Jakarta',
          daily: overview.daily,
          weekly: overview.weekly,
          dailySummary: overview.dailySummary,
          weeklySummary: overview.weeklySummary,
          achievementProgress: nextTargets,
          unlockedAchievementCount: overview.achievements.length,
          totalAchievementCount: overview.achievementProgress.length,
          workChain: chain,
          allTime: overview.allTime
        });
      }
    } catch (error) {
      ctx.app.logger?.warn?.({ err: error, userId: ctx.senderId }, 'Quest dashboard render failed; continuing with text overview');
    }

    const overviewText = lines.join('\n') + '\n\nOCARLIZ BOT · LIVE PROGRESSION SNAPSHOT';
    return ctx.reply(
      dashboardImage
        ? overviewText
        : overviewText + '\nVisual dashboard tidak tersedia pada runtime ini.',
      {
        ...(dashboardImage ? { image: dashboardImage } : {}),
        cta: false,
        footer: QUEST_MENU_FOOTER,
        nativeButtons: [questListButton()]
      }
    );
  }
};
