import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-landing-'));
process.env.MAIN_DOMAIN = 'siteup.co.il';
process.env.BRAND_NAME = 'SiteUp';

const { applySettings } = await import('../src/config.js');
applySettings({});
const db = await import('../src/db.js');
db.openDb(':memory:');
const L = await import('../src/landing.js');
const { sitemapXml } = await import('../src/seo.js');

const all = () => [
  ...L.KEYWORD_PAGES.map((k) => [k.path, L.keywordPage(k)]),
  ['/website-for', L.tradesIndexPage()],
  ...L.TRADES.map((t) => [`/website-for/${t.slug}`, L.tradePage(t)]),
  ['/blog', L.blogIndexPage()],
  ...L.ARTICLES.map((a) => [`/blog/${a.slug}`, L.articlePage(a)]),
];

test('every page: own title + description, canonical, valid structured data, WhatsApp button, links to the others', () => {
  const titles = new Set(), descs = new Set();
  for (const [p, html] of all()) {
    assert.equal(html.match(/<title>/g).length, 1, p);
    assert.equal(html.match(/<h1>/g).length, 1, p);
    titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
    descs.add(html.match(/name="description" content="(.*?)"/)[1]);
    assert.match(html, new RegExp(`<link rel="canonical" href="https://siteup\\.co\\.il${p}">`), p);
    for (const m of html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m.replace(/<[^>]+>/g, ''));
    assert.match(html, /href="https:\/\/wa\.me\/972552669264\?text=/, p);
    assert.match(html, /href="\/blog\/website-cost"/, p);
    assert.match(html, /href="\/website-for\/bakery"/, p);
    assert.doesNotMatch(html, /undefined|NaN|\[object/, p);
  }
  assert.equal(titles.size, all().length);
  assert.equal(descs.size, all().length);
});

test('prices follow the bot settings', () => {
  assert.match(L.keywordPage(L.KEYWORD_PAGES[1]), /300 ₪[\s\S]*39 ₪/);
  applySettings({ 'pricing.setup': '350', 'pricing.monthly': '45' });
  try {
    const html = L.articlePage(L.ARTICLES[0]);
    assert.match(html, /350 ₪/);
    assert.match(html, /45 ₪ לחודש/);
    assert.doesNotMatch(html, /300 ₪/);
  } finally { applySettings({}); }
});

test('trade page shows its live demo site when it exists', () => {
  const site = { slug: 'demo-bakery', photos: ['a.jpg'], business: { name: 'המאפייה של רחל', demo: true } };
  const html = L.tradePage(L.TRADES[0], { getSite: (s) => (s === 'demo-bakery' ? site : null) });
  assert.match(html, /href="https:\/\/demo-bakery\.siteup\.co\.il\/?"/);
  assert.match(html, /src="\/s\/demo-bakery\/img\/a\.jpg"/);
});

test('sitemap lists all pages; homepage links to them; routes answer on the main domain only', async () => {
  const xml = sitemapXml([], undefined, L.landingPaths());
  for (const p of L.landingPaths()) assert.match(xml, new RegExp(`<loc>https://siteup\\.co\\.il${p}</loc>`));
  const home = L.homeWithGuides('<main></main><section id="contact"></section>');
  assert.match(home, /<section id="guides"[\s\S]*href="\/website-for\/barber"[\s\S]*href="\/blog\/website-cost"[\s\S]*<section id="contact"/);

  const { createApp } = await import('../src/server.js');
  const server = createApp({ io: {} }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const get = (host, p) => new Promise((resolve, reject) => {
    http.request({ port: server.address().port, path: p, headers: { host } }, (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b })); }).on('error', reject).end();
  });
  try {
    for (const p of L.landingPaths()) {
      const r = await get('siteup.co.il', p);
      assert.equal(r.status, 200, p);
      assert.match(r.body, /__siteupClick/, p);
    }
    assert.equal((await get('siteup.co.il', '/website-for/nope')).status, 404);
    assert.equal((await get('siteup.co.il', '/blog/nope')).status, 404);
    assert.match((await get('siteup.co.il', '/sitemap.xml')).body, /\/blog\/website-cost/);
  } finally { server.closeAllConnections(); server.close(); }
});
