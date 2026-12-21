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

test('read-aloud: cleans text, caches each clip and serves WAV', async () => {
  const { englishRouter, cleanSpeech, pcmToWav, resetLimits } = await import('../src/english.js');
  const express = (await import('express')).default;
  assert.equal(cleanSpeech('<b>Hi</b> cat!'), 'b Hi b cat!');
  assert.equal(pcmToWav(Buffer.alloc(10)).subarray(0, 4).toString(), 'RIFF');
  resetLimits();
  let calls = 0;
  const app = express().use('/english', englishRouter({ speak: async (text, voice) => { calls++; return pcmToWav(Buffer.from(`${voice}:${text}`)); } }));
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/english/api/tts`;
  try {
    let r = await fetch(`${base}?voice=male&text=apple`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'audio/wav');
    assert.match(Buffer.from(await r.arrayBuffer()).toString(), /male:apple/);
    r = await fetch(`${base}?voice=male&text=Apple`);
    assert.equal(r.status, 200);
    assert.equal(calls, 1);
    r = await fetch(`${base}?voice=male&text=apple`, { headers: { range: 'bytes=0-3' } });
    assert.equal(r.status, 206);
    assert.equal(Buffer.from(await r.arrayBuffer()).toString(), 'RIFF');
    r = await fetch(`${base}?voice=robot&text=dog`);
    assert.match(Buffer.from(await r.arrayBuffer()).toString(), /female:dog/);
    assert.equal((await fetch(`${base}?text=`)).status, 400);
    r = await fetch(`${base}?text=cat`, { headers: { origin: 'capacitor://localhost' } });
    assert.equal(r.headers.get('access-control-allow-origin'), 'capacitor://localhost');
    r = await fetch(`${base}?text=cat`, { headers: { origin: 'https://evil.example' } });
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  } finally {
    server.close();
    resetLimits();
  }
});

test('read-aloud: after Gemini fails, status says so and new clips are not requested for a while', async () => {
  const { englishRouter, resetLimits } = await import('../src/english.js');
  const express = (await import('express')).default;
  resetLimits();
  let calls = 0;
  const app = express().use('/english', englishRouter({ speak: async () => { calls++; throw new Error('Gemini 429 quota exceeded'); } }));
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/english/api/tts`;
  try {
    assert.deepEqual(await (await fetch(`${base}/status`)).json(), { ok: true });
    let r = await fetch(`${base}?text=zebra`);
    assert.equal(r.status, 502);
    assert.equal((await r.json()).reason, 'quota');
    assert.deepEqual(await (await fetch(`${base}/status`)).json(), { ok: false, reason: 'quota' });
    r = await fetch(`${base}?text=tiger`);
    assert.equal(r.status, 503);
    assert.equal(calls, 1);
  } finally {
    server.close();
    resetLimits();
  }
});
