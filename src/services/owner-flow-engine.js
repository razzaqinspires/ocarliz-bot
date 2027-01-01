import { safeText } from '../utils/text.js';

const NODE_IDS = Object.freeze(Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index)));
const MAX_HISTORY = 200;
const MAX_CHECKPOINTS = 20;

function validNodeId(value) {
  const id = String(value || '').trim().toUpperCase();
  return NODE_IDS.includes(id) ? id : null;
}

function cleanNodeLabel(value, maxLength = 80) {
  return safeText(String(value || '').replace(/[\r\n]+/g, ' '), maxLength).trim();
}

function clone(value) {
  return structuredClone(value);
}

function makeDefaultState() {
  const nodes = Object.fromEntries(NODE_IDS.map(id => [id, {
    id,
    label: 'Pattern ' + id,
    description: '',
    enabled: true,
    visits: 0,
    status: id === 'A' ? 'active' : 'ready',
    lastVisitedAt: 0
  }]));
  const edges = [];
  for (let index = 0; index < NODE_IDS.length - 1; index += 1) {
    const from = NODE_IDS[index];
    const to = NODE_IDS[index + 1];
    edges.push({ from, to });
    edges.push({ from: to, to: from });
  }
  return {
    version: 1,
    cursor: 'A',
    nodes,
    edges,
    route: [],
    history: [],
    redo: [],
    checkpoints: [],
    updatedAt: Date.now()
  };
}

