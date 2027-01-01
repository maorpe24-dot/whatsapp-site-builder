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
    assert.deepEqual(await (await fetch(`${base}/status`)).json(), { ready: 1, sizes: names.length * 5, total: names.length, saved: names.length - 1 });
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

// ---------- checkout ----------
function fakePayPal({ country = 'US', capture = 'COMPLETED', lose = false } = {}) {
  const log = [], orders = {};
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
  const view = (o) => ({ id: o.id, status: o.status, payer: { name: { given_name: 'Ann', surname: 'Lee' }, email_address: 'ann@example.com' },
    purchase_units: [{ amount: o.amount, shipping: { name: { full_name: 'Ann Lee' }, address: { address_line_1: '1 Main St', admin_area_2: 'Austin', admin_area_1: 'TX', postal_code: '78701', country_code: country } },
      ...(o.status === 'COMPLETED' && { payments: { captures: [{ id: 'CAP1', status: capture, amount: { currency_code: o.amount.currency_code, value: o.amount.value } }] } }) }] });
  const call = async (url, opt) => {
    const p = new URL(url).pathname;
    log.push(`${opt.method} ${p}`);
    if (p.endsWith('/token')) return json({ access_token: 't', expires_in: 3600 });
    if (p === '/v2/checkout/orders') { const b = JSON.parse(opt.body); const id = `ORDER${Object.keys(orders).length}ABCDE`; orders[id] = { id, status: 'APPROVED', amount: b.purchase_units[0].amount }; return json({ id }); }
    const id = p.split('/')[4];
    if (p.endsWith('/capture')) { orders[id].status = 'COMPLETED'; if (lose) throw new Error('connection lost'); return json(view(orders[id]), 201); }
    return json(view(orders[id]));
  };
  return { call, log, orders };
}

