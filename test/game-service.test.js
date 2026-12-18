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

function createService() {
  const databases = new Map([
    ['games', new MemoryDatabase()],
    ['users', new MemoryDatabase([['owner@s.whatsapp.net', { gameWins: 0, gamePlayed: 0 }]])],
    ['economy', new MemoryDatabase()]
  ]);
  return new GameService({ get: name => databases.get(name) }, { warn() {}, error() {} });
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
