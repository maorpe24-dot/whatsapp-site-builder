/**
 * Professional stock photos that match the customer's business type, from Pixabay or Pexels
 * (both free for commercial use; both ask to show where the photos come from, and Pixabay
 * forbids hotlinking, so photos are downloaded to the site's folder). Customer photos always come first.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config, sitesDir } from './config.js';
import { stockQuery } from './ai.js';
import { geminiOn, generateImage, sitePhotoPrompt, SCENES } from './gemini.js';
import crypto from 'node:crypto';

export const stockOn = () => !!(config.gemini.apiKey || config.pixabay.apiKey || config.pexels.apiKey);

// Common Israeli small-business types, used when there is no Claude key to translate.
const DICT = [
  [/מספר|ספר |תספור|ברבר/, 'barber shop'], [/קוסמטי|טיפוח|יופי|ציפורני|מניקור/, 'beauty salon cosmetics'],
  [/פיצ/, 'pizza restaurant'], [/מסעד|אוכל|שף|קייטר/, 'restaurant food'], [/מאפ|לחם|עוג|קונדיטור/, 'bakery pastries'],
  [/קפה|בית קפה/, 'coffee shop'], [/פרח/, 'flower shop bouquet'], [/אינסטל/, 'plumber at work'], [/חשמלא/, 'electrician at work'],
  [/שיפוצ|גבס|צבע|בנייה|קבלן/, 'home renovation'], [/נגר/, 'carpenter woodworking'], [/מוסך|רכב|מכונא/, 'car mechanic garage'],
  [/כושר|מאמן|ספורט|פילאטיס|יוגה/, 'fitness training'], [/צלם|צילום/, 'photographer camera'], [/עורך דין|משפט/, 'lawyer office'],
  [/רואה חשבון|הנהלת חשבונות/, 'accountant office'], [/רופא|מרפא|קליניק|שינ/, 'medical clinic'], [/וטרינר|כלב|חיות/, 'pets veterinarian'],
  [/גינ|גנן/, 'gardening landscaping'], [/ניקיון|ניקוי/, 'cleaning service'], [/הובל/, 'moving truck boxes'], [/פירות|ירקות/, 'fresh fruits vegetables'],
  [/תכשיט/, 'jewelry'], [/בגד|אופנה|בוטיק/, 'fashion boutique clothes'], [/שיווק|דיגיטל|פרסום/, 'digital marketing team'], [/מורה|שיעור|לימוד/, 'tutoring lesson'],
];

export async function queryFor(category) {
  const c = String(category || '');
  const ai = await stockQuery(c);
  if (ai) return ai;
  return DICT.find(([re]) => re.test(c))?.[1] || c;
}

export async function searchStock(query, count = 6, page = 1, fetchImpl = fetch) {
  if (config.pixabay.apiKey) {
    const url = `https://pixabay.com/api/?key=${encodeURIComponent(config.pixabay.apiKey)}&q=${encodeURIComponent(query.slice(0, 100))}&image_type=photo&orientation=horizontal&safesearch=true&per_page=${Math.max(3, Math.min(count * 2, 60))}&page=${page}`;
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`Pixabay ${res.status}`);
    const data = await res.json();
    return (data.hits || []).slice(0, count).map((p) => ({ id: p.id, src: p.largeImageURL || p.webformatURL, by: p.user, url: p.pageURL, source: 'Pixabay' }));
  }
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${Math.min(count * 2, 40)}&page=${page}&orientation=landscape`;
  const res = await fetchImpl(url, { headers: { Authorization: config.pexels.apiKey } });
  if (!res.ok) throw new Error(`Pexels ${res.status}`);
  const data = await res.json();
  return (data.photos || []).slice(0, count).map((p) => ({ id: p.id, src: p.src.large2x || p.src.large, by: p.photographer, url: p.url, source: 'Pexels' }));
}

/**
 * Downloads matching stock photos into the site's img folder.
 * Returns [{ file, by, url }] and skips photo ids the site already has.
 */
export async function addStockPhotos(slug, category, count = 6, { skipIds = [], fetchImpl = fetch } = {}) {
  if (!stockOn() || count <= 0) return [];
  const query = await queryFor(category);
  if (geminiOn()) {
    const ai = await aiPhotos(slug, query, count, skipIds, fetchImpl);
    if (ai.length) return ai;
    if (!config.pixabay.apiKey && !config.pexels.apiKey) return [];
  }
  const found = (await searchStock(query, count + skipIds.length, 1, fetchImpl)).filter((p) => !skipIds.includes(p.id)).slice(0, count);
  const dir = path.join(sitesDir(), slug, 'img');
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (const p of found) {
    try {
      const r = await fetchImpl(p.src);
      if (!r.ok) continue;
      const buf = await sharp(Buffer.from(await r.arrayBuffer()), { failOn: 'none' })
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
      const file = `stock-${p.source === 'Pixabay' ? 'px' : ''}${p.id}.jpg`;
      fs.writeFileSync(path.join(dir, file), buf);
      out.push({ file, id: p.id, by: p.by, url: p.url, source: p.source });
    } catch { /* skip this one */ }
  }
  return out;
}

/** AI-generated photos (Gemini) for the business type, each a different scene. */
async function aiPhotos(slug, query, count, skipIds, fetchImpl) {
  const dir = path.join(sitesDir(), slug, 'img');
  fs.mkdirSync(dir, { recursive: true });
  const offset = skipIds.filter((x) => String(x).startsWith('ai-')).length;
  const jobs = Array.from({ length: count }, (_, k) => SCENES[(offset + k) % SCENES.length]);
  const results = await Promise.allSettled(jobs.map(async (scene) => {
    const { buffer } = await generateImage(sitePhotoPrompt(query, scene), { aspectRatio: '4:3', fetchImpl });
    const buf = await sharp(buffer, { failOn: 'none' })
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
    const id = `ai-${crypto.randomInt(1e9)}`;
    const file = `${id}.jpg`;
    fs.writeFileSync(path.join(dir, file), buf);
    return { file, id, by: null, url: null, source: 'AI' };
  }));
  for (const r of results) if (r.status === 'rejected') console.error('AI photo failed', r.reason?.message);
  return results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
}
