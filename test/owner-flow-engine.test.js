import test from 'node:test';
import assert from 'node:assert/strict';
import { OwnerFlowEngine } from '../src/services/owner-flow-engine.js';

class MemoryDB {
  constructor() { this.rows = new Map(); }
  get(key, fallback) { return this.rows.has(key) ? this.rows.get(key) : fallback; }
  async set(key, value) { this.rows.set(key, structuredClone(value)); }
}
function makeEngine() {
  const db = new MemoryDB();
  const engine = new OwnerFlowEngine({ databases: { get: name => {
    assert.equal(name, 'owner-flow-state');
    return db;
  } }, logger: { info() {} } });
  return { engine, db };
}

test('Owner Flow initializes an A–Z bidirectional graph with persistent cursor state', async () => {
  const { engine, db } = makeEngine();
  const state = await engine.getStatus();
  assert.equal(state.cursor, 'A');
  assert.equal(state.nodeCount, 26);
  assert.equal(state.edgeCount, 50);
  assert.deepEqual(state.outgoing, ['B']);
  assert.equal(db.get('owner-flow').version, 1);
});

test('Owner Flow traverses forward, backward, and redo without losing the route history', async () => {
  const { engine } = makeEngine();
  assert.deepEqual(await engine.next(), { from: 'A', to: 'B', cursor: 'B' });
  assert.deepEqual(await engine.next(), { from: 'B', to: 'C', cursor: 'C' });
  assert.deepEqual(await engine.back(), { from: 'C', to: 'B', cursor: 'B', restored: true });
  assert.deepEqual(await engine.redo(), { from: 'B', to: 'C', cursor: 'C' });
  const status = await engine.getStatus();
  assert.equal(status.cursor, 'C');
  assert.equal(status.historyDepth, 2);
  assert.equal(status.redoDepth, 0);
});

test('Owner Flow connects custom nodes bidirectionally and computes a shortest route', async () => {
  const { engine } = makeEngine();
  await engine.connect('A', 'Z', 'both');
  const route = await engine.planRoute('Z');
  assert.deepEqual(route, ['A', 'Z']);
  const moved = await engine.next();
  assert.equal(moved.cursor, 'Z');
  assert.deepEqual((await engine.getStatus()).outgoing, ['Y', 'A']);
  await engine.back();
  assert.equal((await engine.getStatus()).cursor, 'A');
});

test('Owner Flow supports one-way edges and does not invent a reverse route', async () => {
  const { engine } = makeEngine();
  await engine.disconnect('A', 'B', 'both');
  await engine.disconnect('B', 'C', 'both');
  await engine.connect('A', 'C', 'oneway');
  assert.deepEqual(await engine.planRoute('C'), ['A', 'C']);
  await engine.goTo('C');
  assert.equal((await engine.getStatus()).cursor, 'C');
  await assert.rejects(engine.planRoute('A'), /Tidak ada jalur/);
});

test('Owner Flow checkpoint restores the navigation state while preserving graph edits', async () => {
  const { engine } = makeEngine();
  await engine.next();
  await engine.checkpoint('before-branch');
  await engine.connect('B', 'Z', 'both');
  await engine.goTo('Z');
  const restored = await engine.returnToCheckpoint('before-branch');
  assert.deepEqual(restored, { name: 'before-branch', cursor: 'B' });
  const state = await engine.getStatus();
  assert.equal(state.cursor, 'B');
  assert.ok(state.outgoing.includes('Z'));
  assert.deepEqual(state.checkpoints, ['before-branch']);
});

test('Owner Flow customizes labels/descriptions and blocks disabling the active node', async () => {
  const { engine } = makeEngine();
  await engine.setNode('B', 'label', 'Decision Gate');
  await engine.setNode('B', 'description', 'Select an approved architecture path.');
  assert.equal((await engine.getStatus()).node.label, 'Pattern A');
  assert.equal((await engine.listNodes()).find(node => node.id === 'B').label, 'Decision Gate');
  await assert.rejects(engine.setNode('A', 'enabled', false), /Node aktif tidak dapat dinonaktifkan/);
  await engine.setNode('B', 'enabled', false);
  await assert.rejects(engine.planRoute('B'), /dinonaktifkan/);
});

test('Owner Flow reset changes only the cursor and execution history, not graph topology or labels', async () => {
  const { engine } = makeEngine();
  await engine.setNode('A', 'label', 'Architecture Intake');
  await engine.connect('A', 'Z', 'both');
  await engine.goTo('Z');
  const before = await engine.getStatus();
  const result = await engine.resetPosition();
  const after = await engine.getStatus();
  assert.equal(before.cursor, 'Z');
  assert.equal(result.cursor, 'A');
  assert.equal(after.cursor, 'A');
  assert.ok(after.outgoing.includes('Z'));
  assert.equal((await engine.listNodes())[0].label, 'Architecture Intake');
});

test('Owner Flow serializes concurrent graph mutations and rejects invalid node identifiers', async () => {
  const { engine } = makeEngine();
  await Promise.all([
    engine.connect('A', 'D', 'both'),
    engine.connect('A', 'E', 'oneway'),
    engine.connect('B', 'F', 'both')
  ]);
  const status = await engine.getStatus();
  assert.ok(status.outgoing.includes('D'));
  assert.ok(status.outgoing.includes('E'));
  await assert.rejects(engine.connect('AA', 'B'), /Node harus berupa A–Z/);
  await assert.rejects(engine.connect('A', 'A'), /dirinya sendiri/);
});


test('Owner Flow history can return across one-way edges even without a reverse graph edge', async () => {
  const { engine } = makeEngine();
  await engine.disconnect('A', 'B', 'both');
  await engine.connect('A', 'Z', 'oneway');
  await engine.goTo('Z');
  assert.equal((await engine.getStatus()).cursor, 'Z');
  const back = await engine.back();
  assert.equal(back.cursor, 'A');
  const redo = await engine.redo();
  assert.equal(redo.cursor, 'Z');
});

test('Owner Flow checkpoint restore and reset do not activate disabled nodes', async () => {
  const { engine } = makeEngine();
  await engine.checkpoint('origin');
  await engine.next();
  await engine.setNode('A', 'enabled', false);
  await assert.rejects(engine.returnToCheckpoint('origin'), /Node checkpoint A sedang dinonaktifkan/);
  await assert.rejects(engine.resetPosition(), /Node A sedang dinonaktifkan/);
});


test('Owner Flow refuses to navigate into a disabled node through history', async () => {
  const { engine } = makeEngine();
  await engine.next();
  await engine.setNode('A', 'enabled', false);
  await assert.rejects(engine.back(), /Node sebelumnya A sedang dinonaktifkan/);
  await engine.setNode('A', 'enabled', true);
  assert.equal((await engine.back()).cursor, 'A');
});

test('Owner Flow discards a checkpoint route invalidated by graph edits', async () => {
  const { engine } = makeEngine();
  await engine.connect('A', 'Z', 'both');
  await engine.planRoute('Z');
  await engine.checkpoint('long-route');
  await engine.disconnect('A', 'Z', 'both');
  await engine.returnToCheckpoint('long-route');
  assert.deepEqual((await engine.getStatus()).route, []);
});
