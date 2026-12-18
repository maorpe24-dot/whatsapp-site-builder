import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-milim-'));

const db = await import('../src/db.js');
const { createApp } = await import('../src/server.js');
const { deleteOldRooms } = await import('../src/milim.js');

before(() => db.openDb(':memory:'));

test('word game: page, icon and manifest are served at /milim', async () => {
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    let r = await fetch(`${base}/milim`, { redirect: 'manual' });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), '/milim/');
    r = await fetch(`${base}/milim/`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<title>משחק המילים<\/title>/);
    r = await fetch(`${base}/milim/manifest.webmanifest`);
    assert.equal(r.headers.get('content-type'), 'application/manifest+json');
    assert.equal((await r.json()).name, 'משחק המילים');
    assert.equal((await fetch(`${base}/milim/icon-180.png`)).status, 200);
    assert.equal((await fetch(`${base}/milim/dict.json`)).status, 200);
  } finally { server.close(); }
});

test('word game rooms: create, join, take turns, stale and foreign writes are refused', async () => {
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}/milim/api/room`;
  const call = (url, method = 'GET', body) => fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  try {
    assert.deepEqual(await (await call('/ping')).json(), { ok: true });
    const host = await (await call('', 'POST', { name: 'מאור' })).json();
    assert.match(host.code, /^\d{5}$/);
    assert.equal(host.seat, 0);
    const guest = await (await call(`/${host.code}/join`, 'POST', { name: 'דנה' })).json();
    assert.equal(guest.seat, 1);
    assert.equal((await call(`/${host.code}/join`, 'POST', { name: 'עוד' })).status, 409);

    let r = await call(`/${host.code}`, 'PUT', { seat: 0, key: host.key, v: 0, G: { cur: 1 } });
    assert.deepEqual(await r.json(), { v: 1 });
    r = await call(`/${host.code}`, 'PUT', { seat: 1, key: host.key, v: 1, G: { cur: 0 } });
    assert.equal(r.status, 403, 'a seat needs its own key');
    r = await call(`/${host.code}`, 'PUT', { seat: 1, key: guest.key, v: 0, G: { cur: 0 } });
    assert.equal(r.status, 409, 'a write based on an old version is refused');
    assert.deepEqual((await r.json()).G, { cur: 1 });

    const room = await (await call(`/${host.code}`)).json();
    assert.deepEqual(room.names, ['מאור', 'דנה']);
    assert.equal(room.v, 1);
    assert.equal(room.keys, undefined, 'keys are never sent out');
    assert.deepEqual(await (await call(`/${host.code}?v=1`)).json(), { same: true, v: 1 });
    assert.equal((await call('/99999')).status, 404);
    assert.equal((await call('/../x')).status, 404);

    assert.equal(deleteOldRooms(Date.now() + 31 * 864e5), 1);
    assert.equal((await call(`/${host.code}`)).status, 404);
  } finally { server.close(); }
});

test('word game rooms answer the iPhone app (capacitor origin), and only it', async () => {
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}/milim/api/room`;
  try {
    let r = await fetch(base, { method: 'OPTIONS', headers: { origin: 'capacitor://localhost', 'access-control-request-method': 'PUT' } });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), 'capacitor://localhost');
    assert.match(r.headers.get('access-control-allow-methods'), /PUT/);
    r = await fetch(`${base}/ping`, { headers: { origin: 'https://evil.example' } });
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  } finally { server.close(); }
});
