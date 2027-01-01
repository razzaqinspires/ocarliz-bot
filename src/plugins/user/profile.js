import { getProgression } from '../../systems/progression/index.js';
import { getRelationshipProfile } from '../../systems/relationship/engine.js';

const TYPES = [1, 2, 3, 4, 5];
const usage = prefix => [
  '*PROFILE SKIN CONTROL*',
  prefix + 'profile',
  prefix + 'profile skin list [type]',
  prefix + 'profile skin set <type> <nomor|id>',
  prefix + 'profile skin reset',
  '',
  'Type 1 Classic · Type 2 Landscape · Type 3 Split Citadel',
  'Type 4 Orbital Center · Type 5 Command Deck'
].join('\n');

export async function resolveAvatarUrl(ctx) {
  const serialized = ctx.serialized || {};
  const toPhoneJid = value => {
    if (typeof value !== 'string' || !value.trim()) return null;
    const input = value.trim().replace(/:\d+@/, '@');
    if (input.endsWith('@s.whatsapp.net')) return input;
    if (input.includes('@')) return null;
    const digits = input.replace(/\D/g, '');
    return /^\d{7,15}$/.test(digits) ? digits + '@s.whatsapp.net' : null;
  };

  const candidates = [
    serialized.isEbot ? ctx.sock.user?.id : null,
    ctx.sock.user?.phoneNumber,
    serialized.senderPn,
    serialized.senderPnNumber,
    serialized.senderAlternate,
    ctx.senderId
  ].map(toPhoneJid).filter(Boolean);

  // LIDs are used only as lookup keys for Baileys' verified mapping. They are
  // never passed to profilePictureUrl or exposed as canonical sender identity.
  const lid = serialized.senderLid
    || (String(ctx.senderId || '').endsWith('@lid') ? ctx.senderId : null);
  if (lid) {
    let mapped = null;
    try {
      const stored = ctx.app.databases.get('jid-mappings')?.get?.(lid);
      mapped = toPhoneJid(stored?.pn || stored?.phoneNumber || '');
    } catch { /* Fall back to Baileys' mapping cache. */ }
    if (!mapped && ctx.sock.signalRepository?.lidMapping?.getPNForLID) {
      try {
        mapped = toPhoneJid(await ctx.sock.signalRepository.lidMapping.getPNForLID(lid));
      } catch { /* Use generated avatar fallback when no PN is available. */ }
    }
    if (mapped) candidates.unshift(mapped);
  }

  for (const jid of [...new Set(candidates)]) {
    for (const imageType of ['image', 'preview']) {
      try {
        const url = await ctx.sock.profilePictureUrl(jid, imageType);
        if (typeof url === 'string' && /^https?:\/\//i.test(url)) return url;
      } catch {
        // Try the next verified PN before using the generated avatar fallback.
      }
    }
  }
  return null;
}

export default {
  name: 'profile',
  aliases: ['me', 'profil'],
  category: 'USER',
  usage: '[skin list|skin set <type> <nomor>|skin reset]',
  description: 'Profil visual dengan lima keluarga template, progression, wallet, dan AI relationship.',
  capabilities: ['render', 'database-heavy'],
  complexity: 3,
  async execute(ctx) {
    const user = ctx.user;
    const args = Array.isArray(ctx.args) ? ctx.args.map(String) : [];
    const prefix = ctx.prefix || '.';

    if ((args[0] || '').toLowerCase() === 'skin') {
      const action = (args[1] || 'list').toLowerCase();
      if (action === 'reset') {
        const result = await ctx.app.store.equip(ctx.senderId, 'T1-01', null, ctx.senderName);
        return ctx.reply('Preferensi skin dikembalikan ke starter skin ' + result.item.name + '.');
      }
      if (action === 'list') {
        const type = args[2] ? Number(args[2]) : null;
        if (type !== null && !TYPES.includes(type)) return ctx.reply(usage(prefix));
        await ctx.app.store.ensureUser(ctx.senderId, ctx.senderName);
        const owned = new Set(await ctx.app.store.ownedSkus(ctx.senderId));
        const skins = await ctx.app.store.catalog();
        const filtered = type === null ? skins : skins.filter(item => item.type === type);
        if (!filtered.length) return ctx.reply('Aset profil belum terpasang. Jalankan profile:assets:install.');
        const groups = type === null ? TYPES.map(t => ({ type: t, skins: filtered.filter(x => x.type === t) })).filter(x => x.skins.length) : [{ type, skins: filtered }];
        const lines = ['*PROFILE SKIN CATALOG*'];
        for (const group of groups) {
          lines.push('', '*TYPE ' + group.type + '*');
          group.skins.forEach(item => lines.push(
            (owned.has(item.sku) ? '✓ ' : '• ') + item.sku + ' ' + item.name
            + ' · ' + (owned.has(item.sku) ? 'DIMILIKI' : item.priceLabel)
          ));
        }
        lines.push('', 'Aktif: Type ' + (user.profileSkinType || 1) + ' · ' + (user.profileSkinId || 'default'));
        lines.push('Gunakan .loadout untuk memasang skin yang sudah dimiliki.');
        return ctx.reply(lines.join('\n'));
      }
      if (action === 'set') {
        const type = Number(args[2]);
        const selection = args[3] || '1';
        if (!TYPES.includes(type)) return ctx.reply(usage(prefix));
        const result = await ctx.app.store.equip(ctx.senderId, type, Number(selection), ctx.senderName);
        return ctx.reply('Skin dipasang: *' + result.item.sku + ' · ' + result.item.name + '*.' + (result.item.animated ? ' GIF aktif.' : ' PNG aktif.') + ' Gunakan .profile untuk melihatnya.');
      }
      return ctx.reply(usage(prefix));
    }

    await ctx.app.store.ensureUser(ctx.senderId, ctx.senderName);
    // Refresh after ensureUser so the card renders the latest persisted state.
    const profileUser = ctx.app.databases.get('users').get(ctx.senderId, user) || user;
    const progression = getProgression(profileUser.xp || 0);
    const relationship = getRelationshipProfile(profileUser);
    const wallet = ctx.app.databases.get('economy').get(ctx.senderId, { coins: 0 });
    const commandHits = Object.values(profileUser.commandHits || {}).reduce((sum, value) => sum + Number(value || 0), 0);
    const premium = ctx.app.premium.getStatus(ctx.senderId);
    const avatarUrl = await resolveAvatarUrl(ctx);
    const currentXp = Number(progression.currentXp || 0);
    const requiredXp = Number(progression.nextLevelXp || 1);
    const equippedType = Number(profileUser.profileSkinType || 1);
    const equippedId = String(profileUser.profileSkinId || '');
    const equippedSkin = (await ctx.app.store.catalog()).find(item =>
      item.type === equippedType && (item.id === equippedId || String(item.number) === equippedId)
    );
    const visibleJid = ctx.serialized?.isEbot
      ? String(ctx.sock.user?.id || ctx.senderId).replace(/:\d+@/, '@')
      : (ctx.serialized?.senderPn || ctx.senderId);
    const profile = {
      type: equippedType,
      skinSelection: profileUser.profileSkinId || 1,
      skinTier: equippedSkin?.tier || 'STARTER',
      skinName: equippedSkin?.name || 'Default',
      name: profileUser.name || ctx.senderName || 'User',
      jid: visibleJid,
      avatarUrl,
      fontFamily: profileUser.profileFont || 'inter',
      level: progression.level,
      rank: progression.rank,
      role: progression.role,
      totalXp: Number(profileUser.xp || 0),
      currentXp,
      requiredXp,
      progress: progression.progress,
      energy: Number(profileUser.energy || 0),
      coins: Number(wallet.coins || 0),
      points: Number(profileUser.points || 0),
      commandHits,
      messages: Number(profileUser.totalMessages || 0),
      closeness: relationship.closeness,
      relationship: relationship.level,
      mood: relationship.mood,
      premiumStatus: premium.active ? 'PREMIUM' : 'FREE',
      premiumRemaining: premium.active ? premium.remainingLabel : '—',
      premiumExpiry: premium.active && premium.expiresAt
        ? new Date(premium.expiresAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : '—',
      warnings: Number(profileUser.warnings || 0),
      warningLimit: 5
    };

    const body = [
      '*' + profile.name + ' — PROFILE*', '',
      '*PROGRESSION*',
      'Rank: ' + progression.rank,
      'Progression title: ' + progression.role,
      'Level: ' + progression.level,
      'XP: ' + profile.totalXp.toLocaleString('id-ID'),
      'Progress: ' + progression.progress + '% menuju level berikutnya', '',
      '*RESOURCES*',
      'Energy: ' + profile.energy.toFixed(2) + '%',
      'Coins: ' + profile.coins.toLocaleString('id-ID'),
      'Points: ' + profile.points.toLocaleString('id-ID'), '',
      '*ACTIVITY*',
      'Command usage: ' + commandHits,
      'Messages: ' + profile.messages.toLocaleString('id-ID'), '',
      '*AI RELATIONSHIP*',
      'Closeness: ' + relationship.closeness,
      'Relationship level: ' + relationship.level,
      'Mood: ' + relationship.mood, '',
      '*PREMIUM MEMBERSHIP*',
      'Status: ' + profile.premiumStatus,
      'Sisa waktu: ' + profile.premiumRemaining,
      'Berakhir: ' + profile.premiumExpiry, '',
      '*ACCOUNT SAFETY*',
      'Warnings: ' + profile.warnings + ' / ' + profile.warningLimit,
      '',
      'Skin: Type ' + profile.type + ' · ' + (profileUser.profileSkinId || 'default'),
      'OCARLIZ BOT  •  PLAYER IDENTITY'
    ].join('\n');

    try {
      const rendered = await ctx.app.canvas.profileCard(profile);
      if (rendered.kind === 'video') {
        await ctx.sock.sendMessage(ctx.chatId, {
          video: rendered.buffer, gifPlayback: true, mimetype: 'video/mp4',
          caption: body
        }, { quoted: ctx.message });
      } else {
        await ctx.reply(body, {
          image: rendered.buffer,
          footer: 'OCARLIZ BOT  •  PLAYER IDENTITY',
          quickReplies: [
            { text: 'Skin catalog', id: '.profile skin list' },
            { text: 'Refresh profile', id: '.profile' }
          ]
        });
      }
    } catch (error) {
      ctx.app.logger.error({ err: error, user: ctx.senderId, profileType: profile.type }, 'Profile renderer failed');
      await ctx.reply('Profile renderer gagal: ' + String(error.message || error) + '\nPastikan assets/profile sudah dipasang dan FFmpeg tersedia untuk skin GIF.');
    }
  }
};
