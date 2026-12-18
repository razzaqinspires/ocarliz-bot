import { sendCommandMessage } from '../../core/command-context.js';

function boardText(board) {
  return [
    board.slice(0, 3).map((mark, index) => (index + 1) + ':' + (mark || '·')).join('   '),
    board.slice(3, 6).map((mark, index) => (index + 4) + ':' + (mark || '·')).join('   '),
    board.slice(6, 9).map((mark, index) => (index + 7) + ':' + (mark || '·')).join('   ')
  ].join('\n');
}

function playerName(ctx, userId, fallback) {
  return ctx.app.databases.get('users').get(userId, {}).name || fallback;
}

async function showBoard(ctx, game) {
  const creator = playerName(ctx, game.creatorId, 'Player X');
  const opponent = game.mode === 'ai' ? 'Ocarliz AI' : playerName(ctx, game.opponentId, 'Player O');
  const image = await ctx.app.canvas.ticTacToe({
    board: game.board,
    turn: game.turn,
    title: game.status === 'pending' ? 'MATCH INVITATION' : game.status === 'finished' ? 'MATCH FINISHED' : 'LIVE TIC-TAC-TOE',
    mode: game.mode,
    creator,
    opponent,
    status: game.status,
    revision: game.revision || 0
  });

  const token = await ctx.app.games.issueWebToken(game, ctx.senderId);
  const webUrl = ctx.publicUrl ? ctx.publicUrl + '/play/' + game.id + '/' + token : null;
  const isAi = game.mode === 'ai';
  const turnLabel = game.status === 'pending'
    ? 'Menunggu konfirmasi Player O'
    : game.status === 'finished'
      ? (game.winner === 'draw' ? 'Pertandingan berakhir seri' : 'Pemenang: ' + (game.winner === 'X' ? creator : opponent))
      : isAi
        ? 'Giliran Anda (X)'
        : 'Giliran ' + (game.turn === 'X' ? creator + ' (X)' : opponent + ' (O)');

  const lastAction = isAi && Number.isInteger(game.lastPlayerMoveIndex)
    ? 'Langkah terakhir: Anda memilih posisi ' + (game.lastPlayerMoveIndex + 1)
      + (Number.isInteger(game.lastAiMoveIndex) ? '; Ocarliz AI merespons di posisi ' + (game.lastAiMoveIndex + 1) : '')
    : null;
  const statusLabel = game.status === 'active' ? 'Berlangsung' : game.status === 'pending' ? 'Menunggu konfirmasi' : 'Selesai';
  const caption = [
    '*OCARLIZ GAME ARENA*',
    '*TIC-TAC-TOE | ' + (isAi ? 'TANTANGAN AI' : 'DUEL PEMAIN') + '*',
    '',
    '*STATUS PERTANDINGAN*',
    statusLabel + ' · ' + turnLabel,
    'Taruhan: ' + (Number(game.bet || 0) > 0 ? Number(game.bet).toLocaleString('id-ID') + ' coin' : 'Tanpa taruhan'),
    '',
    '*PEMAIN*',
    'X · ' + creator,
    'O · ' + opponent,
    '',
    '*PAPAN SAAT INI*',
    boardText(game.board),
    ...(lastAction ? ['', lastAction] : []),
    '',
    game.status === 'active'
      ? (isAi
        ? 'Giliran Anda. Pilih kotak kosong melalui daftar posisi, buka Web Arena, atau balas gambar papan ini dengan angka 1–9. AI akan merespons satu kali setelah langkah valid.'
        : 'Pemain yang mendapat giliran dapat memilih kotak kosong melalui daftar, Web Arena, atau membalas gambar papan ini dengan angka 1–9.')
      : game.status === 'pending'
        ? 'Menunggu Player O menerima atau menolak undangan pertandingan.'
        : 'Pertandingan telah berakhir. Gunakan *Mulai ulang* untuk bermain kembali.'
  ].join('\n');

  const boardMessage = await ctx.sock.sendMessage(ctx.chatId, {
    image,
    caption
  }, { quoted: ctx.message });
  game.boardMessageId = boardMessage?.key?.id || null;
  game.boardMessageChatId = ctx.chatId;
  game.moveListMessageId = null;
  game.updatedAt = Date.now();
  await ctx.app.databases.get('games').set(game.chatId, game);

  // Keep the Web Arena CTA in the same conversation as the board (group or private).
  const ctaChatId = ctx.chatId;
  const quickReplies = isAi
    ? (game.status === 'active'
      ? [
          { text: 'Lihat papan', id: '.tictactoe status' },
          { text: 'Mulai ulang', id: '.tictactoe new' }
        ]
      : [
          { text: 'Main lagi vs AI', id: '.tictactoe new' },
          { text: 'Leaderboard', id: '.tictactoe leaderboard' }
        ])
    : [
        { text: 'Leaderboard', id: '.tictactoe leaderboard' },
        { text: 'Buka instruksi', id: '.tictactoe' }
      ];

  await sendCommandMessage({
    app: ctx.app,
    sock: ctx.sock,
    chatId: ctaChatId,
    message: null,
    commandUrl: webUrl || ctx.commandUrl,
    text: webUrl
      ? 'Buka Web Arena untuk melanjutkan pertandingan. Papan dan progres tersinkron dengan sesi WhatsApp.'
      : 'Web Arena belum tersedia. Lanjutkan permainan melalui daftar posisi atau reply angka 1–9.',
    options: {
      ...(webUrl ? { urlButton: { text: 'Buka Web Arena', url: webUrl } } : { cta: false }),
      quickReplies,
      footer: 'OCARLIZ BOT · GAME SESSION'
    }
  }).catch(error => ctx.app.logger.warn({ err: error, gameId: game.id }, 'Game Arena CTA delivery failed'));

  if (game.status === 'active') {
    const rows = game.board.map((mark, index) => ({
      title: 'Posisi ' + (index + 1) + (mark ? ' · ' + mark : ' · Kosong'),
      rowId: 'ttt:move:' + index,
      description: mark ? 'Posisi sudah terisi' : 'Pilih kotak ini'
    })).filter((row, index) => !game.board[index]);

    const listMessage = await ctx.sock.sendMessage(ctx.chatId, {
      text: '*KONTROL LANGKAH*\n' + turnLabel + '\nPilih posisi yang masih kosong. Anda juga dapat membalas gambar papan dengan angka 1–9.',
      footer: 'OCARLIZ GAME ARENA',
      title: 'PILIH POSISI',
      buttonText: 'Pilih posisi',
      sections: [{ title: 'Posisi yang tersedia', rows }]
    }, { quoted: boardMessage || ctx.message });
    game.moveListMessageId = listMessage?.key?.id || null;
    await ctx.app.databases.get('games').set(game.chatId, game);
  }
}

