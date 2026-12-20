function formatOutput(title, output) {
  const body = String(output || 'NEXORA tidak mengembalikan hasil.').trim().slice(0, 10500);
  return [title, body].filter(Boolean).join('\n\n');
}

function helpText() {
  return [
    '*NEXORA INSTAGRAM — OWNER COMMANDS*',
    '',
    '*Informasi & pencarian*',
    '.nexoraig status',
    '.nexoraig doctor',
    '.nexoraig session',
    '.nexoraig search <kata kunci> [--type all|reel|post|profile]',
    '.nexoraig users <kata kunci akun>\n.nexoraig reels <hashtag...>',
    '.nexoraig discover <hashtag...>',
    '.nexoraig saved',
    '.nexoraig profile <username>',
    '.nexoraig caption <instagram-url>',
    '',
    '*Permission Gate & antrean*',
    '.nexoraig permission status',
    '.nexoraig permission enable',
    '.nexoraig permission disable',
    '.nexoraig permission approve <reel-url> --evidence <ref> --by <owner>',
    '.nexoraig permission revoke <reel-url>',
    '.nexoraig queue',
    '.nexoraig queue approve <full-job-id>',
    '.nexoraig queue reject <full-job-id>',
    '',
    '*Pemrosesan lokal*',
    '.nexoraig download <reel-url>  (selalu tanpa upload)',
    '.nexoraig pipeline <reel-url>  (menyiapkan antrean)',
    '.nexoraig autopilot status',
    '.nexoraig autopilot start',
    '.nexoraig autopilot once',
    '.nexoraig autopilot stop',
    '',
    'Autopilot start menjalankan DRY-RUN. Autopilot once menjalankan satu siklus LIVE dan dapat mengunggah job yang sudah jatuh tempo tanpa konfirmasi antrean manual.',
    'Jika Permission Gate dinonaktifkan, pemeriksaan izin per-Reel dilewati dan job diteruskan ke publisher. Gunakan hanya untuk konten yang memang sudah mendapat izin.',
    'Download manual tetap tanpa upload; pipeline menyiapkan antrean. Login tetap dilakukan dari terminal.'
  ].join('\n');
}

export default {
  name: 'nexoraig',
  aliases: ['igcli', 'instagramcli'],
  category: 'OWNER',
  usage: 'search|reels|discover|permission|queue|download|pipeline|autopilot',
  description: 'Owner interface for the local NEXORA Instagram CLI engine.',
  ownerOnly: true,
  hidden: false,
  menuCommands: [
    'status', 'doctor', 'session', 'search', 'users', 'reels', 'discover', 'saved', 'profile', 'caption',
    'permission status', 'permission enable', 'permission disable', 'permission approve', 'permission revoke',
    'queue', 'queue approve', 'queue reject', 'download', 'pipeline',
    'autopilot status', 'autopilot start', 'autopilot once', 'autopilot stop'
  ],
  capabilities: ['network'],
  complexity: 4,
  cooldown: 5,

  async execute(ctx) {
    const [rawAction = 'status', ...values] = ctx.args;
    const action = String(rawAction).toLowerCase();
    const service = ctx.app.nexoraInstagram;
    try {
      if (action === 'help') return ctx.reply(helpText());
      await ctx.react('⏳');

      if (action === 'status') return ctx.reply(formatOutput('*NEXORA STATUS*', await service.status()));
      if (action === 'doctor') return ctx.reply(formatOutput('*NEXORA DOCTOR*', await service.doctor()));
      if (action === 'session') {
        const info = service.loginInstructions();
        return ctx.reply(['*NEXORA SESSION FILE*', info.path, '', info.note].join('\n'));
      }
      if (action === 'search') {
        if (!values.length) return ctx.reply('Gunakan: .nexoraig search <kata kunci>');
        return ctx.reply(formatOutput('*NEXORA SEARCH*', await service.search(values)));
      }
      if (action === 'users') {
        if (!values.length) return ctx.reply('Gunakan: .nexoraig users <kata kunci akun>');
        return ctx.reply(formatOutput('*AUTHENTICATED ACCOUNT SEARCH*', await service.searchUsers(values)));
      }
      if (action === 'reels') {
        if (!values.length) return ctx.reply('Gunakan: .nexoraig reels <hashtag1> [hashtag2 ...]');
        return ctx.reply(formatOutput('*AUTHENTICATED REELS SEARCH*', await service.searchReels(values)));
      }
      if (action === 'discover') {
        if (!values.length) return ctx.reply('Gunakan: .nexoraig discover <hashtag1> [hashtag2 ...]');
        return ctx.reply(formatOutput('*RECENT REELS DISCOVERY*', await service.discover(values)));
      }
      if (action === 'saved') return ctx.reply(formatOutput('*SAVED REELS — METADATA ONLY*', await service.savedReels()));
      if (action === 'profile') {
        if (values.length !== 1) return ctx.reply('Gunakan: .nexoraig profile <username>');
        return ctx.reply(formatOutput('*INSTAGRAM PROFILE*', await service.profile(values[0])));
      }
      if (action === 'caption') {
        if (values.length !== 1) return ctx.reply('Gunakan: .nexoraig caption <instagram-url>');
        return ctx.reply(formatOutput('*INSTAGRAM CAPTION*', await service.caption(values[0])));
      }
      if (action === 'permission') {
        const [permissionAction = 'status', ...args] = values;
        const result = await service.permission(permissionAction, args);
        const warning = ['disable', 'off'].includes(permissionAction.toLowerCase())
          ? '\n\n[INFO] Permission Gate bypass aktif. Pemrosesan dapat diteruskan ke antrean/publisher tanpa approval manual; pastikan izin penggunaan konten sudah diperoleh.'
          : '';
        return ctx.reply(formatOutput('*NEXORA PERMISSION GATE*', result) + warning);
      }
      if (action === 'queue') {
        const [queueAction = 'status', ...args] = values;
        return ctx.reply(formatOutput('*NEXORA QUEUE*', await service.queue(queueAction, args)));
      }
      if (action === 'download') {
        if (values.length !== 1) return ctx.reply('Gunakan: .nexoraig download <instagram-reel-url>');
        return ctx.reply(formatOutput('*NEXORA DOWNLOAD*', await service.download(values[0])));
      }
      if (action === 'pipeline') {
        if (values.length !== 1) return ctx.reply('Gunakan: .nexoraig pipeline <instagram-reel-url>');
        return ctx.reply(formatOutput('*NEXORA PIPELINE*', await service.pipeline(values[0])));
      }
      if (action === 'autopilot') {
        const [autopilotAction = 'status'] = values;
        return ctx.reply(formatOutput('*NEXORA AUTOPILOT*', await service.autopilot(autopilotAction)));
      }
      if (action === 'auth' || action === 'login' || action === 'upload') {
        return ctx.reply('Perintah ini tidak dijalankan melalui WhatsApp. Login/password dan publikasi langsung hanya boleh dilakukan dari terminal lokal NEXORA.');
      }
      return ctx.reply('Subcommand tidak dikenal. Gunakan .nexoraig help.');
    } catch (error) {
      ctx.app.logger.warn?.({ err: error, action }, 'NEXORA Instagram command failed');
      return ctx.reply('NEXORA: ' + String(error.message || error).slice(0, 1200));
    }
  }
};
