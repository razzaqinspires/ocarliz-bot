import { randomBytes } from 'node:crypto';

function createSessionId() {
  return `${Date.now()}-${randomBytes(6).toString('hex')}`;
}

function isOpaqueSessionId(value) {
  return typeof value === 'string' && /^\d+-[a-f0-9]{12}$/.test(value);
}
const WIN_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

export function getWinner(board) {
  for (const line of WIN_LINES) {
    const [a,b,c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every(Boolean) ? 'draw' : null;
}

function minimax(board, isMaximizing) {
  const winner = getWinner(board);
  if (winner === 'O') return { score: 10 };
  if (winner === 'X') return { score: -10 };
  if (winner === 'draw') return { score: 0 };
  const moves = [];
  for (let i = 0; i < 9; i++) {
    if (board[i]) continue;
    board[i] = isMaximizing ? 'O' : 'X';
    const result = minimax(board, !isMaximizing);
    board[i] = null;
    moves.push({ index: i, score: result.score });
  }
  return isMaximizing ? moves.reduce((best, item) => item.score > best.score ? item : best, { score: -Infinity })
    : moves.reduce((best, item) => item.score < best.score ? item : best, { score: Infinity });
}

export function chooseAiMove(board) {
  return minimax([...board], true).index;
}

export class GameService {
  constructor(databases, logger, progressionRewards = null, questEngine = null) { this.databases = databases; this.logger = logger; this.progressionRewards = progressionRewards; this.questEngine = questEngine; this.locks = new Map(); }
  async create({ chatId, creatorId, opponentId = 'ai', bet = 0, mode = 'ai' }) {
    const db = this.databases.get('games');
    const current = db.get(chatId);
    if (current && ['active', 'pending'].includes(current.status)) throw new Error('Masih ada pertandingan aktif atau undangan yang menunggu di chat ini.');
    if (bet < 0 || bet > 100000) throw new Error('Taruhan harus di antara 0 sampai 100000 koin.');
    const game = { id: createSessionId(), chatId, creatorId, opponentId, mode, bet, board: Array(9).fill(null), turn: 'X', status: 'active', createdAt: Date.now(), lastMoveAt: Date.now(), winner: null, revision: 0, webTokens: { [creatorId]: randomBytes(32).toString('hex') } };
    await db.set(chatId, game);
    if (bet > 0) {
      const economy = this.databases.get('economy');
      const wallet = economy.get(creatorId, { coins: 0 });
      if ((wallet.coins || 0) < bet) { await db.delete(chatId); throw new Error('Koin tidak cukup untuk taruhan tersebut.'); }
      await economy.set(creatorId, { ...wallet, coins: wallet.coins - bet, escrow: (wallet.escrow || 0) + bet });
    }
    return game;
  }
  get(chatId) { return this.databases.get('games').get(chatId); }
  findById(gameId) { return this.databases.get('games').values().find(game => game.id === gameId) || null; }
  async issueWebToken(game, userId) {
    if (!game || ![game.creatorId, game.opponentId].includes(userId)) throw new Error('User bukan peserta pertandingan.');
    // Older releases embedded creatorId.slice(-5), which could expose an @lid suffix.
    // Rotate legacy IDs and their web tokens before issuing a new arena URL.
    if (!isOpaqueSessionId(game.id)) {
      game.id = createSessionId();
      game.webTokens = {};
    }
    game.webTokens ||= {};
    if (!game.webTokens[userId]) game.webTokens[userId] = randomBytes(32).toString('hex');
    await this.databases.get('games').set(game.chatId, game);
    return game.webTokens[userId];
  }
  authorizeWeb(game, token) {
    if (!game || !token || !game.webTokens) return null;
    return Object.entries(game.webTokens).find(([, value]) => value === token)?.[0] || null;
  }
  async moveFromWeb(gameId, token, index, expectedRevision = null) {
    const game = this.findById(gameId);
    if (!game) throw new Error('Sesi permainan tidak ditemukan.');
    const userId = this.authorizeWeb(game, token);
    if (!userId) throw new Error('Token pemain tidak valid.');
    return this.move(game.chatId, userId, index, expectedRevision);
  }
  async move(chatId, userId, index, expectedRevision = null) {
    const previous = this.locks.get(chatId) || Promise.resolve();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    this.locks.set(chatId, gate);
    await previous;
    try { return await this.#moveUnlocked(chatId, userId, index, expectedRevision); }
    finally { release(); if (this.locks.get(chatId) === gate) this.locks.delete(chatId); }
  }
  async #moveUnlocked(chatId, userId, index, expectedRevision = null) {
    const db = this.databases.get('games');
    const game = db.get(chatId);
    if (!game || game.status !== 'active') throw new Error('Tidak ada pertandingan aktif.');
    if (expectedRevision !== null && Number(expectedRevision) !== Number(game.revision || 0)) throw new Error('Papan sudah berubah. Sinkronkan ulang sebelum memilih langkah.');
    if (!Number.isInteger(index) || index < 0 || index > 8) throw new Error('Posisi harus 1 sampai 9.');
    if (game.mode === 'pvp' && userId !== game.creatorId && userId !== game.opponentId) throw new Error('Anda bukan peserta pertandingan ini.');
    const expected = game.turn === 'X' ? game.creatorId : game.opponentId;
    if (game.mode === 'pvp' && userId !== expected) throw new Error('Belum giliran Anda.');
    if (game.mode === 'ai' && userId !== game.creatorId) throw new Error('Hanya pemain yang boleh mengirim langkah.');
    if (game.board[index]) throw new Error('Kotak tersebut sudah terisi.');
    if (game.mode === 'ai' && game.turn !== 'X') throw new Error('Giliran pemain tidak sinkron. Muat ulang papan sebelum melanjutkan.');
    game.board[index] = game.turn;
    game.lastPlayerMoveIndex = index;
    game.lastMoveAt = Date.now();
    game.revision = (game.revision || 0) + 1;
    let result = getWinner(game.board);
    if (!result && game.mode === 'ai') {
      const aiIndex = chooseAiMove(game.board);
      if (Number.isInteger(aiIndex) && aiIndex >= 0 && aiIndex <= 8 && !game.board[aiIndex]) {
        game.board[aiIndex] = 'O';
        game.lastAiMoveIndex = aiIndex;
        game.lastMoveAt = Date.now();
        game.revision = (game.revision || 0) + 1;
      }
      result = getWinner(game.board);
      // In AI mode the human always owns X; the engine replies once as O,
      // then returns control to X for the next player action.
      game.turn = 'X';
    } else if (!result) {
      game.turn = game.turn === 'X' ? 'O' : 'X';
    }
    if (result) {
      game.status = 'finished';
      game.winner = result;
      game.finishedAt = Date.now();
      await this.#settle(game);
    }
    await db.set(chatId, game);
    return game;
  }
  async #settle(game) {
    const economy = this.databases.get('economy');
    const participants = [game.creatorId, ...(game.mode === 'pvp' ? [game.opponentId] : [])];
    if (game.bet > 0) {
      const winnerId = game.winner === 'X' ? game.creatorId : game.winner === 'O' && game.mode === 'pvp' ? game.opponentId : null;
      if (winnerId) {
        const wallet = economy.get(winnerId, { coins: 0, escrow: 0 });
        await economy.set(winnerId, { ...wallet, coins: (wallet.coins || 0) + game.bet * participants.length, escrow: Math.max(0, (wallet.escrow || 0) - game.bet) });
        for (const id of participants.filter(id => id !== winnerId)) {
          const other = economy.get(id, { coins: 0, escrow: 0 });
          await economy.set(id, { ...other, escrow: Math.max(0, (other.escrow || 0) - game.bet) });
        }
      } else {
        for (const id of participants) {
          const wallet = economy.get(id, { coins: 0, escrow: 0 });
          await economy.set(id, { ...wallet, coins: (wallet.coins || 0) + game.bet, escrow: Math.max(0, (wallet.escrow || 0) - game.bet) });
        }
      }
    }
    if (game.winner === 'X' || game.winner === 'O') {
      const winnerId = game.winner === 'X' ? game.creatorId : game.mode === 'pvp' ? game.opponentId : null;
      if (winnerId) {
        const users = this.databases.get('users');
        const user = users.get(winnerId);
        if (user) { user.gameWins = (user.gameWins || 0) + 1; await users.set(winnerId, user); }
        const wallet = economy.get(winnerId, { coins: 0, escrow: 0 });
        await economy.set(winnerId, { ...wallet, coins: (wallet.coins || 0) + (game.mode === 'ai' ? 20 : 30) });
      }
    }
    for (const id of participants) {
      const users = this.databases.get('users');
      const user = users.get(id);
      if (user) {
        user.gamePlayed = (user.gamePlayed || 0) + 1;
        await users.set(id, user);
        const playerMark = id === game.creatorId ? 'X' : 'O';
        const quality = game.winner === 'draw' ? 3 : game.winner === playerMark ? 5 : 2;
        if (this.progressionRewards) {
          await this.progressionRewards.award({userId:id,eventId:'game:'+game.id+':'+id,kind:'game',
            plugin:{name:'tictactoe',category:'GAME',capabilities:['database-heavy','performance'],complexity:3},quality
          }).catch(error=>this.logger?.warn?.({err:error,gameId:game.id,userId:id},'Game progression reward failed'));
        }
        if (this.questEngine) {
          await this.questEngine.recordEvent({userId:id,eventId:'game-quest:'+game.id+':'+id,kind:'game',metadata:{won:game.winner===playerMark}})
            .catch(error=>this.logger?.warn?.({err:error,gameId:game.id,userId:id},'Game quest tracking failed'));
        }
      }
    }
  }
  async resign(chatId, userId) {
    const db = this.databases.get('games');
    const game = db.get(chatId);
    if (!game || game.status !== 'active') throw new Error('Tidak ada pertandingan aktif.');
    if (userId !== game.creatorId && userId !== game.opponentId) throw new Error('Anda bukan peserta pertandingan.');
    game.status = 'finished'; game.winner = userId === game.creatorId ? 'O' : 'X'; game.resignedBy = userId; game.finishedAt = Date.now();
    await this.#settle(game); await db.set(chatId, game); return game;
  }
}
