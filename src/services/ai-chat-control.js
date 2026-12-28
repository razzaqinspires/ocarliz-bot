/**
 * Resolves automatic AI availability for the global, private-chat, and group scopes.
 *
 * Precedence:
 * 1. Global OFF is an unconditional kill switch.
 * 2. A private-chat or per-group OFF blocks that scope.
 * 3. Missing scoped overrides inherit the global ON state.
 */
export function getAiChatPolicy(settings = {}, context = {}) {
  const globalEnabled = settings.aiChatEnabled !== false;
  const chatId = String(context.chatId || '');
  const isGroup = typeof context.isGroup === 'boolean' ? context.isGroup : chatId.endsWith('@g.us');
  const scope = isGroup ? 'group' : 'private';

  let override;
  if (isGroup) {
    const groupOverrides = settings.aiChatGroupOverrides;
    if (groupOverrides && typeof groupOverrides === 'object' && !Array.isArray(groupOverrides)) {
      override = groupOverrides[chatId];
    }
  } else {
    override = settings.aiChatPrivateEnabled;
  }

  const scopeEnabled = typeof override === 'boolean' ? override : true;
  return {
    enabled: globalEnabled && scopeEnabled,
    globalEnabled,
    scopeEnabled,
    hasOverride: typeof override === 'boolean',
    override: typeof override === 'boolean' ? override : null,
    scope,
    chatId
  };
}
