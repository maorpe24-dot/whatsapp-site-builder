// The customer changes their site's address (<slug>.<base domain>) from WhatsApp and from the online editor.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-addr-'));
process.env.BASE_DOMAIN = 'example.co.il';
process.env.ADMIN_PASSWORD = 'pw';
process.env.NO_PROMO_VIDEO = '1';
delete process.env.ANTHROPIC_API_KEY;

const db = await import('../src/db.js');
const { handleIncoming } = await import('../src/bot.js');
const { parseSlug } = await import('../src/slug.js');
const { createApp } = await import('../src/server.js');
const { sitesDir } = await import('../src/config.js');
const { writeSite } = await import('../src/generator.js');
const { editorUrl } = await import('../src/editor.js');
const { sitemapXml } = await import('../src/seo.js');

before(() => db.openDb(':memory:'));

const fakeIO = () => {
  const sent = [];
  return { sent, sendText: async (to, text) => sent.push({ to, text }), sendButtons: async (to, text, buttons) => sent.push({ to, text, buttons }) };
};

function makeSite(phone, slug, name) {
  const site = db.createSite({ owner_phone: phone, slug, business: { name, phone: '050-1234567', area: 'עכו', category: 'פיצרייה', siteType: 'showcase' },
    content: { theme: 1, headline: name, about: 'x', services: [], sections: ['about', 'contact'] }, photos: ['photo-1.jpg'] });
  writeSite(site);
  db.setApproved(phone, true);
  const u = db.getUser(phone);
  db.saveUser({ ...u, state: 'site_ready', site_id: site.id });
  return site;
}

const get = (port, host, p = '/') => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p, headers: { host } }, (res) => {
    let body = ''; res.on('data', (c) => { body += c; }); res.on('end', () => resolve({ status: res.statusCode, body, location: res.headers.location }));
  }).on('error', reject);
});

test('parseSlug: cleans what people type, transliterates Hebrew, refuses bad or reserved addresses', () => {
  const d = ['example.co.il'];
  assert.equal(parseSlug('Pizza Moshe', d).slug, 'pizza-moshe');
  assert.equal(parseSlug('https://www.pizza-moshe.example.co.il/', d).slug, 'pizza-moshe');
  assert.equal(parseSlug('"pizza--moshe-"', d).slug, 'pizza-moshe');
  assert.match(parseSlug('פיצה משה', d).slug, /^[a-z0-9-]+$/);
  assert.match(parseSlug('ab', d).error, /קצרה/);
  assert.match(parseSlug('a'.repeat(41), d).error, /ארוכה/);
  assert.match(parseSlug('pizza@moshe', d).error, /באנגלית/);
  assert.match(parseSlug('admin', d).error, /שמורה/);
  assert.match(parseSlug('demo-bakery', d).error, /שמורה/);
});

