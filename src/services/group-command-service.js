import { randomBytes } from 'node:crypto';
import { safeMentionJid, resolveParticipantIdentity, isGroupJid } from '../utils/jid.js';

const MAX_MUTATION_TARGETS = 10;
const MAX_DM_TARGETS = 10;
const DM_DELAY_MS = 300;
const GROUP_FOOTER = 'OCARLIZ BOT · GROUP OPERATIONS';

export function groupToolsButton() {
  const rows = [
    { header: 'MEMBERSHIP · JOIN', title: '.add', description: 'Tambahkan anggota melalui mention atau reply.', id: '.add' },
    { header: 'MEMBERSHIP · REMOVE', title: '.kick', description: 'Keluarkan anggota melalui mention atau reply.', id: '.kick' },
    { header: 'ROLE · ADMIN', title: '.promote', description: 'Promosikan anggota menjadi admin grup.', id: '.promote' },
    { header: 'ROLE · MEMBER', title: '.demote', description: 'Turunkan admin menjadi anggota biasa.', id: '.demote' },
    { header: 'INVITE · SECURITY', title: '.revoke', description: 'Cabut tautan undangan lama dan buat tautan baru.', id: '.revoke' },
    { header: 'MENTIONS · STANDARD', title: '.tagall', description: 'Tampilkan mention anggota satu per satu.', id: '.tagall' },
    { header: 'MENTIONS · COMPACT', title: '.tagallv2', description: 'Tampilkan label @semua dengan mention metadata anggota.', id: '.tagallv2' },
    { header: 'PRIVATE · INDIVIDUAL', title: '.tagallv3', description: 'Kirim pesan berbeda melalui DM terpisah ke anggota yang dipilih.', id: '.tagallv3' }
  ];
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Group Admin · Operations',
      sections: [{
        title: '01 · MEMBERSHIP & MODERATION',
        highlight_label: 'ADMIN TOOLS · GROUP',
        rows
      }]
    })
  };
}

function aliasSet(value, mappings) {
  const identity = resolveParticipantIdentity(value);
  const aliases = new Set([
    identity.jid,
    identity.pn,
    identity.lid,
    identity.alternate,
    typeof value === 'string' ? safeMentionJid(value) : null
  ].filter(Boolean));
  for (const alias of [...aliases]) {
    if (alias.endsWith('@lid')) {
      const mapped = mappings.get(alias);
      if (mapped?.pn) aliases.add(mapped.pn);
    } else if (alias.endsWith('@s.whatsapp.net')) {
      const reverse = mappings.get('pn:' + alias);
      for (const lid of reverse?.lids || []) aliases.add(lid);
    }
  }
  return aliases;
}

export function resolveGroupTargets(ctx, { requireMembers = true, includeQuoted = true } = {}) {
  if (!ctx.group || !isGroupJid(ctx.chatId)) {
    return { targets: [], error: 'Perintah ini hanya tersedia di grup.' };
  }
  const raw = [
    ...(Array.isArray(ctx.serialized?.mentions) ? ctx.serialized.mentions : []),
    ...(includeQuoted && ctx.serialized?.quoted?.senderId ? [ctx.serialized.quoted.senderId] : [])
  ];
  const mappings = ctx.app.databases.get('jid-mappings');
  const unique = [...new Set(raw.map(safeMentionJid).filter(Boolean))];
  if (!unique.length) {
    return { targets: [], error: 'Tag anggota atau reply pesan anggota yang dituju.' };
  }
  if (unique.length > MAX_MUTATION_TARGETS) {
    return { targets: [], error: 'Maksimal ' + MAX_MUTATION_TARGETS + ' target untuk satu operasi.' };
  }
  const participants = Array.isArray(ctx.group.participants) ? ctx.group.participants : [];
  const targets = [];
  for (const requestedJid of unique) {
    if (!requireMembers) {
      targets.push(requestedJid);
      continue;
    }
    const requestedAliases = aliasSet(requestedJid, mappings);
    const member = participants.find(participant => {
      const memberAliases = aliasSet(participant, mappings);
      return [...requestedAliases].some(alias => memberAliases.has(alias));
    });
    if (!member) continue;
    const identity = resolveParticipantIdentity(member);
    const jid = safeMentionJid(identity.pn || identity.lid || identity.jid || member.id);
    if (jid) targets.push(jid);
  }
  if (requireMembers && targets.length !== unique.length) {
    return {
      targets,
      error: 'Satu atau lebih target tidak terdaftar sebagai anggota grup aktif. Periksa mention atau sinkronisasi peserta.'
    };
  }
  return { targets };
}

