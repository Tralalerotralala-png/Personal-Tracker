// Supabase glue: the "remote" used by sync.js, and sign-in helpers.
// No top-level network imports, so this file is safe to load anywhere.
import { TABLES, pickColumns, normalizeRemoteRow } from './schema.js';
import { sameConflictValues } from './conflicts.js';
import { mergeLibraryRows } from './library-sync.js';
import { nextTimestamp } from './util.js';

// Decide what a failed request means for the sync engine.
//   auth     -> sign in again
//   network  -> offline, or the project is paused/unreachable
//   rejected -> the server refused this data (constraint etc.); park the row
//   other    -> anything else
export function classifySupabaseError(e) {
  const status = e?.status ?? e?.statusCode;
  const code = String(e?.code ?? '');
  const msg = String(e?.message ?? e);
  if (code === 'AUTH' || status === 401 || status === 403 || code === 'PGRST301' || code === '42501' || /jwt/i.test(msg)) {
    return 'auth';
  }
  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(msg) || (status && status >= 500)) {
    return 'network';
  }
  if (/^2[23]/.test(code) || status === 400 || status === 409 || status === 422) return 'rejected';
  return 'other';
}

function wrap(error, status) {
  return Object.assign(new Error(error.message || 'Supabase request failed'), {
    code: error.code, status, details: error.details,
  });
}

export function createSupabaseRemote(client, expectedUserId=null) {
  async function currentUserId() {
    const { data } = await client.auth.getSession();
    if (!data?.session) throw Object.assign(new Error('Not signed in'), { code: 'AUTH' });
    const uid=data.session.user.id;
    if(expectedUserId&&uid!==expectedUserId)throw Object.assign(new Error('Account changed'),{code:'AUTH'});
    return uid;
  }

  return {
    deferPendingDownloads: true,

    async pushLibrary(device, base) {
      const userId = await currentUserId();
      const scoped = query => query.eq('user_id', userId).eq('key', device.key);
      const same = (a, b) => sameConflictValues('settings', a, b);
      for (let attempt = 0; attempt < 4; attempt++) {
        const read = await scoped(client.from('settings').select('*')).maybeSingle();
        if (read.error) throw wrap(read.error, read.status);
        if (read.data && read.data.user_id !== userId)
          throw Object.assign(new Error('Unexpected row owner'), { code: 'AUTH' });
        const cloud = read.data && normalizeRemoteRow('settings', read.data);
        let merged = device;
        let recovery = null;
        if (cloud) {
          // Old queued edits carry their previous server stamp, but no base
          // content. Only use them directly if that revision still matches.
          if (base === undefined && device.synced_at !== cloud.synced_at) {
            merged = cloud;
            if (!same(device, cloud)) recovery = device;
          } else {
            const ancestor = base === undefined ? cloud : base;
            const result = mergeLibraryRows(ancestor, device, cloud);
            merged = result.row;
            if (result.conflict) recovery = mergeLibraryRows(ancestor, device, cloud, { preferDevice: true }).row;
          }
          if (same(merged, cloud)) {
            await currentUserId();
            return { row: cloud, recovery };
          }
        }
        const outgoing = { ...merged, updated_at: nextTimestamp(() => device.updated_at, cloud?.updated_at) };
        const write = cloud
          ? scoped(client.from('settings').update({
              value: outgoing.value, updated_at: outgoing.updated_at, deleted_at: outgoing.deleted_at,
            })).eq('synced_at', cloud.synced_at)
          : client.from('settings').upsert({ ...pickColumns('settings', outgoing), user_id: userId }, {
              onConflict: TABLES.settings.onConflict, ignoreDuplicates: true,
            });
        const saved = await write.select('*').maybeSingle();
        if (saved.error) throw wrap(saved.error, saved.status);
        await currentUserId();
        if (saved.data && saved.data.user_id !== userId)
          throw Object.assign(new Error('Unexpected row owner'), { code: 'AUTH' });
        if (saved.data && same(outgoing, normalizeRemoteRow('settings', saved.data)))
          return { row: saved.data, recovery };
        // Another writer touched this library between the read and update.
        // Retry against that revision using the same original device intent.
      }
      throw Object.assign(new Error('Library changed during upload'), { code: 'SYNC_RETRY' });
    },

    async pull(table, since, limit, offset = 0) {
      const uid=await currentUserId();
      let q = client
        .from(table)
        .select('*')
        .eq('user_id',uid)
        .order('synced_at', { ascending: true })
        .order(TABLES[table].pk, { ascending: true });
      // Keep the same lower bound for every page. Advancing a timestamp-only
      // cursor between pages can skip records when many share a timestamp.
      if (since) q = q.gte('synced_at', since);
      const { data, error, status } = await q.range(offset, offset + limit - 1);
      if (error) throw wrap(error, status);
      await currentUserId();
      if(data.some(r=>r.user_id!==uid))throw Object.assign(new Error('Unexpected row owner'),{code:'AUTH'});
      return data;
    },

    async push(table, rows) {
      const userId = await currentUserId();
      // The LWW trigger returns the persisted row, even when it kept the
      // previous version. Compare editable content instead of clock stamps.
      const result = await client.from(table)
        .upsert(rows.map(r => ({ ...pickColumns(table, r), user_id: userId })), { onConflict: TABLES[table].onConflict })
        .select('*');
      if (result.error) throw wrap(result.error, result.status);
      await currentUserId();
      const pk = TABLES[table].pk;
      const server = new Map((result.data ?? []).map(row => [row[pk], row]));
      const conflicts = [];
      for (const local of rows) {
        const persisted = server.get(local[pk]);
        if (!persisted) throw new Error('Database did not confirm the upload');
        if (persisted.user_id !== userId) throw Object.assign(new Error('Unexpected row owner'), { code: 'AUTH' });
        if (!sameConflictValues(table, normalizeRemoteRow(table, pickColumns(table, local)),
          normalizeRemoteRow(table, persisted))) conflicts.push(String(local[pk]));
      }
      return {conflicts};
    },

    classifyError: classifySupabaseError,
  };
}

// Sign-in: a 6-digit code (works inside an installed phone app, where a
// magic link would open in the browser instead) or the link itself.
export function createAuth(client, { allowNewUser = true } = {}) {
  return {
    async getSession() {
      const { data } = await client.auth.getSession();
      return data.session;
    },
    async sendMagicLink(email, redirectTo) {
      const { error } = await client.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: allowNewUser,
          emailRedirectTo: redirectTo ?? (globalThis.location ? location.origin + location.pathname : undefined),
        },
      });
      if (error) throw error;
    },
    async verifyCode(email, token) {
      const { data, error } = await client.auth.verifyOtp({ email, token: token.trim(), type: 'email' });
      if (error) throw error;
      return data.session;
    },
    onAuthChange(cb) {
      const { data } = client.auth.onAuthStateChange((event, session) => cb(event, session));
      return () => data.subscription.unsubscribe();
    },
    async signOut(options) { await client.auth.signOut(options); },
  };
}
