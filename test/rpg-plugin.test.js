import test from 'node:test';
import assert from 'node:assert/strict';
import rpg from '../src/plugins/game/rpg.js';

function fixture(args = []) {
  const replies = [];
  const ctx = {
    args, senderId: '6281111111111@s.whatsapp.net', senderName: 'RPG Tester',
    user: { xp: 120, level: 2 },
    app: {
      premium: { getStatus() { return { active: false }; } },
      featureCanvas: { async rpgCard() { return Buffer.from('rpg-card'); } },
      logger: { warn() {} }
    },
    async reply(text, options = {}) { replies.push({ text: String(text), options }); }
  };
  return { ctx, replies };
}

test('RPG hub connects current Player Center systems and marks future modules as placeholders', async () => {
  const f = fixture();
  await rpg.execute(f.ctx);
  assert.match(f.replies[0].text, /RPG WORLD · PLAYER HUB/);
  assert.ok(Buffer.isBuffer(f.replies[0].options.image));
  const params = JSON.parse(f.replies[0].options.nativeButtons[0].buttonParamsJson);
  assert.deepEqual(params.sections.map(section => section.highlight_label), ['AVAILABLE NOW', 'PLACEHOLDER · TEAM BUILD']);
  assert.ok(params.sections.every(section => section.highlight_label.trim()));
  const ids = params.sections.flatMap(section => section.rows.map(row => row.id));
  for (const command of ['.profile', '.quest', '.loadout', '.leaderboard', '.store']) assert.ok(ids.includes(command));
  for (const key of ['world', 'dungeon', 'guild', 'battle', 'crafting', 'companion']) assert.ok(ids.includes('.rpg ' + key));
});

test('RPG placeholder does not claim future systems are active', async () => {
  const f = fixture(['guild']);
  await rpg.execute(f.ctx);
  assert.match(f.replies[0].text, /MENUNGGU IMPLEMENTASI TIM GAME/);
  assert.match(f.replies[0].text, /Guild & Factions/);
});
