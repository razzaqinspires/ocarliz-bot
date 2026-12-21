import test from 'node:test';
import assert from 'node:assert/strict';
import { GameService } from '../src/services/game-service.js';

class MemoryDatabase {
  constructor(records = []) { this.records = new Map(records); }
  get(key, fallback = undefined) { return this.records.has(key) ? this.records.get(key) : fallback; }
  async set(key, value) { this.records.set(key, structuredClone(value)); return value; }
  async delete(key) { return this.records.delete(key); }
  values() { return [...this.records.values()]; }
}

function createService(progressionRewards = null) {
  const databases = new Map([
    ['games', new MemoryDatabase()],
    ['users', new MemoryDatabase([['owner@s.whatsapp.net', { gameWins: 0, gamePlayed: 0 }]])],
    ['economy', new MemoryDatabase()]
  ]);
  return new GameService({ get: name => databases.get(name) }, { warn() {}, error() {} }, progressionRewards);
}

test('AI match starts with an empty board and does not move before the player', async () => {
  const games = createService();
  const game = await games.create({
    chatId: 'owner@s.whatsapp.net',
    creatorId: 'owner@s.whatsapp.net',
    opponentId: 'ai',
    mode: 'ai',
    bet: 0
  });

  assert.deepEqual(game.board, Array(9).fill(null));
  assert.equal(game.turn, 'X');
  assert.equal(game.revision, 0);
  assert.equal(game.status, 'active');
});

test('one valid human move triggers exactly one AI response and returns control to X', async () => {
  const games = createService();
  await games.create({
    chatId: 'owner@s.whatsapp.net',
    creatorId: 'owner@s.whatsapp.net',
    opponentId: 'ai',
    mode: 'ai',
    bet: 0
  });

  const game = await games.move('owner@s.whatsapp.net', 'owner@s.whatsapp.net', 0);
  assert.equal(game.board[0], 'X');
  assert.equal(game.board.filter(Boolean).length, 2);
  assert.equal(game.board[4], 'O');
  assert.equal(game.lastPlayerMoveIndex, 0);
  assert.equal(game.lastAiMoveIndex, 4);
  assert.equal(game.turn, 'X');
  assert.equal(game.revision, 2);
  assert.equal(game.status, 'active');
});

test('AI match rejects a move from a different account', async () => {
  const games = createService();
  await games.create({
    chatId: 'owner@s.whatsapp.net',
    creatorId: 'owner@s.whatsapp.net',
    opponentId: 'ai',
    mode: 'ai',
    bet: 0
  });

  await assert.rejects(
    games.move('owner@s.whatsapp.net', 'other@s.whatsapp.net', 0),
    /Hanya pemain/
  );
});


test('new game IDs are opaque and never contain the creator JID', async () => {
  const games = createService();
  const creatorId = '123456789012345@lid';
  const game = await games.create({
    chatId: '123456789012345@lid',
    creatorId,
    opponentId: 'ai',
    mode: 'ai',
    bet: 0
  });

  assert.match(game.id, /^\d+-[a-f0-9]{12}$/);
  assert.doesNotMatch(game.id, /@|lid|s\.whatsapp\.net/i);
});

test('issuing a web token migrates legacy LID-leaking session IDs', async () => {
  const games = createService();
  const creatorId = '123456789012345@lid';
  const game = await games.create({
    chatId: creatorId,
    creatorId,
    opponentId: 'ai',
    mode: 'ai',
    bet: 0
  });
  const legacyToken = 'legacy-token';
  game.id = '1797505461160-9@lid';
  game.webTokens = { [creatorId]: legacyToken };
  await games.databases.get('games').set(game.chatId, game);

  const token = await games.issueWebToken(game, creatorId);
  assert.match(game.id, /^\d+-[a-f0-9]{12}$/);
  assert.notEqual(game.id, '1797505461160-9@lid');
  assert.notEqual(token, legacyToken);
});


test('finished game sends a single idempotent worker reward to the actual player', async () => {
  const rewards = [];
  const games = createService({
    async award(input) {
      rewards.push(input);
      return { reward: { xp: 20, coins: 4 } };
    }
  });
  const game = await games.create({
    chatId: 'owner@s.whatsapp.net',
    creatorId: 'owner@s.whatsapp.net',
    opponentId: 'ai',
    mode: 'ai',
    bet: 0
  });
  game.board = ['X', 'X', null, 'O', 'O', null, null, null, null];
  game.turn = 'X';
  await games.databases.get('games').set(game.chatId, game);

  const finished = await games.move(game.chatId, game.creatorId, 2);

  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 'X');
  assert.equal(rewards.length, 1);
  assert.equal(rewards[0].userId, game.creatorId);
  assert.equal(rewards[0].kind, 'game');
  assert.equal(rewards[0].quality, 5);
  assert.equal(rewards[0].eventId, 'game:' + game.id + ':' + game.creatorId);
});
