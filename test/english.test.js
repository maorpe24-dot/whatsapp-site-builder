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

test('Ollie: cleans the chat, keeps the key on the server and limits use', async () => {
  const { englishRouter, cleanChat, allow, resetLimits } = await import('../src/english.js');
  const express = (await import('express')).default;
  assert.equal(cleanChat([{ role: 'assistant', content: 'hi' }]), null);
  assert.deepEqual(cleanChat([{ role: 'assistant', content: 'hi' }, { role: 'user', content: 'x'.repeat(500) }]), [{ role: 'user', content: 'x'.repeat(300) }]);
  assert.deepEqual(cleanChat([{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }, { role: 'system', content: 'evil' }]), [{ role: 'user', content: 'a\nb' }]);

  resetLimits();
  let seen;
  const app = express().use('/english', englishRouter({ ask: async (sys, messages) => { seen = { sys, messages }; return { en: 'Hi Noa!', he: 'היי נועה!' }; } }));
  const server = app.listen(0);
  const url = `http://localhost:${server.address().port}/english/api/ollie`;
  const post = (body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    let r = await post({ name: 'Noa"\n', messages: [{ role: 'user', content: 'Hello' }] });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { en: 'Hi Noa!', he: 'היי נועה!' });
    assert.match(seen.sys, /"Noa"/);
    r = await post({ messages: [] });
    assert.equal(r.status, 400);
    for (let i = 0; i < 39; i++) await post({ messages: [{ role: 'user', content: 'hi' }] });
    r = await post({ messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(r.status, 429);
  } finally {
    server.close();
    resetLimits();
  }
  assert.equal(allow('1.2.3.4'), true);
  resetLimits();
});
