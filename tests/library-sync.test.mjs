import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryAdapter } from '../js/data/adapters.js';
import { getSyncConflicts } from '../js/data/conflicts.js';
import { createStore } from '../js/data/store.js';
import { createSupabaseRemote } from '../js/data/supabase.js';

const key = 'game_library_v1';
const game = (id, fields = {}) => ({ id, title: id, ...fields });
const edit = (store, id, fields) => store.updateSetting(key, value => ({
  ...value, games: value.games.map(row => row.id === id ? { ...row, ...fields } : row),
}));

function cloudFixture() {
  const tables = new Map();
  let tick = 0;
  const server = { beforeWrite: null, beforePull: null, writes: 0 };
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'synthetic-owner' } } } }) },
    from(table) {
      if (!tables.has(table)) tables.set(table, new Map());
      const rows = tables.get(table), filters = new Map();
      const pk = table === 'settings' ? 'key' : 'id';
      let action = 'read', input, ignoreDuplicates;
      const matches = row => [...filters].every(([field, value]) => row[field] === value);
      function persist(row) {
        const previous = rows.get(row[pk]);
        if (previous && Date.parse(row.updated_at) < Date.parse(previous.updated_at)) return previous;
        server.writes++;
        const saved = { ...structuredClone(row), synced_at: new Date(Date.UTC(2027,0,1,0,0,tick++)).toISOString() };
        rows.set(row[pk], saved);
        return saved;
      }
      async function run() {
        if (action !== 'read') await server.beforeWrite?.(table);
        if (action === 'update') return [...rows.values()].filter(matches).map(row => persist({ ...row, ...input }));
        if (action === 'upsert') return [input].flat().filter(row => !ignoreDuplicates || !rows.has(row[pk])).map(persist);
        return [...rows.values()].filter(matches);
      }
      return {
        select() { return this; },
        order() { return this; },
        gte() { return this; },
        eq(field, value) { filters.set(field, value); return this; },
        update(row) { action = 'update'; input = row; return this; },
        upsert(row, options) { action = 'upsert'; input = row; ignoreDuplicates = options.ignoreDuplicates; return this; },
        async maybeSingle() { return { data: (await run())[0] ?? null }; },
        async range() { await server.beforePull?.(table); return { data: await run() }; },
        async then(ok, fail) { return run().then(data => ok({ data }), fail); },
      };
    },
  };
  const remote = createSupabaseRemote(client);
  server.device = (adapter = createMemoryAdapter()) =>
    createStore({ remote, adapter, autoSync: false, clock: () => '2026-12-01T00:00:00.000Z' });
  return server;
}

async function sharedGames(server) {
  const a = server.device(), b = server.device();
  await a.setSetting(key, { games: [game('One', { platformLabels: ['PC'] }), game('Two')] });
  await a.sync.syncNow();
  await b.sync.syncNow();
  return [a, b];
}

test('simultaneous library changes merge by field and platform label, and idle sync does not write', async () => {
  const server = cloudFixture();
  const [a, b] = await sharedGames(server);
  await edit(a, 'One', { platformLabels: ['PC', 'PS5'] });
  await edit(a, 'Two', { notes: 'A note' });
  await edit(b, 'One', { platformLabels: ['Switch'], rating: 9 });
  await a.sync.syncNow();
  await b.sync.syncNow();
  await a.sync.syncNow();
  const value = await a.getSetting(key);
  assert.deepEqual(value.games, [
    game('One', { platformLabels: ['PS5', 'Switch'], rating: 9 }),
    game('Two', { notes: 'A note' }),
  ]);
  assert.deepEqual(await getSyncConflicts(a), []);
  assert.deepEqual(await getSyncConflicts(b), []);
  const count = server.writes;
  await a.sync.syncNow();
  await b.sync.fullResync();
  assert.equal(server.writes, count);
});

