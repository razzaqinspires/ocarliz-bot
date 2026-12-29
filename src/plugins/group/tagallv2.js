import { runTagAllV2 } from '../../services/group-command-service.js';

export default {
  name: 'tagallv2',
  category: 'GROUP',
  usage: '[pesan opsional]',
  description: 'Mention massal dengan satu label @semua dan metadata mention peserta.',
  groupOnly: true,
  adminOnly: true,
  capabilities: ['database-heavy', 'render'],
  complexity: 3,
  async execute(ctx) {
    return runTagAllV2(ctx);
  }
};
