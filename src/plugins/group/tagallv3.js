import { runTagAllV3 } from '../../services/group-command-service.js';

export default {
  name: 'tagallv3',
  category: 'GROUP',
  usage: '<@tag1 @tag2 | session_id slot|pesan>',
  description: 'Kirim pesan berbeda secara privat melalui DM terpisah kepada anggota yang ditandai.',
  groupOnly: false,
  adminOnly: false,
  capabilities: ['network', 'database-heavy', 'render'],
  complexity: 4,
  cooldown: 30,
  async execute(ctx) {
    return runTagAllV3(ctx);
  }
};