test('an upload racing another device and a newer checkbox edit retries and preserves both', async () => {
  const server = cloudFixture();
  const [a, b] = await sharedGames(server);
  await edit(a, 'One', { platformLabels: ['PC', 'PS5'] });
  server.beforeWrite = async () => {
    server.beforeWrite = null;
    await edit(b, 'Two', { notes: 'Changed during the upload' });
    await b.sync.syncNow();
    await edit(a, 'One', { platformLabels: ['PS5', 'Steam Deck'] });
  };
  assert.equal((await a.sync.syncNow()).pending, 1);
  const restarted = server.device(a.adapter);
  assert.equal((await restarted.sync.syncNow()).pending, 0);
  assert.deepEqual((await restarted.getSetting(key)).games, [
    game('One', { platformLabels: ['PS5', 'Steam Deck'] }),
    game('Two', { notes: 'Changed during the upload' }),
  ]);
  assert.deepEqual(await getSyncConflicts(restarted), []);
});

test('an edit made during a pull stays queued until it can be uploaded', async () => {
  const server = cloudFixture();
  const [a, b] = await sharedGames(server);
  await edit(b, 'Two', { notes: 'Cloud edit' });
  await b.sync.syncNow();
  server.beforePull = async table => {
    if (table !== 'settings') return;
    server.beforePull = null;
    await edit(a, 'One', { platformLabels: ['PC', 'PS5'] });
  };
  assert.equal((await a.sync.syncNow()).pending, 1);
  assert.deepEqual(await getSyncConflicts(a), []);
  assert.equal((await a.sync.syncNow()).pending, 0);
  assert.equal((await a.getSetting(key)).games[1].notes, 'Cloud edit');
});

test('only competing edits to the same field require review, and either version keeps unrelated edits', async () => {
  const server = cloudFixture();
  const [a, b] = await sharedGames(server);
  await edit(a, 'One', { notes: 'Cloud note', rating: 8 });
  await edit(b, 'One', { notes: 'Device note', platformLabels: ['PC', 'PS5'] });
  await a.sync.syncNow();
  await b.sync.syncNow();
  const [conflict, ...rest] = await getSyncConflicts(b);
  assert.deepEqual(rest, []);
  const current = await b.get('settings', key);
  assert.deepEqual(current.value.games[0], game('One', { notes: 'Cloud note', rating: 8, platformLabels: ['PC', 'PS5'] }));
  assert.deepEqual(conflict.local.value.games[0], { ...current.value.games[0], notes: 'Device note' });
  assert.equal(await b.restoreSyncConflict(conflict.key, current), true);
  await b.sync.syncNow();
  await a.sync.syncNow();
  assert.deepEqual((await a.getSetting(key)).games[0], conflict.local.value.games[0]);
  assert.deepEqual(await getSyncConflicts(b), []);
});

test('deleting a title and reordering the remaining games survives a stale device sync', async () => {
  const server = cloudFixture();
  const a = server.device(), b = server.device();
  await a.setSetting(key, { games: [game('One'), game('Two'), game('Three')], shelves: ['Backlog', 'Playing'] });
  await a.sync.syncNow();
  await b.sync.syncNow();
  await a.updateSetting(key, value => ({ ...value, games: [value.games[2], value.games[0]], shelves: [...value.shelves].reverse() }));
  await edit(b, 'One', { rating: 6 });
  await a.sync.syncNow();
  await b.sync.syncNow();
  const value = await b.getSetting(key);
  assert.deepEqual(value.games, [game('Three'), game('One', { rating: 6 })]);
  assert.deepEqual(value.shelves, ['Playing', 'Backlog']);
  assert.deepEqual(value.deletedItems.games, ['Two']);
  assert.deepEqual(await getSyncConflicts(b), []);
});

test('regular uploads with identical persisted content stay quiet despite newer timestamps', async () => {
  const server = cloudFixture(), a = server.device(), b = server.device();
  await a.setSetting('example', { volume: 1 });
  await a.sync.syncNow();
  await a.setSetting('example', { volume: 2 });
  await a.sync.syncNow();
  await b.setSetting('example', { volume: 2 });
  await b.sync.syncNow();
  assert.deepEqual(await getSyncConflicts(b), []);
});
