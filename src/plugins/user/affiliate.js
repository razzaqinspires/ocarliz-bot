function money(value) {
  return 'Rp' + Math.max(0, Math.round(Number(value) || 0)).toLocaleString('id-ID');
}

function publicOrigin(ctx) {
  const value = ctx.app.cloudflareTunnel?.publicUrl || ctx.app.config.publicBaseUrl;
  let url;
  try { url = new URL(String(value || '')); }
  catch { throw new Error('Public website belum tersedia. Aktifkan Cloudflare Tunnel atau konfigurasi publicBaseUrl HTTPS.'); }
  if (!['http:', 'https:'].includes(url.protocol)
    || ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname.toLowerCase())
    || url.hostname.toLowerCase().endsWith('.localhost')) {
    throw new Error('Tracking link membutuhkan public URL yang dapat diakses dari internet. Cloudflare Tunnel belum siap.');
  }
  return url.origin;
}

function campaignRow(campaign, prefix) {
  const remaining = Math.max(0, Number(campaign.fundedAmount) - Number(campaign.spentAmount));
  return {
    title: String(campaign.title).slice(0, 24),
    description: campaign.model + ' · reward ' + (campaign.model === 'CPS' ? campaign.rewardValue + '%' : money(campaign.rewardValue)) + ' · dana ' + money(remaining),
    id: prefix + 'affiliate link ' + campaign.id
  };
}

function listButton(title, sectionTitle, rows) {
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({ title, sections: [{ title: sectionTitle, rows: rows.slice(0, 10) }] })
  };
}

