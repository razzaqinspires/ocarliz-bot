const RARITY_ORDER = { MYTHIC: 0, LEGENDARY: 1, EPIC: 2, RARE: 3, UNCOMMON: 4, COMMON: 5 };

function navigationButton() {
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Achievement · Player Systems',
      sections: [{
        title: 'PROGRESSION NAVIGATION',
        rows: [
          { title: 'Quest Journal', description: 'Daily, weekly, work chain, dan reward ledger.', id: '.quest' },
          { title: 'Inventory', description: 'Item collection, equipment, buff, dan cooldown.', id: '.inventory' },
          { title: 'Profile', description: 'Player level, rank, energy, dan coins.', id: '.profile' },
          { title: 'Loadout', description: 'Profile cosmetics dan skin.', id: '.loadout' },
          { title: 'Leaderboard', description: 'Player XP ranking.', id: '.leaderboard' },
          { title: 'Character UI', description: 'Character gear dan placeholder preview.', id: '.character' }
        ]
      }]
    })
  };
}

export default {
  name: 'achievement',
  aliases: ['achievements', 'ach'],
  category: 'GAME',
  usage: '',
  description: 'Shortcut ke Achievement Archive di Quest Engine yang sama.',
  capabilities: ['database-heavy'],
  complexity: 2,
  async execute(ctx) {
    const overview = await ctx.app.questEngine.getOverview(ctx.senderId);
    const unlocked = (overview.achievements || []).slice(-10).reverse();
    const targets = (overview.achievementProgress || [])
      .filter(item => !item.unlocked)
      .sort((a, b) => (RARITY_ORDER[String(a.rarity || '').toUpperCase()] ?? 9) - (RARITY_ORDER[String(b.rarity || '').toUpperCase()] ?? 9)
        || (Number(b.progress || 0) / Math.max(1, Number(b.goal) || 1)) - (Number(a.progress || 0) / Math.max(1, Number(a.goal) || 1)))
      .slice(0, 8);
    return ctx.reply([
      '*ACHIEVEMENT ARCHIVE*',
      'Unlocked: ' + unlocked.length + '/' + (overview.achievementProgress || []).length,
      '',
      '*UNLOCKED*',
      ...(unlocked.length ? unlocked.map(item => '◆ *' + item.title + '* [' + String(item.rarity || 'COMMON').toUpperCase() + ']\n  ' + (item.description || 'Achievement unlocked.')) : ['Belum ada achievement yang terbuka.']),
      '',
      '*NEXT MILESTONES*',
      ...(targets.length ? targets.map(item => '◇ *' + item.title + '* [' + String(item.rarity || 'COMMON').toUpperCase() + '] — ' + item.progress + '/' + item.goal) : ['Seluruh achievement telah terbuka.']),
      '',
      'Achievement menggunakan Quest Engine yang sama; tidak ada database achievement duplikat.'
    ].join('\n'), {
      nativeButtons: [navigationButton()],
      quickReplies: [{ text: 'Quest Journal', id: '.quest achievements' }],
      footer: 'OCARLIZ BOT · ACHIEVEMENT ARCHIVE'
    });
  }
};
