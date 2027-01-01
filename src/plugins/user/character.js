import { getProgression } from '../../systems/progression/index.js';

function characterNavigation() {
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Character · Player Center',
      sections: [{
        title: 'PLAYER SYSTEMS',
        rows: [
          { title: 'Inventory', description: 'Item drop, equipment, buff, side effect, dan cooldown.', id: '.inventory' },
          { title: 'Achievement', description: 'Pencapaian dan milestone berikutnya.', id: '.achievement' },
          { title: 'Profile Loadout', description: 'Skin profil dan kosmetik.', id: '.loadout' },
          { title: 'Player Profile', description: 'Level, rank, XP, dan informasi pemain.', id: '.profile' },
          { title: 'Leaderboard', description: 'Peringkat XP pemain.', id: '.leaderboard' }
        ]
      }]
    })
  };
}

export default {
  name: 'character',
  aliases: ['char'],
  category: 'GAME',
  usage: '',
  description: 'Character UI pemain dengan gear dan atribut; model karakter 3D masih placeholder.',
  capabilities: ['database-heavy', 'render'],
  complexity: 2,
  async execute(ctx) {
    const state = ctx.app.inventory.getCharacterState(ctx.senderId);
    const user = ctx.app.databases.get('users').get(ctx.senderId, ctx.user || {});
    const progression = getProgression(Number(user.xp || 0));
    const image = await ctx.app.featureCanvas.characterCard({
      playerName: ctx.senderName,
      level: progression.level,
      rank: progression.rank,
      xp: Number(user.xp || 0),
      stats: state.stats,
      equipped: state.equipped,
      modifiers: state.modifiers
    });
    const slots = Object.entries(state.equipped).map(([slot, item]) => slot.toUpperCase() + ': ' + (item?.name || '—'));
    return ctx.reply([
      '*OCARLIZ BOT · CHARACTER UI*',
      'Player: ' + ctx.senderName,
      'Level ' + progression.level + ' · Rank ' + progression.rank + ' · XP ' + Number(user.xp || 0).toLocaleString('id-ID'),
      '',
      '*EQUIPPED CHARACTER GEAR*',
      ...slots,
      '',
      '*CHARACTER ATTRIBUTES · PREVIEW*',
      'Power: ' + state.stats.power + ' · Defense: ' + state.stats.defense,
      'Vitality: ' + state.stats.vitality + ' · Luck: ' + state.stats.luck,
      '',
      '*REWARD MODIFIERS*',
      'XP ' + (state.modifiers.xpPct > 0 ? '+' : '') + state.modifiers.xpPct + '% · Coins ' + (state.modifiers.coinsPct > 0 ? '+' : '') + state.modifiers.coinsPct + '% · Points ' + (state.modifiers.pointsPct > 0 ? '+' : '') + state.modifiers.pointsPct + '%',
      '',
      'MODEL STATUS: PLACEHOLDER. Identitas, gear, dan atribut dibaca dari data pemain; model 3D, animasi, dan combat renderer belum diimplementasikan.'
    ].join('\n'), {
      image,
      nativeButtons: [characterNavigation()],
      quickReplies: [{ text: 'Open Inventory', id: '.inventory' }],
      footer: 'OCARLIZ BOT · CHARACTER DATA PREVIEW · MODEL PLACEHOLDER'
    });
  }
};
