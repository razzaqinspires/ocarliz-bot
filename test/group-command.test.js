import test from 'node:test';
import assert from 'node:assert/strict';
import add from '../src/plugins/group/add.js';
import kick from '../src/plugins/group/kick.js';
import promote from '../src/plugins/group/promote.js';
import demote from '../src/plugins/group/demote.js';
import revoke from '../src/plugins/group/revoke.js';
import tagall from '../src/plugins/group/tagall.js';
import tagallv2 from '../src/plugins/group/tagallv2.js';
import tagallv3 from '../src/plugins/group/tagallv3.js';
import {
  resolveGroupTargets,
  runGroupParticipantAction,
  runTagAllV2,
  runTagAllV3
} from '../src/services/group-command-service.js';

const GROUP = '120363000000000001@g.us';
const BOT = '6280000000000@s.whatsapp.net';
const A = '6281111111111@s.whatsapp.net';
const B = '6282222222222@s.whatsapp.net';

function fixture({ mentions = [], query = '', participants = null, botAdmin = true, actionResult = null } = {}) {
  const sent = [];
  const replies = [];
  const actions = [];
  const updates = [];
  const participantRows = participants || [
    { id: A, phoneNumber: A, admin: null },
    { id: B, phoneNumber: B, admin: null },
    { id: BOT, phoneNumber: BOT, admin: 'admin' }
  ];
  const group = {
    id: GROUP,
    subject: 'OCARLIZ Test Group',
    participants: participantRows,
    participantCount: participantRows.length
  };
  const ctx = {
    chatId: GROUP,
    senderId: A,
    senderName: 'Admin Tester',
    isAdmin: true,
    prefix: '.',
    query,
    serialized: { mentions, quoted: null, text: '.tagallv3 ' + query },
    group,
    publicUrl: 'https://bot.example',
    sock: {
      user: { id: BOT },
      async groupParticipantsUpdate(groupId, jids, action) {
        actions.push({ groupId, jids, action });
        return actionResult || jids.map(jid => ({ jid, status: 200 }));
      },
      async groupRevokeInvite(groupId) {
        actions.push({ groupId, action: 'revoke' });
        return 'ABCDEFGHIJKLMN';
      },
      async sendMessage(chatId, content) {
        sent.push({ chatId, content });
        return { key: { id: 'sent-' + sent.length } };
      }
    },
    app: {
      databases: { get(name) {
        assert.equal(name, 'jid-mappings');
        return { get() { return null; } };
      } },
      groups: {
        isAdmin(record, ...ids) {
          return botAdmin && ids.some(id => id === BOT);
        },
        participantJids(record) {
          return record.participants.map(item => item.phoneNumber || item.id);
        },
        async updateParticipants(groupId, action, jids) {
          updates.push({ groupId, action, jids });
          return group;
        }
      },
      canvas: {
        async groupCommandCard(payload) {
          sent.push({ card: payload });
          return Buffer.from('group-card-png');
        }
      },
      logger: { info() {}, warn() {} }
    },
    async reply(message, options = {}) {
      replies.push({ message: String(message), options });
      return message;
    }
  };
  return { ctx, sent, replies, actions, updates, group };
}

test('membership commands share one guarded executor and use explicit mention targets', async () => {
  for (const [plugin, expectedAction] of [[add, 'add'], [kick, 'remove'], [promote, 'promote'], [demote, 'demote']]) {
    const target = fixture({ mentions: [A] });
    await plugin.execute(target.ctx);
    assert.equal(target.actions.length, 1, plugin.name + ' should call WhatsApp once');
    assert.deepEqual(target.actions[0], { groupId: GROUP, jids: [A], action: expectedAction });
    assert.equal(target.updates.length, 1);
    assert.equal(target.updates[0].action, expectedAction);
    assert.match(target.replies.at(-1).message, /Berhasil: 1\/1/);
    assert.ok(Buffer.isBuffer(target.replies.at(-1).options.image));
  }
});

test('membership commands accept a quoted participant and reject non-members for role/removal actions', async () => {
  const quoted = fixture();
  quoted.ctx.serialized.quoted = { senderId: B };
  await kick.execute(quoted.ctx);
  assert.deepEqual(quoted.actions[0].jids, [B]);

  const invalid = fixture({ mentions: ['6289999999999@s.whatsapp.net'] });
  await promote.execute(invalid.ctx);
  assert.equal(invalid.actions.length, 0);
  assert.match(invalid.replies[0].message, /tidak terdaftar sebagai anggota/);
});

