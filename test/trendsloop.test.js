import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-trendsloop-'));

const db = await import('../src/db.js');
const { createApp } = await import('../src/server.js');

before(() => db.openDb(':memory:'));

test('Trendsloop draft is served at /trendsloop and kept out of Google', async () => {
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    let r = await fetch(`${base}/trendsloop`, { redirect: 'manual' });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), '/trendsloop/');
    r = await fetch(`${base}/trendsloop/`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-robots-tag'), 'noindex');
    assert.match(await r.text(), /Good things/);
  } finally {
    server.close();
  }
});
