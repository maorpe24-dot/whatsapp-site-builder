import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

/**
 * Trendsloop: draft of the owner's own online store (one static page) at /trendsloop, on the main address only.
 * The product photos came from the old Shopify store. The server copies the originals once into DATA_DIR,
 * so the page keeps its photos after that store is closed, and serves them resized from there.
 * Only the photos listed in images.json can be fetched.
 */
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'trendsloop');
const { source: SOURCE, files } = JSON.parse(fs.readFileSync(path.join(ASSETS, 'images.json'), 'utf8'));
const FILES = new Map(Object.entries(files)); // file name -> address under SOURCE
const WIDTHS = new Set([160, 200, 500, 700, 1000]);
const MAX_BYTES = 25e6;

const dir = () => path.join(config.dataDir, 'trendsloop-img');
const origFile = (name) => path.join(dir(), 'orig', name);
const saved = (f) => { try { return fs.statSync(f).size > 0; } catch { return false; } };

async function writeSafe(file, buf) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await fs.promises.writeFile(tmp, buf);
  await fs.promises.rename(tmp, file);
}

/** Downloads one original, unless we already have it. Refuses anything that isn't a readable picture. */
async function copyOne(name, get = fetch) {
  const file = origFile(name);
  if (saved(file)) return file;
  const res = await get(SOURCE + FILES.get(name), { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > MAX_BYTES) throw new Error(`bad size ${buf.length}`);
  await sharp(buf).metadata();
  await writeSafe(file, buf);
  return file;
}

export const imageStatus = () => ({ total: FILES.size, saved: [...FILES.keys()].filter((n) => saved(origFile(n))).length });

let running = null;
/** Copies every missing original, a few at a time. Safe to call again: it only fetches what is missing. */
export function copyAll({ get = fetch, at = 4 } = {}) {
  return running ||= (async () => {
    const todo = [...FILES.keys()].filter((n) => !saved(origFile(n)));
    const failed = [];
    await Promise.all(Array.from({ length: at }, async () => {
      for (let n; (n = todo.shift());) await copyOne(n, get).catch((e) => failed.push(`${n}: ${e.message}`));
    }));
    const s = imageStatus();
    if (failed.length) console.error('trendsloop photos failed', failed.length, failed.slice(0, 5));
    console.log(`trendsloop photos: ${s.saved}/${s.total}`);
    return { ...s, failed };
  })().finally(() => { running = null; });
}

export function trendsloopRouter({ get = fetch } = {}) {
  const r = express.Router();
  r.get('/img/status', (_req, res) => res.set('Cache-Control', 'no-store').json(imageStatus()));
  r.get('/img/:name', async (req, res) => {
    const { name } = req.params;
    const w = Number(req.query.width);
    if (!FILES.has(name) || !WIDTHS.has(w)) return res.sendStatus(404);
    try {
      const out = path.join(dir(), String(w), `${name}.webp`);
      if (!saved(out)) {
        const orig = await copyOne(name, get);
        await writeSafe(out, await sharp(orig).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer());
      }
      res.sendFile(out, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=2592000' } });
    } catch (e) {
      console.error('trendsloop photo', name, e.message);
      res.set('Cache-Control', 'no-store').sendStatus(502);
    }
  });
  r.use(express.static(ASSETS, { maxAge: 0 }));
  return r;
}
