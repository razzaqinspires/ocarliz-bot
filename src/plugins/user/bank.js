function money(value) {
  return Math.max(0, Number(value) || 0).toLocaleString('id-ID');
}
function amountArg(value) {
  if (!/^\d+$/.test(String(value || ''))) throw new Error('Masukkan jumlah koin bulat, contoh .bank deposit 500.');
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('Jumlah minimal adalah 1 koin.');
  return amount;
}

export default {
  name: 'bank',
  aliases: ['walletbank', 'rekening'],
  category: 'USER',
  usage: '[balance|deposit <koin>|withdraw <koin>|history|treasury]',
  description: 'Bank OCARLIZ: rekening tabungan pemain, wallet transfer, dan treasury Store.',
  capabilities: ['database-heavy'],
  complexity: 2,
  freeEnergy: true,
  async execute(ctx) {
    const action = String(ctx.args[0] || 'balance').toLowerCase();
    const bank = ctx.app.bank;

    try {
      if (action === 'deposit' || action === 'setor') {
        const amount = amountArg(ctx.args[1]);
        const result = await bank.deposit(ctx.senderId, amount);
        return ctx.reply([
          '*BANK OCARLIZ · DEPOSIT SUCCESS*',
          'Nominal: ' + money(result.amount) + ' koin',
          'Sisa wallet: ' + money(result.walletBalance),
          'Saldo tabungan: ' + money(result.savingsBalance),
          'Transaction ID: ' + result.transactionId,
          '',
          'Setoran tidak dikenakan biaya dan tidak menghasilkan bunga.'
        ].join('\n'), {
          quickReplies: [
            { text: 'Saldo Bank', id: '.bank balance' },
            { text: 'Tarik Koin', id: '.bank withdraw ' + result.amount }
          ]
        });
      }

      if (action === 'withdraw' || action === 'tarik') {
        const amount = amountArg(ctx.args[1]);
        const result = await bank.withdraw(ctx.senderId, amount);
        return ctx.reply([
          '*BANK OCARLIZ · WITHDRAW SUCCESS*',
          'Nominal: ' + money(result.amount) + ' koin',
          'Saldo wallet: ' + money(result.walletBalance),
          'Sisa tabungan: ' + money(result.savingsBalance),
          'Transaction ID: ' + result.transactionId
        ].join('\n'));
      }

      if (action === 'history' || action === 'mutasi') {
        const rows = await bank.history(ctx.senderId, 15);
        return ctx.reply([
          '*BANK OCARLIZ · MUTASI REKENING*',
          '',
          ...(rows.length ? rows.map(item =>
            item.id + ' · ' + item.type.toUpperCase() + ' · ' + money(item.amount) + ' koin · ' + item.description
          ) : ['Belum ada transaksi Bank.']),
          '',
          'Store purchases juga tercatat dalam jurnal Bank.'
        ].join('\n'));
      }

      if (action === 'treasury') {
        if (!ctx.isOwner) return ctx.reply('Informasi treasury hanya dapat dilihat owner.');
        const report = await bank.treasuryLedger(25);
        return ctx.reply([
          '*BANK OCARLIZ · TREASURY*',
          'Saldo treasury: ' + money(report.treasuryCoins) + ' koin',
          '',
          '*STORE REVENUE LEDGER*',
          ...(report.transactions.length ? report.transactions.map(item =>
            item.id + ' · ' + item.userId + ' · ' + item.description + ' · ' + money(item.amount) + ' koin'
          ) : ['Belum ada pendapatan Store.'])
        ].join('\n'));
      }

      if (action !== 'balance' && action !== 'saldo' && action !== 'home') {
        return ctx.reply('Gunakan .bank, .bank deposit <koin>, .bank withdraw <koin>, atau .bank history.');
      }
      const summary = await bank.summary(ctx.senderId);
      return ctx.reply([
        '*BANK OCARLIZ · REKENING PEMAIN*',
        'Wallet: ' + money(summary.walletCoins) + ' koin',
        'Tabungan Bank: ' + money(summary.savingsCoins) + ' koin',
        'Total aset pribadi: ' + money(summary.totalPersonalCoins) + ' koin',
        '',
        '*TRANSAKSI*',
        '.bank deposit 500',
        '.bank withdraw 500',
        '.bank history',
        '',
        'Deposit dan penarikan gratis. Saldo tabungan tidak mendapat bunga.',
        'Pembelian skin Store dibayarkan dari wallet dan masuk ke treasury bot.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Mutasi Bank', id: '.bank history' },
          { text: 'Store', id: '.store' }
        ],
        footer: 'BANK OCARLIZ · DIGITAL COIN ACCOUNT'
      });
    } catch (error) {
      return ctx.reply('Bank: ' + String(error.message || error));
    }
  }
};
