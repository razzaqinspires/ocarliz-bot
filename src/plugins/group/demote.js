import { runGroupParticipantAction } from '../../services/group-command-service.js';

export default {
  name: 'demote',
  category: 'GROUP',
  usage: '<@tag/reply>',
  description: 'Turunkan admin terpilih menjadi anggota biasa.',
  groupOnly: true,
  adminOnly: true,
  capabilities: ['group-mutation', 'database-heavy'],
  complexity: 3,
  async execute(ctx) {
    return runGroupParticipantAction(ctx, 'demote');
  }
};
