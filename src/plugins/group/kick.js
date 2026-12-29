import { runGroupParticipantAction } from '../../services/group-command-service.js';

export default {
  name: 'kick',
  category: 'GROUP',
  usage: '<@tag/reply>',
  description: 'Keluarkan satu atau beberapa anggota melalui mention atau reply.',
  groupOnly: true,
  adminOnly: true,
  capabilities: ['group-mutation', 'database-heavy'],
  complexity: 3,
  async execute(ctx) {
    return runGroupParticipantAction(ctx, 'kick');
  }
};