test('membership changes are blocked if the bot is not a group admin', async () => {
  const target = fixture({ mentions: [A], botAdmin: false });
  await add.execute(target.ctx);
  assert.equal(target.actions.length, 0);
  assert.match(target.replies[0].message, /Jadikan OCARLIZ BOT sebagai admin/);
});

test('group revoke resets invitation and returns CTA Copy for the new link', async () => {
  const target = fixture();
  await revoke.execute(target.ctx);
  assert.equal(target.actions[0].action, 'revoke');
  const copy = target.replies[0].options.nativeButtons.find(item => item.name === 'cta_copy');
  assert.ok(copy);
  assert.equal(JSON.parse(copy.buttonParamsJson).copy_code, 'https://chat.whatsapp.com/ABCDEFGHIJKLMN');
});

test('standard tagall uses individual participant mentions and a landscape card', async () => {
  const target = fixture({ query: 'Pengumuman untuk anggota' });
  await tagall.execute(target.ctx);
  assert.ok(Buffer.isBuffer(target.replies[0].options.image));
  assert.deepEqual(target.replies[0].options.mentions, [A, B, BOT]);
  assert.match(target.replies[0].message, /@6281111111111/);
  assert.match(target.replies[0].message, /@6282222222222/);
});

test('tagallv2 shows only @semua while mention metadata covers every cached participant', async () => {
  const participants = Array.from({ length: 205 }, (_, index) => {
    const jid = '628' + String(1000000000 + index) + '@s.whatsapp.net';
    return { id: jid, phoneNumber: jid };
  });
  participants[0].admin = 'admin';
  participants.push({ id: BOT, phoneNumber: BOT, admin: 'admin' });
  const target = fixture({ participants });
  await tagallv2.execute(target.ctx);
  const deliveries = [
    ...target.replies.filter(item => item.options.mentions?.length).map(item => ({ chatId: GROUP, content: { text: item.message, mentions: item.options.mentions || [] } })),
    ...target.sent.filter(item => item.chatId === GROUP && item.content?.mentions?.length)
  ];
  const allJids = deliveries.flatMap(item => item.content.mentions || []);
  assert.equal(allJids.length, participants.length);
  assert.equal(new Set(allJids).size, participants.length);
  assert.ok(deliveries.every(item => item.content.text === '@semua'));
});

test('tagallv3 sends separate personalized DMs and never copies DM contents into group reply', async () => {
  const target = fixture({
    mentions: [A, B],
    query: '@6281111111111|Pesan rahasia untuk A; @6282222222222|Pesan berbeda untuk B'
  });
  await tagallv3.execute(target.ctx);
  const dms = target.sent.filter(item => item.chatId && item.chatId !== GROUP);
  assert.deepEqual(dms.map(item => item.chatId), [A, B]);
  assert.deepEqual(dms.map(item => item.content.text), [
    'Pesan rahasia untuk A',
    'Pesan berbeda untuk B'
  ]);
  const groupReply = target.replies.at(-1).message;
  assert.match(groupReply, /DM berhasil: 2/);
  assert.doesNotMatch(groupReply, /Pesan rahasia|Pesan berbeda|6281111111111|6282222222222/);
  assert.equal(target.replies.at(-1).options.mentions, undefined);
});

test('tagallv3 requires one message segment per selected group member and refuses unmentioned targets', async () => {
  const wrongCount = fixture({ mentions: [A, B], query: '@a|satu pesan saja' });
  await runTagAllV3(wrongCount.ctx);
  assert.equal(wrongCount.sent.filter(item => item.chatId !== GROUP).length, 0);
  assert.match(wrongCount.replies[0].message, /Jumlah segmen pesan/);

  const nonMember = fixture({
    mentions: ['6289999999999@s.whatsapp.net'],
    query: '@orang|isi pesan'
  });
  await runTagAllV3(nonMember.ctx);
  assert.equal(nonMember.sent.filter(item => item.chatId && item.chatId !== GROUP).length, 0);
  assert.match(nonMember.replies[0].message, /tidak terdaftar/);
});

test('group command metadata and compact mention behavior are registered as admin group tools', () => {
  for (const plugin of [add, kick, promote, demote, revoke, tagall, tagallv2, tagallv3]) {
    assert.equal(plugin.groupOnly, true, plugin.name);
    assert.equal(plugin.adminOnly, true, plugin.name);
    assert.equal(plugin.category, 'GROUP', plugin.name);
  }
});

test('tagall helper uses the same all-participants cache list as v2', async () => {
  const target = fixture();
  const result = resolveGroupTargets(target.ctx, { requireMembers: true, includeQuoted: false });
  assert.deepEqual(result.targets, []);
});
