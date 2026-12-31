import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublicAffiliateTrackingPath } from '../src/web/web-server.js';

test('only a well-formed affiliate tracking URL bypasses the private dashboard tunnel gate', () => {
  assert.equal(isPublicAffiliateTrackingPath('/go/0123456789abcdef01234567'), true);
  assert.equal(isPublicAffiliateTrackingPath('/go/0123456789ABCDEF01234567'), true);
  assert.equal(isPublicAffiliateTrackingPath('/go/not-a-token'), false);
  assert.equal(isPublicAffiliateTrackingPath('/go/0123456789abcdef0123456789'), false);
  assert.equal(isPublicAffiliateTrackingPath('/commands/menu'), false);
  assert.equal(isPublicAffiliateTrackingPath('/api/affiliate/postback'), false);
  assert.equal(isPublicAffiliateTrackingPath('/access/private/go/0123456789abcdef01234567'), false);
});
