import test from 'node:test';
import assert from 'node:assert/strict';
import questPlugin from '../src/plugins/user/quest.js';
import { QuestEngine } from '../src/services/quest-engine.js';
import { sendCommandMessage } from '../src/core/command-context.js';

class DB {
  constructor(initial = {}) { this.records = new Map(Object.entries(initial)); }
  get(key, fallback) { return this.records.has(key) ? structuredClone(this.records.get(key)) : fallback; }
  async set(key, value) { this.records.set(key, structuredClone(value)); }
}

test('Quest native-flow failure prints bookmark title, section, row descriptions, IDs and footer', async () => {
  const questState = new DB();
  const users = new DB({ u1: { name: 'Player One' } });
  const engine = new QuestEngine({
    databases: { get(name) { return name === 'quest-state' ? questState : users; } },
    progressionRewards: null,
    timezone: 'Asia/Jakarta',
    now: () => Date.parse('2026-12-29T06:00:00Z')
  });
  const app = {
    questEngine: engine,
    config: { timezone: 'Asia/Jakarta', botName: 'OCARLIZ BOT' },
    databases: { get(name) { return name === 'quest-state' ? questState : users; } },
    logger: { warn() {} }
  };
  let menuOptions;
  await questPlugin.execute({
    app, args: ['help'], chatId: 'u1@s.whatsapp.net', senderId: 'u1', senderName: 'Player One',
    async reply(message, options) { menuOptions = options; return { message, options }; }
  });

  let delivered;
  const sock = {
    async relayMessage() { throw new Error('simulated native-flow rejection'); },
    async sendMessage(jid, payload) { delivered = { jid, payload }; return delivered; }
  };
  await sendCommandMessage({
    app, sock, chatId: 'u1@s.whatsapp.net', message: null, text: 'Pilih bagian Quest Journal.',
    options: { ...menuOptions, cta: false }
  });

  assert.equal(delivered.jid, 'u1@s.whatsapp.net');
  assert.ok(delivered.payload.text.includes('🔖 QUEST MENU'));
  assert.match(delivered.payload.text, /🔖 01 · QUEST & MISSIONS/);
  assert.match(delivered.payload.text, /Buka tiga misi harian/);
  assert.ok(delivered.payload.text.includes('ID: .quest daily'));
  assert.ok(delivered.payload.text.includes('OCARLIZ QUEST JOURNAL · MISSIONS / PROGRESSION'));
});
