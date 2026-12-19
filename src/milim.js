import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

/**
 * "משחק המילים": a Hebrew word game served at /milim, installable on a phone's home screen.
 * Two to four players on different phones share a room: the room keeps the whole game state, only
 * the seat whose secret key matches may write, and a write must name the version it was based on,
 * so a stale phone cannot overwrite a newer move. Rooms are small JSON files under DATA_DIR.
 * While a player is in a bonus mini-game, their phone also posts a small "live" snapshot of it,
 * so the other players can watch; it carries no version and never touches the game state.
 */
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'milim');
const roomsDir = () => path.join(config.dataDir, 'milim-rooms');
const roomFile = (code) => path.join(roomsDir(), `${code}.json`);
const ROOM_DAYS = 30;

const MAX_SEATS = 4;
const LIVE_LIMIT = '16kb';

const rid = () => crypto.randomBytes(16).toString('hex');
const cleanName = (s) => String(s || '').trim().slice(0, 24) || 'שחקן';

function loadRoom(code) {
  let room;
  try { room = JSON.parse(fs.readFileSync(roomFile(code), 'utf8')); } catch { return null; }
  room.max ??= 2; // rooms opened before rooms had a size were two-seat rooms
  return room;
}
const seatCount = (max) => Math.min(MAX_SEATS, Math.max(2, Number.parseInt(max, 10) || 2));
/** The seat number in a request body, when it names a seat of this room that holds the given key. */
function seatOf(room, b) {
  const seat = b?.seat;
  if (!Number.isInteger(seat) || seat < 0 || seat >= room.max) return -1;
  return room.keys[seat] && b.key === room.keys[seat] ? seat : -1;
}
/** What the other phones see of a live mini-game: who plays it, how old it is, and its snapshot. */
const liveView = (room) => room.live ? { seat: room.live.seat, n: room.live.n, age: Date.now() - room.live.at, d: room.live.d } : null;
function saveRoom(room) {
  fs.mkdirSync(roomsDir(), { recursive: true });
  const tmp = `${roomFile(room.code)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(room));
  fs.renameSync(tmp, roomFile(room.code));
}

/** Removes rooms nobody touched for ROOM_DAYS days. */
export function deleteOldRooms(now = Date.now()) {
  let n = 0;
  try {
    for (const f of fs.readdirSync(roomsDir())) {
      if (!f.endsWith('.json')) continue;
      const p = path.join(roomsDir(), f);
      if (now - fs.statSync(p).mtimeMs > ROOM_DAYS * 864e5) { fs.rmSync(p, { force: true }); n++; }
    }
  } catch {}
  return n;
}

export function milimRouter() {
  const r = express.Router();
  const noStore = (res) => res.set('Cache-Control', 'no-store');

  // The iPhone app runs the game from its own files (origin capacitor://localhost) and plays online rooms here.
  const APP_ORIGINS = new Set(['capacitor://localhost', 'ionic://localhost']);
  r.use('/api', (req, res, next) => {
    const origin = req.get('origin');
    if (origin && APP_ORIGINS.has(origin)) {
      res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' });
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  r.get('/api/room/ping', (_req, res) => noStore(res).json({ ok: true }));

  r.post('/api/room', express.json({ limit: '2kb' }), (req, res) => {
    noStore(res);
    for (let i = 0; i < 30; i++) {
      const code = String(10000 + crypto.randomInt(90000));
      if (loadRoom(code)) continue;
      const max = seatCount(req.body?.max);
      const names = Array(max).fill(null), keys = Array(max).fill(null);
      names[0] = cleanName(req.body?.name);
      keys[0] = rid();
      const room = { code, max, names, keys, v: 0, G: null, live: null, updated: Date.now() };
      saveRoom(room);
      return res.json({ code, seat: 0, key: room.keys[0] });
    }
    res.status(503).json({ error: 'busy' });
  });

  r.use('/api/room/:code', (req, res, next) => {
    noStore(res);
    const { code } = req.params;
    if (!/^\d{5}$/.test(code)) return res.status(404).json({ error: 'not found' });
    req.room = loadRoom(code);
    if (!req.room) return res.status(404).json({ error: 'not found' });
    next();
  });

  r.post('/api/room/:code/join', express.json({ limit: '2kb' }), (req, res) => {
    const room = req.room;
    if (room.G) return res.status(409).json({ error: 'started' });
    const seat = room.names.findIndex((n, i) => i < room.max && !n);
    if (seat < 0) return res.status(409).json({ error: 'full' });
    room.names[seat] = cleanName(req.body?.name);
    room.keys[seat] = rid();
    room.updated = Date.now();
    saveRoom(room);
    res.json({ seat, key: room.keys[seat], max: room.max });
  });

  r.get('/api/room/:code', (req, res) => {
    const room = req.room;
    const live = liveView(room);
    if (req.query.v !== undefined && Number(req.query.v) === room.v && room.G) return res.json({ same: true, v: room.v, live });
    res.json({ names: room.names, max: room.max, v: room.v, G: room.G, live, updated: room.updated });
  });

  r.put('/api/room/:code', express.json({ limit: '300kb' }), (req, res) => {
    const room = req.room;
    const b = req.body || {};
    if (seatOf(room, b) < 0) return res.status(403).json({ error: 'forbidden' });
    if (b.v !== room.v) return res.status(409).json({ error: 'stale', v: room.v, G: room.G });
    if (!b.G || typeof b.G !== 'object') return res.status(400).json({ error: 'bad state' });
    room.G = b.G;
    room.v += 1;
    room.updated = Date.now();
    saveRoom(room);
    res.json({ v: room.v });
  });

  // A snapshot of the bonus mini-game the player at this seat is playing right now (or null when it ended).
  r.put('/api/room/:code/live', express.json({ limit: LIVE_LIMIT }), (req, res) => {
    const room = req.room;
    const b = req.body || {};
    const seat = seatOf(room, b);
    if (seat < 0) return res.status(403).json({ error: 'forbidden' });
    if (b.live !== null && (typeof b.live !== 'object' || Array.isArray(b.live))) return res.status(400).json({ error: 'bad live' });
    room.live = b.live ? { seat, n: (room.live?.n || 0) + 1, at: Date.now(), d: b.live } : null;
    saveRoom(room);
    res.json({ ok: true });
  });

  r.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));

  // The game itself. The page and the service worker are always re-checked, so updates arrive at once.
  r.use(express.static(ASSETS, {
    maxAge: '1d',
    setHeaders: (res, file) => {
      if (/\.(html|js)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
      if (file.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
    },
  }));
  return r;
}
