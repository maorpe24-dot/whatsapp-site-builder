// Professional photo editing with the Photoroom API (paid per image, only when the customer asks for it).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, sitesDir } from './config.js';
import * as db from './db.js';
import sharp from 'sharp';
import { enhancePhoto } from './generator.js';
import { geminiOn, generateImage, ENHANCE_PROMPT, scenePrompt } from './gemini.js';
import { queryFor } from './stock.js';
import { track, PRICES } from './costs.js';

export const STYLES = {
  white: { title: 'רקע לבן נקי', desc: 'מסיר את הרקע ומשאיר את המוצר על לבן' },
  scene: { title: 'רקע שמתאים לעסק', desc: 'מחליף את הרקע לסביבה שמתאימה לעסק, המוצר נשאר כמו שהוא' },
  studio: { title: 'רקע סטודיו', desc: 'רקע מקצועי עם תאורה וצל, שנוצר ב-AI' },
  ai: { title: 'שיפור AI', desc: 'תאורה, צבעים וחדות כמו של צלם מקצועי' },
};
export const MAX_EDITS_PER_SITE = 40; // cost guard

export const whiteOn = () => !!(config.photoroom.apiKey || config.rembgUrl);
export const aiEnhanceOn = () => geminiOn();
export const photoEditOn = () => whiteOn() || aiEnhanceOn();
export const studioOn = () => !!config.photoroom.apiKey && config.photoroom.studio !== 'false';
/** Background that fits the photo and the business (Gemini image editing, ~$0.04 per photo). */
export const sceneOn = () => geminiOn();
const ON = { ai: aiEnhanceOn, white: whiteOn, scene: sceneOn, studio: studioOn };
export const STYLE_KEYS = Object.keys(ON);
/** Styles that can be used right now, in display order. */
export const availableStyles = () => ['ai', 'white', 'scene', 'studio'].filter((k) => ON[k]());

const STUDIO_PROMPT = (category) =>
  `Professional commercial product photo for a small business (${String(category || '').slice(0, 80)}): `
  + 'clean minimal studio surface, soft natural light, subtle depth of field, neutral elegant colors';

async function call(url, form) {
  const res = await fetch(url, { method: 'POST', headers: { 'x-api-key': config.photoroom.apiKey }, body: form });
  if (!res.ok) throw new Error(`Photoroom ${res.status}: ${(await res.text()).slice(0, 200)}`);
  track('photoroom', url.includes('/segment') ? PRICES.photoroomWhite : PRICES.photoroomStudio);
  return Buffer.from(await res.arrayBuffer());
}

/** One Gemini edit of the photo (same aspect ratio as the original). ~$0.04 per photo. */
async function geminiEdit(buffer, prompt) {
  const small = await sharp(buffer, { failOn: 'none' }).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  const meta = await sharp(small).metadata();
  const r = (meta.width || 4) / (meta.height || 3);
  const aspectRatio = r > 1.6 ? '16:9' : r > 1.15 ? '4:3' : r > 0.87 ? '1:1' : r > 0.65 ? '3:4' : '9:16';
  const { buffer: out } = await generateImage(prompt, { aspectRatio, images: [{ buffer: small, mime: 'image/jpeg' }] });
  return sharp(out, { failOn: 'none' }).resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}

/** Returns an edited JPEG buffer. style: 'ai' / 'scene' (Gemini), 'white' (rembg free, or Photoroom ~$0.02), 'studio' (Photoroom Plus, ~$0.10). */
export async function editPhoto(buffer, style, category) {
  if (style === 'ai') return geminiEdit(buffer, ENHANCE_PROMPT);
  if (style === 'scene') {
    const query = await queryFor(category).catch(() => '') || String(category || '').slice(0, 80);
    return geminiEdit(buffer, scenePrompt(query));
  }
  const form = new FormData();
  if (style === 'white' && !config.photoroom.apiKey) return localWhite(buffer);
  if (style === 'white') {
    form.append('image_file', new Blob([buffer]), 'photo.jpg');
    form.append('bg_color', '#FFFFFF');
    form.append('size', 'hd');
    const png = await call('https://sdk.photoroom.com/v1/segment', form);
    return (await enhancePhoto(png))?.buffer || png;
  }
  form.append('imageFile', new Blob([buffer]), 'photo.jpg');
  form.append('referenceBox', 'originalImage');
  form.append('background.prompt', STUDIO_PROMPT(category));
  form.append('shadow.mode', 'ai.soft');
  const out = await call('https://image-api.photoroom.com/v2/edit', form);
  return (await enhancePhoto(out))?.buffer || out;
}

