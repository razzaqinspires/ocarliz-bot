import { sendCommandMessage } from '../../core/command-context.js';

function boardText(board) {
  return board.map((mark, index) => `${index + 1}: ${mark || '·'}`).join('  ');
}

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
  const turnLabel = game.status === 'pending'
    ? 'Menunggu konfirmasi lawan'
    : game.status === 'finished'
      ? (game.winner === 'draw' ? 'Hasil seri' : 'Pemenang: ' + game.winner)
      : `Giliran ${game.turn} · ${game.turn === 'X' ? 'Player X' : game.mode === 'ai' ? 'Ocarliz AI' : 'Player O'}`;
  const caption = [
    '*OCARLIZ BOT · TIC-TAC-TOE*',
    `Mode: ${game.mode.toUpperCase()} · Taruhan: ${game.bet || 0} coin`,
    `Status: ${game.status.toUpperCase()} · ${turnLabel}`,
    `Papan: ${boardText(game.board)}`,
    game.status === 'active' ? 'Pilih posisi melalui daftar 9 tombol atau lanjutkan di Web Arena.' : 'Buka Web Arena untuk melihat sesi pertandingan.'
  ].join('\n');
  await ctx.reply(caption, { image });
  if (webUrl) await sendCommandMessage({ app: ctx.app, sock: ctx.sock, chatId: ctx.senderId, message: null, commandUrl: webUrl, text: 'Sesi Tic-Tac-Toe Anda siap dibuka. Akses ini bersifat pribadi dan hanya berlaku untuk akun peserta.', options: { urlButton: { text: 'Buka Web Arena', url: webUrl }, footer: 'OCARLIZ BOT · PRIVATE GAME ACCESS' } }).catch(error => ctx.app.logger.warn({ err: error, gameId: game.id }, 'Private Web Arena CTA delivery failed'));
  if (game.status === 'active') {
    const rows = game.board.map((mark, index) => ({
      title: `Posisi ${index + 1}${mark ? ' · ' + mark : ' · Kosong'}`,
      rowId: `ttt:move:${index}`,
      description: mark ? 'Kotak sudah terisi' : 'Sentuh untuk memilih posisi'
    })).filter((row, index) => !game.board[index]);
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
  name: 'tictactoe',
  aliases: ['ttt', 'xo'],
  category: 'GAME',
  usage: '[ai|@mention|accept|decline|resign|leaderboard] [bet]',
  description: 'Tic-Tac-Toe lintas platform dengan AI, duel terkonfirmasi, Web Arena interaktif, dan papan WhatsApp tersinkron.',
  capabilities: ['render', 'database-heavy', 'web-sync'],
  complexity: 4,
  async execute(ctx) {
    const action = (ctx.args[0] || '').toLowerCase();
    const existing = ctx.app.games.get(ctx.chatId);
    if (!ctx.serialized.isGroup && action !== 'ai') {
      return ctx.reply('TIC-TAC-TOE · MODE PRIVAT\nDuel pemain hanya tersedia di grup WhatsApp agar kedua peserta berada dalam satu sesi.\nUntuk bermain sendiri, gunakan: .tictactoe ai\nUntuk duel, buka grup lalu gunakan: .tictactoe @mention.');
    }
    if (!ctx.serialized.isGroup && existing && existing.mode !== 'ai') {
      return ctx.reply('Sesi duel grup tidak dapat dijalankan dari chat pribadi. Buka grup tempat pertandingan dimulai atau mulai permainan komputer dengan .tictactoe ai.');
    }
    if (action === 'leaderboard') {
      const winners = ctx.app.databases.get('users').values()
        .map(user => ({ name: user.name, wins: user.gameWins || 0 }))
        .sort((a, b) => b.wins - a.wins).slice(0, 10);
      return ctx.reply(`*TIC-TAC-TOE LEADERBOARD*\n${winners.map((u, i) => `${i + 1}. ${u.name} — ${u.wins} menang`).join('\n') || 'Belum ada pertandingan selesai.'}`);
    }
    if (action === 'accept') {
      if (!existing || existing.status !== 'pending' || existing.opponentId !== ctx.senderId) return ctx.reply('Tidak ada undangan pertandingan untuk Anda.');
      if (existing.bet > 0) {
        const economy = ctx.app.databases.get('economy');
        const wallet = economy.get(ctx.senderId, { coins: 0 });
        if ((wallet.coins || 0) < existing.bet) {
          const creatorWallet = economy.get(existing.creatorId, { coins: 0, escrow: 0 });
          await economy.set(existing.creatorId, { ...creatorWallet, coins: (creatorWallet.coins || 0) + existing.bet, escrow: Math.max(0, (creatorWallet.escrow || 0) - existing.bet) });
          await ctx.app.databases.get('games').delete(ctx.chatId);
          return ctx.reply('Koin Anda tidak cukup. Undangan dibatalkan dan taruhan pemain X dikembalikan.');
        }
        await economy.set(ctx.senderId, { ...wallet, coins: wallet.coins - existing.bet, escrow: (wallet.escrow || 0) + existing.bet });
      }
      existing.status = 'active';
      existing.acceptedAt = Date.now();
      await ctx.app.databases.get('games').set(ctx.chatId, existing);
      const opponentToken = await ctx.app.games.issueWebToken(existing, ctx.senderId);
      if (ctx.publicUrl) {
        await ctx.sock.sendMessage(ctx.senderId, { text: 'Duel Tic-Tac-Toe diterima. Buka Web Arena: ' + ctx.publicUrl + '/play/' + existing.id + '/' + opponentToken }).catch(() => {});
      }
      return showBoard(ctx, existing);
    }
    if (action === 'decline') {
      if (!existing || existing.status !== 'pending' || existing.opponentId !== ctx.senderId) return ctx.reply('Tidak ada undangan untuk ditolak.');
      const wallet = ctx.app.databases.get('economy').get(existing.creatorId, { coins: 0 });
      if (existing.bet) await ctx.app.databases.get('economy').set(existing.creatorId, { ...wallet, coins: (wallet.coins || 0) + existing.bet, escrow: Math.max(0, (wallet.escrow || 0) - existing.bet) });
      await ctx.app.databases.get('games').delete(ctx.chatId);
      return ctx.reply('Undangan pertandingan ditolak. Dana taruhan dikembalikan.');
    }
    if (action === 'resign' || action === 'surrender') {
      const game = await ctx.app.games.resign(ctx.chatId, ctx.senderId);
      return showBoard(ctx, game);
    }
    const numeric = Number(action);
    if (existing?.status === 'active' && Number.isInteger(numeric) && numeric >= 1 && numeric <= 9) {
      const game = await ctx.app.games.move(ctx.chatId, ctx.senderId, numeric - 1);
      return showBoard(ctx, game);
    }
    if (action === 'move' && ctx.args[1]) {
      const position = Number(ctx.args[1]);
      if (!Number.isInteger(position)) return ctx.reply('Posisi harus berupa angka 1–9.');
      const game = await ctx.app.games.move(ctx.chatId, ctx.senderId, position - 1);
      return showBoard(ctx, game);
    }
    if (existing?.status === 'active' || existing?.status === 'pending') {
      if (!ctx.serialized.isGroup && existing.mode !== 'ai') return ctx.reply('Duel ini hanya tersedia di grup asal.');
      if (action !== 'ai' && !ctx.serialized.isGroup) return ctx.reply('Untuk memulai atau melanjutkan permainan AI di chat pribadi, gunakan .tictactoe ai.');
      return showBoard(ctx, existing);
    }

    const mentioned = ctx.serialized.mentions[0];
    const botJids = [ctx.sock.user?.id, ctx.sock.user?.lid, ctx.sock.user?.phoneNumber].filter(Boolean);
    const normalizeJid = value => String(value || '').trim().toLowerCase();
    const isBotTarget = Boolean(mentioned && botJids.some(jid => normalizeJid(jid) === normalizeJid(mentioned)
      || normalizeJid(jid).split('@')[0] === normalizeJid(mentioned).split('@')[0]));
    if (isBotTarget) {
      return ctx.reply('Target yang Anda pilih adalah akun bot, bukan pemain manusia. Undangan PvP diblokir agar bot tidak saling mengirim undangan.\n\nPilih lawan komputer: .tictactoe ai\nMode AI akan langsung memulai pertandingan melawan Ocarliz.');
    }
    if (!mentioned && action !== 'ai') {
      return ctx.reply('Pilih mode permainan:\n• Duel pengguna: .tictactoe @mention\n• Melawan AI: .tictactoe ai\nDuel pengguna menunggu konfirmasi lawan sebelum dimulai.');
    }
    if (mentioned && mentioned === ctx.senderId) return ctx.reply('Anda tidak dapat menantang diri sendiri.');
    const mode = action === 'ai' ? 'ai' : 'pvp';
    const betArg = ctx.args.find((value, index) => index > 0 && /^\\d+$/.test(value));
    const bet = Number(betArg || 0);
    if (!Number.isInteger(bet) || bet < 0 || bet > 100000) return ctx.reply('Taruhan harus berupa bilangan bulat 0–100000 coin.');
    if (mode === 'ai' && bet > 0) return ctx.reply('Taruhan melawan AI belum tersedia. Gunakan duel pengguna untuk taruhan.');
    const game = await ctx.app.games.create({ chatId: ctx.chatId, creatorId: ctx.senderId, opponentId: mode === 'pvp' ? mentioned : 'ai', mode, bet });
    if (mode === 'pvp') {
      game.status = 'pending';
      await ctx.app.databases.get('games').set(ctx.chatId, game);
      const creatorToken = await ctx.app.games.issueWebToken(game, ctx.senderId);
      const opponentToken = await ctx.app.games.issueWebToken(game, mentioned);
      const inviteUrl = ctx.publicUrl ? ctx.publicUrl + '/play/' + game.id + '/' + opponentToken : null;
      await ctx.reply(`@${mentioned.split('@')[0]}, undangan Tic-Tac-Toe dari ${ctx.senderName}.\nTaruhan: ${bet} coin.\nKetik .ttt accept untuk menerima atau .ttt decline untuk menolak.`, {
        mentions: [mentioned],
        quickReplies: [{ text: 'Terima duel', id: '.ttt accept' }, { text: 'Tolak duel', id: '.ttt decline' }]
      });
      if (inviteUrl) await sendCommandMessage({ app: ctx.app, sock: ctx.sock, chatId: mentioned, message: null, commandUrl: inviteUrl, text: 'Anda menerima undangan Tic-Tac-Toe. Terima atau tolak undangan melalui chat grup asal. Tautan ini adalah akses Web Arena pribadi untuk pemain O.', options: { urlButton: { text: 'Buka Web Arena', url: inviteUrl }, footer: 'OCARLIZ BOT · PRIVATE GAME ACCESS' } }).catch(error => ctx.app.logger.warn({ err: error, gameId: game.id }, 'Opponent Web Arena CTA delivery failed'));
      if (ctx.publicUrl) {
        const creatorUrl = ctx.publicUrl + '/play/' + game.id + '/' + creatorToken;
        await sendCommandMessage({ app: ctx.app, sock: ctx.sock, chatId: ctx.senderId, message: null, commandUrl: creatorUrl, text: 'Undangan dibuat. Ini akses Web Arena pribadi Anda sebagai pemain X.', options: { urlButton: { text: 'Buka Web Arena', url: creatorUrl }, footer: 'OCARLIZ BOT · PRIVATE GAME ACCESS' } }).catch(error => ctx.app.logger.warn({ err: error, gameId: game.id }, 'Creator Web Arena CTA delivery failed'));
      }
      return;
    }
    return showBoard(ctx, game);
  }
};
