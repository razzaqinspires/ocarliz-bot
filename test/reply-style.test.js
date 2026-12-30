import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REPLY_MODES,
  normalizeReplyMode,
  renderFreplyTemplate,
  createFreplyQuote,
  buildQuotedContextInfo
} from '../src/utils/reply-style.js';

test('reply mode resolver accepts only quoted, false, and freply', () => {
  assert.deepEqual(REPLY_MODES, ['quoted', 'false', 'freply']);
  assert.equal(normalizeReplyMode('freply'), 'freply');
  assert.equal(normalizeReplyMode('FALSE'), 'false');
  assert.equal(normalizeReplyMode('spoof'), 'quoted');
  assert.equal(normalizeReplyMode('unknown', 'false'), 'false');
});

test('freply template renders supported owner-authored placeholders with bounded values', () => {
  const rendered = renderFreplyTemplate('From {bot} · {owner} · {command} · {date} {time}', {
    botName: 'OCARLIZ BOT',
    ownerName: 'Arifi Razzaq',
    command: 'menu',
    now: Date.parse('2026-12-30T02:00:00.000Z')
  });
  assert.match(rendered, /OCARLIZ BOT/);
  assert.match(rendered, /Arifi Razzaq/);
  assert.match(rendered, /menu/);
  assert.doesNotMatch(rendered, /\{bot\}|\{owner\}|\{command\}/);
});

test('freply creates a synthetic quote using only the OCARLIZ account identity', () => {
  const fake = createFreplyQuote({
    chatId: '120363012345678901@g.us',
    botJid: '6281234567890@s.whatsapp.net',
    template: '{bot} · {owner}',
    botName: 'OCARLIZ BOT',
    ownerName: 'Owner'
  });
  assert.equal(fake.key.remoteJid, '120363012345678901@g.us');
  assert.equal(fake.key.fromMe, true);
  assert.equal(fake.key.participant, '6281234567890@s.whatsapp.net');
  assert.match(fake.key.id, /^OCARLIZ-FR-/);
  assert.equal(fake.message.conversation, 'OCARLIZ BOT · Owner');
  assert.equal(buildQuotedContextInfo(fake, {
    chatId: '120363012345678901@g.us',
    isGroup: true,
    botJid: '6281234567890@s.whatsapp.net'
  }).participant, '6281234567890@s.whatsapp.net');
});

test('freply never uses a third-party persona as its quoted participant', () => {
  const fake = createFreplyQuote({
    chatId: '6281000000000@s.whatsapp.net',
    botJid: '6281234567890@s.whatsapp.net',
    template: 'Custom bot reply'
  });
  assert.equal(fake.key.fromMe, true);
  assert.equal(fake.key.participant, undefined);
  assert.equal(fake.message.conversation, 'Custom bot reply');
});
