/**
 * Premium package: a short promo clip made from the site's own photos, shown as the hero of the
 * premium design. Runs on our server with ffmpeg (free): every photo gets a slow "Ken Burns" move
 * (zoom in / zoom out, alternating pans) and the photos melt into each other with soft crossfades.
 * No sound: browsers only autoplay muted video, and a hero clip should be silent anyway.
 *
 * The clips are written to <site>/img/promo.mp4 + promo-tall.mp4 (with .jpg posters) with promo.json holding the list
 * of photos it was made from, so it is only rebuilt when the photos change.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import sharp from 'sharp';

export const PROMO = { file: 'promo.mp4', poster: 'promo.jpg', tall: 'promo-tall.mp4', tallPoster: 'promo-tall.jpg', meta: 'promo.json' };
const W = 1280, H = 720, TALL_W = 720, TALL_H = 900, FPS = 30;
const SEC = 3.2; // seconds each photo is on screen (before overlap)
const FADE = 0.8; // crossfade length
const MAX_PHOTOS = 8;

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
let hasFfmpeg = null;
export async function ffmpegAvailable() {
  if (hasFfmpeg != null) return hasFfmpeg;
  hasFfmpeg = await new Promise((res) => {
    const p = spawn(FFMPEG, ['-version'], { stdio: 'ignore' });
    p.on('error', () => res(false));
    p.on('close', (code) => res(code === 0));
  });
  return hasFfmpeg;
}

const sig = (photos) => photos.slice(0, MAX_PHOTOS).join('|');

/** Is there a clip for exactly these photos? */
export function promoReady(imgDir, photos) {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(imgDir, PROMO.meta), 'utf8'));
    return meta.sig === sig(photos) && fs.existsSync(path.join(imgDir, PROMO.file)) && fs.existsSync(path.join(imgDir, PROMO.tall));
  } catch { return false; }
}

// Alternating moves so the clip never feels repetitive: [start zoom, end zoom, x drift, y drift] (drift = share of the free space).
const MOVES = [[1.0, 1.14, 0, 0], [1.14, 1.0, 0.5, 0], [1.02, 1.14, -0.5, -0.3], [1.12, 1.02, 0, 0.4], [1.0, 1.12, 0.4, 0.3], [1.14, 1.04, -0.4, 0]];

function run(args) {
  return new Promise((res, rej) => {
    const p = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('error', rej);
    p.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg ${code}: ${err.split('\n').slice(-4).join(' ')}`))));
  });
}

/** One clip at one size: crop every photo (2x size, a big source keeps the zoom smooth), move it, crossfade. */
async function renderClip(imgDir, list, tmp, tag, width, height, outName, posterName) {
  const frames = [];
  for (const [i, p] of list.entries()) {
    const f = path.join(tmp, `${tag}${i}.jpg`);
    await sharp(path.join(imgDir, p), { failOn: 'none' }).rotate()
      .resize(width * 2, height * 2, { fit: 'cover', position: sharp.strategy.attention })
      .jpeg({ quality: 92 }).toFile(f);
    frames.push(f);
  }
  const n = frames.length;
  const per = Math.round((SEC + FADE) * FPS); // frames per photo, including the overlap
  // One still per input: zoompan turns that single frame into `per` moving frames.
  const inputs = frames.flatMap((f) => ['-i', f]);
  const parts = frames.map((_, i) => {
    const [z0, z1, dx, dy] = MOVES[i % MOVES.length];
    const z = `(${z0}+(${(z1 - z0).toFixed(3)})*on/${per - 1})`;
    // Center, then drift across the free space.
    const x = `(iw-iw/zoom)/2*(1+${dx}*on/${per - 1})`;
    const y = `(ih-ih/zoom)/2*(1+${dy}*on/${per - 1})`;
    return `[${i}:v]zoompan=z='${z}':x='${x}':y='${y}':d=${per}:s=${width}x${height}:fps=${FPS},setsar=1,format=yuv420p[v${i}]`;
  });
  let last = 'v0';
  for (let i = 1; i < n; i++) {
    const out = `x${i}`;
    parts.push(`[${last}][v${i}]xfade=transition=${i % 3 === 2 ? 'smoothleft' : 'fade'}:duration=${FADE}:offset=${(i * SEC).toFixed(3)}[${out}]`);
    last = out;
  }
  // Soft fade in from black and out to black, so the loop point is smooth.
  const total = n * SEC + FADE;
  parts.push(`[${last}]fade=t=in:st=0:d=0.6,fade=t=out:st=${(total - 0.6).toFixed(3)}:d=0.6[out]`);
  const outFile = path.join(tmp, outName);
  await run(['-y', ...inputs, '-filter_complex', parts.join(';'), '-map', '[out]', '-an',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', String(FPS), outFile]);
  await sharp(frames[0]).resize(width, height).jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(tmp, posterName));
}

/**
 * Builds the promo clips from photos (file names inside imgDir): a wide 16:9 one for computers and a
 * tall 4:5 one for phones (most visitors), each with a poster. Returns true when the clips were written.
 */
export async function makePromoVideo(imgDir, photos) {
  const list = photos.filter((p) => fs.existsSync(path.join(imgDir, p))).slice(0, MAX_PHOTOS);
  if (list.length < 2 || !(await ffmpegAvailable())) return false;
  const tmp = fs.mkdtempSync(path.join(imgDir, '.promo-'));
  try {
    await renderClip(imgDir, list, tmp, 'w', W, H, PROMO.file, PROMO.poster);
    await renderClip(imgDir, list, tmp, 't', TALL_W, TALL_H, PROMO.tall, PROMO.tallPoster);
    for (const f of [PROMO.file, PROMO.poster, PROMO.tall, PROMO.tallPoster]) fs.renameSync(path.join(tmp, f), path.join(imgDir, f));
    fs.writeFileSync(path.join(imgDir, PROMO.meta), JSON.stringify({ sig: sig(list), at: new Date().toISOString(), photos: list.length }));
    return true;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// One build per site at a time; a newer request waits and then runs with the latest photos.
const running = new Map();
/** Builds the clip in the background and calls onDone() when a new clip is ready. */
export function schedulePromo(key, imgDir, photos, onDone) {
  const job = running.get(key);
  if (job) { job.next = { imgDir, photos, onDone }; return; }
  const state = { next: null };
  running.set(key, state);
  (async () => {
    let task = { imgDir, photos, onDone };
    while (task) {
      try {
        if (promoReady(task.imgDir, task.photos) || await makePromoVideo(task.imgDir, task.photos)) task.onDone?.();
      } catch (e) { console.error('promo video failed', key, e.message); }
      task = state.next; state.next = null;
    }
    running.delete(key);
  })();
}
