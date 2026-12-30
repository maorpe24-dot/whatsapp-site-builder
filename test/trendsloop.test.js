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

test('Trendsloop photos: copied once, served resized from our server, only listed names', async () => {
  const { trendsloopRouter, copyAll, imageStatus } = await import('../src/trendsloop.js');
  const express = (await import('express')).default;
  const sharp = (await import('sharp')).default;
  const { files } = JSON.parse(fs.readFileSync(new URL('../assets/trendsloop/images.json', import.meta.url), 'utf8'));
  const names = Object.keys(files);
  const jpg = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#f0a' } }).jpeg().toBuffer();
  let calls = 0;
  const get = async (url) => {
    calls++;
    assert.match(url, /^https:\/\/cdn\.shopify\.com\//);
    return url.includes(names[1]) ? new Response('nope', { status: 404 }) : new Response(jpg);
  };
  const server = express().use('/t', trendsloopRouter({ get })).listen(0);
  const base = `http://localhost:${server.address().port}/t/img`;
  try {
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${base}/${names[0]}?width=200`);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('content-type'), 'image/webp');
      assert.equal((await sharp(Buffer.from(await r.arrayBuffer())).metadata()).width, 200);
    }
    assert.equal(calls, 1);
    assert.equal((await fetch(`${base}/${names[1]}?width=200`)).status, 502);
    assert.equal((await fetch(`${base}/other.jpg?width=200`)).status, 404);
    assert.equal((await fetch(`${base}/..%2f..%2fimages.json?width=200`)).status, 404);
    assert.equal((await fetch(`${base}/${names[0]}?width=201`)).status, 404);

    calls = 0;
    const s = await copyAll({ get });
    assert.equal(calls, names.length - 1);
    assert.deepEqual([s.saved, s.total, s.failed.length], [names.length - 1, names.length, 1]);
    assert.deepEqual(await (await fetch(`${base}/status`)).json(), { total: names.length, saved: names.length - 1 });
    assert.equal(imageStatus().saved, names.length - 1);
  } finally {
    server.close();
  }
});

test('every photo in the Trendsloop page is on the copy list', () => {
  const html = fs.readFileSync(new URL('../assets/trendsloop/index.html', import.meta.url), 'utf8');
  const { files } = JSON.parse(fs.readFileSync(new URL('../assets/trendsloop/images.json', import.meta.url), 'utf8'));
  const data = JSON.parse(html.match(/id="data">(.*?)<\/script>/s)[1]);
  for (const p of data) for (const f of p.i) assert.ok(files[f.split('?')[0]], f);
  assert.doesNotMatch(html, /cdn\.shopify\.com/);
});
