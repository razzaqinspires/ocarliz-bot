import { getAiChatPolicy } from '../../services/ai-chat-control.js';

export default {
  name: 'aichat',
  aliases: ['aiglobal', 'aistatus'],
  category: 'OWNER',
  usage: '[status|on|off|group|private]',
  description: 'Mengatur AI otomatis secara global, per grup, atau untuk semua pesan pribadi.',
  ownerOnly: true,
  hidden: true,
  capabilities: ['database-heavy'],
  complexity: 2,

  async execute(ctx) {
    const db = ctx.app.databases.get('owner-config');
    const settings = db.get('global', {});
    const args = (Array.isArray(ctx.args) ? ctx.args : []).map(value => String(value).toLowerCase());
    const action = args[0] || 'status';
    const prefix = ctx.prefix || '.';
    const chatId = String(ctx.chatId || ctx.serialized?.chatId || '');
    const isGroup = ctx.serialized?.isGroup === true || chatId.endsWith('@g.us');

    const makeStatus = () => {
      const globalEnabled = settings.aiChatEnabled !== false;
      const privatePolicy = getAiChatPolicy(settings, { isGroup: false });
      const lines = [
        '*OCARLIZ AI CHAT CONTROL*',
        'Global master: *' + (globalEnabled ? 'ON' : 'OFF') + '*',
        'Semua pesan pribadi: *' + (privatePolicy.enabled ? 'AKTIF' : 'NONAKTIF') + '* (' +
          (privatePolicy.hasOverride ? 'override ' + (privatePolicy.override ? 'ON' : 'OFF') : 'inherit') + ')'
      ];
      if (isGroup) {
        const groupPolicy = getAiChatPolicy(settings, { chatId, isGroup: true });
        lines.push('Grup ini: *' + (groupPolicy.enabled ? 'AKTIF' : 'NONAKTIF') + '* (' +
          (groupPolicy.hasOverride ? 'override ' + (groupPolicy.override ? 'ON' : 'OFF') : 'inherit') + ')');
      } else {
        lines.push('Cakupan grup: setiap grup menggunakan override masing-masing.');
      }
      lines.push(
        'Prioritas: global OFF selalu memblokir AI, termasuk override ON.',
        'Command bot non-AI tetap tersedia.',
        'Gunakan ' + prefix + 'aichat group status di dalam grup untuk memeriksa grup tersebut.'
      );
      return lines.join('\n');
    };

    if (action === 'status') {
      return ctx.reply(makeStatus(), {
        quickReplies: [
          { text: 'AI status', id: prefix + 'aichat status' },
          { text: 'AI global OFF', id: prefix + 'aichat off' }
        ],
        footer: 'OCARLIZ BOT · AI CHAT CONTROL'
      });
    }

    if (action === 'on' || action === 'off') {
      const enabled = action === 'on';
      settings.aiChatEnabled = enabled;
      settings.aiChatUpdatedAt = Date.now();
      settings.aiChatUpdatedBy = ctx.senderId || 'owner';
      await db.set('global', settings);
      return ctx.reply([
        '*GLOBAL AI CHAT ' + (enabled ? 'DIAKTIFKAN' : 'DINONAKTIFKAN') + '*',
        enabled
          ? 'AI otomatis diizinkan kembali, kecuali scope privat atau grup yang memiliki override OFF.'
          : 'Seluruh AI otomatis dihentikan di semua pesan pribadi dan grup. Override lokal tetap tersimpan, tetapi tidak dapat melewati global OFF.',
        'Command non-AI tetap berjalan.',
        'Perubahan tersimpan secara persisten.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Status AI', id: prefix + 'aichat status' },
          { text: enabled ? 'Global OFF' : 'Global ON', id: prefix + 'aichat ' + (enabled ? 'off' : 'on') }
        ],
        footer: 'OCARLIZ BOT · GLOBAL AI CONTROL'
      });
    }

    const scope = action === 'dm' ? 'private' : action;
    if (!['group', 'private'].includes(scope)) {
      return ctx.reply([
        '*FORMAT PERINTAH AI CHAT*',
        prefix + 'aichat status',
        prefix + 'aichat on|off',
        prefix + 'aichat group status|on|off|reset  (di grup terkait)',
        prefix + 'aichat private status|on|off|reset  (semua pesan pribadi)',
      ].join('\n'));
    }

    if (scope === 'group' && !isGroup) {
      return ctx.reply('Perintah ' + prefix + 'aichat group hanya dapat digunakan di dalam grup yang ingin diatur.');
    }

    const scopedAction = args[1] || 'status';
    if (!['status', 'on', 'off', 'reset'].includes(scopedAction)) {
      return ctx.reply('Gunakan ' + prefix + 'aichat ' + scope + ' status|on|off|reset.');
    }

    if (scope === 'group' && !chatId.endsWith('@g.us')) {
      return ctx.reply('ID grup tidak valid. Pengaturan grup tidak diubah.');
    }

    if (scopedAction === 'status') {
      const policy = getAiChatPolicy(settings, { chatId, isGroup: scope === 'group' });
      const scopeName = scope === 'group' ? 'GRUP INI' : 'SEMUA PESAN PRIBADI';
      return ctx.reply([
        '*AI CHAT · ' + scopeName + '*',
        'Status efektif: *' + (policy.enabled ? 'AKTIF' : 'NONAKTIF') + '*',
        'Override lokal: *' + (policy.hasOverride ? (policy.override ? 'ON' : 'OFF') : 'INHERIT') + '*',
        'Global master: *' + (policy.globalEnabled ? 'ON' : 'OFF') + '*',
        policy.globalEnabled
          ? 'Status efektif mengikuti override scope ini.'
          : 'Global OFF sedang mengunci seluruh AI; override ON tidak dapat melewatinya.'
      ].join('\n'), {
        quickReplies: [
          { text: 'AI ON', id: prefix + 'aichat ' + scope + ' on' },
          { text: 'AI OFF', id: prefix + 'aichat ' + scope + ' off' }
        ],
        footer: 'OCARLIZ BOT · SCOPED AI CONTROL'
      });
    }

    if (scope === 'group') {
      const overrides = settings.aiChatGroupOverrides && typeof settings.aiChatGroupOverrides === 'object'
        && !Array.isArray(settings.aiChatGroupOverrides)
        ? { ...settings.aiChatGroupOverrides }
        : {};
      if (scopedAction === 'reset') delete overrides[chatId];
      else overrides[chatId] = scopedAction === 'on';
      settings.aiChatGroupOverrides = overrides;
    } else if (scopedAction === 'reset') {
      delete settings.aiChatPrivateEnabled;
    } else {
      settings.aiChatPrivateEnabled = scopedAction === 'on';
    }

    settings.aiChatUpdatedAt = Date.now();
    settings.aiChatUpdatedBy = ctx.senderId || 'owner';
    await db.set('global', settings);

    const effectivePolicy = getAiChatPolicy(settings, { chatId, isGroup: scope === 'group' });
    const scopeName = scope === 'group' ? 'GRUP INI' : 'SEMUA PESAN PRIBADI';
    const overrideText = scopedAction === 'reset' ? 'INHERIT' : scopedAction.toUpperCase();
    return ctx.reply([
      '*AI CHAT · ' + scopeName + '*',
      'Override: *' + overrideText + '*',
      'Status efektif: *' + (effectivePolicy.enabled ? 'AKTIF' : 'NONAKTIF') + '*',
      scopedAction === 'reset'
        ? 'Pengaturan lokal dihapus dan kembali mengikuti global master.'
        : scopedAction === 'on'
          ? 'AI otomatis diizinkan pada scope ini selama global master ON.'
          : 'AI otomatis diblokir pada scope ini. Scope lain tidak berubah.',
      'Perubahan tersimpan secara persisten.'
    ].join('\n'), {
      quickReplies: [
        { text: 'Status scope', id: prefix + 'aichat ' + scope + ' status' },
        { text: 'Reset scope', id: prefix + 'aichat ' + scope + ' reset' }
      ],
      footer: 'OCARLIZ BOT · SCOPED AI CONTROL'
    });
  }
};
