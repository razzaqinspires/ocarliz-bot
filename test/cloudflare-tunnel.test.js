import test from 'node:test';
import assert from 'node:assert/strict';
import { extractQuickTunnelUrl, isLoopbackUrl } from '../src/services/cloudflare-tunnel.js';

test('isLoopbackUrl recognises local dashboard URLs only', () => {
  assert.equal(isLoopbackUrl('http://localhost:3000'), true);
  assert.equal(isLoopbackUrl('http://127.0.0.1:3000'), true);
  assert.equal(isLoopbackUrl('http://service.localhost:3000'), true);
  assert.equal(isLoopbackUrl('https://dashboard.example.com'), false);
  assert.equal(isLoopbackUrl('not-a-url'), false);
});

test('extractQuickTunnelUrl accepts a trycloudflare URL from cloudflared output', () => {
  assert.equal(
    extractQuickTunnelUrl('INF Starting tunnel. Your quick Tunnel is at https://quiet-river-123.trycloudflare.com'),
    'https://quiet-river-123.trycloudflare.com'
  );
  assert.equal(extractQuickTunnelUrl('connection established without a public URL'), null);
});

import { isLoopbackRequest } from '../src/web/web-server.js';

test('local loopback requests bypass public tunnel access gate', () => {
  assert.equal(isLoopbackRequest({ socket: { remoteAddress: '127.0.0.1' }, headers: {} }), true);
});

test('Cloudflare-proxied requests are not mistaken for local requests', () => {
  assert.equal(isLoopbackRequest({
    socket: { remoteAddress: '127.0.0.1' },
    headers: { 'cf-connecting-ip': '203.0.113.10', 'cf-ray': 'test-ray' }
  }), false);
});