async function shop(fake, run) {
  const { config } = await import('../src/config.js');
  const { trendsloopRouter } = await import('../src/trendsloop.js');
  const express = (await import('express')).default;
  Object.assign(config.paypal, { clientId: 'cid', secret: 'very-secret', env: 'sandbox' });
  const alerts = [];
  const server = express().use('/', trendsloopRouter({ call: fake.call, notify: async (o) => { alerts.push(o); } })).listen(0);
  const base = `http://localhost:${server.address().port}`;
  let cookie = '';
  const post = async (u, b, h = {}) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', cookie, ...h }, body: JSON.stringify(b || {}) }); const d = await r.json(); return { ...d, status: d.no ? d.status : r.status, http: r.status }; };
  const signup = async (email) => {
    const r = await fetch(`${base}/api/signup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Ann', email, password: 'long enough' }) });
    assert.equal(r.status, 200);
    cookie = r.headers.get('set-cookie').split(';')[0];
    return cookie;
  };
  await signup(`buyer${Math.random()}@example.com`);
  try { await run({ base, post, alerts, signup }); } finally { server.close(); Object.assign(config.paypal, { clientId: '', secret: '', env: 'live' }); }
}
const necklace = async () => { const { readCatalog } = await import('../src/trendsloop.js'); const p = readCatalog().get('zircon-layered-pendant-necklace'); return { p, v: p.v.find((x) => x[3]) }; };

test('checkout: our price is charged, the order is kept and the owner is told once', async () => {
  const fake = fakePayPal();
  const { p, v } = await necklace();
  await shop(fake, async ({ base, post, alerts }) => {
    const conf = await (await fetch(`${base}/api/config`)).text();
    assert.match(conf, /"on":true/);
    assert.doesNotMatch(conf, /very-secret/);
    const o = await post('/api/order', { items: [{ h: p.h, s: v[0], q: 3, price: 0.01 }], total: 0.01 });
    assert.equal(o.status, 200);
    assert.equal(fake.orders[o.id].amount.value, (v[1] * 3).toFixed(2));
    const { listOrders, loadOrder, ordersPage } = await import('../src/trendsloopShop.js');
    assert.equal(listOrders().length, 0); // not paid yet
    const [a, b] = [await post(`/api/order/${o.id}/capture`), await post(`/api/order/${o.id}/capture`)];
    assert.equal(a.status, 'paid');
    assert.equal(b.no, a.no);
    assert.equal(alerts.length, 1);
    assert.equal(fake.log.filter((x) => x.endsWith('/capture')).length, 1);
    const saved = loadOrder(o.id);
    assert.equal(saved.ship.postal_code, '78701');
    assert.equal(saved.amountOk, true);
    assert.match(ordersPage(), /Ann Lee/);
  });
});

test('checkout: bad items, other countries and lost answers', async () => {
  const { p, v } = await necklace();
  const item = { h: p.h, s: v[0], q: 1 };
  await shop(fakePayPal(), async ({ post }) => {
    for (const items of [[], null, [{ ...item, q: 0 }], [{ ...item, q: 1.5 }], [{ ...item, q: 11 }], [{ ...item, h: 'nope' }], [{ ...item, s: ['no such option'] }]]) assert.equal((await post('/api/order', { items })).status, 400);
    assert.equal((await post('/api/order/..%2f..%2fx/capture')).status, 404);
  });
  await shop(fakePayPal({ country: 'IL' }), async ({ post }) => { // Israel: also free, in shekels
    const { loadOrder, priceItems, unitPrice } = await import('../src/trendsloopShop.js');
    const { readShip, readCatalog } = await import('../src/trendsloop.js');
    const o = await post('/api/order', { country: 'IL', items: [item] });
    assert.deepEqual([loadOrder(o.id).currency, loadOrder(o.id).total], ['ILS', unitPrice(Math.round(v[1] * 100), readShip().IL)]); // shekels
    assert.equal((await post(`/api/order/${o.id}/capture`)).status, 'paid');
    assert.deepEqual(Object.values(readShip()).map((c) => c.cents), [0, 0]);
    // A paid rate still works, should one be set later.
    assert.equal(priceItems([item], readCatalog(), { cents: 500, free: 1e6 }).shipping, 500);
    assert.equal(priceItems([item], readCatalog(), { cents: 500, free: 1 }).shipping, 0);
    for (const country of ['FR', 'toString', 5]) assert.equal((await post('/api/order', { country, items: [item] })).status, 400);
  });
  const abroad = fakePayPal({ country: 'IL' });
  await shop(abroad, async ({ post, alerts }) => {
    const { deleteOldDrafts, loadOrder } = await import('../src/trendsloopShop.js');
    const o = await post('/api/order', { items: [item] });
    const r = await post(`/api/order/${o.id}/capture`);
    assert.deepEqual([r.status, r.error], [422, 'country']);
    assert.ok(!abroad.log.some((x) => x.endsWith('/capture')));
    assert.equal(alerts.length, 0);
    assert.equal(deleteOldDrafts(Date.now() + 8 * 864e5), 1);
    assert.equal(loadOrder(o.id), null);
  });
  await shop(fakePayPal({ lose: true }), async ({ post, alerts }) => { // the money moved but the answer got lost
    const o = await post('/api/order', { items: [item] });
    assert.equal((await post(`/api/order/${o.id}/capture`)).status, 'paid');
    assert.equal(alerts.length, 1);
  });
  await shop(fakePayPal({ capture: 'PENDING' }), async ({ post }) => {
    const o = await post('/api/order', { items: [item] });
    assert.equal((await post(`/api/order/${o.id}/capture`)).status, 'pending');
  });
});

test('accounts: sign up, sign in, own orders only, sign out, delete', async () => {
  const { p, v } = await necklace();
  const item = { h: p.h, s: v[0], q: 1 };
  await shop(fakePayPal(), async ({ base, post, signup }) => {
    const { saveOrder, loadOrder } = await import('../src/trendsloopShop.js');
    const { temporaryPassword } = await import('../src/trendsloopAccounts.js');
    const as = async (cookie, u) => (await fetch(base + u, { headers: { cookie } })).json();
    const res = await fetch(`${base}/api/signup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'Dana@Example.com ', password: 'password1' }) });
    assert.match(res.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    const dana = res.headers.get('set-cookie').split(';')[0];
    const o = await post('/api/order', { items: [item] }, { cookie: dana });
    assert.equal((await post(`/api/order/${o.id}/capture`)).status, 'paid');
    saveOrder({ ...loadOrder(o.id), shipped: 'x', tracking: 'TRK1' });
    const mine = await as(dana, '/api/orders');
    assert.deepEqual([mine.orders.length, mine.orders[0].status, mine.orders[0].tracking], [1, 'shipped', 'TRK1']);
    const other = await signup('other@example.com');
    assert.equal((await as(other, '/api/orders')).orders.length, 0);
    // no account: ordering works, and the order can be checked with its number and email only
    const g = await post('/api/order', { items: [item] }, { cookie: '' });
    const paid = await post(`/api/order/${g.id}/capture`, {}, { cookie: '' });
    assert.equal(paid.status, 'paid');
    const saved = loadOrder(g.id);
    assert.deepEqual([saved.customer, saved.account], [null, null]);
    const buyer = saved.buyer.email || 'guest@example.com';
    saveOrder({ ...saved, buyer: { ...saved.buyer, email: buyer }, shipped: 'x', tracking: 'TRK2' });
    const look = await post('/api/track', { no: ` ${saved.no.toLowerCase()} `, email: buyer.toUpperCase() }, { cookie: '' });
    assert.deepEqual([look.status, look.tracking], ['shipped', 'TRK2']);
    assert.deepEqual(Object.keys(look).filter((k) => k !== 'http').sort(), ['at', 'currency', 'no', 'status', 'total', 'tracking']);
    for (const b of [{ no: saved.no, email: 'wrong@example.com' }, { no: 'TS-0', email: buyer }, { no: saved.no }, {}]) assert.equal((await post('/api/track', b, { cookie: '' })).http, 404);
    // it joins an account only through the browser that placed it, and never one that has an owner
    assert.equal((await post('/api/claim', { id: g.id }, { cookie: '' })).http, 401);
    assert.equal((await post('/api/claim', { id: o.id }, { cookie: other })).http, 404);
    assert.equal((await post('/api/claim', { id: g.id }, { cookie: other })).http, 200);
    assert.equal((await post('/api/claim', { id: g.id }, { cookie: dana })).http, 404);
    assert.equal((await as(other, '/api/orders')).orders.length, 1);
    let t; for (let i = 0; i < 16; i++) t = await post('/api/track', { no: 'TS-1', email: 'a@b.co' }, { cookie: '' });
    assert.equal(t.http, 429);
    assert.equal((await as('', '/api/orders')).error, 'signin');
    assert.equal((await as('ts_session=' + 'a'.repeat(64), '/api/me')).user, null);
    // refused: used email, weak password, bad email, wrong password, another site's page
    assert.equal((await post('/api/signup', { email: 'dana@example.com', password: 'password2' })).http, 409);
    assert.equal((await post('/api/signup', { email: 'x@example.com', password: 'short' })).error, 'password');
    assert.equal((await post('/api/signup', { email: 'nope', password: 'password2' })).error, 'email');
    assert.equal((await post('/api/login', { email: 'dana@example.com', password: 'password2' })).http, 401);
    assert.equal((await post('/api/login', { email: 'dana@example.com', password: 'password1' }, { origin: 'https://evil.example' })).http, 403);
    assert.equal((await post('/api/login', { email: 'DANA@example.com', password: 'password1' })).user.email, 'dana@example.com');
    // the store of passwords and sessions holds nothing usable
    const dump = JSON.stringify([db.settingsWithPrefix('shopuser:'), db.settingsWithPrefix('shopsession:')]);
    assert.ok(!dump.includes('password1') && !dump.includes(dana.split('=')[1]));
    // forgotten password: the owner makes a temporary one, old sessions end
    const temp = await temporaryPassword('dana@example.com');
    assert.equal((await as(dana, '/api/me')).user, null);
    assert.equal(await temporaryPassword('unknown@example.com'), null);
    const again = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'dana@example.com', password: temp }) });
    const dana2 = again.headers.get('set-cookie').split(';')[0];
    assert.equal((await as(dana2, '/api/orders')).orders.length, 1);
    assert.equal((await post('/api/delete-account', { password: 'wrong one' }, { cookie: dana2 })).http, 401);
    assert.equal((await post('/api/delete-account', { password: temp }, { cookie: dana2 })).http, 200);
    assert.equal((await as(dana2, '/api/me')).user, null);
    assert.equal(loadOrder(o.id).customer, null); // the order record itself stays
    // signing out ends the session on the server too
    await post('/api/logout', {}, { cookie: other });
    assert.equal((await as(other, '/api/me')).user, null);
    // guessing passwords is cut off
    let last; for (let i = 0; i < 12; i++) last = await post('/api/login', { email: 'victim@example.com', password: `guess ${i} x` });
    assert.equal(last.http, 429);
  });
});

