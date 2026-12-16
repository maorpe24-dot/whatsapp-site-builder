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

/*
 * Per-trade search plans. Several queries (for variety) that look for the WORK and its results,
 * plus tags a photo must carry to count as relevant. Photos that are mainly a person/model
 * are pushed down unless the trade itself is about people.
 */
const P = (re, queries, tags, people = false, avoid = []) => ({ re, queries, tags, people, avoid });
const PROFILES = [
  // Niche: stock sites have few real styrofoam-shape photos, so be strict and let the owner send their own.
  P(/קלקר|פוליסטירן|פלסטופור/, ['styrofoam shapes', 'polystyrene foam', 'styrofoam'], ['styrofoam', 'polystyrene', 'thermocol'], false,
    ['food', 'meat', 'lunch', 'fish', 'sushi', 'market', 'waste', 'trash', 'garbage', 'litter', 'pollution', 'environment', 'tray', 'cup', 'packag', 'packing', 'peanut', 'recycl', 'cargo', 'transport', 'tricycle', 'container', 'box', 'construction', 'insulation']),
  P(/ציפורני|מניקור|פדיקור|לק ג'ל/, ['manicure nails', 'nail art design', 'gel nail polish', 'nail salon manicure'], ['nail', 'manicure', 'pedicure', 'polish']),
  P(/גבות|ריסים/, ['eyelash extension', 'eyebrow shaping', 'lashes beauty'], ['eyelash', 'lash', 'eyebrow', 'brow']),
  P(/איפור|מאפר/, ['makeup brushes cosmetics', 'makeup artist', 'cosmetics palette'], ['makeup', 'cosmetic', 'brush', 'lipstick'], true),
  P(/קוסמטי|טיפוח|טיפולי פנים|יופי|ספא/, ['facial treatment spa', 'skincare products', 'beauty salon treatment', 'spa cosmetics'], ['spa', 'facial', 'skincare', 'cosmetic', 'cream', 'beauty', 'massage']),
  P(/מספר|ספר |תספור|ברבר/, ['barber shop', 'barber haircut', 'barber tools scissors', 'men haircut'], ['barber', 'haircut', 'hair', 'scissors', 'salon'], true),
  P(/עיצוב שיער|מעצב שיער|שיער/, ['hair salon', 'hairdresser styling', 'hair coloring'], ['hair', 'salon', 'hairdresser', 'hairstyle'], true),
  P(/נגר|נגרות|רהיט/, ['carpentry woodwork', 'wooden furniture handmade', 'woodworking tools', 'wood workshop', 'wooden kitchen cabinets'], ['wood', 'carpent', 'furniture', 'timber', 'workshop', 'saw', 'plank', 'chisel', 'joinery', 'cabinet', 'table']),
  P(/אינסטל/, ['plumber at work', 'plumbing pipes', 'bathroom faucet repair'], ['plumb', 'pipe', 'faucet', 'tap', 'sink', 'wrench']),
  P(/חשמלא/, ['electrician at work', 'electrical panel wiring', 'electric cables tools'], ['electric', 'wire', 'wiring', 'cable', 'socket', 'fuse']),
  P(/שיפוצ|קבלן|בנייה|גבס/, ['home renovation', 'interior renovation construction', 'drywall plastering'], ['renovation', 'construction', 'interior', 'repair', 'plaster', 'drywall', 'tools']),
  P(/צבע|צבעי/, ['wall painting roller', 'house painter', 'paint brush wall'], ['paint', 'roller', 'wall', 'brush']),
  P(/מוסך|רכב|מכונא/, ['car mechanic garage', 'auto repair engine', 'car service workshop'], ['car', 'auto', 'engine', 'mechanic', 'garage', 'repair', 'vehicle']),
  P(/פיצ/, ['pizza oven', 'pizza fresh', 'pizzeria'], ['pizza']),
  P(/מאפ|לחם|עוג|קונדיטור/, ['bakery bread', 'pastries cakes', 'fresh baked goods'], ['bread', 'bakery', 'cake', 'pastry', 'bake', 'croissant', 'dessert']),
  P(/קפה/, ['coffee shop', 'latte art', 'espresso coffee'], ['coffee', 'cafe', 'espresso', 'latte', 'cup']),
  P(/מסעד|אוכל|שף|קייטר|מטבח/, ['restaurant food dish', 'gourmet plate', 'chef cooking'], ['food', 'dish', 'meal', 'restaurant', 'plate', 'cooking', 'cuisine']),
  P(/פרח/, ['flower bouquet', 'florist shop', 'fresh flowers'], ['flower', 'bouquet', 'florist', 'rose', 'tulip', 'floral']),
  P(/תכשיט/, ['jewelry', 'gold ring necklace', 'handmade jewelry'], ['jewel', 'ring', 'necklace', 'bracelet', 'earring', 'gold', 'silver']),
  P(/בגד|אופנה|בוטיק/, ['clothing store', 'fashion boutique clothes rack', 'clothes on hangers'], ['clothes', 'clothing', 'fashion', 'boutique', 'dress', 'shop', 'store']),
  P(/כושר|מאמן|ספורט|חדר כושר/, ['gym fitness equipment', 'personal training workout', 'dumbbells gym'], ['gym', 'fitness', 'workout', 'dumbbell', 'exercise', 'training'], true),
  P(/פילאטיס|יוגה/, ['pilates studio', 'yoga class', 'yoga mat'], ['pilates', 'yoga', 'mat', 'stretch'], true),
  P(/צלם|צילום/, ['photographer camera', 'photo studio', 'camera lens'], ['camera', 'photograph', 'lens', 'studio', 'photo']),
  P(/עורך דין|עורכת דין|משפט/, ['law office', 'lawyer desk documents', 'justice scales'], ['law', 'legal', 'justice', 'lawyer', 'court', 'office', 'document']),
  P(/רואה חשבון|הנהלת חשבונות|חשבונ/, ['accounting office', 'calculator finance documents', 'bookkeeping'], ['accounting', 'finance', 'calculator', 'tax', 'office', 'document', 'money']),
  P(/שינ/, ['dental clinic', 'dentist chair', 'dental care'], ['dental', 'dentist', 'tooth', 'teeth', 'clinic']),
  P(/רופא|מרפא|קליניק|פיזיו/, ['medical clinic', 'physiotherapy treatment', 'doctor office'], ['medical', 'clinic', 'doctor', 'health', 'therapy', 'physio']),
  P(/וטרינר|כלב|חיות|מספרת כלבים/, ['dog grooming', 'veterinarian pets', 'happy dog'], ['dog', 'cat', 'pet', 'puppy', 'groom', 'veterinar']),
  P(/גינ|גנן/, ['gardening landscaping', 'garden design', 'lawn care'], ['garden', 'lawn', 'landscap', 'plant', 'flower', 'grass']),
  P(/ניקיון|ניקוי/, ['cleaning service', 'house cleaning supplies', 'clean living room'], ['clean', 'mop', 'cleaning', 'housework', 'vacuum']),
  P(/הובל/, ['moving boxes truck', 'moving service boxes'], ['moving', 'box', 'truck', 'cardboard', 'relocation']),
  P(/פירות|ירקות/, ['fresh fruits vegetables', 'vegetable market stall'], ['fruit', 'vegetable', 'market', 'fresh', 'produce']),
  P(/שיווק|דיגיטל|פרסום/, ['digital marketing laptop', 'office team workspace'], ['marketing', 'laptop', 'office', 'business', 'computer', 'workspace']),
  P(/מורה|שיעור|לימוד|הוראה/, ['private lesson tutoring', 'study desk books'], ['study', 'book', 'education', 'learning', 'lesson', 'school']),
  P(/מנעול|מנעולן/, ['locksmith door lock', 'keys and lock'], ['lock', 'key', 'door', 'locksmith']),
  // "מזגנים" has a regular nun, so /מזגן/ (final nun) alone misses the plural.
  P(/מזגן|מזגנ|מיזוג/, ['air conditioner technician', 'air conditioning unit', 'air conditioner installation'], ['air', 'conditioner', 'conditioning', 'hvac', 'cooling']),
  P(/וילונ|הצלל|תריס|טפט/, ['curtains living room', 'window curtains interior', 'roller blinds window', 'wallpaper interior design'], ['curtain', 'drape', 'blind', 'window', 'shade', 'wallpaper', 'interior'], false, ['shower', 'theater', 'stage']),
];
const SILLY_TAGS = ['figure', 'toy', 'cartoon', 'funny', 'cute', 'illustration', 'comic', 'lego'];
const PEOPLE_TAGS = ['woman', 'girl', 'man', 'model', 'portrait', 'people', 'person', 'female', 'male', 'face', 'lady', 'boy', 'young', 'beautiful', 'sexy', 'fashion model'];

/** Search plan for a business type: { queries, tags, people }. Curated list first, then Claude, then the raw text. */
export async function planFor(category) {
  const c = String(category || '');
  // The trade named FIRST wins: "קלקר ... דמוי עוגה" is styrofoam, not a bakery.
  let hit = null, at = Infinity;
  for (const p of PROFILES) { const m = c.match(p.re); if (m && m.index < at) { hit = p; at = m.index; } }
  if (hit) return hit;
  const ai = await stockQuery(c);
  if (ai?.queries?.length) return { queries: ai.queries, tags: ai.tags || [], people: !!ai.people, avoid: ai.avoid || [] };
  return { queries: [c], tags: [], people: true };
}

/** First (main) query, e.g. for an AI cover background. */
export async function queryFor(category) {
  return (await planFor(category)).queries[0];
}

const words = (s) => String(s || '').toLowerCase();
/** Relevance score from the photo's tags/description. null = not relevant at all. */
export function scorePhoto(text, plan) {
  const t = words(text);
  const hits = plan.tags.filter((tag) => t.includes(tag)).length;
  if (plan.tags.length && !hits) return null;
  if ((plan.avoid || []).some((w) => t.includes(w))) return null;
  const people = plan.people ? 0 : PEOPLE_TAGS.filter((w) => new RegExp(`\\b${w}\\b`).test(t)).length;
  const silly = SILLY_TAGS.filter((w) => new RegExp(`\\b${w}\\b`).test(t)).length;
  return hits * 2 - people * 3 - silly * 4;
}

async function searchOne(query, perPage, fetchImpl) {
  if (config.pixabay.apiKey) {
    const url = `https://pixabay.com/api/?key=${encodeURIComponent(config.pixabay.apiKey)}&q=${encodeURIComponent(query.slice(0, 100))}&image_type=photo&orientation=horizontal&safesearch=true&order=popular&per_page=${perPage}`;
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`Pixabay ${res.status}`);
    const data = await res.json();
    return (data.hits || []).map((p) => ({ id: p.id, src: p.largeImageURL || p.webformatURL, by: p.user, url: p.pageURL, source: 'Pixabay', text: p.tags }));
  }
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${perPage}&orientation=landscape`;
  const res = await fetchImpl(url, { headers: { Authorization: config.pexels.apiKey } });
  if (!res.ok) throw new Error(`Pexels ${res.status}`);
  const data = await res.json();
  return (data.photos || []).map((p) => ({ id: p.id, src: p.src.large2x || p.src.large, by: p.photographer, url: p.url, source: 'Pexels', text: p.alt }));
}

/**
 * Finds `count` relevant photos: runs each query of the plan, keeps only photos whose
 * tags match the trade, prefers work/object shots over people, and mixes the queries for variety.
 */
export async function searchStock(plan, count = 6, { skipIds = [], fetchImpl = fetch } = {}) {
  if (typeof plan === 'string') plan = { queries: [plan], tags: [], people: true };
  const lists = [];
  for (const q of plan.queries.slice(0, 4)) {
    try {
      const found = await searchOne(q, 30, fetchImpl);
      lists.push(found.map((p) => ({ ...p, score: scorePhoto(p.text, plan) })).filter((p) => p.score !== null).sort((a, b) => b.score - a.score));
    } catch (e) { if (!lists.length && q === plan.queries.at(-1)) throw e; }
  }
  const out = [];
  const seen = new Set(skipIds.map(String));
  // The same photo is sometimes uploaded twice: treat identical tag lists as duplicates.
  const sig = (p) => `${p.by}|${words(p.text).split(/,\s*/).sort().join(',')}`;
  const sigs = new Set();
  for (const l of lists) for (let k = l.length - 1; k >= 0; k--) { const g = sig(l[k]); if (sigs.has(g) && l[k].text) l.splice(k, 1); }
  for (const l of lists) for (const p of l) if (p.text) sigs.add(sig(p));
  for (let i = 0; out.length < count && lists.some((l) => l.length > i); i++) {
    for (const l of lists) {
      const p = l[i];
      if (p && !seen.has(String(p.id)) && p.score >= 0) { seen.add(String(p.id)); out.push(p); if (out.length >= count) break; }
    }
  }
  // Not enough clean shots: allow the relevant ones that do show people.
  for (const l of lists) for (const p of l) if (out.length < count && !seen.has(String(p.id))) { seen.add(String(p.id)); out.push(p); }
  return out.slice(0, count);
}

/**
 * Downloads matching stock photos into the site's img folder.
 * Returns [{ file, by, url }] and skips photo ids the site already has.
 */
export async function addStockPhotos(slug, category, count = 6, { skipIds = [], fetchImpl = fetch } = {}) {
  if (!stockOn() || count <= 0) return [];
  const plan = await planFor(category);
  if (geminiOn()) {
    const ai = await aiPhotos(slug, plan.queries[0], count, skipIds, fetchImpl);
    if (ai.length) return ai;
    if (!config.pixabay.apiKey && !config.pexels.apiKey) return [];
  }
  const found = await searchStock(plan, count, { skipIds, fetchImpl });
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
