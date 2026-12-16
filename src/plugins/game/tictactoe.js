import { getWinner } from '../../services/game-service.js';

function boardText(board) { return board.map((mark, index) => `${index + 1}: ${mark || '·'}`).join('  '); }

async function showBoard(ctx, game) {
  const image = await ctx.app.canvas.ticTacToe({ board: game.board, turn: game.turn, title: game.status === 'pending' ? 'GAME INVITATION' : 'TIC-TAC-TOE' });
  await ctx.reply(`*TIC-TAC-TOE*\n${boardText(game.board)}\nMode: ${game.mode}\nTaruhan: ${game.bet || 0} coin\nStatus: ${game.status}`, { image });
  if (game.status === 'active') {
    const rows = game.board.map((value, index) => ({ title: `${index + 1} — ${value || 'Kosong'}`, rowId: `ttt:move:${index}`, description: value ? 'Sudah terisi' : 'Pilih kotak ini' })).filter(row => row.description === 'Pilih kotak ini');
    await ctx.sock.sendMessage(ctx.chatId, { text: `Pilih posisi: ${ctx.publicUrl}/play`, footer: ctx.app.config.botName, buttonText: 'Pilih kotak', sections: [{ title: 'Papan', rows }] }, { quoted: ctx.message });
  }
}

export default {
  name: 'tictactoe', aliases: ['ttt', 'xo'], category: 'GAME', usage: '[ai|@mention|accept|decline|resign|leaderboard] [bet|1-9]', description: 'Bermain Tic-Tac-Toe dengan AI atau pengguna lain, melalui WhatsApp dan dashboard web.', capabilities: ['render', 'database-heavy'], complexity: 2,
  async execute(ctx) {
    const action = (ctx.args[0] || '').toLowerCase();
    const existing = ctx.app.games.get(ctx.chatId);
    if (action === 'leaderboard') {
      const winners = ctx.app.databases.get('users').values().map(user => ({ name: user.name, wins: user.gameWins || 0 })).sort((a,b) => b.wins - a.wins).slice(0, 10);
      return ctx.reply(`*TIC-TAC-TOE LEADERBOARD*\n${winners.map((u,i) => `${i+1}. ${u.name} — ${u.wins} menang`).join('\n') || 'Belum ada pertandingan selesai.'}`);
    }
    if (action === 'accept') {
      if (!existing || existing.status !== 'pending' || existing.opponentId !== ctx.senderId) return ctx.reply('Tidak ada undangan pertandingan untuk Anda.');
      if (existing.bet > 0) {
        const economy = ctx.app.databases.get('economy'); const wallet = economy.get(ctx.senderId, { coins: 0 });
        if ((wallet.coins || 0) < existing.bet) return ctx.reply('Koin Anda tidak cukup untuk menerima taruhan.');
        await economy.set(ctx.senderId, { ...wallet, coins: wallet.coins - existing.bet, escrow: (wallet.escrow || 0) + existing.bet });
      }
      existing.status = 'active'; existing.acceptedAt = Date.now(); await ctx.app.databases.get('games').set(ctx.chatId, existing);
      return showBoard(ctx, existing);
    }
    if (action === 'decline') {
      if (!existing || existing.status !== 'pending' || existing.opponentId !== ctx.senderId) return ctx.reply('Tidak ada undangan untuk ditolak.');
      const wallet = ctx.app.databases.get('economy').get(existing.creatorId, { coins: 0 });
      if (existing.bet) await ctx.app.databases.get('economy').set(existing.creatorId, { ...wallet, coins: (wallet.coins || 0) + existing.bet, escrow: Math.max(0, (wallet.escrow || 0) - existing.bet) });
      await ctx.app.databases.get('games').delete(ctx.chatId);
      return ctx.reply('Undangan pertandingan ditolak.');
    }
    if (action === 'resign' || action === 'surrender') {
      const game = await ctx.app.games.resign(ctx.chatId, ctx.senderId);
      return ctx.reply(`Pertandingan selesai. ${game.resignedBy === game.creatorId ? 'Pemain X' : 'Pemain O'} menyerah.`);
    }
    const numeric = Number(action);
    if (existing?.status === 'active' && Number.isInteger(numeric) && numeric >= 1 && numeric <= 9) {
      const game = await ctx.app.games.move(ctx.chatId, ctx.senderId, numeric - 1);
      const winner = getWinner(game.board);
      if (winner) return ctx.reply(winner === 'draw' ? 'Hasil seri.' : `${winner} menang. Hadiah koin telah dihitung.` , { image: await ctx.app.canvas.ticTacToe({ board: game.board, turn: game.turn, title: 'MATCH FINISHED' }) });
      return showBoard(ctx, game);
    }
    if (action === 'move' && ctx.args[1]) {
      const position = Number(ctx.args[1]);
      if (Number.isInteger(position)) {
        const game = await ctx.app.games.move(ctx.chatId, ctx.senderId, position - 1);
        return showBoard(ctx, game);
      }
    }
    if (existing?.status === 'active' || existing?.status === 'pending') return showBoard(ctx, existing);

    const mentioned = ctx.serialized.mentions[0];
    const mode = action === 'ai' || !mentioned ? 'ai' : 'pvp';
    const bet = Number(ctx.args[mode === 'ai' ? 1 : 1] || 0);
    if (!Number.isInteger(bet) || bet < 0 || bet > 100000) return ctx.reply('Nilai taruhan harus berupa bilangan bulat 0–100000 coin.');
    if (mode === 'ai' && bet > 0) return ctx.reply('Taruhan AI belum tersedia. Taruhan hanya digunakan untuk duel pengguna dengan konfirmasi kedua pihak.');
    const game = await ctx.app.games.create({ chatId: ctx.chatId, creatorId: ctx.senderId, opponentId: mode === 'pvp' ? mentioned : 'ai', mode, bet });
    if (mode === 'pvp') {
      game.status = 'pending'; await ctx.app.databases.get('games').set(ctx.chatId, game);
      await ctx.sock.sendMessage(ctx.chatId, { text: `@${mentioned.split('@')[0]}, Anda ditantang Tic-Tac-Toe oleh ${ctx.senderName}.\nTaruhan: ${bet} coin.\nTerima: .ttt accept\nTolak: .ttt decline`, mentions: [mentioned] });
      return ctx.reply('Undangan duel dikirim. Permainan dimulai setelah lawan menerima.');
    }
    return showBoard(ctx, game);
  }
};