test('PayPal key check names the mistake', async () => {
  const { config } = await import('../src/config.js');
  const { checkPaypal } = await import('../src/trendsloopShop.js');
  const on = (good) => async (url) => (url.includes(good) ? new Response('{"access_token":"x"}') : new Response('{"error":"invalid_client"}', { status: 401 }));
  assert.equal((await checkPaypal(on('x'))).ok, false);
  Object.assign(config.paypal, { clientId: 'c', secret: 'hush', env: 'live' });
  try {
    assert.equal((await checkPaypal(on('api-m.paypal'))).ok, true);
    assert.match((await checkPaypal(on('sandbox'))).text, /sandbox/);
    const bad = await checkPaypal(on('nowhere'));
    assert.match(bad.text, /401 invalid_client/);
    assert.doesNotMatch(bad.text, /hush/);
  } finally { Object.assign(config.paypal, { clientId: '', secret: '', env: 'live' }); }
});

test('trendsloop.com serves the store only: old links work, SiteUp stays unreachable there', async () => {
  const http = await import('node:http');
  const server = createApp().listen(0);
  const get = (host, p) => new Promise((ok, no) => http.get({ port: server.address().port, path: p, headers: { host } }, (r) => { let b = ''; r.on('data', (d) => { b += d; }).on('end', () => ok({ status: r.statusCode, loc: r.headers.location, robots: r.headers['x-robots-tag'], b })); }).on('error', no));
  try {
    let r = await get('trendsloop.com', '/');
    assert.equal(r.status, 200);
    assert.equal(r.robots, undefined);
    assert.match(r.b, /Good things/);
    r = await get('www.trendsloop.com', '/products/sunset-projection-lamp');
    assert.deepEqual([r.status, r.loc], [301, 'https://trendsloop.com/products/sunset-projection-lamp']);
    assert.equal((await get('trendsloop.com', '/collections/all/products/sunset-projection-lamp')).loc, '/#p-sunset-projection-lamp');
    assert.equal((await get('trendsloop.com', '/collections/jewelry-watches')).loc, '/');
    for (const p of ['/admin', '/admin/settings', '/login', '/setup', '/calls']) assert.equal((await get('trendsloop.com', p)).loc, '/');
    assert.match((await get('trendsloop.com', '/api/config')).b, /"on":false/);
    assert.equal((await get('app', '/caddy/ask?domain=www.trendsloop.com')).status, 200);
    assert.equal((await get('app', '/caddy/ask?domain=other.com')).status, 404);
    r = await get('localhost', '/admin/trendsloop');
    assert.equal(r.status, 302);
  } finally {
    server.close();
  }
});