export default {
  name: 'affiliate',
  aliases: ['afiliasi', 'affmarketing'],
  category: 'USER',
  usage: '[register|catalog|link <campaign>|balance|stats|history|withdraw|campaign|review|withdrawal-detail|help]',
  description: 'Affiliate Marketing independen: katalog kampanye, tracking URL publik, statistik klik/konversi, wallet, dan withdrawal. Tidak membutuhkan keanggotaan Murid Bot.',
  capabilities: ['database-heavy', 'network'],
  complexity: 3,
  freeEnergy: true,

  async execute(ctx) {
    const prefix = ctx.prefix || '.';
    const service = ctx.app.affiliateMarketing;
    const action = String(ctx.args[0] || 'home').toLowerCase();
    const isOwner = Boolean(ctx.isOwner);

    if (action === 'register' || action === 'daftar') {
      if (ctx.serialized?.isGroup) return ctx.reply('Registrasi affiliate dilakukan melalui chat pribadi.');
      const { member, created } = await service.register(ctx.senderId, ctx.senderName);
      const wallet = service.getWallet(ctx.senderId);
      return ctx.reply([
        '*AFFILIATE MARKETING · REGISTRATION*',
        created ? 'Registrasi affiliate berhasil.' : 'Akun affiliate Anda sudah aktif.',
        '',
        'Nama: ' + member.name,
        'Affiliate ID: *' + member.code + '*',
        'Status: ACTIVE',
        'Available balance: ' + money(wallet.availableBalance),
        '',
        'Tidak perlu mendaftar sebagai murid Murid Bot untuk mengikuti program affiliate.',
        'Gunakan .affiliate catalog untuk melihat katalog kampanye.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Buka Katalog', id: prefix + 'affiliate catalog' },
          { text: 'Lihat Balance', id: prefix + 'affiliate balance' }
        ],
        footer: 'AFFILIATE MARKETING · MEMBER CENTER'
      });
    }

    if (action === 'catalog' || action === 'campaigns' || action === 'home') {
      const campaigns = service.listCampaigns({ activeOnly: true });
      const body = [
        '*AFFILIATE MARKETING · PROMOTION CATALOG*',
        '*PROGRAM & CAMPAIGN DIRECTORY*',
        'Program independen untuk mempromosikan kampanye advertiser. Tidak perlu menjadi anggota Murid Bot atau Premium.',
        '',
        '*MODEL KOMPENSASI*',
        'CPC — reward per klik unik yang valid dan disetujui.',
        'CPA — reward per tindakan yang berhasil dan diverifikasi.',
        'CPL — reward per lead valid yang diverifikasi.',
        'CPS — persentase dari nilai penjualan yang tervalidasi.',
        '',
        '*KAMPANYE AKTIF & TERDANAI*',
        ...(campaigns.length ? campaigns.map((item, index) =>
          (index + 1) + '. *' + item.title + '* · ' + item.model + ' · ' +
          (item.model === 'CPS' ? item.rewardValue + '% dari penjualan tervalidasi' : money(item.rewardValue) + ' per event valid') +
          '\n' + String(item.description || 'Tidak ada deskripsi.').slice(0, 180)
        ) : ['Belum ada kampanye aktif yang didanai.']),
        '',
        'Untuk bergabung: .affiliate register',
        'Untuk membuat tracking URL: .affiliate link ID_KAMPANYE [placement]',
        'Contoh placement: group-umum, status-wa, telegram-channel.',
        'Wallet: .affiliate balance · Statistik: .affiliate stats · Riwayat: .affiliate history',
        '',
        'Klik/conversion bukan pendapatan otomatis. Reward masuk ke wallet setelah event diperiksa owner dan dana kampanye tersedia.',
        'Referral pendaftaran Murid Bot adalah program terpisah: .referral.'
      ].join('\n');
      const registered = service.getMember(ctx.senderId);
      const rows = campaigns.map(item => campaignRow(item, prefix));
      const quickReplies = [
        ...(!registered ? [{ text: 'Daftar Affiliate', id: prefix + 'affiliate register' }] : []),
        { text: 'Affiliate Balance', id: prefix + 'affiliate balance' },
        { text: 'Promotion Stats', id: prefix + 'affiliate stats' },
        { text: 'Referral Murid Bot', id: prefix + 'referral' }
      ];
      return ctx.reply(body, {
        ...(rows.length ? { nativeButtons: [listButton('Promotion Catalog', 'Kampanye aktif', rows)] } : {}),
        quickReplies,
        footer: 'AFFILIATE MARKETING · PROMOTION CATALOG'
      });
    }

    if (action === 'link' || action === 'share') {
      try {
        const campaignId = ctx.args[1];
        const placement = ctx.args.slice(2).join('-') || 'general';
        const { link, created } = await service.createLink(ctx.senderId, campaignId, placement);
        const url = publicOrigin(ctx) + '/go/' + link.token;
        return ctx.reply([
          '*AFFILIATE · TRACKING LINK*',
          'Campaign: ' + link.campaignId,
          'Placement: ' + link.placement,
          'Status: ACTIVE',
          '',
          url,
          '',
          created ? 'Tracking URL baru dibuat.' : 'Tracking URL sebelumnya digunakan kembali.',
          'Salin URL ini untuk dipromosikan ke grup WhatsApp, media sosial, atau kanal lain.',
          'Jangan mengubah token URL agar atribusi tetap tercatat.'
        ].join('\n'), {
          urlButton: { text: 'Open Promotion URL', url },
          quickReplies: [
            { text: 'Lihat Katalog', id: prefix + 'affiliate catalog' },
            { text: 'Lihat Statistik', id: prefix + 'affiliate stats' }
          ],
          footer: 'AFFILIATE MARKETING · TRACKED PROMOTION'
        });
      } catch (error) {
        return ctx.reply(error.message, { quickReplies: [{ text: 'Buka Katalog', id: prefix + 'affiliate catalog' }] });
      }
    }

    if (action === 'balance' || action === 'wallet') {
      const member = service.getMember(ctx.senderId);
      if (!member) return ctx.reply('Akun affiliate belum terdaftar. Gunakan .affiliate register terlebih dahulu.');
      const wallet = service.getWallet(ctx.senderId);
      return ctx.reply([
        '*AFFILIATE WALLET*',
        'Affiliate ID: ' + member.code,
        '',
        'Available balance: *' + money(wallet.availableBalance) + '*',
        'Reserved withdrawal: ' + money(wallet.reservedBalance),
        'Total approved earnings: ' + money(wallet.totalEarned),
        'Total withdrawn: ' + money(wallet.totalWithdrawn),
        '',
        'Pendapatan hanya berasal dari event kampanye yang disetujui dan memiliki pendanaan.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Riwayat Wallet', id: prefix + 'affiliate history' },
          { text: 'Ajukan Withdrawal', id: prefix + 'affiliate help' }
        ],
        footer: 'AFFILIATE MARKETING · WALLET'
      });
    }

    if (action === 'stats') {
      const member = service.getMember(ctx.senderId);
      if (!member) return ctx.reply('Akun affiliate belum terdaftar. Gunakan .affiliate register.');
      const stats = service.stats(ctx.senderId);
      const wallet = service.getWallet(ctx.senderId);
      return ctx.reply([
        '*AFFILIATE · PROMOTION ANALYTICS*',
        'Affiliate ID: ' + member.code,
        'Tracking links: ' + stats.links,
        'Total clicks: ' + stats.clicks,
        'Unique clicks: ' + stats.uniqueClicks,
        'Events pending review: ' + stats.pendingEvents,
        'Approved events: ' + stats.approvedEvents,
        'Rejected events: ' + stats.rejectedEvents,
        'Available balance: ' + money(wallet.availableBalance),
        '',
        'Klik unik tetap perlu validasi sebelum dapat menjadi reward CPC. Untuk CPA/CPL/CPS, conversion wajib mempunyai bukti dari sumber kampanye.'
      ].join('\n'));
    }

    if (action === 'history') {
      const rows = service.history(ctx.senderId, 20);
      return ctx.reply([
        '*AFFILIATE · WALLET LEDGER*',
        ...(rows.length ? rows.map(item =>
          new Date(item.createdAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) +
          ' · ' + item.type + ' · ' + (item.direction === 'debit' ? '-' : '+') + money(item.amount) +
          (item.description ? '\n' + item.description : '')
        ) : ['Belum ada transaksi wallet.'])
      ].join('\n'));
    }

    if (action === 'withdraw') {
      if (ctx.serialized?.isGroup) return ctx.reply('Permintaan withdrawal hanya tersedia melalui chat pribadi.');
      try {
        const fields = ctx.args.slice(1).join(' ').split('|').map(value => value.trim());
        if (fields.length !== 4) {
          return ctx.reply([
            '*AFFILIATE · WITHDRAWAL REQUEST*',
            'Format: .affiliate withdraw NOMINAL|METODE|NOMOR_AKUN|NAMA_PEMILIK',
            'Contoh: .affiliate withdraw 50000|DANA|081234567890|Nama Pemilik',
            '',
            'Withdrawal akan memindahkan saldo tersedia ke saldo yang dicadangkan sampai owner memprosesnya.'
          ].join('\n'));
        }
        const request = await service.requestWithdrawal(ctx.senderId, fields[0], fields[1], fields[2], fields[3]);
        const ownerNumbers = ctx.app.config.ownerNumbers || [];
        await Promise.allSettled(ownerNumbers.map(number => ctx.sock.sendMessage(number + '@s.whatsapp.net', {
          text: [
            '*AFFILIATE · WITHDRAWAL REVIEW*',
            'Request: ' + request.id,
            'Affiliate: ' + request.affiliateUserId,
            'Nominal: ' + money(request.amount),
            'Metode: ' + request.method,
            'Nomor: ' + request.accountNumber,
            'Nama: ' + request.accountName,
            '',
            'Setelah transfer manual: .affiliate payout ' + request.id,
            'Tolak: .affiliate reject-withdrawal ' + request.id
          ].join('\n')
        })));
        return ctx.reply('Permintaan withdrawal *' + request.id + '* diterima. Saldo telah dicadangkan dan menunggu proses owner. Transfer tidak dilakukan otomatis.');
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'campaign') {
      const sub = String(ctx.args[1] || 'list').toLowerCase();
      if (sub === 'inspect' || sub === 'report') {
        if (!isOwner) return ctx.reply('Laporan detail kampanye hanya dapat dilihat owner.');
        const report = service.campaignReport(ctx.args[2]);
        if (!report) return ctx.reply('Kampanye tidak ditemukan.');
        const campaign = report.campaign;
        return ctx.reply([
          '*AFFILIATE · CAMPAIGN PERFORMANCE REPORT*',
          'ID: ' + campaign.id,
          'Nama: ' + campaign.title,
          'Status: ' + String(campaign.status).toUpperCase(),
          'Model: ' + campaign.model,
          'Reward: ' + (campaign.model === 'CPS' ? campaign.rewardValue + '%' : money(campaign.rewardValue)),
          '',
          'Budget cap: ' + money(campaign.budgetCap),
          'Dana diterima: ' + money(campaign.fundedAmount),
          'Reward terpakai: ' + money(campaign.spentAmount),
          'Dana tersisa: ' + money(report.remainingFunds),
          '',
          'Total klik: ' + report.clicks,
          'Klik unik: ' + report.uniqueClicks,
          'Event pending: ' + report.pendingEvents,
          'Event disetujui: ' + report.approvedEvents,
          'Event ditolak: ' + report.rejectedEvents,
          'Total reward disetujui: ' + money(report.approvedReward),
          '',
          'Pendanaan dicatat hanya setelah dana advertiser benar-benar diterima.'
        ].join('\n'));
      }

      if (sub === 'create') {
        if (!isOwner) return ctx.reply('Pembuatan kampanye hanya dapat dilakukan owner.');
        const fields = ctx.args.slice(2).join(' ').split('|').map(value => value.trim());
        if (fields.length !== 6) {
          return ctx.reply([
            '*AFFILIATE · CREATE CAMPAIGN*',
            'Format: .affiliate campaign create JUDUL|DESKRIPSI|URL|MODEL|REWARD|BATAS_ANGGARAN',
            'Model: CPC (reward per valid click), CPA/CPL (reward per approved action), CPS (persentase sale).',
            'Contoh: .affiliate campaign create Promo Gadget|Katalog gadget|https://example.com/catalog|CPC|500|1000000',
            '',
            'Kampanye dibuat pending_funding. Aktifkan hanya setelah dana advertiser benar-benar diterima dan dicatat.'
          ].join('\n'));
        }
        try {
          const campaign = await service.createCampaign({
            title: fields[0], description: fields[1], targetUrl: fields[2],
            model: fields[3], rewardValue: fields[4], budgetCap: fields[5], ownerId: ctx.senderId
          });
          return ctx.reply([
            '*CAMPAIGN CREATED*',
            'ID: ' + campaign.id,
            'Judul: ' + campaign.title,
            'Model: ' + campaign.model,
            'Reward: ' + (campaign.model === 'CPS' ? campaign.rewardValue + '%' : money(campaign.rewardValue)),
            'Budget cap: ' + money(campaign.budgetCap),
            'Status: PENDING FUNDING',
            '',
            'Catat dana advertiser setelah benar-benar diterima:',
            '.affiliate campaign fund ' + campaign.id + ' NOMINAL REFERENSI',
            'Lalu aktifkan: .affiliate campaign activate ' + campaign.id
          ].join('\n'));
        } catch (error) { return ctx.reply(error.message); }
      }

      if (sub === 'fund') {
        if (!isOwner) return ctx.reply('Pencatatan pendanaan kampanye hanya dapat dilakukan owner.');
        try {
          const campaign = await service.fundCampaign(ctx.args[2], ctx.args[3], ctx.args.slice(4).join(' '), ctx.senderId);
          return ctx.reply('Pendanaan kampanye ' + campaign.id + ' dicatat. Total dana diterima: ' + money(campaign.fundedAmount) + '. Aktifkan dengan .affiliate campaign activate ' + campaign.id + '.');
        } catch (error) { return ctx.reply(error.message); }
      }

      if (sub === 'activate' || sub === 'stop') {
        if (!isOwner) return ctx.reply('Kontrol status kampanye hanya dapat dilakukan owner.');
        try {
          const campaign = sub === 'activate'
            ? await service.activateCampaign(ctx.args[2])
            : await service.stopCampaign(ctx.args[2]);
          return ctx.reply('Kampanye ' + campaign.id + ' (' + campaign.title + ') sekarang berstatus ' + campaign.status.toUpperCase() + '.');
        } catch (error) { return ctx.reply(error.message); }
      }

      const campaigns = service.listCampaigns({ activeOnly: !isOwner });
      return ctx.reply([
        '*AFFILIATE · CAMPAIGN DIRECTORY*',
        ...(campaigns.length ? campaigns.map(item =>
          item.id + ' · ' + item.title + ' · ' + item.model + ' · ' + item.status +
          ' · funded ' + money(item.fundedAmount) + ' · spent ' + money(item.spentAmount)
        ) : ['Tidak ada kampanye yang tersedia.'])
      ].join('\n'));
    }

    if (action === 'conversion') {
      if (!isOwner) return ctx.reply('Pencatatan conversion eksternal hanya dapat dilakukan owner.');
      try {
        const event = await service.recordConversion(ctx.args[1], ctx.args[2], ctx.args[3] || 0);
        return ctx.reply('Conversion dicatat sebagai pending review. Event: ' + event.id + '. Nilai reward estimasi: ' + money(event.rewardAmount) + '. Validasi melalui .affiliate review ' + event.id + ' approve|reject.');
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'review' || action === 'review-click') {
      if (!isOwner) return ctx.reply('Validasi event affiliate hanya dapat dilakukan owner.');
      try {
        const decision = String(ctx.args[2] || '').toLowerCase();
        if (!['approve', 'reject'].includes(decision)) return ctx.reply('Gunakan .affiliate review EVENT_ID approve atau reject.');
        const event = await service.reviewEvent(ctx.args[1], decision === 'approve', ctx.senderId);
        return ctx.reply('Event ' + event.id + ' telah ' + (decision === 'approve' ? 'disetujui dan dikreditkan ke wallet jika dana kampanye tersedia.' : 'ditolak; tidak ada reward yang dikreditkan.'));
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'events' || action === 'review-queue') {
      if (!isOwner) return ctx.reply('Antrean event affiliate hanya dapat dilihat owner.');
      const events = service.pendingEvents();
      return ctx.reply([
        '*AFFILIATE · EVENT REVIEW QUEUE*',
        ...(events.length ? events.map(item =>
          item.id + ' · ' + item.type + ' · ' + item.campaignId + ' · ' + item.affiliateUserId
        ) : ['Tidak ada event tertunda.']),
        '',
        'Setujui/tolak: .affiliate review EVENT_ID approve|reject'
      ].join('\n'));
    }

    if (action === 'withdrawals') {
      if (!isOwner) return ctx.reply('Antrean withdrawal hanya dapat dilihat owner.');
      const requests = service.pendingWithdrawals();
      return ctx.reply([
        '*AFFILIATE · WITHDRAWAL QUEUE*',
        ...(requests.length ? requests.map(item =>
          item.id + ' · ' + money(item.amount) + ' · ' + item.method + ' · ' + item.affiliateUserId
        ) : ['Tidak ada withdrawal tertunda.']),
        '',
        'Detail rekening owner (chat pribadi): .affiliate withdrawal-detail REQUEST_ID',
        'Setelah transfer manual: .affiliate payout REQUEST_ID',
        'Tolak: .affiliate reject-withdrawal REQUEST_ID'
      ].join('\n'));
    }

    if (action === 'withdrawal-detail' || action === 'withdrawal-info') {
      if (!isOwner) return ctx.reply('Detail rekening withdrawal hanya dapat dilihat owner.');
      if (ctx.serialized?.isGroup) return ctx.reply('Detail rekening hanya dapat dibuka di chat pribadi owner.');
      const request = service.getWithdrawal(ctx.args[1]);
      if (!request) return ctx.reply('Permintaan withdrawal tidak ditemukan.');
      return ctx.reply([
        '*AFFILIATE · PRIVATE WITHDRAWAL DETAIL*',
        'Request: ' + request.id,
        'Affiliate: ' + request.affiliateUserId,
        'Status: ' + String(request.status).toUpperCase(),
        'Nominal: ' + money(request.amount),
        'Metode: ' + request.method,
        'Nomor akun/rekening: ' + request.accountNumber,
        'Nama pemilik: ' + request.accountName,
        '',
        request.status === 'pending'
          ? 'Lakukan transfer manual terlebih dahulu, lalu catat dengan .affiliate payout ' + request.id
          : 'Data ini hanya untuk pemeriksaan riwayat. Tidak ada transfer otomatis.'
      ].join('\n'));
    }

    if (action === 'payout' || action === 'reject-withdrawal') {
      if (!isOwner) return ctx.reply('Pemrosesan withdrawal hanya dapat dilakukan owner.');
      try {
        const request = await service.reviewWithdrawal(ctx.args[1], action === 'payout', ctx.senderId);
        await ctx.sock.sendMessage(request.affiliateUserId, {
          text: action === 'payout'
            ? 'Withdrawal ' + request.id + ' sebesar ' + money(request.amount) + ' telah dicatat sebagai sudah ditransfer owner.'
            : 'Withdrawal ' + request.id + ' ditolak. Saldo yang dicadangkan telah dikembalikan ke available balance.'
        }).catch(error => ctx.app.logger.warn({ err: error, withdrawalId: request.id }, 'Affiliate withdrawal notification failed'));
        return ctx.reply('Withdrawal ' + request.id + ' berstatus ' + request.status.toUpperCase() + '.');
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'help') {
      return ctx.reply([
        '*AFFILIATE MARKETING · COMMAND GUIDE*',
        '.affiliate register — daftar affiliate (tidak wajib menjadi murid)',
        '.affiliate catalog — lihat katalog promosi yang aktif',
        '.affiliate link CAMPAIGN_ID [placement] — buat tracking URL',
        '.affiliate stats — statistik klik dan event',
        '.affiliate balance — available, reserved, dan total earnings',
        '.affiliate history — riwayat wallet ledger',
        '.affiliate withdraw NOMINAL|METODE|NOMOR|NAMA — ajukan pencairan',
        '',
        '*OWNER CAMPAIGN CONTROL*',
        '.affiliate campaign create JUDUL|DESKRIPSI|URL|MODEL|REWARD|BUDGET',
        '.affiliate campaign fund ID NOMINAL REFERENSI',
        '.affiliate campaign activate ID',
        '.affiliate campaign stop ID',
        '.affiliate campaign inspect ID — laporan performa dan saldo kampanye',
        '.affiliate conversion TOKEN REF [SALE_AMOUNT]',
        '.affiliate review EVENT_ID approve|reject',
        '.affiliate events',
        '.affiliate withdrawals',
        '.affiliate withdrawal-detail REQUEST_ID — detail rekening owner, hanya chat pribadi',
        '.affiliate payout REQUEST_ID',
        '.affiliate reject-withdrawal REQUEST_ID',
        '',
        'Model CPC/CPA/CPL memakai reward tetap; CPS memakai persentase nilai penjualan. CPM belum aktif. Klik biasa hanya menjadi tracking event/pending review, bukan pendapatan otomatis.',
        'Saldo hanya dikreditkan setelah event disetujui dan tersedia dana kampanye. Kampanye harus didanai dari pembayaran advertiser yang benar-benar diterima.'
      ].join('\n'));
    }

    const member = service.getMember(ctx.senderId);
    const wallet = service.getWallet(ctx.senderId);
    return ctx.reply([
      '*AFFILIATE MARKETING CENTER*',
      member ? 'Status: ACTIVE · ' + member.code : 'Status: NOT REGISTERED',
      '',
      'Monetisasi promosi katalog/URL melalui campaign dan tracking link.',
      'Keanggotaan Murid Bot tidak diperlukan.',
      '',
      'Available balance: ' + money(wallet.availableBalance),
      'Gunakan .affiliate register untuk bergabung.',
      'Gunakan .affiliate catalog untuk melihat katalog promosi.',
      'Gunakan .affiliate help untuk seluruh command.'
    ].join('\n'), {
      quickReplies: [
        { text: member ? 'Buka Katalog' : 'Daftar Affiliate', id: prefix + (member ? 'affiliate catalog' : 'affiliate register') },
        { text: 'Wallet Balance', id: prefix + 'affiliate balance' }
      ],
      footer: 'AFFILIATE MARKETING · INDEPENDENT PROGRAM'
    });
  }
};
