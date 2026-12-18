import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

/**
 * "משחק המילים": a Hebrew word game served at /milim, installable on a phone's home screen.
 * Two players on different phones share a room: the room keeps the whole game state, only the
 * seat whose secret key matches may write, and a write must name the version it was based on,
 * so a stale phone cannot overwrite a newer move. Rooms are small JSON files under DATA_DIR.
 */
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'milim');
const roomsDir = () => path.join(config.dataDir, 'milim-rooms');
const roomFile = (code) => path.join(roomsDir(), `${code}.json`);
const ROOM_DAYS = 30;

const rid = () => crypto.randomBytes(16).toString('hex');
const cleanName = (s) => String(s || '').trim().slice(0, 24) || 'שחקן';

function loadRoom(code) {
  try { return JSON.parse(fs.readFileSync(roomFile(code), 'utf8')); } catch { return null; }
}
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
      const room = { code, names: [cleanName(req.body?.name), null], keys: [rid(), null], v: 0, G: null, updated: Date.now() };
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
    if (room.names[1]) return res.status(409).json({ error: 'full' });
    room.names[1] = cleanName(req.body?.name);
    room.keys[1] = rid();
    room.updated = Date.now();
    saveRoom(room);
    res.json({ seat: 1, key: room.keys[1] });
  });

  r.get('/api/room/:code', (req, res) => {
    const room = req.room;
    if (req.query.v !== undefined && Number(req.query.v) === room.v && room.G) return res.json({ same: true, v: room.v });
    res.json({ names: room.names, v: room.v, G: room.G, updated: room.updated });
  });

  r.put('/api/room/:code', express.json({ limit: '300kb' }), (req, res) => {
    const room = req.room;
    const b = req.body || {};
    if ((b.seat !== 0 && b.seat !== 1) || !room.keys[b.seat] || b.key !== room.keys[b.seat]) return res.status(403).json({ error: 'forbidden' });
    if (b.v !== room.v) return res.status(409).json({ error: 'stale', v: room.v, G: room.G });
    if (!b.G || typeof b.G !== 'object') return res.status(400).json({ error: 'bad state' });
    room.G = b.G;
    room.v += 1;
    room.updated = Date.now();
    saveRoom(room);
    res.json({ v: room.v });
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
