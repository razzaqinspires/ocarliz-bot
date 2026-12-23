export function resolveNexoraInstagramSettings({
  privateSettings = {},
  env = process.env
} = {}) {
  const local = privateSettings.nexoraInstagram ?? {};
  const endpoint = String(local.endpoint || env.NEXORA_INSTAGRAM_API_URL || '')
    .trim().replace(/\/+$/, '');
  return Object.freeze({
    enabled: local.enabled === true && Boolean(endpoint),
    endpoint
  });
}