/** Background removal on our own server (rembg), then a clean square white "product shot". */
async function localWhite(buffer) {
  const form = new FormData();
  form.append('file', new Blob([buffer]), 'photo.jpg');
  form.append('model', 'isnet-general-use');
  const res = await fetch(`${config.rembgUrl}/api/remove`, { method: 'POST', body: form, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`rembg ${res.status}`);
  const cutout = Buffer.from(await res.arrayBuffer());
  const { data, info } = await sharp(cutout).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true });
  const side = Math.round(Math.max(info.width, info.height) * 1.18);
  const padX = Math.floor((side - info.width) / 2), padY = Math.floor((side - info.height) / 2);
  // sharp runs flatten before extend inside one pipeline, so pad first, then flatten in a second pass.
  const padded = await sharp(data)
    .ensureAlpha()
    .extend({ top: padY, bottom: side - info.height - padY, left: padX, right: side - info.width - padX, background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toBuffer();
  return sharp(padded)
    .flatten({ background: '#ffffff' })
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

async function removeBg(buffer) {
  const form = new FormData();
  form.append('file', new Blob([buffer]), 'photo.jpg');
  form.append('model', 'isnet-general-use');
  const res = await fetch(`${config.rembgUrl}/api/remove`, { method: 'POST', body: form, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`rembg ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export const STUDIO_PRODUCT_PROMPT = 'Professional e-commerce studio photo of this exact product: place it on a clean, light, seamless studio background '
  + 'with soft even lighting and a natural soft shadow under it. Keep the product itself EXACTLY as it is: same shape, colors, text, '
  + 'details and proportions; do not redraw, add or remove anything on it. No text, no logos, no props, no frames.';

/**
 * Turns a product photo into a studio shot: the product is cut out (our own rembg server) and placed on a soft
 * light studio background with a natural shadow. The product pixels are the customer's own (only color/light fixed),
 * nothing is redrawn. Without rembg, Gemini (if connected) does it with a "keep the product exactly" prompt.
 * Returns null when it can't be done well (then the regular enhanced photo is used).
 */
export async function studioProductShot(buffer) {
  const enhanced = (await enhancePhoto(buffer))?.buffer || buffer;
  if (!config.rembgUrl) {
    if (!geminiOn()) return null;
    try {
      const { buffer: out } = await generateImage(STUDIO_PRODUCT_PROMPT, { aspectRatio: '1:1', images: [{ buffer: enhanced, mime: 'image/jpeg' }] });
      return sharp(out, { failOn: 'none' }).resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
    } catch (e) { console.error('studio (gemini) failed', e.message); return null; }
  }
  try {
    const cut = await sharp(await removeBg(enhanced)).ensureAlpha().png().toBuffer();
    // Sanity check on the mask: an object must be found, and it must not be the whole photo (a room, a wall...).
    // (stats() reads the input, so extract the alpha channel into its own image first.)
    const alpha = await sharp(await sharp(cut).extractChannel(3).toColourspace('b-w').png().toBuffer()).stats();
    const cover = alpha.channels[0].mean / 255;
    if (cover < 0.04 || cover > 0.85) return null;
    const { data: obj, info } = await sharp(cut).trim({ threshold: 10 }).png().toBuffer({ resolveWithObject: true });
    // Canvas sized to the product so small photos are not blown up (blurry).
    const W = Math.round(Math.min(1400, Math.max(800, Math.max(info.width / 0.74, info.height / 0.68)))), H = W;
    const scale = Math.min((W * 0.74) / info.width, (H * 0.68) / info.height, 1.6);
    const w = Math.max(1, Math.round(info.width * scale)), h = Math.max(1, Math.round(info.height * scale));
    const product = await sharp(obj).resize(w, h).png().toBuffer();
    const left = Math.round((W - w) / 2), top = Math.round(H * 0.84 - h);
    const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
      <radialGradient id="g" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset=".65" stop-color="#f3f4f6"/><stop offset="1" stop-color="#e2e5ea"/></radialGradient>
      <linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".05"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#g)"/><rect y="${Math.round(H * 0.8)}" width="${W}" height="${Math.round(H * 0.2)}" fill="url(#f)"/></svg>`);
    // Soft floor shadow + a darker contact shadow right under the product.
    const shadowW = Math.round(w * 0.9), shadowH = Math.max(12, Math.round(Math.min(h * 0.09, 90)));
    const ellipse = (rx, ry, op, blur) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${rx * 2 + blur * 6}" height="${ry * 2 + blur * 6}"><ellipse cx="${rx + blur * 3}" cy="${ry + blur * 3}" rx="${rx}" ry="${ry}" fill="#000" fill-opacity="${op}"/></svg>`)).blur(blur).png().toBuffer();
    const soft = await ellipse(Math.round(shadowW / 2), Math.round(shadowH / 2), 0.28, 22);
    const contact = await ellipse(Math.round(shadowW * 0.36), Math.max(4, Math.round(shadowH * 0.18)), 0.35, 7);
    const sm = await sharp(soft).metadata(), cm = await sharp(contact).metadata();
    return sharp(bg).composite([
      { input: soft, left: Math.round(W / 2 - sm.width / 2), top: Math.round(top + h - sm.height / 2) },
      { input: contact, left: Math.round(W / 2 - cm.width / 2), top: Math.round(top + h - cm.height / 2) },
      { input: product, left, top },
    ]).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  } catch (e) {
    console.error('studio (rembg) failed', e.message);
    return null;
  }
}
export const studioProductOn = () => !!(config.rembgUrl || geminiOn());

/** Saves a product photo as a studio shot when possible, else the regular enhanced photo. Returns the file name. */
export async function saveProductPhoto(slug, media, name) {
  const dir = path.join(sitesDir(), slug, 'img');
  fs.mkdirSync(dir, { recursive: true });
  const studio = studioProductOn() ? await studioProductShot(media.buffer) : null;
  const out = studio || (await enhancePhoto(media.buffer))?.buffer || media.buffer;
  fs.writeFileSync(path.join(dir, name), out);
  return name;
}

/** Edits one photo of a site and saves it as a new file. Returns the new file name. */
export async function editSitePhoto(site, photoName, style) {
  const key = `photo_edits:${site.id}`;
  const used = Number(db.getSetting(key) || 0);
  if (used >= MAX_EDITS_PER_SITE) throw new Error('limit');
  const dir = path.join(sitesDir(), site.slug, 'img');
  const src = path.join(dir, path.basename(photoName));
  const out = await editPhoto(fs.readFileSync(src), style, site.business.category);
  const name = `photo-${style}-${crypto.randomInt(1e9)}.jpg`;
  fs.writeFileSync(path.join(dir, name), out);
  db.setSetting(key, String(used + 1));
  return name;
}
