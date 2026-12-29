export const OCARLIZ_OFFICIAL_CHANNEL_JID = '120363434509710428@newsletter';
export const OCARLIZ_OFFICIAL_CHANNEL_NAME = 'OCARLIZ-BOT OFFICIAL';

const RECOVERY_MESSAGES = Object.freeze({
  success: [
    'OCARLIZ EBOT RECOVERY BERHASIL',
    '',
    'Pemulihan akses berhasil disimpan.',
    'Mode: SELF',
    'Akses Ebot: AKTIF',
    'Akses pengguna: Owner dan Ebot.'
  ].join('\n'),
  failure: [
    'OCARLIZ EBOT RECOVERY GAGAL',
    '',
    'Pemulihan akses tidak berhasil disimpan.',
    'Mode akses tidak diubah oleh proses pemulihan ini.',
    'Periksa log runtime dan database owner-config.'
  ].join('\n')
});

/**
 * Publish an Ebot recovery status to the configured official WhatsApp Channel.
 * The metadata check prevents accidentally posting to a stale or mismatched JID.
 */
export async function sendEbotRecoveryNotification(sock, status) {
  if (!['success', 'failure'].includes(status)) {
    throw new TypeError('Ebot recovery notification status must be success or failure.');
  }
  if (typeof sock?.newsletterMetadata !== 'function') {
    throw new Error('Baileys newsletterMetadata() is unavailable on this socket.');
  }
  if (typeof sock?.sendMessage !== 'function') {
    throw new Error('Baileys sendMessage() is unavailable on this socket.');
  }

  const channel = await sock.newsletterMetadata('jid', OCARLIZ_OFFICIAL_CHANNEL_JID);
  if (!channel || channel.id !== OCARLIZ_OFFICIAL_CHANNEL_JID) {
    throw new Error('Official OCARLIZ Channel could not be verified by JID.');
  }
  if (String(channel.name || '').trim() !== OCARLIZ_OFFICIAL_CHANNEL_NAME) {
    throw new Error('Official OCARLIZ Channel name does not match the configured destination.');
  }

  return sock.sendMessage(OCARLIZ_OFFICIAL_CHANNEL_JID, {
    text: RECOVERY_MESSAGES[status]
  });
}