export function botIsGroupAdmin(ctx) {
  const identities = [
    ctx.sock?.user?.id,
    ctx.sock?.user?.lid,
    ctx.sock?.user?.phoneNumber
  ].filter(Boolean);
  return Boolean(ctx.group && ctx.app.groups.isAdmin(ctx.group, ...identities));
}

export function groupCommandUrl(ctx) {
  const base = String(ctx.publicUrl || '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) return null;
  try {
    const url = new URL(base);
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())) return null;
    return url.origin + '/group-tools';
  } catch {
    return null;
  }
}

export async function replyGroupCommand(ctx, message, {
  mode = 'info',
  title = 'GROUP OPERATIONS',
  detail = '',
  mentions = [],
  quickReplies = [],
  nativeButtons = [groupToolsButton()],
  urlButtons
} = {}) {
  let image = null;
  try {
    image = await ctx.app.canvas.groupCommandCard({
      mode,
      title,
      groupName: ctx.group?.subject || 'WhatsApp Group',
      memberCount: ctx.group?.participantCount ?? ctx.group?.participants?.length ?? 0,
      detail
    });
  } catch (error) {
    ctx.app.logger?.warn?.({ err: error, mode }, 'Group command landscape card rendering failed');
  }
  const website = groupCommandUrl(ctx);
  return ctx.reply(message, {
    ...(image ? { image } : {}),
    footer: GROUP_FOOTER,
    nativeButtons,
    quickReplies: quickReplies.length ? quickReplies : [{ text: 'Group Tools', id: '.tagall' }],
    ...(urlButtons ? { urlButtons } : website ? { urlButtons: [{ text: 'Group Guide', url: website }] } : {}),
    ...(mentions.length ? { mentions } : {})
  });
}

export async function requireBotGroupAdmin(ctx) {
  if (!ctx.group || !isGroupJid(ctx.chatId)) {
    await ctx.reply('Perintah ini hanya tersedia di grup.');
    return false;
  }
  if (!ctx.isAdmin) {
    await ctx.reply('Operasi ini memerlukan admin grup atau owner bot.');
    return false;
  }
  if (!botIsGroupAdmin(ctx)) {
    await ctx.reply('Jadikan OCARLIZ BOT sebagai admin grup terlebih dahulu. Tanpa hak admin, WhatsApp menolak operasi ini.');
    return false;
  }
  return true;
}

export async function runGroupParticipantAction(ctx, action) {
  if (!await requireBotGroupAdmin(ctx)) return;
  const operation = action === 'kick' ? 'remove' : action;
  const requireMembers = operation !== 'add';
  const resolved = resolveGroupTargets(ctx, { requireMembers });
  if (resolved.error) {
    return replyGroupCommand(ctx, resolved.error, {
      mode: 'warning',
      title: 'TARGET VALIDATION',
      detail: 'Mention atau reply anggota yang akan diproses.'
    });
  }
  const targets = resolved.targets;
  if (!targets.length) return ctx.reply('Tidak ada target valid untuk operasi ini.');
  try {
    const response = await ctx.sock.groupParticipantsUpdate(ctx.chatId, targets, operation);
    const results = Array.isArray(response) ? response : response ? [response] : [];
    if (!results.length) {
      return replyGroupCommand(ctx, 'WhatsApp tidak mengembalikan status operasi. Periksa daftar anggota sebelum mengulang agar tidak terjadi tindakan ganda.', {
        mode: 'warning', title: 'ACTION STATUS UNKNOWN', detail: operation.toUpperCase()
      });
    }
    const successful = [];
    const failed = [];
    results.forEach((item, index) => {
      const status = Number(item?.status);
      const ok = !Number.isFinite(status) || status === 0 || (status >= 200 && status < 300);
      const jid = safeMentionJid(item?.jid) || targets[index];
      if (ok && jid) successful.push(jid);
      else failed.push({ jid, status: Number.isFinite(status) ? status : null });
    });
    if (successful.length) {
      await ctx.app.groups.updateParticipants(ctx.chatId, operation, successful);
    }
    const labels = {
      add: 'Penambahan anggota',
      remove: 'Pengeluaran anggota',
      promote: 'Promosi admin',
      demote: 'Penurunan role admin'
    };
    const statusLine = 'Berhasil: ' + successful.length + '/' + targets.length
      + (failed.length ? ' · Gagal: ' + failed.length : '');
    return replyGroupCommand(ctx, [
      '*GROUP MEMBER OPERATION*',
      'Aksi: ' + (labels[operation] || operation),
      'Grup: ' + (ctx.group.subject || 'WhatsApp Group'),
      statusLine,
      '',
      failed.length
        ? 'Beberapa target ditolak WhatsApp. Periksa privasi anggota dan status admin bot.'
        : 'Status operasi dikembalikan oleh WhatsApp dan cache anggota diperbarui.'
    ].join('\n'), {
      mode: failed.length ? 'warning' : 'success',
      title: labels[operation] || operation,
      detail: statusLine
    });
  } catch (error) {
    ctx.app.logger?.warn?.({ groupId: ctx.chatId, action: operation, targetCount: targets.length, code: error?.code || null }, 'Group participant operation failed');
    return replyGroupCommand(ctx, 'WhatsApp menolak operasi ini. Periksa hak admin bot, izin grup, dan status target.', {
      mode: 'error',
      title: 'GROUP ACTION FAILED',
      detail: operation.toUpperCase()
    });
  }
}

