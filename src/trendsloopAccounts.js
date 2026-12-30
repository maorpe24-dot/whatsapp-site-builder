import crypto from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';
import * as db from './db.js';

/**
 * Customer accounts of the Trendsloop store: sign up, sign in, past orders.
 * Passwords are stored as scrypt hashes. The browser holds a random session key in an HttpOnly cookie and we
 * store only its hash, so a copy of the database can't be used to sign in. Orders belong to the account that
 * placed them, never to an email address, because addresses aren't verified.
 */
const scrypt = promisify(crypto.scrypt);
const COOKIE = 'ts_session', DAYS = 60;
const KEY = 'shopuser:', BY_EMAIL = 'shopemail:', SESSION = 'shopsession:';
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const get = (k) => { try { return JSON.parse(db.getSetting(k) || 'null'); } catch { return null; } };
const put = (k, v) => db.setSetting(k, JSON.stringify(v));

export const cleanEmail = (e) => { const s = String(e || '').trim().toLowerCase(); return s.length <= 120 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(s) ? s : ''; };
const goodPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 200;

async function hash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${(await scrypt(password, salt, 32)).toString('hex')}`;
}
async function matches(password, stored) {
  const [salt, want] = stored.split(':');
  const a = Buffer.from((await hash(password, salt)).split(':')[1]), b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const DUMMY = hash('nobody'); // checked when the email is unknown, so the answer takes as long either way

export const findUser = (id) => get(KEY + id);
export const findByEmail = (email) => { const id = db.getSetting(BY_EMAIL + email); return id ? findUser(id) : null; };

const readCookie = (req) => (req.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
/** The signed-in customer of this request, or null. */
export function currentUser(req) {
  const raw = readCookie(req);
  if (!/^[a-f0-9]{64}$/.test(raw)) return null;
  const s = get(SESSION + sha(raw));
  return s && s.until > Date.now() ? findUser(s.user) : null;
}
function setCookie(req, res, value, days) {
  res.set('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86400}${req.secure ? '; Secure' : ''}`);
}
function startSession(req, res, user) {
  const raw = crypto.randomBytes(32).toString('hex');
  put(SESSION + sha(raw), { user: user.id, until: Date.now() + DAYS * 864e5 });
  setCookie(req, res, raw, DAYS);
}
function endSessions(userId) {
  for (const [k, v] of Object.entries(db.settingsWithPrefix(SESSION))) if (JSON.parse(v).user === userId) db.deleteSetting(SESSION + k);
}
export function deleteOldSessions(now = Date.now()) {
  for (const [k, v] of Object.entries(db.settingsWithPrefix(SESSION))) if (JSON.parse(v).until < now) db.deleteSetting(SESSION + k);
}

/** For the owner: a one-time password for a customer who forgot theirs and wrote to us. Signs them out everywhere. */
export async function temporaryPassword(email) {
  const u = findByEmail(cleanEmail(email));
  if (!u) return null;
  const pass = crypto.randomBytes(6).toString('base64url');
  put(KEY + u.id, { ...u, pass: await hash(pass) });
  endSessions(u.id);
  return pass;
}
export const countUsers = () => Object.keys(db.settingsWithPrefix(KEY)).length;

/** orders(userId) -> that customer's orders; released(userId) runs when an account is deleted. */
export function accountsRouter({ orders, released = () => {} }) {
  const hits = new Map();
  const tooMany = (key, max, ms, now = Date.now()) => {
    const list = (hits.get(key) || []).filter((t) => now - t < ms);
    if (hits.size > 10000) hits.clear();
    hits.set(key, [...list, now]);
    return list.length >= max;
  };
  const view = (u) => (u ? { name: u.name, email: u.email } : null);

  const r = express.Router();
  const body = express.json({ limit: '4kb' });
  // Only our own page may change anything (JSON body, and an Origin that is this very host).
  r.use((req, res, next) => {
    if (req.method !== 'POST') return next();
    const origin = req.get('origin');
    let ok = !origin;
    try { ok ||= new URL(origin).host === req.get('host'); } catch {}
    return ok && req.is('application/json') ? next() : res.status(403).json({ error: 'forbidden' });
  });

  r.get('/me', (req, res) => res.json({ user: view(currentUser(req)) }));

  r.post('/signup', body, async (req, res) => {
    const email = cleanEmail(req.body?.email), name = String(req.body?.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!email) return res.status(400).json({ error: 'email' });
    if (!goodPassword(req.body?.password)) return res.status(400).json({ error: 'password' });
    if (tooMany(`new:${req.ip}`, 10, 36e5)) return res.status(429).json({ error: 'busy' });
    const pass = await hash(req.body.password);
    if (findByEmail(email)) return res.status(409).json({ error: 'taken' }); // after the await, so two requests can't both pass
    const user = { id: crypto.randomBytes(9).toString('hex'), email, name, pass, at: new Date().toISOString() };
    put(KEY + user.id, user);
    db.setSetting(BY_EMAIL + email, user.id);
    startSession(req, res, user);
    res.json({ user: view(user) });
  });

  r.post('/login', body, async (req, res) => {
    const email = cleanEmail(req.body?.email), password = String(req.body?.password || '').slice(0, 200);
    if (tooMany(`ip:${req.ip}`, 30, 15 * 60e3) || tooMany(`mail:${email}`, 10, 15 * 60e3)) return res.status(429).json({ error: 'busy' });
    const user = email && findByEmail(email);
    const ok = await matches(password, user ? user.pass : await DUMMY);
    if (!user || !ok) return res.status(401).json({ error: 'login' });
    hits.delete(`mail:${email}`);
    startSession(req, res, user);
    res.json({ user: view(user) });
  });

  r.post('/logout', body, (req, res) => {
    db.deleteSetting(SESSION + sha(readCookie(req)));
    setCookie(req, res, '', 0);
    res.json({ user: null });
  });

  const signedIn = (req, res, next) => { req.user = currentUser(req); return req.user ? next() : res.status(401).json({ error: 'signin' }); };
  r.get('/orders', signedIn, (req, res) => res.json({ orders: orders(req.user.id) }));

  r.post('/password', signedIn, body, async (req, res) => {
    if (!goodPassword(req.body?.next)) return res.status(400).json({ error: 'password' });
    if (tooMany(`pw:${req.user.id}`, 10, 15 * 60e3)) return res.status(429).json({ error: 'busy' });
    if (!await matches(String(req.body?.password || ''), req.user.pass)) return res.status(401).json({ error: 'login' });
    put(KEY + req.user.id, { ...req.user, pass: await hash(req.body.next) });
    endSessions(req.user.id);
    startSession(req, res, req.user);
    res.json({ ok: true });
  });

  r.post('/delete-account', signedIn, body, async (req, res) => {
    if (tooMany(`pw:${req.user.id}`, 10, 15 * 60e3)) return res.status(429).json({ error: 'busy' });
    if (!await matches(String(req.body?.password || ''), req.user.pass)) return res.status(401).json({ error: 'login' });
    endSessions(req.user.id);
    db.deleteSetting(BY_EMAIL + req.user.email);
    db.deleteSetting(KEY + req.user.id);
    released(req.user.id);
    setCookie(req, res, '', 0);
    res.json({ user: null });
  });
  return r;
}