test('shekel prices: up to the next .90, charged in ILS with Hebrew names for Hebrew shoppers', async () => {
  const { unitPrice } = await import('../src/trendsloopShop.js');
  assert.deepEqual([499, 599, 2799].map((c) => unitPrice(c, { rate: 3.321 })), [1690, 1990, 9390]);
  assert.equal(unitPrice(499, {}), 499);
  const { readHebrew, readCatalog } = await import('../src/trendsloop.js');
  const he = readHebrew();
  for (const h of readCatalog().keys()) assert.match(he[h] || '', /[א-ת]/, h);
});

test('Bit: waits for the owner, never counts as paid on the buyer\'s word', async () => {
  const { config } = await import('../src/config.js');
  const { bitPay, loadOrder, ordersPage, orderAlert, deleteOldDrafts } = await import('../src/trendsloopShop.js');
  assert.deepEqual(['0501234567', '+972 50-123-4567', 'https://x.co/a', 'http://x.co', 'abc', ''].map((x) => bitPay(x)), [{ phone: '050-1234567' }, { phone: '050-1234567' }, { link: 'https://x.co/a' }, null, null, null]);
  const { p, v } = await necklace();
  const items = [{ h: p.h, s: v[0], q: 2 }], ship = { name: '<b>Dana</b>', phone: '050-1234567', street: 'Herzl 1', city: 'Akko', zip: '' };
  await shop(fakePayPal(), async ({ base, post, alerts, signup }) => {
    assert.equal((await post('/api/bit', { items, ship })).status, 503); // off until the owner sets it
    config.trendsloop.bit = '0501234567';
    try {
      assert.equal((await (await fetch(`${base}/api/config`)).json()).bit, true);
      assert.equal((await post('/api/bit', { items, ship }, { cookie: '' })).error, 'email'); // a guest has to leave one
      const g = await post('/api/bit', { items, ship: { ...ship, email: 'Guest@Example.com' } }, { cookie: '' });
      assert.deepEqual([g.status, loadOrder(g.id).buyer.email, loadOrder(g.id).customer], ['bit', 'guest@example.com', null]);
      assert.equal((await fetch(`${base}/api/bit/${g.id}`)).status, 200);
      assert.equal((await post('/api/bit', { items, ship: { ...ship, city: '' } })).error, 'address');
      const o = await post('/api/bit', { items, ship });
      assert.deepEqual([o.status, o.pay.phone, alerts.length], ['bit', '050-1234567', 0]);
      assert.equal((await post(`/api/order/${o.id}/capture`)).http, 404);
      assert.equal((await post(`/api/bit/${o.id}/sent`)).status, 'claimed');
      await post(`/api/bit/${o.id}/sent`);
      assert.equal(alerts.length, 1);
      assert.match(orderAlert(alerts[0]).text, /₪.*\n.*לבדוק בביט/);
      assert.equal(loadOrder(o.id).status, 'claimed');
      const page = ordersPage();
      assert.match(page, /הכסף הגיע/);
      assert.ok(!page.includes('<b>Dana'));
      await signup(`x${Math.random()}@example.com`);
      assert.equal((await post(`/api/bit/${o.id}/sent`)).http, 404); // someone else's order
      const n = await post('/api/bit', { items, ship });
      deleteOldDrafts(Date.now() + 31 * 864e5);
      assert.deepEqual([loadOrder(n.id), loadOrder(o.id).status], [null, 'claimed']);
    } finally { config.trendsloop.bit = ''; }
  });
});

