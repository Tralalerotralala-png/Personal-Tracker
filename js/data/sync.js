// Offline-first sync between the local cache and a remote (Supabase).
//
// How it works
//  * Every local write drops a note in the OUTBOX: "this row changed". The
//    outbox is keyed by table:id, so ten edits to one item are one entry.
//  * push(): send the current local version of each outboxed row. Ordinary
//    rows use the server's last-write-wins trigger. Library rows merge edits
//    against the last synced version and retry if the cloud revision changed.
//  * pull(): fetch rows whose server stamp (synced_at) is newer than our
//    cursor, minus a 10 s overlap (a slower transaction could commit just
//    behind our cursor). Pending edits wait for the next verified upload.
//  * A row the server REJECTS (e.g. a constraint) is parked, not retried in a
//    loop, so one bad row can never block everything else.
//
// The remote is anything with:
//   pull(table, sinceIso|null, limit) -> rows ordered by synced_at ascending
//   push(table, rows)                 -> upsert
//   classifyError(err)                -> 'auth' | 'network' | 'rejected' | 'other'
import { TABLE_NAMES, TABLES, normalizeRemoteRow } from './schema.js';
import { chunks, parseTs } from './util.js';
import { isSharedLibrary } from './library-sync.js';

const PAGE = 1000;
const OVERLAP_MS = 10_000;
const PUSH_CHUNK = 100;
const UNREACHABLE_AFTER = 3; // consecutive network failures while "online"

