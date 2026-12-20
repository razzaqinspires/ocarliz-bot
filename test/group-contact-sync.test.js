import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { JsonDatabase } from '../src/database/json-database.js';
import { ContactService } from '../src/services/contact-service.js';
import { GroupService } from '../src/services/group-service.js';
import antilink from '../src/plugins/group/antilink.js';
import badword from '../src/plugins/group/badword.js';
import mute from '../src/plugins/group/mute.js';
import welcome from '../src/plugins/group/welcome.js';

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-groups-'));
  const databases = new Map();
  for (const name of ['contacts', 'contact-index', 'jid-mappings', 'group-metadata']) {
    const database = new JsonDatabase({ name, directory, logger: { info() {}, warn() {}, error() {} } });
    await database.open();
    databases.set(name, database);
  }
  t.after(async () => {
    await Promise.all([...databases.values()].map(database => database.close()));
    await rm(directory, { recursive: true, force: true });
  });
  const db = { get: name => databases.get(name) };
  const contacts = new ContactService({ databases: db, logger: { info() {}, error() {} } });
  await contacts.rebuildIndex();
  const groups = new GroupService({
    databases: db, contacts,
    logger: { info() {}, warn() {} },
    config: { welcomeDefault: false, defaultGroupMuted: false }
  });
  return { groups, contacts, databases };
}

test('group performs one initial metadata snapshot, then applies incremental add/remove deltas', async t => {
  const { groups, contacts } = await fixture(t);
  const groupId = '120363000000000001@g.us';
  const pnA = '6281111111111@s.whatsapp.net';
  const pnB = '6282222222222@s.whatsapp.net';
  const lidB = '200000000000002@lid';
  const pnC = '6283333333333@s.whatsapp.net';
  let fetches = 0;
  const sock = {
    async groupMetadata() {
      fetches++;
      return {
        subject: 'Test Group',
        participants: [
          { id: pnA, phoneNumber: pnA, admin: 'admin' },
          { id: lidB, phoneNumber: pnB }
        ]
      };
    }
  };

  const first = await groups.ensure(sock, groupId);
  assert.equal(fetches, 1);
  assert.equal(first.participants.length, 2);
  assert.equal(contacts.stats().total, 2);
  assert.equal(contacts.stats().groupMembers, 2);

  const second = await groups.ensure(sock, groupId);
  assert.equal(fetches, 1, 'metadata snapshot is not fetched again after initial sync');
  assert.equal(second.contactSyncVersion, 1);

  await groups.updateParticipants(groupId, 'add', [{ id: pnC, phoneNumber: pnC }]);
  assert.equal(groups.get(groupId).participants.length, 3);
  assert.equal(contacts.stats().total, 3);

  await groups.updateParticipants(groupId, 'remove', [lidB]);
  assert.equal(groups.get(groupId).participants.length, 2);
  assert.equal(groups.get(groupId).participantCount, 2);
  assert.equal(contacts.stats().total, 2);
  assert.equal(contacts.get({ id: pnB }), null);

  assert.equal(groups.isAdmin(groups.get(groupId), pnA), true);
  assert.equal(groups.isAdmin(groups.get(groupId), '6281111111111'), true);
});

test('same person in two groups keeps one global contact until last group membership is removed', async t => {
  const { groups, contacts } = await fixture(t);
  const groupA = '120363000000000011@g.us';
  const groupB = '120363000000000012@g.us';
  const pn = '6284444444444@s.whatsapp.net';
  const metadata = { subject: 'Group', participants: [{ id: pn, phoneNumber: pn }] };
  const sock = { async groupMetadata() { return metadata; } };

  await groups.ensure(sock, groupA);
  await groups.ensure(sock, groupB);
  assert.equal(contacts.stats().total, 1);
  assert.deepEqual(contacts.get({ id: pn }).groups.sort(), [groupA, groupB]);

  await groups.updateParticipants(groupA, 'remove', [pn]);
  assert.equal(contacts.stats().total, 1);
  assert.deepEqual(contacts.get({ id: pn }).groups, [groupB]);

  await groups.updateParticipants(groupB, 'remove', [pn]);
  assert.equal(contacts.stats().total, 0);
});

test('admin lookup resolves PN to a cached LID-only group participant', async t => {
  const { groups, databases } = await fixture(t);
  const groupId = '120363000000000031@g.us';
  const lid = '123456789012345@lid';
  const pn = '6287778889990@s.whatsapp.net';
  const sock = {
    async groupMetadata() {
      return { subject: 'LID Group', participants: [{ id: lid, admin: 'admin' }] };
    }
  };

  await groups.ensure(sock, groupId);
  assert.equal(groups.isAdmin(groups.get(groupId), pn), false);

  await databases.get('jid-mappings').set(lid, { lid, pn });
  await databases.get('jid-mappings').update('pn:' + pn, current => ({
    ...current,
    pn,
    lids: [...new Set([...(current.lids || []), lid])]
  }), { pn, lids: [] });

  assert.equal(groups.isAdmin(groups.get(groupId), pn), true);
});

test('only anti-link and anti-bad-word move to the group-admin permission tier', () => {
  assert.equal(antilink.ownerOnly, undefined);
  assert.equal(antilink.adminOnly, true);
  assert.equal(badword.ownerOnly, undefined);
  assert.equal(badword.adminOnly, true);

  assert.equal(mute.ownerOnly, true);
  assert.notEqual(mute.adminOnly, true);
  assert.equal(welcome.adminOnly, true);
});

test('admin promotion and demotion update group permission metadata incrementally', async t => {
  const { groups } = await fixture(t);
  const groupId = '120363000000000021@g.us';
  const pn = '6285550001111@s.whatsapp.net';
  const sock = { async groupMetadata() { return { subject: 'Admin Test', participants: [{ id: pn, phoneNumber: pn }] }; } };

  await groups.ensure(sock, groupId);
  assert.equal(groups.isAdmin(groups.get(groupId), pn), false);

  await groups.updateParticipants(groupId, 'promote', [pn]);
  assert.equal(groups.get(groupId).participantCount, 1);
  assert.equal(groups.isAdmin(groups.get(groupId), pn), true);

  await groups.updateParticipants(groupId, 'demote', [pn]);
  assert.equal(groups.isAdmin(groups.get(groupId), pn), false);
});