test('a product from an AliExpress link: price + 30%, both languages, sold at our price; risky ones wait', async () => {
  const A = await import('../src/trendsloopAdd.js');
  const { readShip } = await import('../src/trendsloop.js');
  const { unitPrice } = await import('../src/trendsloopShop.js');
  const sharp = (await import('sharp')).default;
  const rate = readShip().IL.rate;
  assert.deepEqual([A.readPrice('₪54.87 | x'), A.readPrice('US $4.20'), A.readPrice('1,234.50 ₪'), A.readPrice('€5')], [{ amount: 54.87, currency: 'ILS' }, { amount: 4.2, currency: 'USD' }, { amount: 1234.5, currency: 'ILS' }, null]);
  for (const bad of ['', 'hi', 'https://evil.com/item/1005012379334866.html', 'https://aliexpress.com.evil.com/item/1005012379334866.html']) assert.equal(A.readPaste(bad), null);
  for (const c of [{ amount: 54.87, currency: 'ILS' }, { amount: 3, currency: 'USD' }, { amount: 100, currency: 'ILS' }]) {
    const cents = A.sellPrice(c, rate), costIls = c.currency === 'ILS' ? c.amount : c.amount * rate;
    assert.equal(cents % 100, 99);
    assert.ok(unitPrice(cents, { rate }) / 100 >= costIls * 1.3 - 1e-6 && cents / 100 <= (costIls * 1.3) / rate + 1.001);
  }
  const jpg = await sharp({ create: { width: 60, height: 60, channels: 3, background: '#c33' } }).jpeg().toBuffer();
  const went = [];
  const get = async (u) => {
    went.push(u);
    if (u.startsWith('https://a.aliexpress.com/')) return new Response(null, { status: 302, headers: { location: 'https://he.aliexpress.com/item/1005000000001.html?pdp_npi=6%40dis%21ILS%2193.40%2151.79%21%21' } });
    if (u.includes('/item/')) return new Response('<meta property="og:title" content="Mug &quot;Cat&quot; Cup - AliExpress 13" /><meta property="og:image" content="https://ae-pic-a1.aliexpress-media.com/kf/x.jpg"/>');
    if (u.includes('aliexpress-media.com')) return new Response(jpg);
    throw new Error('no');
  };
  const listing = (o) => async ({ title, options }) => ({ titleEn: 'Cat Mug', titleHe: 'ספל חתול', linesEn: ['A mug </script><b>'], linesHe: ['ספל'], category: 'more', groups: options.length ? [{ nameEn: 'Color', nameHe: 'צבע', values: options.map((x, i) => ({ en: `C${i}`, he: x })) }] : [], prices: [], hold: false, holdReason: '', seen: title, ...o });
  const r = await A.addFromLink({ text: 'https://a.aliexpress.com/_abc', options: 'שחור, לבן' }, { rate, get, describe: listing() });
  assert.deepEqual([r.item.id, r.item.cost, r.item.status], ['1005000000001', { amount: 51.79, currency: 'ILS' }, 'live']);
  assert.ok(went.every((u) => /aliexpress/.test(u)));
  await shop(fakePayPal(), async ({ base, post }) => {
    const html = await (await fetch(`${base}/`)).text();
    const data = JSON.parse(html.match(/id="data">(.*?)<\/script>/s)[1]), he = JSON.parse(html.match(/id="he">(.*?)<\/script>/s)[1]);
    assert.deepEqual([data[0].h, he.t[data[0].h], he.v.C1], ['ali-1005000000001', 'ספל חתול', 'לבן']);
    assert.equal((await fetch(`${base}/img/${data[0].i[0]}?width=200`)).status, 200);
    assert.equal((await fetch(`${base}/img/add-1005000000001-9.jpg?width=200`)).status, 404);
    const o = await post('/api/order', { country: 'IL', items: [{ h: data[0].h, s: ['C1'], q: 1 }] });
    const { loadOrder } = await import('../src/trendsloopShop.js');
    assert.equal(loadOrder(o.id).total, unitPrice(A.sellPrice(r.item.cost, rate), { rate }));
    A.changeAdded('1005000000001', { action: 'hide' }, rate);
    assert.equal((await post('/api/order', { items: [{ h: data[0].h, s: ['C1'], q: 1 }] })).error, 'items');
    assert.ok(!(await (await fetch(`${base}/`)).text()).includes('ali-1005000000001'));
  });
  // a wall switch waits for the owner; missing price or a closed page is asked for, never guessed
  const held = await A.addFromLink({ text: '₪60 https://www.aliexpress.com/item/1005000000002.html' }, { rate, get, describe: listing({ hold: true, holdReason: 'צריך תקן' }) });
  assert.equal(held.item.status, 'held');
  assert.equal(A.liveAdded().length, 0);
  assert.deepEqual((await A.addFromLink({ text: 'https://www.aliexpress.com/item/1005000000003.html' }, { rate, get, describe: listing() })).need, ['price']);
  const shut = async () => new Response('no', { status: 403 });
  assert.deepEqual((await A.addFromLink({ text: 'https://www.aliexpress.com/item/1005000000003.html' }, { rate, get: shut, describe: listing() })).need, ['price', 'page']);
  assert.equal((await A.addFromLink({ text: '₪20 https://www.aliexpress.com/item/1005000000003.html', photos: [jpg] }, { rate, get: shut, describe: listing() })).item.kind, 'options'); // choices unknown: waits
  // choices read from screenshots: each at its own cost, an unseen price takes the highest, never below cost
  const g = [{ nameEn: 'Color', nameHe: 'צבע', values: [{ en: 'Black/Gold', he: 'שחור' }, { en: 'White', he: 'לבן' }] }, { nameEn: 'Size', nameHe: 'מידה', values: [{ en: 'S', he: 'S' }, { en: 'L', he: 'L' }] }];
  const s = (await A.addFromLink({ text: '₪20 https://www.aliexpress.com/item/1005000000001.html', shots: [jpg] }, { rate, get, describe: listing({ groups: g, prices: [{ picks: ['Black/Gold', 'S'], amount: 30, currency: 'ILS' }, { picks: ['White', 'S'], amount: 50, currency: 'ILS' }] }) })).item;
  const usd = (n) => A.sellPrice({ amount: n, currency: 'ILS' }, rate) / 100;
  assert.deepEqual(s.p.v.map((v) => [v[0].join('/'), v[1]]), [['Black-Gold/S', usd(30)], ['Black-Gold/L', usd(50)], ['White/S', usd(50)], ['White/L', usd(50)]]);
  assert.equal(s.guessed, 2);
  assert.match((await A.addFromLink({ text: '₪20 https://www.aliexpress.com/item/1005000000001.html', shots: [jpg] }, { rate, get, describe: listing() })).error, /צילומי המסך/);
  // a wall switch is held even if Claude let it pass
  assert.equal((await A.addFromLink({ text: '₪20 https://www.aliexpress.com/item/1005000000004.html' }, { rate, get, describe: listing({ titleEn: 'Wi-Fi Smart Touch Light Switch' }) })).item.status, 'held');
  assert.match(A.productsPage({ rate, unitPrice, shopUrl: 'https://x/' }), /צריך תקן/);
  for (const x of A.listAdded()) A.changeAdded(x.id, { action: 'delete' }, rate);
  assert.equal(A.listAdded().length, 0);
});