function normalizeState(input) {
  const base = makeDefaultState();
  if (!input || input.version !== 1 || typeof input !== 'object') return base;
  for (const id of NODE_IDS) {
    const item = input.nodes?.[id];
    if (!item || typeof item !== 'object') continue;
    base.nodes[id] = {
      ...base.nodes[id],
      label: cleanNodeLabel(item.label, 80) || base.nodes[id].label,
      description: cleanNodeLabel(item.description, 220),
      enabled: item.enabled !== false,
      visits: Math.max(0, Math.floor(Number(item.visits) || 0)),
      status: ['ready', 'active', 'done', 'blocked'].includes(item.status) ? item.status : 'ready',
      lastVisitedAt: Math.max(0, Number(item.lastVisitedAt) || 0)
    };
  }
  if (Array.isArray(input.edges)) {
    const seen = new Set();
    base.edges = input.edges
      .filter(edge => validNodeId(edge?.from) && validNodeId(edge?.to) && edge.from !== edge.to)
      .map(edge => ({ from: validNodeId(edge.from), to: validNodeId(edge.to) }))
      .filter(edge => {
        const key = edge.from + '>' + edge.to;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }
  base.cursor = validNodeId(input.cursor) || 'A';
  base.route = Array.isArray(input.route) ? input.route.map(validNodeId).filter(Boolean).slice(0, 26) : [];
  if (base.route[0] !== base.cursor) base.route = [];
  const cleanTransitions = list => Array.isArray(list)
    ? list.filter(item => validNodeId(item?.from) && validNodeId(item?.to) && item.from !== item.to)
      .map(item => ({ from: validNodeId(item.from), to: validNodeId(item.to), at: Math.max(0, Number(item.at) || 0) }))
      .slice(-MAX_HISTORY)
    : [];
  base.history = cleanTransitions(input.history);
  base.redo = cleanTransitions(input.redo);
  base.checkpoints = Array.isArray(input.checkpoints)
    ? input.checkpoints.filter(item => /^[A-Za-z0-9_-]{1,30}$/.test(String(item?.name || ''))
      && validNodeId(item?.cursor))
      .slice(-MAX_CHECKPOINTS)
      .map(item => ({
        name: String(item.name),
        cursor: validNodeId(item.cursor),
        history: cleanTransitions(item.history),
        redo: cleanTransitions(item.redo),
        route: Array.isArray(item.route) ? item.route.map(validNodeId).filter(Boolean).slice(0, 26) : [],
        at: Math.max(0, Number(item.at) || 0)
      }))
    : [];
  base.updatedAt = Math.max(0, Number(input.updatedAt) || Date.now());
  return base;
}

export class OwnerFlowEngine {
  constructor({ databases, logger }) {
    this.db = databases.get('owner-flow-state');
    this.logger = logger;
    this.pending = Promise.resolve();
  }

  async #load() {
    const stored = this.db.get('owner-flow', null);
    if (!stored) {
      const initial = makeDefaultState();
      await this.db.set('owner-flow', initial);
      return initial;
    }
    return normalizeState(stored);
  }

  #mutate(mutator) {
    const operation = this.pending.then(async () => {
      const state = await this.#load();
      const result = await mutator(state);
      state.updatedAt = Date.now();
      await this.db.set('owner-flow', state);
      this.logger?.info?.({
        component: 'owner-flow',
        cursor: state.cursor,
        edgeCount: state.edges.length,
        historyLength: state.history.length
      }, 'Owner Flow state persisted');
      return result;
    });
    this.pending = operation.catch(() => {});
    return operation;
  }

  async getState() {
    await this.pending;
    return clone(await this.#load());
  }

  async getStatus() {
    const state = await this.getState();
    const outgoing = state.edges.filter(edge => edge.from === state.cursor).map(edge => edge.to);
    return {
      cursor: state.cursor,
      node: state.nodes[state.cursor],
      outgoing,
      route: [...state.route],
      historyDepth: state.history.length,
      redoDepth: state.redo.length,
      checkpoints: state.checkpoints.map(item => item.name),
      nodeCount: NODE_IDS.length,
      edgeCount: state.edges.length
    };
  }

  async getGraph() {
    const state = await this.getState();
    return NODE_IDS.map(id => ({
      id,
      label: state.nodes[id].label,
      enabled: state.nodes[id].enabled,
      status: id === state.cursor ? 'active' : state.nodes[id].status,
      outgoing: state.edges.filter(edge => edge.from === id).map(edge => edge.to)
    }));
  }

  #hasEdge(state, from, to) {
    return state.edges.some(edge => edge.from === from && edge.to === to);
  }

  #findPath(state, start, target) {
    if (start === target) return [start];
    const queue = [[start]];
    const visited = new Set([start]);
    while (queue.length) {
      const path = queue.shift();
      const current = path.at(-1);
      const neighbors = state.edges
        .filter(edge => edge.from === current && state.nodes[edge.to]?.enabled)
        .map(edge => edge.to)
        .sort((a, b) => NODE_IDS.indexOf(a) - NODE_IDS.indexOf(b));
      for (const neighbor of neighbors) {
        if (visited.has(neighbor)) continue;
        const nextPath = [...path, neighbor];
        if (neighbor === target) return nextPath;
        visited.add(neighbor);
        queue.push(nextPath);
      }
    }
    return null;
  }

  async connect(fromValue, toValue, mode = 'both') {
    const from = validNodeId(fromValue), to = validNodeId(toValue);
    if (!from || !to || from === to) throw new Error('Node harus berupa A–Z dan tidak boleh menghubungkan node ke dirinya sendiri.');
    if (!['both', 'oneway'].includes(mode)) throw new Error('Mode koneksi harus both atau oneway.');
    return this.#mutate(state => {
      if (!state.nodes[from].enabled || !state.nodes[to].enabled) throw new Error('Node yang dinonaktifkan tidak dapat dihubungkan.');
      if (!this.#hasEdge(state, from, to)) state.edges.push({ from, to });
      if (mode === 'both' && !this.#hasEdge(state, to, from)) state.edges.push({ from: to, to: from });
      return { from, to, mode, edgeCount: state.edges.length };
    });
  }

  async disconnect(fromValue, toValue, mode = 'both') {
    const from = validNodeId(fromValue), to = validNodeId(toValue);
    if (!from || !to || from === to) throw new Error('Node harus berupa A–Z dan tidak boleh menghapus koneksi ke dirinya sendiri.');
    if (!['both', 'oneway'].includes(mode)) throw new Error('Mode koneksi harus both atau oneway.');
    return this.#mutate(state => {
      const before = state.edges.length;
      state.edges = state.edges.filter(edge => !(edge.from === from && edge.to === to)
        && !(mode === 'both' && edge.from === to && edge.to === from));
      state.route = [];
      return { removed: before - state.edges.length, from, to, mode };
    });
  }

  async setNode(nodeValue, field, value) {
    const id = validNodeId(nodeValue);
    if (!id) throw new Error('ID node harus berupa huruf A sampai Z.');
    if (!['label', 'description', 'enabled'].includes(field)) throw new Error('Field node harus label, description, atau enabled.');
    return this.#mutate(state => {
      if (field === 'enabled') {
        const enabled = value === true;
        if (!enabled && state.cursor === id) throw new Error('Node aktif tidak dapat dinonaktifkan. Pindahkan cursor lebih dahulu.');
        state.nodes[id].enabled = enabled;
        if (!enabled) {
          state.edges = state.edges.filter(edge => edge.from !== id && edge.to !== id);
          state.route = [];
        }
      } else {
        const text = cleanNodeLabel(value, field === 'label' ? 80 : 220);
        if (!text) throw new Error(field + ' tidak boleh kosong.');
        state.nodes[id][field] = text;
      }
      return clone(state.nodes[id]);
    });
  }

  async planRoute(targetValue) {
    const target = validNodeId(targetValue);
    if (!target) throw new Error('Tujuan route harus berupa huruf A sampai Z.');
    return this.#mutate(state => {
      if (!state.nodes[target].enabled) throw new Error('Node tujuan sedang dinonaktifkan.');
      const path = this.#findPath(state, state.cursor, target);
      if (!path) throw new Error('Tidak ada jalur dari ' + state.cursor + ' ke ' + target + '. Hubungkan node terlebih dahulu.');
      state.route = path;
      return path;
    });
  }

  async #recordMove(state, target, direction = 'forward') {
    const from = state.cursor;
    if (!this.#hasEdge(state, from, target)) throw new Error('Koneksi ' + from + ' → ' + target + ' tidak tersedia.');
    const transition = { from, to: target, at: Date.now() };
    state.history.push(transition);
    state.history = state.history.slice(-MAX_HISTORY);
    state.redo = [];
    state.nodes[from].status = direction === 'forward' ? 'done' : 'ready';
    state.nodes[target].status = 'active';
    state.nodes[target].visits += 1;
    state.nodes[target].lastVisitedAt = Date.now();
    state.cursor = target;
    if (state.route[0] === from) state.route = state.route.slice(1);
    if (state.route.length && state.route[0] !== target) state.route = [];
    return { from, to: target, cursor: target };
  }

  async next() {
    return this.#mutate(async state => {
      let target = state.route.length > 1 && state.route[0] === state.cursor ? state.route[1] : null;
      if (!target) {
        const outgoing = state.edges.filter(edge => edge.from === state.cursor && state.nodes[edge.to]?.enabled).map(edge => edge.to);
        const currentIndex = NODE_IDS.indexOf(state.cursor);
        target = outgoing.filter(id => NODE_IDS.indexOf(id) > currentIndex)
          .sort((a, b) => NODE_IDS.indexOf(a) - NODE_IDS.indexOf(b))[0]
          || outgoing.sort((a, b) => NODE_IDS.indexOf(a) - NODE_IDS.indexOf(b))[0];
      }
      if (!target) throw new Error('Tidak ada node berikutnya yang terhubung dari ' + state.cursor + '.');
      return this.#recordMove(state, target, 'forward');
    });
  }

  async back() {
    return this.#mutate(async state => {
      const last = state.history.at(-1);
      if (last && last.to === state.cursor) {
        if (!state.nodes[last.from]?.enabled) throw new Error('Node sebelumnya ' + last.from + ' sedang dinonaktifkan. Aktifkan node sebelum kembali.');
        state.history.pop();
        state.redo.push(last);
        state.nodes[state.cursor].status = 'ready';
        state.cursor = last.from;
        state.nodes[state.cursor].status = 'active';
        state.route = [];
        return { from: last.to, to: last.from, cursor: state.cursor, restored: true };
      }
      const incoming = state.edges.filter(edge => edge.from === state.cursor && state.nodes[edge.to]?.enabled)
        .map(edge => edge.to).filter(id => NODE_IDS.indexOf(id) < NODE_IDS.indexOf(state.cursor))
        .sort((a, b) => NODE_IDS.indexOf(b) - NODE_IDS.indexOf(a));
      const target = incoming[0];
      if (!target) throw new Error('Tidak ada node sebelumnya dalam riwayat atau koneksi balik.');
      return this.#recordMove(state, target, 'backward');
    });
  }

  async redo() {
    return this.#mutate(async state => {
      const last = state.redo.at(-1);
      if (last && last.from === state.cursor) {
        if (!state.nodes[last.to]?.enabled) throw new Error('Node berikutnya ' + last.to + ' sedang dinonaktifkan. Aktifkan node sebelum redo.');
        state.redo.pop();
        state.history.push(last);
        state.cursor = last.to;
        state.nodes[last.from].status = 'done';
        state.nodes[last.to].status = 'active';
        state.nodes[last.to].visits += 1;
        state.nodes[last.to].lastVisitedAt = Date.now();
        state.route = [];
        return { from: last.from, to: last.to, cursor: state.cursor };
      }
      const outgoing = state.edges.filter(edge => edge.from === state.cursor && state.nodes[edge.to]?.enabled)
        .map(edge => edge.to).sort((a, b) => NODE_IDS.indexOf(a) - NODE_IDS.indexOf(b));
      const target = outgoing.find(id => NODE_IDS.indexOf(id) > NODE_IDS.indexOf(state.cursor)) || outgoing[0];
      if (!target) throw new Error('Tidak ada langkah yang dapat diulang.');
      return this.#recordMove(state, target, 'forward');
    });
  }

  async goTo(targetValue) {
    const target = validNodeId(targetValue);
    if (!target) throw new Error('Tujuan harus berupa huruf A sampai Z.');
    return this.#mutate(async state => {
      if (!state.nodes[target].enabled) throw new Error('Node tujuan sedang dinonaktifkan.');
      const path = this.#findPath(state, state.cursor, target);
      if (!path) throw new Error('Tidak ada jalur dari ' + state.cursor + ' ke ' + target + '. Hubungkan node terlebih dahulu.');
      const transitions = [];
      for (const id of path.slice(1)) transitions.push(await this.#recordMove(state, id, 'forward'));
      state.route = [];
      return { path, transitions, cursor: state.cursor };
    });
  }

  async checkpoint(nameValue) {
    const name = String(nameValue || '').trim();
    if (!/^[A-Za-z0-9_-]{1,30}$/.test(name)) throw new Error('Nama checkpoint harus 1–30 karakter: huruf, angka, _ atau -.');
    return this.#mutate(state => {
      const checkpoint = {
        name,
        cursor: state.cursor,
        history: clone(state.history),
        redo: clone(state.redo),
        route: [...state.route],
        at: Date.now()
      };
      state.checkpoints = state.checkpoints.filter(item => item.name !== name);
      state.checkpoints.push(checkpoint);
      state.checkpoints = state.checkpoints.slice(-MAX_CHECKPOINTS);
      return { name, cursor: state.cursor, count: state.checkpoints.length };
    });
  }

  async returnToCheckpoint(nameValue) {
    const name = String(nameValue || '').trim();
    return this.#mutate(state => {
      const checkpoint = name
        ? state.checkpoints.find(item => item.name === name)
        : null;
      if (!checkpoint) {
        if (name) throw new Error('Checkpoint ' + name + ' tidak ditemukan.');
        throw new Error('Checkpoint tidak disebutkan. Gunakan .flow return <nama> atau .flow back.');
      }
      if (!state.nodes[checkpoint.cursor]?.enabled) {
        throw new Error('Node checkpoint ' + checkpoint.cursor + ' sedang dinonaktifkan. Aktifkan node sebelum memulihkan checkpoint.');
      }
      state.cursor = checkpoint.cursor;
      state.history = clone(checkpoint.history);
      state.redo = clone(checkpoint.redo);
      state.route = [...checkpoint.route];
      const routeIsValid = state.route[0] === state.cursor
        && state.route.every(id => state.nodes[id]?.enabled)
        && state.route.slice(1).every((id, index) => this.#hasEdge(state, state.route[index], id));
      if (!routeIsValid) state.route = [];
      for (const nodeId of NODE_IDS) state.nodes[nodeId].status = 'ready';
      state.nodes[state.cursor].status = 'active';
      return { name, cursor: state.cursor };
    });
  }

  async resetPosition() {
    return this.#mutate(state => {
      if (!state.nodes.A?.enabled) throw new Error('Node A sedang dinonaktifkan. Aktifkan node A sebelum reset posisi.');
      const previous = state.cursor;
      state.cursor = 'A';
      state.route = [];
      state.history = [];
      state.redo = [];
      for (const id of NODE_IDS) if (state.nodes[id].enabled) state.nodes[id].status = 'ready';
      state.nodes.A.status = 'active';
      return { previous, cursor: 'A', graphPreserved: true };
    });
  }

  async listNodes() {
    const state = await this.getState();
    return NODE_IDS.map(id => clone(state.nodes[id]));
  }
}
