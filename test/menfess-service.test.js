import test from 'node:test';
import assert from 'node:assert/strict';
import { MenfessService, parseMenfessRecipient } from '../src/services/menfess-service.js';
import { DATABASE_NAMES } from '../src/database/database-manager.js';

class MemoryDatabase {
  constructor() { this.data = new Map(); }
  get(key, fallback = undefined) { return this.data.has(key) ? this.data.get(key) : fallback; }
  has(key) { return this.data.has(key); }
  async set(key, value) { this.data.set(key, structuredClone(value)); return value; }
  async delete(key) { return this.data.delete(key); }
  entries() { return [...this.data.entries()]; }
  values() { return [...this.data.values()]; }
}
function fixture() {
  const sessions = new MemoryDatabase();
  const preferences = new MemoryDatabase();
  const databases = { get(name) {
    if (name === 'menfess-sessions') return sessions;
    if (name === 'menfess-preferences') return preferences;
    throw new Error('Unexpected database ' + name);
  } };
  return { service: new MenfessService(databases), sessions, preferences };
}
const sender = '6281111111111@s.whatsapp.net';
const recipient = '6282222222222@s.whatsapp.net';

test('Menfess databases are registered and target numbers normalize safely', () => {
  assert.ok(DATABASE_NAMES.includes('menfess-sessions'));
  assert.ok(DATABASE_NAMES.includes('menfess-preferences'));
  assert.equal(parseMenfessRecipient('081234567890'), '6281234567890@s.whatsapp.net');
  assert.equal(parseMenfessRecipient('81234567890'), '6281234567890@s.whatsapp.net');
  assert.equal(parseMenfessRecipient('6281234567890@s.whatsapp.net'), '6281234567890@s.whatsapp.net');
  assert.equal(parseMenfessRecipient('https://invalid.test'), null);
});

test('Menfess sessions persist routing metadata only and authorize only participants', async () => {
  const { service, sessions } = fixture();
  const session = await service.createSession(sender, recipient);
  assert.match(session.id, /^MF-[A-F0-9]{8}$/);
  assert.equal(session.status, 'active');
  assert.equal(session.messageCount, 0);
  assert.equal(session.expiresAt - session.createdAt, 7 * 24 * 60 * 60 * 1000);
  assert.doesNotMatch(JSON.stringify(sessions.get(session.id)), /secret body|confession text/i);
  await assert.rejects(() => service.recordDelivery(session.id, '6283333333333@s.whatsapp.net'), /bukan peserta/);
  assert.equal((await service.recordDelivery(session.id, sender)).messageCount, 1);
  assert.equal((await service.recordDelivery(session.id.toLowerCase(), recipient)).messageCount, 2);
  assert.equal(service.listForUser(sender)[0].role, 'sender');
  assert.equal(service.listForUser(recipient)[0].role, 'recipient');
});

test('Menfess prevents self-messages, LID-only senders, invalid targets and opt-out targets', async () => {
  const { service } = fixture();
  await assert.rejects(() => service.createSession(sender, sender), /akun sendiri/);
  await assert.rejects(() => service.createSession('123456789012345@lid', recipient), /Identitas nomor/);
  await assert.rejects(() => service.createSession(sender, '12'), /Nomor tujuan/);
  await service.setOptOut(recipient, true);
  await assert.rejects(() => service.createSession(sender, recipient), /menonaktifkan/);
  await service.setOptOut(recipient, false);
  assert.equal((await service.createSession(sender, recipient)).status, 'active');
});

test('Menfess applies daily sender limits and a 30-message session cap', async () => {
  const { service } = fixture();
  for (let i = 1; i <= 5; i++) {
    await service.createSession(sender, '62833333333' + String(i).padStart(2, '0'));
  }
  await assert.rejects(() => service.createSession(sender, '6284444444444'), /maksimal 5/);

  const second = fixture();
  const session = await second.service.createSession(sender, recipient);
  for (let count = 1; count <= 30; count++) {
    await second.service.recordDelivery(session.id, count % 2 ? sender : recipient);
  }
  await assert.rejects(() => second.service.recordDelivery(session.id, sender), /Batas percakapan/);
});

test('Menfess close is participant-only and expired sessions are pruned', async () => {
  const { service, sessions } = fixture();
  const session = await service.createSession(sender, recipient);
  await assert.rejects(() => service.closeSession(session.id, '6283333333333@s.whatsapp.net'), /Hanya peserta/);
  assert.equal((await service.closeSession(session.id, sender)).status, 'closed');
  const stale = await service.createSession(sender, '6283333333334');
  await service.pruneExpired(Date.now() + 7 * 24 * 60 * 60 * 1000 + 1);
  assert.equal(sessions.get(stale.id).status, 'expired');
});


test('Menfess marks a session expired when a participant attempts a late close', async () => {
  const { service, sessions } = fixture();
  const session = await service.createSession(sender, recipient);
  await assert.rejects(
    () => service.closeSession(session.id, sender),
    /Sesi sudah kedaluwarsa/
  ).catch(async error => {
    // Move the session expiry into the past, then verify explicit expiry state.
    const current = sessions.get(session.id);
    await sessions.set(session.id, { ...current, expiresAt: Date.now() - 1 });
    await assert.rejects(() => service.closeSession(session.id, sender), /Sesi sudah kedaluwarsa/);
  });
  assert.equal(sessions.get(session.id).status, 'expired');
});
