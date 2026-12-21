import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { allowedUrl, blockedAddress, blockedHost } from '../supabase/functions/feed-proxy/safe-target.js';

// Run the edge handler with synthetic auth and fetch responses in the Node suite.
const source = readFileSync(new URL('../supabase/functions/feed-proxy/index.ts', import.meta.url), 'utf8');
function loadHandler(guardedFetch) {
  let handler;
  const Deno = { env: { get: () => 'fixture' }, serve: fn => { handler = fn; } };
  const createClient = () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'owner' } }, error: null }) },
    rpc: async () => ({ data: true, error: null }),
  });
  new Function('Deno', 'createClient', 'Agent', 'guardedFetch', 'allowedUrl', 'blockedHost', 'blockedAddress',
    stripTypeScriptTypes(source.replace(/^import .*;$/gm, '')))(
    Deno, createClient, class {}, guardedFetch, allowedUrl, blockedHost, blockedAddress);
  return handler;
}

test('feed proxy returns browser-readable validators and treats 304 as a terminal response', async () => {
  const validators = { ETag: '"feed-v1"', 'Last-Modified': 'Wed, 21 Oct 2015 07:28:00 GMT' };
  let requests = 0;
  const handler = loadHandler(async (_url, options) => {
    if (++requests === 1) return new Response('<rss/>', { headers: validators });
    assert.equal(options.headers['If-None-Match'], validators.ETag);
    return new Response(null, { status: 304, headers: validators });
  });
  const url = 'https://proxy.example.com/?url=https%3A%2F%2Fnews.example.com%2Ffeed';
  const first = await handler(new Request(url, { headers: { Authorization: 'Bearer fixture' } }));
  assert.equal(first.status, 200);
  assert.equal(await first.text(), '<rss/>');
  assert.equal(first.headers.get('etag'), validators.ETag);
  assert.equal(first.headers.get('last-modified'), validators['Last-Modified']);
  assert.match(first.headers.get('access-control-expose-headers'), /\betag\b/i);

  const second = await handler(new Request(url, {
    headers: { Authorization: 'Bearer fixture', 'If-None-Match': validators.ETag },
  }));
  assert.equal(second.status, 304);
  assert.equal(second.body, null);
  assert.equal(second.headers.get('etag'), validators.ETag);
  assert.equal(requests, 2);
});
