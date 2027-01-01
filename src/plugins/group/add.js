import { runGroupParticipantAction } from '../../services/group-command-service.js';

export default {
  name: 'add',
  category: 'GROUP',
  usage: '<@tag/reply>',
  description: 'Tambahkan anggota menggunakan mention atau reply pesan anggota.',
  groupOnly: true,
  adminOnly: true,
  capabilities: ['group-mutation', 'database-heavy'],
  complexity: 3,
  async execute(ctx) {
    return runGroupParticipantAction(ctx, 'add');
  }
};
