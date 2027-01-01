import { getProgression } from '../../systems/progression/index.js';

const FUTURE_SYSTEMS = [
  { key: 'world', title: 'World Exploration', description: 'Open world map, regions, travel, and discovery events.' },
  { key: 'dungeon', title: 'Dungeons & Raids', description: 'Party instances, boss encounters, and seasonal raids.' },
  { key: 'guild', title: 'Guild & Factions', description: 'Guild membership, reputation, contribution, and shared goals.' },
  { key: 'battle', title: 'Combat & PvP', description: 'Turn-based combat, arena ranking, and player duels.' },
  { key: 'crafting', title: 'Crafting & Equipment', description: 'Gathering, recipes, crafting tiers, and equipment bonuses.' },
  { key: 'companion', title: 'Companions & Bonds', description: 'Recruitment, affinity, party slots, and companion progression.' }
];

function hubButtons() {
  return [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'RPG World · Player Hub',
      sections: [
        {
          title: '01 · CONNECTED FOUNDATIONS',
          highlight_label: 'AVAILABLE NOW',
          rows: [
            { header: 'CHARACTER · PLAYER DATA', title: 'Character Profile', description: 'Lihat identitas, level, rank, XP, dan statistik pemain.', id: '.profile' },
            { header: 'QUEST · PROGRESSION ENGINE', title: 'Quest Journal', description: 'Buka misi harian, mingguan, achievement, dan reward.', id: '.quest' },
            { header: 'EQUIPMENT · LOADOUT', title: 'Profile Loadout', description: 'Kelola kosmetik, skin, dan tampilan pemain.', id: '.loadout' },
            { header: 'RANKING · COMMUNITY', title: 'Leaderboard', description: 'Lihat peringkat XP pemain dan aktivitas command.', id: '.leaderboard' },
            { header: 'MARKET · PLAYER STORE', title: 'Player Store', description: 'Jelajahi item kosmetik dan starter pack.', id: '.store' }
          ]
        },
        {
          title: '02 · RPG SYSTEM ROADMAP',
          highlight_label: 'PLACEHOLDER · TEAM BUILD',
          rows: FUTURE_SYSTEMS.map(item => ({
            header: 'UPCOMING · ' + item.key.toUpperCase(),
            title: item.title,
            description: item.description,
            id: '.rpg ' + item.key
          }))
        }
      ]
    })
  }];
}

export default {
  name: 'rpg',
  aliases: ['rpgworld', 'worldrpg'],
  category: 'GAME',
  usage: '[world|dungeon|guild|battle|crafting|companion]',
  description: 'Pusat RPG OCARLIZ yang menghubungkan progression, quest, profile, loadout, dan leaderboard.',
  capabilities: ['render', 'database-heavy'],
  complexity: 2,
  async execute(ctx) {
    const action = String(ctx.args[0] || 'home').toLowerCase();
    const selected = FUTURE_SYSTEMS.find(item => item.key === action);
    if (selected) {
      return ctx.reply([
        '*RPG WORLD · MODULE PLACEHOLDER*',
        selected.title,
        '',
        selected.description,
        '',
        'Status: MENUNGGU IMPLEMENTASI TIM GAME.',
        'Navigasi RPG tetap menggunakan satu command utama: .rpg',
        '',
        'Foundation yang tersedia: .profile · .quest · .loadout · .leaderboard'
      ].join('\n'), {
        nativeButtons: hubButtons(),
        quickReplies: [{ text: 'Player Center', id: '.menu' }],
        footer: 'OCARLIZ RPG · ROADMAP MODULE'
      });
    }

    const profile = ctx.user || ctx.app.databases.get('users').get(ctx.senderId, {});
    const progress = getProgression(Number(profile.xp || 0));
    const premium = ctx.app.premium.getStatus(ctx.senderId);
    let image = null;
    try {
      image = await ctx.app.featureCanvas.rpgCard({
        playerName: ctx.senderName,
        level: progress.level,
        rank: progress.rank,
        xp: Number(profile.xp || 0),
        premium: premium.active
      });
    } catch (error) {
      ctx.app.logger.warn({ err: error }, 'RPG hub card rendering failed');
    }

    return ctx.reply([
      '*OCARLIZ RPG WORLD · PLAYER HUB*',
      'Pemain: ' + ctx.senderName,
      'Level: ' + progress.level + ' · Rank: ' + progress.rank,
      'XP: ' + Number(profile.xp || 0).toLocaleString('id-ID'),
      'Premium: ' + (premium.active ? 'ACTIVE' : 'FREE'),
      '',
      'RPG World masih dalam tahap pembangunan bersama tim game.',
      'Fondasi yang sudah terhubung: Player Profile, Quest Journal, Loadout, Store, dan Leaderboard.',
      'Pilih modul yang tersedia atau lihat roadmap pada daftar interaktif.',
      '',
      'OCARLIZ BOT · RPG WORLD FOUNDATION'
    ].join('\n'), {
      ...(image ? { image } : {}),
      nativeButtons: hubButtons(),
      quickReplies: [
        { text: 'Quest Journal', id: '.quest' },
        { text: 'Player Profile', id: '.profile' }
      ],
      footer: 'OCARLIZ RPG · FOUNDATION CONNECTED · WORLD CONTENT PENDING'
    });
  }
};
