import { getWinner } from '../../services/game-service.js';

function boardText(board) { return board.map((mark, index) => `${index + 1}: ${mark || '·'}`).join('  '); }

async function showBoard(ctx, game) {
  const image = await ctx.app.canvas.ticTacToe({
    board: game.board, turn: game.turn,
    title: game.status === 'pending' ? 'MATCH INVITATION' : game.status === 'finished' ? 'MATCH FINISHED' : 'LIVE TIC-TAC-TOE',
    mode: game.mode, creator: ctx.app.databases.get('users').get(game.creatorId, {}).name || 'Player X',
    opponent: game.mode === 'ai' ? 'Ocarliz AI' : ctx.app.databases.get('users').get(game.opponentId, {}).name || 'Player O',
    status: game.status, revision: game.revision || 0
  });
  const token = await ctx.app.games.issueWebToken(game, ctx.senderId);
  const webUrl = ctx.publicUrl ? `${ctx.publicUrl}/play/${game.id}/${token}` : null;
  const turnLabel = game.status === 'pending' ? 'Menunggu konfirmasi lawan' : game.status === 'finished' ? (game.winner === 'draw' ? 'Hasil seri' : 'Pemenang: ' + game.winner) : `Giliran ${game.turn} · ${game.turn === 'X' ? 'Player X' : game.mode === 'ai' ? 'Ocarliz AI' : 'Player O'}`;
  const caption = [
    '*OCARLIZ BOT · TIC-TAC-TOE*',
    `Mode: ${game.mode.toUpperCase()} · Taruhan: ${game.bet || 0} coin`,
    `Status: ${game.status.toUpperCase()} · ${turnLabel}`,
    `Papan: ${boardText(game.board)}`,
    game.status === 'active' ? 'Pilih salah satu dari 9 posisi kosong melalui daftar tombol di bawah.' : 'Gunakan tautan Web Arena untuk melihat sesi permainan.'
  ].join('\\n');
  await ctx.reply(caption, { image, ...(webUrl ? { urlButton: { text: 'Buka Web Arena', url: webUrl } } : {}) });
  if (game.status === 'active') {
    const rows = game.board.map((mark, index) => ({ title: `Posisi ${index + 1}${mark ? ' · ' + mark : ' · Kosong'}`, rowId: `ttt:move:${index}`, description: mark ? 'Kotak sudah terisi' : 'Sentuh untuk memilih posisi' })).filter((row, index) => !game.board[index]);
    await ctx.sock.sendMessage(ctx.chatId, {
      text: `Giliran: ${game.turn} · ${game.turn === 'X' ? 'Player X' : game.mode === 'ai' ? 'Ocarliz AI' : 'Player O'}`,
      footer: 'Ocarliz BOT · WhatsApp & Web Arena tersinkron',
      title: 'PILIH LANGKAH TIC-TAC-TOE',
      buttonText: 'Pilih posisi',
      sections: [{ title: 'Sembilan posisi papan', rows }]
    }, { quoted: ctx.message });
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
    if (!mentioned && action !== 'ai') return ctx.reply('Untuk memulai duel, tag peserta: .tictactoe @mention.\\nUntuk bermain melawan AI, gunakan .tictactoe ai.\\nLawan harus menerima undangan sebelum pertandingan dimulai.');\n    const mode = action === 'ai' ? 'ai' : 'pvp';
    const bet = Number(ctx.args[mode === 'ai' ? 1 : 1] || 0);
    if (!Number.isInteger(bet) || bet < 0 || bet > 100000) return ctx.reply('Nilai taruhan harus berupa bilangan bulat 0–100000 coin.');
    if (mode === 'ai' && bet > 0) return ctx.reply('Taruhan AI belum tersedia. Taruhan hanya digunakan untuk duel pengguna dengan konfirmasi kedua pihak.');
    const game = await ctx.app.games.create({ chatId: ctx.chatId, creatorId: ctx.senderId, opponentId: mode === 'pvp' ? mentioned : 'ai', mode, bet });
    if (mode === 'pvp') {
      game.status = 'pending'; await ctx.app.databases.get('games').set(ctx.chatId, game);
      await ctx.reply(`@${mentioned.split('@')[0]}, Anda ditantang Tic-Tac-Toe oleh ${ctx.senderName}.\nTaruhan: ${bet} coin.`, { mentions: [mentioned], quickReplies: [{ text: 'Terima duel', id: '.ttt accept' }, { text: 'Tolak duel', id: '.ttt decline' }] });
      return;
    }
    return showBoard(ctx, game);
  }
};