test('AliExpress connection: signed like their docs, every choice at its own cost with shipping, nothing guessed', async () => {
  const { config } = await import('../src/config.js');
  const Ae = await import('../src/aliexpress.js');
  const A = await import('../src/trendsloopAdd.js');
  const { readShip } = await import('../src/trendsloop.js');
  const sharp = (await import('sharp')).default;
  const rate = readShip().IL.rate;
  // the worked example in AliExpress's documentation
  assert.match(Ae.sign({ app_key: '12345678', code: '3_500102_JxZ05Ux3cnnSSUm6dCxYg6Q26', sign_method: 'sha256', timestamp: '1517820392000' }, 'helloworld', '/auth/token/create'), /^35607762.*4D81$/);
  Object.assign(config.aliexpress, { appKey: '1', secret: 's' });
  try {
    assert.equal(Ae.connection(), null);
    const jpg = await sharp({ create: { width: 60, height: 60, channels: 3, background: '#33c' } }).jpeg().toBuffer();
    const sku = (id, color, from, price, stock = 5) => ({ sku_id: id, offer_sale_price: price, sku_price: '99', currency_code: 'USD', sku_available_stock: stock, ae_sku_property_dtos: { ae_sku_property_d_t_o: [{ sku_property_name: 'Color', sku_property_value: 'x', property_value_definition_name: color }, { sku_property_name: 'Ships From', sku_property_value: from }] } });
    let usShips = true, refreshed = 0;
    const get = async (u, o) => {
      if (/alicdn\.com/.test(u)) return new Response(jpg);
      assert.ok(!u.includes('evil.com'));
      if (u.includes('/item/')) return new Response('', { status: 403 });
      const p = new URLSearchParams(o.body);
      if (u.endsWith('/token/create')) return Response.json({ code: '0', access_token: 'A', refresh_token: 'R', expires_in: 3600, refresh_expires_in: 86400 });
      if (u.endsWith('/token/refresh')) { refreshed++; return Response.json({ code: '0', access_token: 'B', refresh_token: 'R', expires_in: 864000, refresh_expires_in: 864000 }); }
      assert.equal(p.get('access_token'), 'B');
      if (p.get('method') === 'aliexpress.ds.product.get') return Response.json({ aliexpress_ds_product_get_response: { result: { ae_item_base_info_dto: { subject: 'Canvas bag' }, ae_multimedia_info_dto: { image_urls: 'https://ae01.alicdn.com/kf/a.jpg;https://ae01.alicdn.com/kf/b.jpg;https://evil.com/c.jpg' }, ae_item_properties: { ae_item_property: [{ attr_name: 'Material', attr_value: 'Canvas' }] }, ae_item_sku_info_dtos: { ae_item_sku_info_d_t_o: [sku('1', 'black', 'China', '10'), sku('2', 'Black#2', 'China', '12'), sku('3', 'Red', 'China', '9', 0)] } } } });
      const q = JSON.parse(p.get('queryDeliveryReq'));
      if (q.shipToCountry === 'US' && !usShips) return Response.json({ aliexpress_ds_freight_query_response: { result: { success: false } } });
      return Response.json({ aliexpress_ds_freight_query_response: { result: { delivery_options: { delivery_option_d_t_o: [{ shipping_fee_cent: q.shipToCountry === 'US' ? '3.00' : '1.00', shipping_fee_currency: 'USD', shipping_fee_format: q.shipToCountry === 'US' ? 'US $3.00' : 'US $1.00' }, { shipping_fee_cent: '20', shipping_fee_currency: 'USD' }] } } } });
    };
    await Ae.connect('c', get);
    assert.ok(Ae.connection());
    const describe = async ({ groups, facts }) => { assert.deepEqual([groups, facts], [[{ name: 'Color', values: ['black', 'Black#2'] }], ['Material: Canvas']]); return { titleEn: 'Canvas Bag', titleHe: 'תיק קנבס', linesEn: ['Canvas'], linesHe: ['קנבס'], category: 'bags', groups: [{ nameEn: 'Color', nameHe: 'צבע', values: [{ en: 'Black', he: 'שחור' }, { en: 'Dark Black', he: 'שחור כהה' }] }], prices: [], hold: false, holdReason: '' }; };
    const opt = { rate, get, describe, api: (id) => Ae.getProduct(id, ['IL', 'US'], get) }, text = 'https://www.aliexpress.com/item/1005000000009.html';
    const first = await A.addFromLink({ text }, opt), { item } = first;
    assert.ok(item, JSON.stringify(first));
    const usd = (n) => A.sellPrice({ amount: n, currency: 'USD' }, rate) / 100;
    assert.equal(refreshed, 1); // a token about to end is renewed once
    assert.deepEqual([item.status, item.p.i.length, item.he.v.Black], ['live', 2, 'שחור']);
    assert.deepEqual(item.p.v, [[['Black'], usd(13), 0, 1], [['Dark Black'], usd(15), 0, 1]]);
    usShips = false;
    const h = (await A.addFromLink({ text }, opt)).item;
    assert.deepEqual([h.status, h.kind], ['held', 'shipping']);
    assert.match((await A.addFromLink({ text }, { ...opt, api: async () => { throw Object.assign(new Error('x'), { code: 'login' }); } })).error, /לחבר מחדש/);
    A.changeAdded(item.id, { action: 'delete' }, rate);
  } finally { Object.assign(config.aliexpress, { appKey: '', secret: '' }); }
});