export async function runGroupInviteRevoke(ctx) {
  if (!await requireBotGroupAdmin(ctx)) return;
  if (typeof ctx.sock.groupRevokeInvite !== 'function') {
    return ctx.reply('Fungsi revoke invite tidak tersedia pada versi Baileys yang terpasang.');
  }
  try {
    const code = await ctx.sock.groupRevokeInvite(ctx.chatId);
    const inviteUrl = typeof code === 'string' && /^[A-Za-z0-9_-]{10,}$/.test(code)
      ? 'https://chat.whatsapp.com/' + code
      : '';
    const copyButton = inviteUrl ? {
      name: 'cta_copy',
      buttonParamsJson: JSON.stringify({
        display_text: 'Copy New Invite',
        id: 'copy_group_invite',
        copy_code: inviteUrl
      })
    } : null;
    return replyGroupCommand(ctx, [
      '*GROUP INVITE ROTATED*',
      'Tautan undangan lama telah dicabut oleh WhatsApp.',
      inviteUrl ? 'Tautan undangan baru tersedia melalui CTA Copy.' : 'WhatsApp tidak mengembalikan kode undangan baru; gunakan fungsi invite resmi grup untuk membagikan tautan.',
      '',
      'Bagikan tautan baru hanya kepada orang yang diizinkan.'
    ].join('\n'), {
      mode: 'success',
      title: 'INVITE LINK REVOKED',
      detail: inviteUrl ? 'NEW INVITE READY' : 'INVITE RESET',
      nativeButtons: [ ...(copyButton ? [copyButton] : []), groupToolsButton() ]
    });
  } catch (error) {
    ctx.app.logger?.warn?.({ groupId: ctx.chatId, code: error?.code || null }, 'Group invite revoke failed');
    return replyGroupCommand(ctx, 'WhatsApp gagal mencabut tautan undangan. Pastikan OCARLIZ BOT adalah admin grup.', {
      mode: 'error',
      title: 'REVOKE FAILED',
      detail: 'GROUP INVITE SECURITY'
    });
  }
}

export async function runTagAllV2(ctx) {
  if (!ctx.isAdmin) return ctx.reply('Perintah ini memerlukan admin grup atau owner bot.');
  const participants = ctx.app.groups.participantJids(ctx.group);
  if (!participants.length) return ctx.reply('Daftar peserta belum tersedia.');
  const batchSize = 100;
  const batches = [];
  for (let index = 0; index < participants.length; index += batchSize) {
    batches.push(participants.slice(index, index + batchSize));
  }
  for (let index = 0; index < batches.length; index++) {
    const body = '@semua';
    if (index === 0) {
      await replyGroupCommand(ctx, body, {
        mode: 'mention',
        title: 'GROUP MENTION · ALL',
        detail: 'BATCH ' + (index + 1) + '/' + batches.length + ' · ' + batches[index].length + ' MENTIONS',
        mentions: batches[index],
        quickReplies: [{ text: 'Group Tools', id: '.tagall' }]
      });
    } else {
      await ctx.sock.sendMessage(ctx.chatId, { text: body, mentions: batches[index] });
    }
  }
  if (batches.length > 1) {
    await ctx.reply('Mention @semua dikirim dalam ' + batches.length + ' batch untuk mencakup ' + participants.length + ' peserta.');
  }
}

