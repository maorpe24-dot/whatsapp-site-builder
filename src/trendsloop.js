import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { shopRouter } from './trendsloopShop.js';
import { findAdded, isAddedPhoto, listAdded, takeDown, withAdded } from './trendsloopAdd.js';

/**
 * Trendsloop: the owner's own online store (one static page), at trendsloop.com and at /trendsloop on the main address.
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

const sizedFile = (name, w) => path.join(dir(), String(w), `${name}.webp`);
const makeSize = async (name, w, orig) => writeSafe(sizedFile(name, w), await sharp(orig).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer());

let warming = null;
/** Makes every size of every saved photo ahead of time, so no visitor waits for it. One at a time with a rest: the server has other work. */
export function warmPhotos({ rest = 60 } = {}) {
  return warming ||= (async () => {
    let made = 0;
    for (const w of [500, 200, 1000, 160, 700]) for (const name of FILES.keys()) {
      if (!WIDTHS.has(w) || saved(sizedFile(name, w)) || !saved(origFile(name))) continue;
      await makeSize(name, w, origFile(name)).then(() => { made++; }, (e) => console.error('trendsloop size', name, w, e.message));
      if (rest) await new Promise((ok) => setTimeout(ok, rest));
    }
    if (made) console.log(`trendsloop photos: ${made} sizes ready`);
    return made;
  })().finally(() => { warming = null; });
}

export const imageStatus = () => ({ ready: [...WIDTHS].reduce((n, w) => n + [...FILES.keys()].filter((f) => saved(sizedFile(f, w))).length, 0), sizes: FILES.size * WIDTHS.size, total: FILES.size, saved: [...FILES.keys()].filter((n) => saved(origFile(n))).length });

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

/** The store's own domain (bare or www). */
export const SHOP_DOMAIN = (process.env.TRENDSLOOP_DOMAIN || 'trendsloop.com').toLowerCase();
export const isShopHost = (host) => String(host || '').toLowerCase().replace(/^www\./, '') === SHOP_DOMAIN;

/** Products as the page shows them, so the checkout charges exactly those prices. */
export function readCatalog(html = fs.readFileSync(path.join(ASSETS, 'index.html'), 'utf8')) {
  return new Map(JSON.parse(html.match(/id="data">(.*?)<\/script>/s)[1]).map((p) => [p.h, p]));
}

/** Countries and shipping prices, from the same table the page uses. */
export const readShip = (html = fs.readFileSync(path.join(ASSETS, 'index.html'), 'utf8')) => JSON.parse(html.match(/id="ship">(.*?)<\/script>/s)[1]);

/** Hebrew product names, for the PayPal receipt of someone who shopped in Hebrew. */
export const readHebrew = (html = fs.readFileSync(path.join(ASSETS, 'index.html'), 'utf8')) => JSON.parse(html.match(/id="he">(.*?)<\/script>/s)[1]).t;

export function trendsloopRouter({ get = fetch, call = fetch, notify } = {}) {
  const r = express.Router();
  // The page's own products, plus those the owner added from a link (they change while we run).
  try { takeDown(); } catch (e) { console.error('trendsloop take down', e.message); }
  const own = readCatalog(), he = readHebrew();
  const catalog = { get: (h) => own.get(h) || findAdded(h)?.p };
  const hebrew = new Proxy(he, { get: (t, h) => t[h] ?? findAdded(h)?.he.t });
  r.use('/api', shopRouter({ catalog, ship: readShip(), hebrew, notify, call }));
  r.get('/img/status', (_req, res) => res.set('Cache-Control', 'no-store').json(imageStatus()));
  r.get('/img/:name', async (req, res) => {
    const { name } = req.params;
    const w = Number(req.query.width);
    const added = isAddedPhoto(name) && saved(origFile(name));
    if (!(FILES.has(name) || added) || !WIDTHS.has(w)) return res.sendStatus(404);
    try {
      const out = sizedFile(name, w);
      if (!saved(out)) await makeSize(name, w, added ? origFile(name) : await copyOne(name, get));
      res.sendFile(out, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=2592000' } });
    } catch (e) {
      console.error('trendsloop photo', name, e.message);
      res.set('Cache-Control', 'no-store').sendStatus(502);
    }
  });
  const html = fs.readFileSync(path.join(ASSETS, 'index.html'), 'utf8');
  let page = { from: null, html };
  r.get(['/', '/index.html'], (_req, res) => {
    const list = listAdded(); // the same array until something changes
    if (page.from !== list) page = { from: list, html: withAdded(html) };
    res.set('Cache-Control', 'no-cache').type('html').send(page.html);
  });
  r.use(express.static(ASSETS, { maxAge: 0 }));
  return r;
}

/** trendsloop.com itself: the store and nothing else of SiteUp. Links from the old Shopify store still land in the right place. */
export function shopHost(router) {
  return (req, res, next) => {
    if (!isShopHost(req.hostname)) return next();
    if (req.hostname.toLowerCase().startsWith('www.') && ['GET', 'HEAD'].includes(req.method)) return res.redirect(301, `https://${SHOP_DOMAIN}${req.originalUrl}`);
    const old = /^\/(?:collections\/[^/]+\/)?products\/([a-z0-9-]+)\/?$/i.exec(req.path);
    if (old) return res.redirect(302, `/#p-${old[1].toLowerCase()}`);
    if (req.path === '/robots.txt') return res.type('text/plain').send('User-agent: *\nAllow: /\n');
    return router(req, res, () => (['GET', 'HEAD'].includes(req.method) && !/\.[a-z0-9]{1,5}$/i.test(req.path) ? res.redirect(302, '/') : res.status(404).send('Not found')));
  };
}