test('no crossed-out prices: the store never sold at them', async () => {
  const { readCatalog } = await import('../src/trendsloop.js');
  for (const p of readCatalog().values()) for (const v of p.v) assert.ok(!(v[2] > 0), p.h);
});

test('a product the owner took down leaves the site once, and he can publish it again', async () => {
  const A = await import('../src/trendsloopAdd.js');
  const { config } = await import('../src/config.js');
  const fs = await import('node:fs'), path = await import('node:path');
  const f = path.join(config.dataDir, 'trendsloop-products.json');
  const x = (id) => ({ id, status: 'live', approvedAt: 'x', p: { h: `ali-${id}` } });
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(f, JSON.stringify([x('4000115792776'), x('1')]));
  assert.equal(A.takeDown(), 1);
  assert.deepEqual(A.liveAdded().map((y) => y.id), ['1']);
  A.changeAdded('4000115792776', { action: 'approve' }, 3);
  assert.equal(A.takeDown(), 0);
  assert.equal(A.liveAdded().length, 2);
  fs.rmSync(f);
});

test('Melery switches: in the owner page once, held with photos, in their own category after he approves', async () => {
  const A = await import('../src/trendsloopAdd.js'), { addMelery, MELERY } = await import('../src/trendsloopMelery.js');
  const { readCatalog } = await import('../src/trendsloop.js'), sharp = (await import('sharp')).default;
  const jpg = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#fff' } }).jpeg().toBuffer();
  const get = async (u) => { assert.ok(u.startsWith('https://img-va.myshopline.com/')); return new Response(jpg); };
  assert.equal(await addMelery({ rate: 3.321, get: async () => new Response('', { status: 404 }) }), 0);
  assert.equal(await addMelery({ rate: 3.321, get }), 14);
  assert.equal(A.liveAdded().length, 0);
  assert.equal(new Set(MELERY.map((m) => m.id)).size, 14);
  for (const x of A.listAdded()) {
    assert.ok(x.p.i.length && x.p.v.length && x.p.v.every((v) => v[1] >= x.cost.amount * 1.3), x.id);
    assert.ok(x.p.i.every(A.isAddedPhoto));
    for (const [n, vs] of x.p.o) { assert.ok(x.he.v[n]); assert.equal(new Set(vs).size, vs.length); for (const v of vs) { assert.ok(x.he.v[v]); assert.ok(!v.includes('/')); } }
  }
  A.changeAdded('900000014', { action: 'approve' }, 3.321);
  A.changeAdded('900000001', { action: 'delete' }, 3.321);
  assert.equal(await addMelery({ rate: 3.321, get }), 0);
  assert.equal(A.listAdded().length, 13);
  const html = A.withAdded(fs.readFileSync(new URL('../assets/trendsloop/index.html', import.meta.url), 'utf8'));
  assert.equal(readCatalog(html).get('il-900000014').c, 'smart');
  fs.rmSync(path.join(process.env.DATA_DIR, 'trendsloop-products.json'));
});
