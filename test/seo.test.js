import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-seo-'));
process.env.MAIN_DOMAIN = 'siteup.co.il';
process.env.BRAND_NAME = 'SiteUp';

const { applySettings } = await import('../src/config.js');
applySettings({});
const { homeSeo, robotsTxt, sitemapXml, HOME_TITLE } = await import('../src/seo.js');
const { renderSite } = await import('../src/generator.js');

const site = (extra = {}) => ({
  slug: 'pizza', business: { name: 'פיצה משה', category: 'פיצרייה', area: 'עכו', phone: '050-1234567', siteType: 'showcase', ...extra },
  content: { theme: 1, headline: 'פיצה', tagline: 'הפיצה הכי טובה', about: 'פיצרייה משפחתית', primaryColor: '#c00', accentColor: '#0c0', sections: ['about', 'contact'] },
  photos: ['a.jpg', 'b.jpg'], updated_at: '2026-12-13 10:00:00',
});

test('homepage: one title, description, canonical, structured data and the FAQ section', () => {
  const home = fs.readFileSync(new URL('../assets/home/index.html', import.meta.url), 'utf8');
  const html = homeSeo(home);
  assert.equal(html.match(/<title>/g).length, 1);
  assert.match(html, new RegExp(`<title>${HOME_TITLE}</title>`));
  assert.equal(html.match(/name="description"/g).length, 1);
  assert.match(html, /<link rel="canonical" href="https:\/\/siteup\.co\.il\/">/);
  assert.match(html, /og:image" content="https:\/\/siteup\.co\.il\/home\/img\//);
  assert.match(html, /"@type":"FAQPage"/);
  assert.match(html, /<section id="faq"[\s\S]*<section id="contact"/);
  for (const m of html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m.replace(/<[^>]+>/g, ''));
});

test('robots.txt and sitemap.xml: private pages blocked, customer sites listed, demos left out', () => {
  assert.match(robotsTxt(), /Disallow: \/admin/);
  assert.match(robotsTxt(), /Disallow: \/_c\n/);
  assert.match(robotsTxt(), /Sitemap: https:\/\/siteup\.co\.il\/sitemap\.xml/);
  const xml = sitemapXml([site(), { ...site({ demo: true }), slug: 'demo-x' }]);
  assert.match(xml, /<loc>https:\/\/siteup\.co\.il\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/pizza\.siteup\.co\.il\/<\/loc><lastmod>2026-12-13<\/lastmod>/);
  assert.doesNotMatch(xml, /demo-x/);
});

test('customer site: search title, canonical, LocalBusiness data, backlink; previews and demos not indexed', () => {
  const html = renderSite(site());
  assert.match(html, /<title>פיצה משה \| פיצרייה בעכו<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/pizza\.siteup\.co\.il\/">/);
  assert.match(html, /"@type":"LocalBusiness"/);
  assert.match(html, /"telephone":"\+972-501234567"/);
  assert.match(html, /נבנה עם <a href="https:\/\/siteup\.co\.il\/"/);
  assert.doesNotMatch(html, /noindex/);
  assert.match(renderSite(site(), { preview: true }), /noindex/);
  assert.match(renderSite(site({ demo: true })), /noindex/);
});

test('www address redirects permanently to the main domain; webhook and other hosts are untouched', async () => {
  const http = await import('node:http');
  const db = await import('../src/db.js');
  db.openDb(':memory:');
  const { createApp } = await import('../src/server.js');
  const server = createApp({ io: {} }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const get = (host, p, method = 'GET') => new Promise((resolve, reject) => {
    http.request({ port: server.address().port, path: p, method, headers: { host } }, (res) => { res.resume(); res.on('end', () => resolve(res)); }).on('error', reject).end();
  });
  try {
    const r = await get('www.siteup.co.il', '/terms?a=1');
    assert.equal(r.statusCode, 301);
    assert.equal(r.headers.location, 'https://siteup.co.il/terms?a=1');
    assert.equal((await get('siteup.co.il', '/')).statusCode, 200);
    assert.equal((await get('www.siteup.co.il', '/webhook')).statusCode, 403); // Meta's check is answered, not redirected
    assert.notEqual((await get('www.siteup.co.il', '/webhook', 'POST')).statusCode, 301);
    assert.equal((await get('localhost', '/healthz')).statusCode, 200);
  } finally { server.closeAllConnections(); server.close(); }
});

test('customer site robots.txt comes from the code, also when an older file is in its folder', async () => {
  const http = await import('node:http');
  const db = await import('../src/db.js');
  const { sitesDir } = await import('../src/config.js');
  db.openDb(':memory:');
  const add = (slug, extra) => {
    const s = site(extra);
    db.createSite({ slug, owner_phone: '972500000001', business: s.business, content: s.content, photos: s.photos });
    fs.mkdirSync(path.join(sitesDir(), slug), { recursive: true });
    fs.writeFileSync(path.join(sitesDir(), slug, 'robots.txt'), 'old');
  };
  add('pizza');
  add('demo-x', { demo: true });
  const { createApp } = await import('../src/server.js');
  const server = createApp({ io: {} }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const robots = (host) => new Promise((resolve, reject) => {
    http.request({ port: server.address().port, path: '/robots.txt', headers: { host } }, (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve(b)); }).on('error', reject).end();
  });
  try {
    assert.equal(await robots('pizza.siteup.co.il'), 'User-agent: *\nDisallow: /design-\nDisallow: /_c\nAllow: /\n');
    assert.equal(await robots('demo-x.siteup.co.il'), 'User-agent: *\nDisallow: /\n');
    assert.match(await robots('siteup.co.il'), /Sitemap:/);
  } finally { server.closeAllConnections(); server.close(); }
});