export function createSync({ adapter, remote, emit, clock, autoKick = true, serialize = (_table, _id, run) => run() }) {
  let status = { state: 'idle', pending: 0, failed: 0, lastSyncAt: null, error: null };
  let running = null;
  let networkFailures = 0;
  let kickTimer = null;
  let interval = null;
  let started = false;
  let stopped = false;

  const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

  function setStatus(patch) {
    status = { ...status, ...patch };
    emit({ type: 'sync', status: { ...status } });
  }

  async function countPending() {
    const all = await adapter.getAll('outbox');
    return { pending: all.length, failed: all.filter((e) => e.failedFor).length };
  }

  // ---- push ---------------------------------------------------------------

  async function settle(group) {
    // Clear the outbox entry only if the row has not been edited again while
    // the request was in flight; otherwise that newer edit would be lost.
    for (const { entry, row } of group) {
      const current = await adapter.get(entry.table, entry.id);
      if(adapter.settleIfUnchanged)await adapter.settleIfUnchanged(entry.table,entry.id,row.updated_at,entry.key);
      else if(!current||current.updated_at===row.updated_at)await adapter.del('outbox',entry.key);
    }
  }

  async function push() {
    const entries = await adapter.getAll('outbox');
    const byTable = new Map();
    for (const {table,id,key} of entries) {
      const {entry,row} = await serialize(table,id,async()=>({
        entry:await adapter.get('outbox',key),row:await adapter.get(table,id),
      }));
      if (!entry) continue;
      if (!row) { await adapter.del('outbox', entry.key); continue; }
      if (entry.failedFor && entry.failedFor === row.updated_at) continue; // parked until edited
      const groupKey = remote.pushLibrary && isSharedLibrary(table,id) ? key : table;
      if (!byTable.has(groupKey)) byTable.set(groupKey, []);
      byTable.get(groupKey).push({ entry, row });
    }

    let pushed = 0;
    async function pushAndPreserve(table,group){
      const ordinary=[];
      for(const item of group){
        const {entry,row}=item;
        if(!remote.pushLibrary||!isSharedLibrary(table,entry.id)){ordinary.push(item);continue;}
        const result=await remote.pushLibrary(row,entry.base);
        const cloud=normalizeRemoteRow(table,result.row);
        if(await serialize(table,entry.id,()=>adapter.finishLibraryPush(row,cloud,result.recovery)))
          emit({type:'change',tables:[table],ids:[entry.id],source:'sync'});
      }
      if(!ordinary.length)return group.length;
      const response=await remote.push(table,ordinary.map(g=>g.row));
      const conflicts=new Set(response?.conflicts||[]);
      if(conflicts.size){
        // Preserve losing edits on this device before acknowledging the outbox.
        // This is a recovery copy, not an automatic merger or a cloud record.
        for(const g of ordinary){
          if(!conflicts.has(String(g.entry.id)))continue;
          const savedAt=new Date().toISOString();
          const key='sync-conflict:'+table+':'+g.entry.id+':'+Date.now()+':'+Math.random().toString(36).slice(2);
          await adapter.put('meta',{key,value:{table,id:g.entry.id,local:g.row,savedAt,reason:'Server kept a newer version'}});
        }
        emit({type:'change',tables:[],source:'sync'});
        // Re-read this table even if its previous cursor is ahead of the
        // version that rejected the edit.
        await adapter.del('meta','cursor:'+table);
      }
      await settle(ordinary);
      return group.length-conflicts.size;
    }
    for (const items of byTable.values()) {
      const table=items[0].entry.table;
      for (const group of chunks(items, PUSH_CHUNK)) {
        try {
          pushed += await pushAndPreserve(table,group);
        } catch (err) {
          if (remote.classifyError(err) !== 'rejected') throw err;
          // One bad row spoils the whole batch on the server. Retry singly to
          // find it, and park only the guilty row.
          for (const g of group) {
            try {
              pushed += await pushAndPreserve(table,[g]);
            } catch (err2) {
              if (remote.classifyError(err2) !== 'rejected') throw err2;
              await serialize(table,g.entry.id,async()=>{
                const current=await adapter.get(table,g.entry.id);
                const marker=await adapter.get('outbox',g.entry.key);
                if(current?.updated_at!==g.row.updated_at||!marker)return;
                await adapter.put('outbox', {
                  ...marker,
                  failedFor: g.row.updated_at,
                  error: String(err2?.message ?? err2),
                });
              });
            }
          }
        }
      }
    }
    return pushed;
  }

  // ---- pull ---------------------------------------------------------------

  async function applyRemote(table, raw) {
    const def = TABLES[table];
    const row = normalizeRemoteRow(table, raw);
    const id = row[def.pk];
    if(adapter.applyRemoteRow)return serialize(table,id,()=>adapter.applyRemoteRow(table,row,{
      deferPending:remote.deferPendingDownloads,
    }));
    const local = await adapter.get(table, id);

    // The local copy is newer: keep it. Its outbox entry (if any) stays so it
    // gets pushed.
    if (local && local.updated_at > row.updated_at) return false;

    const same = local && local.updated_at === row.updated_at && local.synced_at === row.synced_at;
    if (!same) await adapter.put(table, row);

    // The server's version is at least as new as ours, so any pending push of
    // an older/equal version is obsolete.
    const key = `${table}:${id}`;
    if (await adapter.get('outbox', key)) await adapter.del('outbox', key);
    return !same;
  }

  async function pull() {
    const touched = new Set(), ids = new Set();
    for (const table of TABLE_NAMES) {
      const meta = await adapter.get('meta', `cursor:${table}`);
      let cursor = meta?.value ?? null;
      // Stable lower bound + deterministic (timestamp, PK) server order.
      // Range offsets avoid losing rows with identical synced_at timestamps.
      const since = cursor ? new Date(parseTs(cursor).getTime() - OVERLAP_MS).toISOString() : null;
      let offset = 0, exhausted = false;

      for (let page = 0; page < 100; page += 1) {
        const rows = await remote.pull(table, since, PAGE, offset);
        for (const raw of rows) {
          if (await applyRemote(table, raw)) {
            touched.add(table);
            ids.add(raw[TABLES[table].pk]);
          }
        }
        if (rows.length) cursor = rows[rows.length - 1].synced_at;
        if (rows.length < PAGE) { exhausted = true; break; }
        offset += rows.length;
      }
      // Never mark this table fully fetched after hitting the safety cap.
      if (!exhausted) throw new Error('Sync page limit reached for ' + table + '; retry after reducing the dataset.');
      if (cursor && cursor !== meta?.value) await adapter.put('meta', { key: `cursor:${table}`, value: cursor });
    }
    if (touched.size) emit({ type: 'change', tables: [...touched], ids: [...ids], source: 'sync' });
  }

  // ---- orchestration ------------------------------------------------------

  function syncNow() {
    if (running) return running;
    if(stopped)return Promise.resolve(status);

    const p = (async () => {
      try {
        if (!isOnline()) {
          setStatus({ state: 'offline', ...(await countPending()) });
          return status;
        }
        setStatus({ state: 'syncing', error: null });
        await push();
        await pull();
        networkFailures = 0;
        const counts = await countPending();
        setStatus({
          state: counts.failed ? 'error' : 'synced',
          ...counts,
          lastSyncAt: clock(),
          error: counts.failed ? `${counts.failed} change(s) were rejected by the server` : null,
        });
        if (autoKick && counts.pending > counts.failed) kick();
      } catch (err) {
        const kind = remote.classifyError(err);
        const counts = await countPending();
        const message = String(err?.message ?? err);
        if (err?.code === 'SYNC_RETRY') {
          setStatus({ state: 'synced', ...counts, error: null });
          if (autoKick) kick(1500);
        } else if (kind === 'auth') {
          setStatus({ state: 'auth-required', ...counts, error: message });
        } else if (kind === 'network') {
          networkFailures += 1;
          // Offline vs. a paused/unreachable project can't be told apart
          // reliably from the browser; repeated failures while the browser
          // claims to be online is the best signal we have.
          const state = networkFailures >= UNREACHABLE_AFTER && isOnline() ? 'unreachable' : 'offline';
          setStatus({ state, ...counts, error: message });
        } else {
          setStatus({ state: 'error', ...counts, error: message });
        }
      }
      return status;
    })();

    // Clear `running` from outside the async function; clearing it inside
    // could run before the assignment below and leave a stale promise.
    running = p;
    p.finally(() => { if (running === p) running = null; });
    return p;
  }

  function kick(delay = 800) {
    if(stopped)return;
    if (kickTimer) clearTimeout(kickTimer);
    kickTimer = setTimeout(() => { kickTimer = null; syncNow(); }, delay);
  }

  function noteLocalWrite() {
    countPending().then((counts) => setStatus(counts));
    if (autoKick) kick();
  }

  // Stable callbacks: stop() removes them, and repeated start/stop is safe.
  const onOnline = () => { if(started&&!stopped)void syncNow(); };
  const onOffline = () => { if(started&&!stopped)setStatus({state:'offline'}); };
  const onVisibility = () => {
    if(started&&!stopped&&document.visibilityState==='visible')void syncNow();
  };
  function start() {
    if(started||typeof window==='undefined')return;
    stopped=false;
    started=true;
    window.addEventListener('online',onOnline);
    window.addEventListener('offline',onOffline);
    document.addEventListener('visibilitychange',onVisibility);
    interval=setInterval(onVisibility,60_000);
    void syncNow();
  }
  function stop() {
    stopped=true;
    if(interval)clearInterval(interval);
    if(kickTimer)clearTimeout(kickTimer);
    if(started&&typeof window!=='undefined'){
      window.removeEventListener('online',onOnline);
      window.removeEventListener('offline',onOffline);
      document.removeEventListener('visibilitychange',onVisibility);
    }
    interval=null;kickTimer=null;started=false;
  }

  // Forget the pull cursors so the next sync re-downloads everything.
  async function fullResync() {
    for (const table of TABLE_NAMES) await adapter.del('meta', `cursor:${table}`);
    return syncNow();
  }

  return {
    syncNow, start, stop, kick, fullResync, noteLocalWrite,
    whenIdle:()=>running||Promise.resolve(),
    getStatus: () => ({ ...status }),
  };
}
