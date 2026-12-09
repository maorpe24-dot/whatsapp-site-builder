// Professional photo editing with the Photoroom API (paid per image, only when the customer asks for it).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, sitesDir } from './config.js';
import * as db from './db.js';
import sharp from 'sharp';
import { enhancePhoto } from './generator.js';
import { geminiOn, generateImage, ENHANCE_PROMPT } from './gemini.js';

export const STYLES = {
  white: { title: 'רקע לבן נקי', desc: 'מסיר את הרקע ומשאיר את המוצר על לבן' },
  studio: { title: 'רקע סטודיו', desc: 'רקע מקצועי עם תאורה וצל, שנוצר ב-AI' },
  ai: { title: 'שיפור AI', desc: 'תאורה, צבעים וחדות כמו של צלם מקצועי' },
};
export const MAX_EDITS_PER_SITE = 40; // cost guard

export const whiteOn = () => !!(config.photoroom.apiKey || config.rembgUrl);
export const aiEnhanceOn = () => geminiOn();
export const photoEditOn = () => whiteOn() || aiEnhanceOn();
export const studioOn = () => !!config.photoroom.apiKey && config.photoroom.studio !== 'false';
/** Styles that can be used right now, in display order. */
export const availableStyles = () => ['ai', 'white', 'studio'].filter((k) => (k === 'ai' ? aiEnhanceOn() : k === 'white' ? whiteOn() : studioOn()));

const STUDIO_PROMPT = (category) =>
  `Professional commercial product photo for a small business (${String(category || '').slice(0, 80)}): `
  + 'clean minimal studio surface, soft natural light, subtle depth of field, neutral elegant colors';

async function call(url, form) {
  const res = await fetch(url, { method: 'POST', headers: { 'x-api-key': config.photoroom.apiKey }, body: form });
  if (!res.ok) throw new Error(`Photoroom ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Returns an edited JPEG buffer. style: 'white' (Basic plan, ~$0.02) or 'studio' (Plus plan, ~$0.10). */
export async function editPhoto(buffer, style, category) {
  if (style === 'ai') {
    const small = await sharp(buffer, { failOn: 'none' }).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
    const meta = await sharp(small).metadata();
    const r = (meta.width || 4) / (meta.height || 3);
    const aspectRatio = r > 1.6 ? '16:9' : r > 1.15 ? '4:3' : r > 0.87 ? '1:1' : r > 0.65 ? '3:4' : '9:16';
    const { buffer: out } = await generateImage(ENHANCE_PROMPT, { aspectRatio, images: [{ buffer: small, mime: 'image/jpeg' }] });
    return sharp(out, { failOn: 'none' }).resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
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
