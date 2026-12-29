import { runGroupParticipantAction } from '../../services/group-command-service.js';

export default {
  name: 'promote',
  category: 'GROUP',
  usage: '<@tag/reply>',
  description: 'Promosikan anggota terpilih menjadi admin grup.',
  groupOnly: true,
  adminOnly: true,
  capabilities: ['group-mutation', 'database-heavy'],
  complexity: 3,
  async execute(ctx) {
    return runGroupParticipantAction(ctx, 'promote');
  }
};
