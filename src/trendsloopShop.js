import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { config } from './config.js';
import { cleanEmail, accountsRouter, currentUser, countUsers } from './trendsloopAccounts.js';

/**
 * Trendsloop checkout: PayPal payment and order storage.
 * The browser only sends which products it wants. Prices always come from our own catalog, the money is
 * captured by the server, and every paid order is written to disk before the buyer is thanked.
 * Orders to Israel are priced and charged in shekels, and can also be paid in Bit: there the buyer sends the money
 * by hand and the owner confirms it arrived, so such an order waits as 'bit' (not paid yet) or 'claimed' (buyer says it was sent).
 * Orders are JSON files under DATA_DIR, listed for the owner at /admin/trendsloop.
 */
const MAX_LINES = 30, MAX_QTY = 10;
const PER_IP = { max: 20, windowMs: 10 * 60e3 };
const DRAFT_DAYS = 7, BIT_DAYS = 30;

const dir = () => path.join(config.dataDir, 'trendsloop-orders');
const file = (id) => path.join(dir(), `${id}.json`);
const goodId = (id) => /^[A-Z0-9]{8,40}$/.test(String(id));
const money = (cents) => (cents / 100).toFixed(2);
const sum = (o, cents = o.total) => `${o.currency === 'ILS' ? '₪' : '$'}${money(cents)}`;
/** Catalog price (US cents) in the currency of the destination. In shekels: times the rate, up to the next .90. The page does the same sum. */
export const unitPrice = (usd, ship) => (ship.rate ? Math.ceil((usd * ship.rate - 90) / 100) * 100 + 90 : usd);
/** Where Bit money goes, if the owner set it: { link } or { phone }. Anything else counts as not set. */
export function bitPay(raw = String(config.trendsloop?.bit || '').trim()) {
  if (/^https:\/\/[^\s"<>]+$/i.test(raw)) return { link: raw };
  const n = raw.replace(/[\s-]/g, '').replace(/^\+?972/, '0');
  return /^05\d{8}$/.test(n) ? { phone: `${n.slice(0, 3)}-${n.slice(3)}` } : null;
}

export const paypalOn = () => !!(config.paypal.clientId && config.paypal.secret);
const HOST = { live: 'https://api-m.paypal.com', sandbox: 'https://api-m.sandbox.paypal.com' };
const mode = () => (String(config.paypal.env).trim().toLowerCase() === 'sandbox' ? 'sandbox' : 'live');
const api = () => HOST[mode()];
let lastError = null; // the latest PayPal refusal, for the owner's page

/** Can we log in to PayPal with the saved keys? If not, say which mistake it looks like. Never returns the keys. */
export async function checkPaypal(call = fetch) {
  if (!paypalOn()) return { ok: false, text: '⚠️ עדיין לא הוזנו מפתחות PayPal.' };
  const login = async (m) => {
    try {
      const res = await call(`${HOST[m]}/v1/oauth2/token`, { method: 'POST', body: 'grant_type=client_credentials', signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Basic ${Buffer.from(`${config.paypal.clientId}:${config.paypal.secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' } });
      const d = await res.json().catch(() => ({}));
      return { ok: res.ok && !!d.access_token, why: `${res.status} ${d.error || ''}`.trim() };
    } catch (e) { return { ok: false, why: e.message, down: true }; }
  };
  const now = mode(), other = now === 'live' ? 'sandbox' : 'live';
  const a = await login(now);
  if (a.ok) return { ok: true, text: `✅ החיבור ל-PayPal תקין (${now === 'live' ? 'כסף אמיתי' : 'מצב ניסיון'}).` };
  if (a.down) return { ok: false, text: `⚠️ PayPal לא ענה (${a.why}). לנסות שוב בעוד דקה.` };
  if ((await login(other)).ok) return { ok: false, text: `❌ המפתחות הם של ${other}, אבל בהגדרות כתוב ${now}. ${now === 'live' ? 'צריך להעתיק ב-PayPal את המפתחות מהלשונית Live.' : 'צריך לכתוב live בשורה השלישית.'}` };
  return { ok: false, text: `❌ PayPal דוחה את המפתחות (${a.why}). ה-Client ID וה-Secret צריכים להיות מאותה אפליקציה, מ-developer.paypal.com, ב-Apps & Credentials, לשונית Live.` };
}

export function loadOrder(id) {
  if (!goodId(id)) return null;
  try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; }
}
export function saveOrder(o) {
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = `${file(o.id)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(o));
  fs.renameSync(tmp, file(o.id));
}
/** Orders whose payment went through (or is on hold at PayPal), newest first. */
export function listOrders() {
  let names = [];
  try { names = fs.readdirSync(dir()).filter((f) => f.endsWith('.json')); } catch {}
  return names.map((f) => loadOrder(f.slice(0, -5))).filter((o) => o && o.status !== 'draft').sort((a, b) => String(b.paidAt || b.at).localeCompare(String(a.paidAt || a.at)));
}
/** What a customer sees of their own orders. */
export const ordersOf = (userId) => listOrders().filter((o) => o.customer === userId).map((o) => ({
  no: o.no, id: o.id, at: o.paidAt || o.at, total: o.total, currency: o.currency || 'USD', status: o.status !== 'paid' ? o.status : o.shipped ? 'shipped' : 'paid', tracking: o.tracking || '',
  lines: o.lines.map((l) => ({ h: l.h, title: l.title, options: l.options, q: l.q, cents: l.cents })), ship: shipText(o.ship) }));

/** Checkouts that were opened and never paid. A draft whose capture we tried is kept: it may have been paid. */
export function deleteOldDrafts(now = Date.now()) {
  let n = 0, names = [];
  try { names = fs.readdirSync(dir()).filter((f) => f.endsWith('.json')); } catch {}
  for (const f of names) {
    const o = loadOrder(f.slice(0, -5));
    const age = o && now - Date.parse(o.at);
    if ((o?.status === 'draft' && !o.tried && age > DRAFT_DAYS * 864e5) || (['bit', 'cancelled'].includes(o?.status) && age > BIT_DAYS * 864e5)) { fs.rmSync(file(o.id), { force: true }); n++; }
  }
  return n;
}

/** [{h, s, q}] from the browser -> priced lines from the catalog, or null when anything doesn't add up. */
export function priceItems(items, catalog, ship = { cents: 0 }) {
  if (!Array.isArray(items) || !items.length || items.length > MAX_LINES) return null;
  const lines = [];
  for (const it of items) {
    const p = catalog.get(it?.h);
    const opts = Array.isArray(it?.s) ? it.s.map(String) : [];
    const v = p?.v.find((x) => x[0].length === opts.length && x[0].every((o, i) => o === opts[i]));
    const q = it?.q;
    if (!v || !v[3] || !Number.isInteger(q) || q < 1 || q > MAX_QTY) return null;
    lines.push({ h: p.h, title: p.t, options: opts, q, cents: unitPrice(Math.round(v[1] * 100), ship) });
  }
  const goods = lines.reduce((a, l) => a + l.cents * l.q, 0);
  const shipping = ship.free && goods >= ship.free ? 0 : ship.cents;
  return { lines, goods, shipping, total: goods + shipping };
}

/** ship: { US: { name, cents, free } } - countries we deliver to, the price, and from what sum it is free. */
export function shopRouter({ catalog, ship, hebrew = {}, notify = async () => {}, call = fetch } = {}) {
  let token = { value: '', until: 0, key: '' };
  async function accessToken() {
    const key = `${mode()}|${config.paypal.clientId}|${config.paypal.secret}`;
    if (token.key === key && token.until > Date.now()) return token.value;
    const res = await call(`${api()}/v1/oauth2/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${config.paypal.clientId}:${config.paypal.secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(20_000),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.access_token) throw new Error(`PayPal login ${res.status} ${d.error || ''}`);
    token = { value: d.access_token, until: Date.now() + Math.max(60, (d.expires_in || 600) - 120) * 1000, key };
    return token.value;
  }
  async function paypal(method, url, { body, requestId } = {}) {
    const res = await call(api() + url, {
      method,
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(requestId && { 'PayPal-Request-Id': requestId }) },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`PayPal ${res.status} ${d.details?.[0]?.issue || d.name || ''}`), { issue: d.details?.[0]?.issue || '', status: res.status });
    return d;
  }

  const hits = new Map();
  const allow = (ip, now = Date.now()) => {
    const list = (hits.get(ip) || []).filter((t) => now - t < PER_IP.windowMs);
    if (list.length >= PER_IP.max) return false;
    hits.set(ip, [...list, now]);
    if (hits.size > 5000) hits.clear();
    return true;
  };

  /** Writes down a payment PayPal confirmed. Safe to run twice for the same order. */
  function markPaid(order, d) {
    const pu = d.purchase_units?.[0] || {};
    const cap = pu.payments?.captures?.[0];
    if (!cap || !['COMPLETED', 'PENDING'].includes(cap.status)) return null;
    const fresh = order.status === 'draft';
    const right = cap.amount?.currency_code === (order.currency || 'USD') && cap.amount?.value === money(order.total);
    Object.assign(order, {
      status: cap.status === 'COMPLETED' ? 'paid' : 'pending',
      amountOk: right,
      paidAt: order.paidAt || new Date().toISOString(),
      capture: cap.id,
      buyer: { name: [d.payer?.name?.given_name, d.payer?.name?.surname].filter(Boolean).join(' '), email: d.payer?.email_address || '' },
      ship: pu.shipping ? { name: pu.shipping.name?.full_name || '', ...pu.shipping.address } : order.ship || null,
    });
    saveOrder(order);
    if (fresh) Promise.resolve(notify(order)).catch((e) => console.error('trendsloop order alert', e.message));
    return order;
  }

  const r = express.Router();
  r.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  r.get('/config', (_req, res) => res.json({ on: paypalOn(), ...(paypalOn() && { clientId: config.paypal.clientId }), bit: !!bitPay() }));

  r.use(accountsRouter({ orders: ordersOf, released: (id) => { for (const o of listOrders()) if (o.customer === id) saveOrder({ ...o, customer: null }); } }));

  r.post('/order', express.json({ limit: '20kb' }), async (req, res) => {
    if (!paypalOn()) return res.status(503).json({ error: 'closed' });
    if (!allow(req.ip || '')) return res.status(429).json({ error: 'busy' });
    const user = currentUser(req); // null: ordering as a guest
    const country = req.body?.country ?? 'US';
    if (typeof country !== 'string' || !Object.hasOwn(ship, country)) return res.status(400).json({ error: 'country' });
    const priced = priceItems(req.body?.items, catalog, ship[country]);
    if (!priced) return res.status(400).json({ error: 'items' });
    const no = `T${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const currency = ship[country].currency || 'USD', he = req.body?.lang === 'he';
    const usd = (c) => ({ currency_code: currency, value: money(c) });
    try {
      const d = await paypal('POST', '/v2/checkout/orders', { requestId: no, body: {
        intent: 'CAPTURE',
        purchase_units: [{
          custom_id: no, description: 'Trendsloop order',
          amount: { ...usd(priced.total), breakdown: { item_total: usd(priced.goods), shipping: usd(priced.shipping) } },
          items: priced.lines.map((l) => ({ name: ((he && hebrew[l.h]) || l.title).slice(0, 127), description: l.options.join(', ').slice(0, 127) || undefined, quantity: String(l.q), unit_amount: usd(l.cents), category: 'PHYSICAL_GOODS' })),
        }],
        application_context: { brand_name: 'Trendsloop', locale: he ? 'he-IL' : 'en-US', shipping_preference: 'GET_FROM_FILE', user_action: 'PAY_NOW' },
      } });
      if (!goodId(d.id)) throw new Error('PayPal: no order id');
      saveOrder({ id: d.id, no, status: 'draft', at: new Date().toISOString(), lines: priced.lines, shipping: priced.shipping, total: priced.total, country, currency, customer: user?.id || null, account: user?.email || null });
      res.json({ id: d.id });
    } catch (e) {
      console.error('trendsloop order', e.message);
      lastError = { at: new Date().toISOString(), text: e.message };
      res.status(502).json({ error: 'paypal' });
    }
  });

  r.post('/order/:id/capture', async (req, res) => {
    const order = loadOrder(req.params.id);
    if (!order) return res.status(404).json({ error: 'not found' });
    const done = (o) => res.json({ no: o.no, status: o.status });
    if (order.method === 'bit') return res.status(404).json({ error: 'not found' });
    if (order.status !== 'draft') return done(order);
    if (!paypalOn()) return res.status(503).json({ error: 'closed' });
    try {
      const before = await paypal('GET', `/v2/checkout/orders/${order.id}`);
      if (before.status === 'COMPLETED') { const o = markPaid(order, before); if (o) return done(o); }
      const pu = before.purchase_units?.[0];
      // The shipping price was set for one country, so the address must be there. Checked before any money moves.
      if (pu?.shipping?.address?.country_code !== (order.country || 'US')) return res.status(422).json({ error: 'country' });
      if (pu.amount?.currency_code !== (order.currency || 'USD') || pu.amount?.value !== money(order.total)) return res.status(409).json({ error: 'amount' });
      order.tried = new Date().toISOString();
      order.ship = { name: pu.shipping.name?.full_name || '', ...pu.shipping.address };
      saveOrder(order);
      const d = await paypal('POST', `/v2/checkout/orders/${order.id}/capture`, { requestId: `cap-${order.no}`, body: {} });
      const o = markPaid(order, d);
      if (o) return done(o);
      return res.status(402).json({ error: 'declined' });
    } catch (e) {
      console.error('trendsloop capture', order.no, e.message);
      if (e.issue === 'INSTRUMENT_DECLINED') return res.status(402).json({ error: 'declined' });
      // The answer may have been lost after the money moved: ask PayPal before telling the buyer anything.
      const now = await paypal('GET', `/v2/checkout/orders/${order.id}`).catch(() => null);
      const o = now?.status === 'COMPLETED' && markPaid(order, now);
      if (o) return done(o);
      res.status(502).json({ error: now ? 'paypal' : 'unknown', no: order.no });
    }
  });
  // ---------- Bit, for Israel ----------
  const waiting = (o) => ({ no: o.no, id: o.id, total: o.total, status: o.status, pay: bitPay() });
  r.post('/bit', express.json({ limit: '20kb' }), (req, res) => {
    if (!bitPay()) return res.status(503).json({ error: 'closed' });
    if (!allow(req.ip || '')) return res.status(429).json({ error: 'busy' });
    const user = currentUser(req);
    const s = req.body?.ship || {}, t = (v, n) => String(typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, n);
    const to = { name: t(s.name, 80), phone: t(s.phone, 20), address_line_1: t(s.street, 120), admin_area_2: t(s.city, 60), postal_code: t(s.zip, 10), country_code: 'IL' };
    if (!to.name || !to.address_line_1 || !to.admin_area_2 || !/^(\+?972|0)[\d -]{8,13}$/.test(to.phone)) return res.status(400).json({ error: 'address' });
    const email = user?.email || cleanEmail(s.email);
    if (!email) return res.status(400).json({ error: 'email' });
    const priced = ship.IL?.currency === 'ILS' && priceItems(req.body?.items, catalog, ship.IL);
    if (!priced) return res.status(400).json({ error: 'items' });
    const no = `T${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const order = { id: `BIT${crypto.randomBytes(10).toString('hex').toUpperCase()}`, no, method: 'bit', status: 'bit', at: new Date().toISOString(), lines: priced.lines, shipping: priced.shipping, total: priced.total,
      country: 'IL', currency: 'ILS', customer: user?.id || null, account: user?.email || null, buyer: { name: to.name, email }, ship: to };
    saveOrder(order);
    res.json(waiting(order));
  });
  // An order of an account opens only for that account. A guest order opens for whoever holds its long random id: the browser that placed it.
  const mine = (req) => { const u = currentUser(req), o = loadOrder(req.params.id); return o?.method === 'bit' && (o.customer ? o.customer === u?.id : !o.account) ? o : null; };
  r.get('/bit/:id', (req, res) => { const o = mine(req); return o ? res.json(waiting(o)) : res.status(404).json({ error: 'not found' }); });
  // The buyer says the money was sent. Nothing ships on their word: the owner is asked to check Bit.
  r.post('/bit/:id/sent', express.json({ limit: '1kb' }), (req, res) => {
    const o = mine(req);
    if (!o) return res.status(404).json({ error: 'not found' });
    if (o.status === 'bit') {
      Object.assign(o, { status: 'claimed', claimedAt: new Date().toISOString() });
      saveOrder(o);
      Promise.resolve(notify(o)).catch((e) => console.error('trendsloop order alert', e.message));
    }
    res.json(waiting(o));
  });
  // ---------- an order without an account ----------
  const looks = new Map();
  const tooManyLooks = (ip, now = Date.now()) => {
    const l = (looks.get(ip) || []).filter((t) => now - t < 15 * 60e3);
    if (looks.size > 5000) looks.clear();
    looks.set(ip, [...l, now]);
    return l.length >= 15;
  };
  // Order number and email together. The answer has no name, address or list of products.
  r.post('/track', express.json({ limit: '1kb' }), (req, res) => {
    if (tooManyLooks(req.ip || '')) return res.status(429).json({ error: 'busy' });
    const no = String(req.body?.no || '').trim().toUpperCase(), email = cleanEmail(req.body?.email);
    const o = no && email && listOrders().find((x) => x.no === no && [x.buyer?.email, x.account].some((e) => String(e || '').toLowerCase() === email));
    if (!o) return res.status(404).json({ error: 'nofind' });
    res.json({ no: o.no, at: o.paidAt || o.at, total: o.total, currency: o.currency || 'USD', status: o.status !== 'paid' ? o.status : o.shipped ? 'shipped' : 'paid', tracking: o.tracking || '' });
  });
  // After ordering as a guest, a new account can take that order along. Only the browser that placed it knows the id.
  r.post('/claim', express.json({ limit: '1kb' }), (req, res) => {
    const u = currentUser(req), o = u && typeof req.body?.id === 'string' && loadOrder(req.body.id);
    if (!u) return res.status(401).json({ error: 'signin' });
    if (!o || o.customer || o.account || o.status === 'draft') return res.status(404).json({ error: 'not found' });
    saveOrder({ ...o, customer: u.id, account: u.email });
    res.json({ ok: true });
  });
  r.use((_req, res) => res.status(404).json({ error: 'not found' }));
  return r;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const shipText = (s) => (s ? [s.name, s.phone, s.address_line_1, s.address_line_2, [s.admin_area_2, s.admin_area_1, s.postal_code].filter(Boolean).join(', '), s.country_code].filter(Boolean) : []);

/** The owner's order list. */
export function ordersPage(check = null, note = '') {
  const list = listOrders();
  const state = (o) => (o.status === 'bit' ? '💸 ביט: הלקוח עוד לא כתב ששילם, לא לשלוח' : o.status === 'claimed' ? '💸 ביט: הלקוח כתב ששילם. לבדוק בביט שהסכום הגיע, ורק אז לאשר' : o.status === 'cancelled' ? '🚫 בוטל' : o.status === 'pending' ? '⏳ PayPal עוד מעכב את הכסף, לא לשלוח' : o.amountOk === false ? '⚠️ הסכום לא תואם, לבדוק ב-PayPal' : o.shipped ? '📦 נשלח' : '✅ שולם, צריך להזמין מהספק');
  return `<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>הזמנות Trendsloop</title>
<style>body{font:16px/1.5 system-ui;margin:0;background:#fff4fa;color:#3a0524}main{max-width:760px;margin:auto;padding:20px}article{background:#fff;border:1px solid #f3c6de;border-radius:14px;padding:16px;margin:14px 0}[dir=ltr]{text-align:left}input{font:inherit;padding:9px;border:1px solid #c98aac;border-radius:10px;max-width:100%}button{font:inherit;padding:10px 18px;border:0;border-radius:10px;background:#3a0524;color:#fff}ul{margin:8px 0;padding:0 20px}</style>
<main><p><a href="/admin">חזרה לניהול</a> · <a href="/admin/trendsloop/products"><b>➕ הוספת מוצר מאלי אקספרס</b></a></p><h1>הזמנות Trendsloop</h1>
${check ? `<p><b>${esc(check.text)}</b></p>` : ''}${lastError && check?.ok ? `<p>השגיאה האחרונה מ-PayPal: <span dir="ltr">${esc(lastError.text)}</span></p>` : ''}
<p>${paypalOn() ? `מפתחות PayPal מוגדרים${mode() === 'sandbox' ? ' <b>(מצב ניסיון, בלי כסף אמיתי)</b>' : ''}` : '⚠️ עדיין לא הוזנו מפתחות PayPal ב<a href="/admin/settings">הגדרות</a>, ולכן אי אפשר לשלם ב-PayPal באתר.'}</p>
<p>${bitPay() ? `ביט פעיל ללקוחות בישראל: <span dir="ltr">${esc(bitPay().phone || bitPay().link)}</span>` : `⚠️ כפתור הביט כבוי. ${config.trendsloop.bit ? 'מה שנשמר הוא לא מספר נייד ישראלי ולא קישור https.' : 'כדי להפעיל אותו, מזינים מספר ביט'} ב<a href="/admin/settings">הגדרות</a>.`}</p>
${list.map((o) => `<article><b>${esc(o.no)}</b> · ${sum(o)} · ${esc(new Date(o.paidAt || o.at).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' }))}<br>${state(o)}
<ul dir="ltr">${o.lines.map((l) => `<li>${l.q} × ${esc(l.title)}${l.options.length ? ` (${esc(l.options.join(', '))})` : ''}</li>`).join('')}${o.shipping ? `<li>Shipping ${sum(o, o.shipping)}</li>` : ''}</ul>
<p dir="ltr">${shipText(o.ship).map(esc).join('<br>')}<br>${esc(o.buyer?.email)}${o.account && o.account !== o.buyer?.email ? `<br>Account: ${esc(o.account)}` : ''}${o.account ? '' : '<br>(guest)'}</p>
${['bit', 'claimed'].includes(o.status) ? `<form method="post" action="/admin/trendsloop/${esc(o.id)}/bit"><button name="ok" value="1">הכסף הגיע, לאשר (${sum(o)})</button> <button name="ok" value="0">לבטל את ההזמנה</button></form>` : o.status === 'cancelled' ? '' : `<form method="post" action="/admin/trendsloop/${esc(o.id)}/shipped">${o.shipped ? `<p>מספר מעקב: <span dir="ltr">${esc(o.tracking || 'אין')}</span></p><button>לבטל סימון "נשלח"</button>` : '<label>מספר מעקב (הלקוח יראה אותו בחשבון או ב״בדיקת הזמנה״) <input name="tracking" dir="ltr" maxlength="60"></label> <button>לסמן שנשלח</button>'}</form>`}</article>`).join('') || '<p>עוד אין הזמנות.</p>'}
<article><b>לקוחות רשומים: ${countUsers()}</b><p>לקוח ששכח סיסמה כותב לך במייל. ודא שהוא כותב מאותה כתובת שבה נרשם, הקלד אותה כאן, ושלח לו את הסיסמה הזמנית.</p>
<form method="post" action="/admin/trendsloop/reset"><input name="email" type="email" dir="ltr" required placeholder="email"> <button>ליצור סיסמה זמנית</button></form>${note ? `<p><b dir="auto">${esc(note)}</b></p>` : ''}</article></main></html>`;
}

/** What the owner gets on WhatsApp when an order comes in. */
export function orderAlert(o) {
  const items = o.lines.map((l) => `${l.q} × ${l.title}${l.options.length ? ` (${l.options.join(', ')})` : ''}`);
  const wait = o.status === 'claimed' ? '\n💸 הלקוח כתב ששילם בביט. לבדוק בביט שהסכום הגיע, ואז לאשר בקישור.' : o.status === 'pending' ? '\n⏳ PayPal עוד מעכב את הכסף, לא לשלוח עדיין.' : o.amountOk === false ? '\n⚠️ הסכום לא תואם, לבדוק ב-PayPal.' : '';
  return { title: '🛍️ הזמנה חדשה ב-Trendsloop', customer: `${o.ship?.name || o.buyer?.name || ''} ${sum(o)}`, detail: items.join('; ').slice(0, 380),
    text: `🛍️ הזמנה חדשה ב-Trendsloop!\n${o.no} · ${sum(o)}${wait}\n\n${items.join('\n')}\n\n${shipText(o.ship).join('\n')}\n\nכל ההזמנות: ${config.publicUrl}/admin/trendsloop` };
}