test('WhatsApp: "כתובת האתר" shows the address, asks for a new one, confirms, then changes it; old address redirects', async () => {
  const PHONE = '972501110001';
  let site = makeSite(PHONE, 'pitza-msha', 'פיצה משה');
  makeSite('972501110002', 'taken-name', 'עסק אחר');
  db.recordVisit({ day: '2026-12-01', site: 'pitza-msha', source: 'direct', h: 'abc' });
  const io = fakeIO();
  const say = (m) => handleIncoming({ from: PHONE, type: m.buttonId ? 'button' : 'text', text: '', ...m }, io, { ackDelayMs: 0 });

  await say({ text: 'כתובת האתר' });
  assert.match(io.sent.at(-1).text, /pitza-msha\.example\.co\.il/);
  assert.equal(db.getUser(PHONE).state, 'ask_address');
  await say({ text: 'taken-name' });
  assert.match(io.sent.at(-1).text, /תפוסה.*taken-name-2/s);
  await say({ text: 'Pizza Moshe' });
  assert.match(io.sent.at(-1).text, /https:\/\/pizza-moshe\.example\.co\.il/);
  assert.deepEqual(io.sent.at(-1).buttons.map((b) => b.id), ['addr_yes', 'addr_no']);
  assert.equal(db.getSite(site.id).slug, 'pitza-msha'); // nothing changes before "yes"
  await say({ buttonId: 'addr_yes' });
  assert.match(io.sent.at(-1).text, /הכתובת החדשה:\nhttps:\/\/pizza-moshe\.example\.co\.il/);
  assert.match(io.sent.at(-1).text, /ממשיכה לעבוד/);

  site = db.getSite(site.id);
  assert.equal(site.slug, 'pizza-moshe');
  assert.equal(site.business.name, 'פיצה משה'); // the business name is not touched
  assert.ok(fs.existsSync(path.join(sitesDir(), 'pizza-moshe', 'index.html')));
  assert.ok(!fs.existsSync(path.join(sitesDir(), 'pitza-msha')));
  assert.match(fs.readFileSync(path.join(sitesDir(), 'pizza-moshe', 'index.html'), 'utf8'), /rel="canonical" href="https:\/\/pizza-moshe\.example\.co\.il/);
  assert.match(sitemapXml(db.listSites()), /pizza-moshe\.example\.co\.il/);
  assert.doesNotMatch(sitemapXml(db.listSites()), /pitza-msha/);
  // visit counts move with the site
  assert.deepEqual(db.listVisits('2026-01-01').map((v) => [v.site, v.views]), [['pizza-moshe', 1]]);
  assert.equal(db.getSiteByAlias('pitza-msha').id, site.id);
  assert.ok(db.slugTaken('pitza-msha')); // a new customer can't grab the old address

  // one-line command with the address, and cancel
  await say({ text: 'תשנה את הכתובת של האתר ל-moshe-akko' });
  assert.match(io.sent.at(-1).text, /moshe-akko\.example\.co\.il/);
  await say({ buttonId: 'addr_no' });
  assert.equal(db.getSite(site.id).slug, 'pizza-moshe');
  // a long sentence while waiting for an address is a normal edit, not an address
  await say({ text: 'כתובת האתר' });
  await say({ text: 'טלפון: 050-7654321' });
  assert.equal(db.getSite(site.id).business.phone, '050-7654321');
  assert.equal(db.getSite(site.id).slug, 'pizza-moshe');
  await say({ text: 'כתובת האתר' });
  await say({ text: 'תמחק את התמונה מספר 3 בבקשה' });
  assert.equal(db.getUser(PHONE).state, 'editing');
  // street address is still the business address command
  await say({ text: 'כתובת: הרצל 10, עכו' });
  assert.equal(db.getSite(site.id).business.area, 'הרצל 10, עכו');
  assert.equal(db.getSite(site.id).slug, 'pizza-moshe');

  // the site can take back its own old address
  await say({ text: 'כתובת האתר: pitza-msha' });
  await say({ buttonId: 'addr_yes' });
  assert.equal(db.getSite(site.id).slug, 'pitza-msha');
  assert.equal(db.getSiteByAlias('pizza-moshe').id, site.id);
  assert.equal(db.getSiteByAlias('pitza-msha'), null);
});

test('http: old address redirects (subdomain and /s/ preview), gets a certificate, old editor link still works', async () => {
  const site = makeSite('972501110003', 'old-name', 'מספרה');
  const { changeAddress } = await import('../src/rename.js');
  const r1 = changeAddress(site, 'new-name');
  assert.equal(r1.site.slug, 'new-name');
  const oldToken = new URL(editorUrl(site)).searchParams.get('t');
  const io = fakeIO();
  const app = createApp({ io });
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  try {
    let p = await get(port, 'old-name.example.co.il', '/privacy.html?x=1');
    assert.equal(p.status, 301);
    assert.equal(p.location, 'https://new-name.example.co.il/privacy.html?x=1');
    p = await get(port, 'new-name.example.co.il');
    assert.equal(p.status, 200);
    let r = await fetch(`${base}/s/old-name/`, { redirect: 'manual' });
    assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/s/new-name/');
    r = await fetch(`${base}/caddy/ask?domain=old-name.example.co.il`); assert.equal(r.status, 200);
    r = await fetch(`${base}/caddy/ask?domain=never-was.example.co.il`); assert.equal(r.status, 404);

    // editor: an old link opens the editor; check while typing, then change
    r = await fetch(`${base}/edit/old-name?t=${oldToken}`); assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /id="s-address"/);
    assert.match(html, /new-name\.example\.co\.il/);
    r = await fetch(`${base}/edit/new-name/address?t=${oldToken}&s=${encodeURIComponent('Best Barber')}`);
    assert.deepEqual(await r.json(), { ok: true, slug: 'best-barber', url: 'https://best-barber.example.co.il', same: false });
    r = await fetch(`${base}/edit/new-name/address?t=${oldToken}&s=pitza-msha`);
    assert.match((await r.json()).error, /תפוסה/);
    r = await fetch(`${base}/edit/new-name/address?t=wrong&s=abc`); assert.equal(r.status, 403);
    const post = (slug, body) => fetch(`${base}/edit/${slug}/address`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    r = await post('new-name', { t: oldToken, s: 'admin' }); assert.equal(r.status, 400);
    r = await post('new-name', { t: oldToken, s: 'Best Barber' });
    assert.deepEqual(await r.json(), { ok: true, slug: 'best-barber', url: 'https://best-barber.example.co.il', editPath: '/edit/best-barber' });
    assert.equal(db.getSite(site.id).slug, 'best-barber');
    assert.match(io.sent.at(-1).text, /best-barber\.example\.co\.il/);
    assert.equal(io.sent.at(-1).to, '972501110003');
    // both old addresses redirect straight to the newest one
    p = await get(port, 'old-name.example.co.il');
    assert.equal(p.location, 'https://best-barber.example.co.il/');
    p = await get(port, 'new-name.example.co.il');
    assert.equal(p.location, 'https://best-barber.example.co.il/');
  } finally { server.closeAllConnections(); server.close(); }
});

test('a custom domain is never touched; renames are limited', async () => {
  const { changeAddress, MAX_RENAMES } = await import('../src/rename.js');
  let site = makeSite('972501110004', 'shop-a', 'חנות');
  db.updateSite(site.id, { domain: 'myshop.com', domain_status: 'active' });
  site = db.getSite(site.id);
  const r = changeAddress(site, 'shop-b');
  assert.equal(r.site.domain, 'myshop.com');
  assert.equal(r.url, 'https://shop-b.example.co.il');
  assert.equal(r.domain, 'myshop.com');
  site = r.site;
  for (let i = 2; i <= MAX_RENAMES; i++) site = changeAddress(site, `shop-x${i}`).site;
  assert.match(changeAddress(site, 'shop-final').error, /כבר שינית/);
});