export async function runTagAllV3(ctx) {
  const sessions = ctx.app.databases.get('group-private-delivery');

  // Stage 1: select members in the group without including any private message body.
  if (ctx.group && isGroupJid(ctx.chatId)) {
    if (!ctx.isAdmin) return ctx.reply('Pemilihan penerima memerlukan admin grup atau owner bot.');
    const query = String(ctx.query || '').trim();
    if (query.includes('|') || query.replace(/@[^\\s]+/g, '').trim()) {
      return ctx.reply([
        'Jangan tulis isi pesan privat di chat grup karena pesan perintah grup terlihat oleh semua anggota.',
        'Pilih penerima saja: .tagallv3 @tag1 @tag2',
        'Setelah sesi dibuat, kirim isi setiap pesan kepada bot melalui chat pribadi.'
      ].join('\\n'));
    }
    const resolved = resolveGroupTargets(ctx, { requireMembers: true, includeQuoted: false });
    if (resolved.error) return ctx.reply('Tag anggota grup yang dituju. Validasi: ' + resolved.error);
    if (!resolved.targets.length) return ctx.reply('Pilih sedikitnya satu anggota grup.');
    if (resolved.targets.length > MAX_DM_TARGETS) return ctx.reply('Maksimal ' + MAX_DM_TARGETS + ' penerima untuk satu sesi DM.');

    const sessionId = randomBytes(4).toString('hex').toUpperCase();
    const now = Date.now();
    const session = {
      sessionId,
      groupId: ctx.chatId,
      initiatedBy: ctx.senderId,
      targets: resolved.targets,
      sentIndexes: [],
      createdAt: now,
      expiresAt: now + 10 * 60 * 1000
    };
    await sessions.set(sessionId, session);
    return replyGroupCommand(ctx, [
      '*PRIVATE DELIVERY SESSION CREATED*',
      'Penerima dipilih: ' + resolved.targets.length,
      'Session ID: ' + sessionId,
      'Berlaku selama 10 menit.',
      '',
      'Isi pesan tidak boleh dikirim di grup. Buka chat pribadi bot dan kirim satu pesan per penerima:',
      '.tagallv3 ' + sessionId + ' 1|<pesan pribadi pertama>',
      '.tagallv3 ' + sessionId + ' 2|<pesan pribadi kedua>',
      '',
      'Setiap pesan dikirim sebagai DM terpisah. Grup hanya menerima ringkasan setelah sesi selesai.'
    ].join('\\n'), {
      mode: 'success',
      title: 'PRIVATE DELIVERY SESSION',
      detail: sessionId + ' · ' + resolved.targets.length + ' RECIPIENTS',
      quickReplies: [{ text: 'Group Tools', id: '.tagall' }]
    });
  }

  // Stage 2: deliver one message privately to the indexed recipient.
  if (isGroupJid(ctx.chatId)) {
    return ctx.reply('Pilih penerima di grup tanpa menuliskan isi pesan privat. Gunakan DM bot untuk mengirim isi pesan.');
  }
  const input = String(ctx.query || '').trim();
  const match = input.match(/^([a-f0-9]{8})\\s+(10|[1-9])\\|([\\s\\S]+)$/i);
  if (!match) {
    return ctx.reply([
      '*PRIVATE DELIVERY · DIRECT MESSAGE MODE*',
      'Gunakan ID sesi dari pesan grup:',
      '.tagallv3 <session_id> <nomor>|<pesan pribadi>',
      'Contoh: .tagallv3 A1B2C3D4 1|Pesan untuk penerima pertama.',
      'Jangan masukkan isi pesan privat di grup.'
    ].join('\\n'));
  }
  const sessionId = match[1].toUpperCase();
  const recipientIndex = Number(match[2]);
  const body = match[3].trim();
  if (!body || body.length > 1200) return ctx.reply('Pesan pribadi harus berisi 1–1200 karakter.');

  const session = sessions.get(sessionId);
  if (!session || Number(session.expiresAt) <= Date.now()) {
    if (session) await sessions.delete(sessionId);
    return ctx.reply('Sesi tidak ditemukan atau sudah kedaluwarsa. Mulai sesi baru melalui grup.');
  }
  const mappings = ctx.app.databases.get('jid-mappings');
  const senderAliases = aliasSet(ctx.senderId, mappings);
  const ownerAliases = aliasSet(session.initiatedBy, mappings);
  if (![...senderAliases].some(alias => ownerAliases.has(alias))) {
    return ctx.reply('Sesi ini dibuat oleh admin lain. Hanya pembuat sesi yang boleh mengirim isi pesan.');
  }
  if (recipientIndex < 1 || recipientIndex > session.targets.length) {
    return ctx.reply('Nomor penerima di luar daftar sesi. Rentang: 1–' + session.targets.length + '.');
  }
  if ((session.sentIndexes || []).includes(recipientIndex)) {
    return ctx.reply('Pesan untuk nomor penerima ini sudah dikirim. Gunakan slot lain atau mulai sesi baru.');
  }

  let groupRecord = ctx.app.groups.get(session.groupId);
  if (!groupRecord) {
    try {
      groupRecord = await ctx.app.groups.ensure(ctx.sock, session.groupId);
    } catch {
      return ctx.reply('Metadata grup tidak tersedia untuk memverifikasi ulang izin admin.');
    }
  }
  const senderIds = [ctx.senderId, ctx.serialized?.senderPn, ctx.serialized?.senderLid].filter(Boolean);
  if (!ctx.app.groups.isAdmin(groupRecord, ...senderIds)) {
    return ctx.reply('Izin sesi ditolak. Pembuat sesi tidak lagi tercatat sebagai admin grup.');
  }

  const requestedTarget = session.targets[recipientIndex - 1];
  const requestedAliases = aliasSet(requestedTarget, mappings);
  const member = (groupRecord.participants || []).find(participant => {
    const memberAliases = aliasSet(participant, mappings);
    return [...requestedAliases].some(alias => memberAliases.has(alias));
  });
  if (!member) return ctx.reply('Target penerima tidak lagi menjadi anggota grup. Sesi tetap tersedia untuk slot lain.');

  const targetIdentity = resolveParticipantIdentity(member);
  const targetJid = safeMentionJid(targetIdentity.pn || targetIdentity.lid || targetIdentity.jid || member.id);
  if (!targetJid) return ctx.reply('Identitas tujuan tidak dapat diverifikasi. Pesan tidak dikirim.');

  try {
    await ctx.sock.sendMessage(targetJid, { text: body });
  } catch {
    ctx.app.logger?.warn?.({
      groupId: session.groupId,
      sessionId,
      recipientIndex,
      code: 'PRIVATE_DM_DELIVERY_FAILED'
    }, 'Private group member DM delivery failed');
    return ctx.reply('WhatsApp gagal mengirim DM untuk slot ' + recipientIndex + '. Sesi tetap tersedia agar Anda dapat mencoba sekali lagi.');
  }

  const sentIndexes = [...new Set([...(session.sentIndexes || []), recipientIndex])].sort((a, b) => a - b);
  const remaining = session.targets.length - sentIndexes.length;
  if (remaining === 0) {
    await sessions.delete(sessionId);
  } else {
    await sessions.set(sessionId, { ...session, sentIndexes, updatedAt: Date.now() });
  }
  ctx.app.logger?.info?.({
    groupId: session.groupId,
    sessionId,
    recipientIndex,
    sent: 1,
    remaining
  }, 'Private group member DM delivered');

  const groupReplyContext = { ...ctx, group: groupRecord };
  return replyGroupCommand(groupReplyContext, [
    '*PRIVATE MEMBER MESSAGE DELIVERED*',
    'Slot penerima: ' + recipientIndex + '/' + session.targets.length,
    'Status: berhasil',
    'Sisa pesan dalam sesi: ' + remaining,
    remaining ? 'Lanjutkan melalui chat pribadi bot dengan nomor slot berikutnya.' : 'Semua pesan dalam sesi selesai; data sesi sementara sudah dibersihkan.',
    '',
    'Isi pesan tidak diulang dalam balasan.'
  ].join('\\n'), {
    mode: 'success',
    title: 'PRIVATE DM DELIVERED',
    detail: 'SLOT ' + recipientIndex + ' · ' + remaining + ' REMAINING',
    quickReplies: remaining
      ? [{ text: 'Lanjut sesi ' + sessionId, id: '.tagallv3 ' + sessionId }]
      : [{ text: 'Group Tools', id: '.tagall' }]
  });
}

export const GROUP_COMMAND_LIMITS = Object.freeze({
  mutationTargets: MAX_MUTATION_TARGETS,
  privateDmTargets: MAX_DM_TARGETS,
  privateDmDelayMs: DM_DELAY_MS
});
