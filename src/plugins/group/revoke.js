import { runGroupInviteRevoke } from '../../services/group-command-service.js';

export default {
  name: 'revoke',
  category: 'GROUP',
  usage: '',
  description: 'Cabut tautan undangan lama dan rotasi tautan grup.',
  groupOnly: true,
  adminOnly: true,
  capabilities: ['group-mutation'],
  complexity: 2,
  async execute(ctx) {
    return runGroupInviteRevoke(ctx);
  }
};
