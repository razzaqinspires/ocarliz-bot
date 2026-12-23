import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveNexoraInstagramSettings } from '../src/core/nexora-config.js';

test('only an explicit private enable and remote endpoint activates integration', () => {
  assert.deepEqual(resolveNexoraInstagramSettings({
    privateSettings: { nexoraInstagram: { enabled: false, endpoint: 'https://nexora.example.com' } },
    env: { NEXORA_INSTAGRAM_API_URL: 'https://fallback.example.com' }
  }), { enabled: false, endpoint: 'https://nexora.example.com' });
});
test('uses the configured HTTPS remote endpoint', () => {
  assert.deepEqual(resolveNexoraInstagramSettings({
    privateSettings: { nexoraInstagram: { enabled: true, endpoint: 'https://nexora.example.com/' } },
    env: {}
  }), { enabled: true, endpoint: 'https://nexora.example.com' });
});
test('uses the endpoint from the server environment', () => {
  assert.deepEqual(resolveNexoraInstagramSettings({
    privateSettings: { nexoraInstagram: { enabled: true, endpoint: '' } },
    env: { NEXORA_INSTAGRAM_API_URL: 'https://tunnel.example.com/' }
  }), { enabled: true, endpoint: 'https://tunnel.example.com' });
});
test('does not detect an embedded CLI on the Ocarliz host', () => {
  assert.deepEqual(resolveNexoraInstagramSettings({ privateSettings: {}, env: {} }), {
    enabled: false, endpoint: ''
  });
});
