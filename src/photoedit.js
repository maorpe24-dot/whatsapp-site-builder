// Professional photo editing with the Photoroom API (paid per image, only when the customer asks for it).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, sitesDir } from './config.js';
import * as db from './db.js';
import { enhancePhoto } from './generator.js';

export const STYLES = {
  white: { title: 'רקע לבן נקי', desc: 'מסיר את הרקע ומשאיר את המוצר על לבן' },
  studio: { title: 'רקע סטודיו', desc: 'רקע מקצועי עם תאורה וצל, שנוצר ב-AI' },
};
export const MAX_EDITS_PER_SITE = 40; // cost guard

export const photoEditOn = () => !!config.photoroom.apiKey;
export const studioOn = () => photoEditOn() && config.photoroom.studio !== 'false';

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
  const form = new FormData();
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