function modePrompt(ctx) {
  const body = ctx.serialized.isGroup
    ? [
        '*OCARLIZ GAME ARENA*',
        '*TIC-TAC-TOE · PILIH MODE*',
        '',
        'Mulai pertandingan dengan salah satu cara berikut:',
        '• Melawan Ocarliz AI: .tictactoe ai',
        '• Duel dengan anggota grup: .tictactoe @mention',
        '',
        'Duel pemain akan berstatus menunggu sampai lawan menerima undangan.'
      ].join('\n')
    : [
        '*OCARLIZ GAME ARENA*',
        '*TIC-TAC-TOE · MODE PRIVAT*',
        '',
        'Permainan pribadi melawan Ocarliz AI tersedia langsung di chat ini.',
        'Duel antarpemain hanya tersedia di grup WhatsApp agar kedua pemain berada dalam satu sesi.',
        '',
        'Pilih *Bermain vs AI* untuk memulai pertandingan.'
      ].join('\n');

  return ctx.reply(body, {
    quickReplies: [
      { text: 'Bermain vs AI', id: '.tictactoe ai' },
      { text: 'Leaderboard', id: '.tictactoe leaderboard' }
    ]
  });
}

export default {
  name: 'tictactoe',
  aliases: ['ttt', 'xo'],
  category: 'GAME',
  usage: '[ai|new|status|@mention|accept|decline|resign|leaderboard|1-9]',
  description: 'Tic-Tac-Toe lintas platform dengan AI minimax lokal, duel terkonfirmasi, Web Arena, daftar posisi, dan kontrol melalui reply angka 1–9.',
  capabilities: ['render', 'database-heavy', 'web-sync'],
  complexity: 4,
  async execute(ctx) {
    let action = String(ctx.args[0] || '').toLowerCase();
    const gamesDb = ctx.app.databases.get('games');
    let existing = ctx.app.games.get(ctx.chatId);

    if (action === 'status') {
      if (!existing || !['active', 'pending'].includes(existing.status)) {
        return ctx.reply('Tidak ada sesi Tic-Tac-Toe aktif pada chat ini.', { quickReplies: [{ text: 'Bermain vs AI', id: '.tictactoe ai' }] });
      }
      return showBoard(ctx, existing);
    }

    if (action === 'new') {
      if (existing && ['active', 'pending'].includes(existing.status)) {
        if (existing.mode !== 'ai' || existing.creatorId !== ctx.senderId) {
          return ctx.reply('Sesi yang sedang berjalan tidak dapat diganti. Selesaikan atau batalkan duel pemain terlebih dahulu.');
        }
        await gamesDb.delete(ctx.chatId);
        existing = null;
      }
      action = 'ai';
    }

    if (action === 'leaderboard') {
      const winners = ctx.app.databases.get('users').values()
        .map(user => ({ name: user.name || 'Pengguna', wins: user.gameWins || 0 }))
        .sort((a, b) => b.wins - a.wins)
        .slice(0, 10);
      return ctx.reply([
        '*OCARLIZ GAME ARENA*',
        '*TIC-TAC-TOE · LEADERBOARD*',
        '',
        ...winners.map((user, index) => (index + 1) + '. ' + user.name + ' — ' + user.wins + ' kemenangan'),
        '',
        winners.length ? 'Peringkat berdasarkan total kemenangan.' : 'Belum ada pertandingan yang selesai.'
      ].join('\n'));
    }

    if (action === 'accept') {
      if (!existing || existing.status !== 'pending' || existing.opponentId !== ctx.senderId) {
        return ctx.reply('Tidak ada undangan pertandingan yang menunggu konfirmasi Anda di chat ini.');
      }
      if (existing.bet > 0) {
        const economy = ctx.app.databases.get('economy');
        const wallet = economy.get(ctx.senderId, { coins: 0, escrow: 0 });
        if ((wallet.coins || 0) < existing.bet) {
          const creatorWallet = economy.get(existing.creatorId, { coins: 0, escrow: 0 });
          await economy.set(existing.creatorId, {
            ...creatorWallet,
            coins: (creatorWallet.coins || 0) + existing.bet,
            escrow: Math.max(0, (creatorWallet.escrow || 0) - existing.bet)
          });
          await gamesDb.delete(ctx.chatId);
          return ctx.reply('Saldo koin tidak mencukupi. Undangan dibatalkan dan taruhan Player X telah dikembalikan.');
        }
        await economy.set(ctx.senderId, {
          ...wallet,
          coins: wallet.coins - existing.bet,
          escrow: (wallet.escrow || 0) + existing.bet
        });
      }
      existing.status = 'active';
      existing.acceptedAt = Date.now();
      await gamesDb.set(ctx.chatId, existing);
      return showBoard(ctx, existing);
    }

    if (action === 'decline') {
      if (!existing || existing.status !== 'pending' || existing.opponentId !== ctx.senderId) {
        return ctx.reply('Tidak ada undangan pertandingan yang dapat ditolak di chat ini.');
      }
      const wallet = ctx.app.databases.get('economy').get(existing.creatorId, { coins: 0, escrow: 0 });
      if (existing.bet) {
        await ctx.app.databases.get('economy').set(existing.creatorId, {
          ...wallet,
          coins: (wallet.coins || 0) + existing.bet,
          escrow: Math.max(0, (wallet.escrow || 0) - existing.bet)
        });
      }
      await gamesDb.delete(ctx.chatId);
      return ctx.reply('Undangan pertandingan ditolak. Dana taruhan telah dikembalikan.');
    }

    if (action === 'resign' || action === 'surrender') {
      try {
        const game = await ctx.app.games.resign(ctx.chatId, ctx.senderId);
        return showBoard(ctx, game);
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    if (action === 'ai' && existing?.status === 'active' && existing.mode === 'ai') {
      return showBoard(ctx, existing);
    }
    if (!action && existing?.status === 'active' && existing.mode === 'ai') {
      return showBoard(ctx, existing);
    }
    if (existing && ['active', 'pending'].includes(existing.status)) {
      if (!ctx.serialized.isGroup && existing.mode !== 'ai') {
        return ctx.reply('Sesi duel ini hanya dapat dilanjutkan dari grup tempat pertandingan dibuat.');
      }
      const numericExisting = Number(action);
      if (Number.isInteger(numericExisting) && numericExisting >= 1 && numericExisting <= 9) {
        try {
          const game = await ctx.app.games.move(ctx.chatId, ctx.senderId, numericExisting - 1);
          return showBoard(ctx, game);
        } catch (error) {
          return ctx.reply('Langkah tidak dapat diproses: ' + error.message, {
            quickReplies: [{ text: 'Lihat papan', id: ctx.prefix + 'tictactoe' }]
          });
        }
      }
      if (action === 'move' && ctx.args[1]) {
        const position = Number(ctx.args[1]);
        if (!Number.isInteger(position) || position < 1 || position > 9) {
          return ctx.reply('Nomor posisi tidak valid. Gunakan angka 1 sampai 9.');
        }
        try {
          const game = await ctx.app.games.move(ctx.chatId, ctx.senderId, position - 1);
          return showBoard(ctx, game);
        } catch (error) {
          return ctx.reply('Langkah tidak dapat diproses: ' + error.message);
        }
      }
      if (existing.status === 'pending') return ctx.reply('Undangan pertandingan masih menunggu konfirmasi Player O.');
      if (action === 'ai' || !action) return showBoard(ctx, existing);
      return ctx.reply('Sesi masih aktif. Pilih posisi 1–9, balas pesan papan dengan angka, atau gunakan .tictactoe resign.');
    }

    if (action && action !== 'ai' && !/^[1-9]$/.test(action) && !ctx.serialized.mentions[0]) {
      return modePrompt(ctx);
    }
    if (action !== 'ai' && !ctx.serialized.isGroup) return modePrompt(ctx);

    const mentioned = ctx.serialized.mentions[0] || null;
    const botJids = [ctx.sock.user?.id, ctx.sock.user?.lid, ctx.sock.user?.phoneNumber].filter(Boolean);
    const normalizeJid = value => String(value || '').trim().toLowerCase().replace(/:\d+@/, '@');
    const isBotTarget = Boolean(mentioned && botJids.some(jid => normalizeJid(jid) === normalizeJid(mentioned)
      || normalizeJid(jid).split('@')[0] === normalizeJid(mentioned).split('@')[0]));
    if (isBotTarget) {
      return ctx.reply('Target tersebut merupakan akun bot. Undangan duel antarpemain tidak dibuat untuk akun bot. Pilih mode komputer melalui tombol *Bermain vs AI*.', {
        quickReplies: [{ text: 'Bermain vs AI', id: '.tictactoe ai' }]
      });
    }
    if (mentioned && mentioned === ctx.senderId) return ctx.reply('Anda tidak dapat mengundang akun sendiri sebagai lawan.');

    const mode = action === 'ai' ? 'ai' : 'pvp';
    if (mode === 'pvp' && !mentioned) return modePrompt(ctx);
    const betArg = ctx.args.find((value, index) => index > 0 && /^\d+$/.test(value));
    const bet = Number(betArg || 0);
    if (!Number.isInteger(bet) || bet < 0 || bet > 100000) {
      return ctx.reply('Nilai taruhan harus berupa bilangan bulat antara 0 sampai 100.000 coin.');
    }
    if (mode === 'ai' && bet > 0) return ctx.reply('Taruhan tidak tersedia untuk pertandingan melawan AI. Gunakan duel antarpemain untuk taruhan.');

    let game;
    try {
      game = await ctx.app.games.create({
        chatId: ctx.chatId,
        creatorId: ctx.senderId,
        opponentId: mode === 'pvp' ? mentioned : 'ai',
        mode,
        bet
      });
    } catch (error) {
      return ctx.reply(error.message);
    }

    if (mode === 'pvp') {
      game.status = 'pending';
      await gamesDb.set(ctx.chatId, game);
      const creatorToken = await ctx.app.games.issueWebToken(game, ctx.senderId);
      const opponentToken = await ctx.app.games.issueWebToken(game, mentioned);
      const inviteUrl = ctx.publicUrl ? ctx.publicUrl + '/play/' + game.id + '/' + opponentToken : null;
      await ctx.reply(
        '@' + mentioned.split('@')[0] + ', undangan pertandingan Tic-Tac-Toe dari ' + ctx.senderName + '.\n'
        + 'Taruhan: ' + bet.toLocaleString('id-ID') + ' coin.\n'
        + 'Konfirmasi undangan melalui tombol berikut atau perintah di grup ini.',
        {
          mentions: [mentioned],
          ...(inviteUrl ? { urlButton: { text: 'Buka Web Arena', url: inviteUrl } } : {}),
          quickReplies: [
            { text: 'Terima duel', id: '.ttt accept' },
            { text: 'Tolak duel', id: '.ttt decline' }
          ],
          footer: 'OCARLIZ BOT · GAME INVITATION'
        }
      );
      if (ctx.publicUrl) {
        const creatorUrl = ctx.publicUrl + '/play/' + game.id + '/' + creatorToken;
        await sendCommandMessage({
          app: ctx.app,
          sock: ctx.sock,
          chatId: ctx.senderId,
          message: null,
          commandUrl: creatorUrl,
          text: 'Undangan duel telah dibuat. Ini adalah tautan Web Arena pribadi Anda sebagai Player X.',
          options: {
            urlButton: { text: 'Buka Web Arena', url: creatorUrl },
            quickReplies: [{ text: 'Leaderboard', id: '.ttt leaderboard' }],
            footer: 'OCARLIZ BOT · PRIVATE GAME ACCESS'
          }
        }).catch(error => ctx.app.logger.warn({ err: error, gameId: game.id }, 'Creator Web Arena CTA delivery failed'));
      }
      return;
    }
    return showBoard(ctx, game);
  }
};
