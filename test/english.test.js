import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-english-'));

const db = await import('../src/db.js');
const { createApp } = await import('../src/server.js');

before(() => db.openDb(':memory:'));

test('English game is served at /english', async () => {
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    let r = await fetch(`${base}/english`, { redirect: 'manual' });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), '/english/');
    r = await fetch(`${base}/english/`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /אנגלית בכיף/);
  } finally {
    server.close();
  }
});
