import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { JsonDatabase } from '../src/database/json-database.js';
import { ContactService } from '../src/services/contact-service.js';

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-contacts-'));
  const databases = new Map();
  for (const name of ['contacts', 'contact-index', 'jid-mappings']) {
    const database = new JsonDatabase({ name, directory, logger: { info() {}, warn() {}, error() {} } });
    await database.open();
    databases.set(name, database);
  }
  const service = new ContactService({ databases: { get: name => databases.get(name) }, logger: { info() {}, error() {} } });
  t.after(async () => {
    await Promise.all([...databases.values()].map(database => database.close()));
    await rm(directory, { recursive: true, force: true });
  });
  await service.rebuildIndex();
  return { service, databases };
}

test('contact directory deduplicates one PN/LID identity across groups and private chat', async t => {
  const { service } = await fixture(t);
  const pn = '6281234567890@s.whatsapp.net';
  const lid = '123456789012345@lid';

  await service.syncGroupSnapshot('group-A@g.us', [
    { id: lid, phoneNumber: pn, notify: 'Arifi' }
  ]);
  await service.syncGroupSnapshot('group-B@g.us', [
    { id: pn, phoneNumber: pn, name: 'Arifi Razzaq' }
  ]);
  await service.upsert({ id: pn }, { name: 'Arifi Razzaq', source: 'private' });

  const stats = service.stats();
  assert.equal(stats.total, 1);
  assert.equal(stats.groupMembers, 1);
  assert.equal(stats.privateContacts, 1);

  const record = service.get({ id: lid });
  assert.equal(record.phone, '6281234567890');
  assert.deepEqual(record.groups.sort(), ['group-A@g.us', 'group-B@g.us']);

  await service.removeGroupMember('group-A@g.us', lid);
  assert.deepEqual(service.get({ id: pn }).groups, ['group-B@g.us']);
  await service.removeGroupMember('group-B@g.us', pn);
  assert.equal(service.stats().total, 1, 'private-chat source keeps the contact record');
  assert.equal(service.get({ id: pn }).groups.length, 0);
});

test('LID-only records migrate to canonical PN key when a verified mapping arrives', async t => {
  const { service, databases } = await fixture(t);
  const lid = '999888777666555@lid';
  const pn = '6289876543210@s.whatsapp.net';

  await service.upsert({ id: lid }, { name: 'Member', source: 'group', groupId: 'group@g.us' });
  assert.equal(service.stats().total, 1);

  await databases.get('jid-mappings').set(lid, { lid, pn });
  await service.upsert({ id: lid, lid }, { name: 'Member', source: 'group', groupId: 'group@g.us' });

  assert.equal(service.stats().total, 1);
  assert.equal(service.get({ id: pn })?.phone, '6289876543210');
  assert.equal(service.get({ id: lid })?.phoneJid, pn);
});

test('PN-only observations merge an earlier LID-only record through the reverse mapping index', async t => {
  const { service, databases } = await fixture(t);
  const lid = '777666555444333@lid';
  const pn = '6282223334445@s.whatsapp.net';
  const group = '120363777666555@g.us';

  await service.upsert({ id: lid }, { name: 'LID Member', source: 'group', groupId: group });
  await databases.get('jid-mappings').set(lid, { lid, pn });
  await databases.get('jid-mappings').update('pn:' + pn, current => ({
    ...current,
    pn,
    lids: [...new Set([...(current.lids || []), lid])]
  }), { pn, lids: [] });

  await service.upsert({ id: pn }, { name: 'PN Member', source: 'private' });

  assert.equal(service.stats().total, 1);
  const record = service.get({ id: pn });
  assert.equal(record.phone, '6282223334445');
  assert.equal(record.lid, lid);
  assert.deepEqual(record.groups, [group]);
  assert.equal(record.sources.privateChat, true);
});

test('Find Friend reveals only contacts with explicit opt-in and opt-out removes visibility', async t => {
  const { service } = await fixture(t);
  const pn = '6281112223333@s.whatsapp.net';
  const other = '6281112224444@s.whatsapp.net';
  await service.upsert({ id: pn }, { name: 'Ari', source: 'private' });
  await service.upsert({ id: other }, { name: 'Budi', source: 'group', groupId: 'group@g.us' });

  assert.equal(service.findDiscoverable('').length, 0);
  await service.setDiscoverable({ id: pn }, true, 'Ari');
  assert.equal(service.findDiscoverable('').length, 1);
  assert.equal(service.findDiscoverable('Ari')[0].phone, '6281112223333');

  await service.setDiscoverable({ id: pn }, false);
  assert.equal(service.findDiscoverable('').length, 0);
  assert.equal(service.stats().total, 2, 'internal contact index remains intact after opt-out');
});

test('a discoverable group member remains in the global directory after leaving the last group', async t => {
  const { service } = await fixture(t);
  const pn = '6283334445556@s.whatsapp.net';
  const group = '120363999888777@g.us';
  await service.upsert({ id: pn }, { name: 'Opted In Member', source: 'group', groupId: group });
  await service.setDiscoverable({ id: pn }, true, 'Opted In Member');

  await service.removeGroupMember(group, pn);
  const record = service.get({ id: pn });
  assert.ok(record);
  assert.equal(record.optIn, true);
  assert.equal(record.sources.privateChat, true);
  assert.equal(service.findDiscoverable('Opted In Member').length, 1);
});

test('unchanged message observations are coalesced instead of writing JSON WAL for every message', async t => {
  const { service, databases } = await fixture(t);
  const pn = '6285556667777@s.whatsapp.net';
  await service.upsert({ id: pn }, { name: 'Member', source: 'private' });
  const writes = databases.get('contacts').stats().writes;
  await service.upsert({ id: pn }, { name: 'Member', source: 'private' });
  await service.upsert({ id: pn }, { name: 'Member', source: 'private' });
  assert.equal(databases.get('contacts').stats().writes, writes);
});
