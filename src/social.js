/**
 * Guided opening of a Facebook page / Instagram business account for customers who are
 * not comfortable with computers. Meta does not let anyone open pages for someone else,
 * so the bot walks the owner through it one small step at a time, with ready-made texts
 * to copy and ready-made images (profile + cover) to save, and a "I'm stuck" button that
 * calls the admin to help by phone.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { geminiOn, generateImage, coverPrompt } from './gemini.js';
import { queryFor } from './stock.js';
import { sitesDir, siteUrl } from './config.js';

const FONT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'Heebo.ttf');
const escMarkup = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function textLayer(text, { size, width, weight = 800, color = 'white' }) {
  return sharp({ text: { text: `<span foreground="${color}" font_weight="${weight}">${escMarkup(text)}</span>`, font: `Heebo ${size}`, fontfile: FONT, rgba: true, width, dpi: 72, align: 'centre', wrap: 'word' } }).png().toBuffer();
}

const photoPath = (site, name) => path.join(sitesDir(), site.slug, 'img', name);

/** Creates img/social-profile.jpg (1080²) and img/social-cover.jpg (1640×624) for the site. */
export async function makeSocialImages(site) {
  const color = /^#[0-9a-f]{6}$/i.test(site.content.primaryColor || '') ? site.content.primaryColor : '#1f6feb';
  let hero = site.photos?.[0] && fs.existsSync(photoPath(site, site.photos[0])) ? photoPath(site, site.photos[0]) : null;
  if (hero) await sharp(hero).metadata().catch(() => { hero = null; }); // unreadable photo -> letter logo
  const name = site.business.name || '';

  // Profile: the main photo works best when there is one; otherwise a clean letter logo.
  let profile;
  if (hero) {
    profile = await sharp(hero).rotate().resize(1080, 1080, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer();
  } else {
    const letter = await textLayer([...name.trim()][0] || '?', { size: 560, width: 1000 });
    profile = await sharp({ create: { width: 1080, height: 1080, channels: 3, background: color } })
      .composite([{ input: letter, gravity: 'centre' }]).jpeg({ quality: 90 }).toBuffer();
  }

  // Cover: an AI background for the trade (Gemini) or the main photo, darkened, name + tagline in the middle.
  let bg = null;
  if (geminiOn()) {
    try { bg = (await generateImage(coverPrompt(await queryFor(site.business.category)), { aspectRatio: '21:9' })).buffer; } catch (e) { console.error('AI cover failed', e.message); }
  }
  const src = bg || hero;
  const base = src
    ? sharp(src).rotate().resize(1640, 624, { fit: 'cover' })
    : sharp({ create: { width: 1640, height: 624, channels: 3, background: color } });
  const shade = Buffer.from(`<svg width="1640" height="624"><rect width="1640" height="624" fill="black" opacity="${src ? 0.45 : 0}"/></svg>`);
  const title = await textLayer(name, { size: 120, width: 1400 });
  const tag = site.content.tagline ? await textLayer(site.content.tagline, { size: 52, width: 1300, weight: 500 }) : null;
  const tMeta = await sharp(title).metadata();
  const layers = [{ input: shade, left: 0, top: 0 }, { input: title, top: Math.max(0, Math.round(312 - tMeta.height / 2 - (tag ? 40 : 0))), left: Math.round((1640 - tMeta.width) / 2) }];
  if (tag) {
    const m = await sharp(tag).metadata();
    layers.push({ input: tag, top: Math.min(624 - m.height, Math.round(312 + tMeta.height / 2 - 20)), left: Math.round((1640 - m.width) / 2) });
  }
  const cover = await base.composite(layers).jpeg({ quality: 86 }).toBuffer();

  const dir = path.join(sitesDir(), site.slug, 'img');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'social-profile.jpg'), profile);
  fs.writeFileSync(path.join(dir, 'social-cover.jpg'), cover);
  const root = siteUrl(site).replace(/\/?$/, '/');
  return { profile: `${root}img/social-profile.jpg`, cover: `${root}img/social-cover.jpg` };
}

/** Ready-to-copy texts. Instagram bio max 150 chars, Facebook intro max ~255. */
export function socialTexts(site) {
  const b = site.business;
  const c = site.content;
  const url = siteUrl(site);
  const bio = [c.tagline, b.area && `📍 ${b.area}`, b.phone && `📞 ${b.phone}`].filter(Boolean).join('\n').slice(0, 150);
  const intro = `${c.tagline || ''}${c.tagline ? '. ' : ''}${c.about || ''}`.replace(/\s+/g, ' ').trim().slice(0, 250);
  const base = site.slug.replace(/-\d+$/, '').replace(/-/g, '.').replace(/[^a-z0-9.]/g, '').slice(0, 24) || 'mybusiness';
  const area = String(b.area || '').match(/[a-z]+/i)?.[0]?.toLowerCase();
  const usernames = [...new Set([base, base.replace(/\./g, '_'), `${base}.official`, area ? `${base}.${area}` : `${base}.il`])].slice(0, 3);
  return { name: b.name, category: b.category, bio, intro, url, phone: b.phone, area: b.area, usernames };
}

const DONE = { id: 'g_done', title: '✅ עשיתי' };
const STUCK = { id: 'g_stuck', title: '😕 נתקעתי' };
const LATER = { id: 'g_later', title: '⏸️ אחר כך' };
export const GUIDE_BUTTONS = [DONE, STUCK, LATER];

/**
 * The steps. Each step: { text, image?: 'profile'|'cover', copy?: text sent as its own
 * message so it is easy to long-press and copy, last?: true }.
 */
export function guideSteps(platform, t) {
  if (platform === 'fb') {
    return [
      { text: `*פייסבוק, שלב 1 מתוך 6* 👍\nפתח את הקישור הזה *בטלפון* (צריך להיות מחובר לפייסבוק הפרטי שלך, זה בסדר, הדף יהיה נפרד):\nhttps://www.facebook.com/pages/create\n\nכשהדף נפתח, לחץ "✅ עשיתי".` },
      { text: `*שלב 2 מתוך 6* ✍️\nבשדה *"שם הדף"* כתוב:\n*${t.name}*\n\nבשדה *"קטגוריה"* כתוב: *${t.category}* ובחר את מה שהכי קרוב מהרשימה שנפתחת.\n\nבשדה *"ביוגרפיה"* הדבק את ההודעה שאשלח עכשיו (לחיצה ארוכה עליה ← העתק).\nבסוף לחץ *"צור דף"*.`, copy: t.intro },
      { text: `*שלב 3 מתוך 6* 🖼️\nזו *תמונת הפרופיל* שהכנתי לך.\nלחץ עליה ← שלוש הנקודות ← *שמור*.\nבפייסבוק לחץ *"הוסף תמונת פרופיל"* ובחר אותה מהגלריה.`, image: 'profile' },
      { text: `*שלב 4 מתוך 6* 🖼️\nזו *תמונת הנושא* (התמונה הרחבה למעלה).\nשמור אותה באותה דרך, ובפייסבוק לחץ *"הוסף תמונת נושא"* ובחר אותה.`, image: 'cover' },
      { text: `*שלב 5 מתוך 6* ☎️\nאם פייסבוק שואל על פרטי קשר:\n• אתר: ${t.url}\n• טלפון: ${t.phone}${t.area ? `\n• כתובת: ${t.area}` : ''}\nאת השאר אפשר לדלג ("דלג" / "הבא").` },
      { text: `*שלב 6 מתוך 6* 🔗\nכמעט סיימנו! בדף החדש לחץ על *שלוש הנקודות* ← *"העתק קישור"*, ושלח לי אותו כאן.\nאני אחבר את הדף לאתר שלך.`, last: true },
    ];
  }
  return [
    { text: `*אינסטגרם, שלב 1 מתוך 6* 📸\nפתח את אפליקציית *אינסטגרם* (אין לך? הורדה: https://www.instagram.com/download ).\nלחץ על *התמונה שלך* למטה בצד, ואז על *השם שלך* למעלה ← *"הוספת חשבון"* ← *"יצירת חשבון חדש"*.\n\n(עדיף חשבון נפרד לעסק. אם אין לך אינסטגרם בכלל, פשוט לחץ "הרשמה".)` },
    { text: `*שלב 2 מתוך 6* ✍️\nכשמבקשים *שם משתמש*, נסה אחד מאלה (באנגלית):\n${t.usernames.map((u) => `• ${u}`).join('\n')}\nאם תפוס, אינסטגרם יציע משהו דומה, זה בסדר.\nאחר כך בחר סיסמה (שמור אותה אצלך!).` },
    { text: `*שלב 3 מתוך 6* 🖼️\nזו *תמונת הפרופיל* שהכנתי לך.\nלחץ עליה ← שלוש הנקודות ← *שמור*.\nבאינסטגרם לחץ *"הוספת תמונה"* ובחר אותה מהגלריה.`, image: 'profile' },
    { text: `*שלב 4 מתוך 6* 💼\nהופכים לחשבון עסקי (בחינם, ונותן כפתור "התקשר"):\nבפרופיל לחץ על *שלושת הקווים* למעלה ← *"סוג החשבון וכלים"* ← *"מעבר לחשבון מקצועי"* ← בחר קטגוריה (${t.category}) ← *"עסק"*.` },
    { text: `*שלב 5 מתוך 6* ✍️\nבפרופיל לחץ *"עריכת פרופיל"*:\n• בשדה *"ביו"* הדבק את ההודעה שאשלח עכשיו.\n• בשדה *"קישורים"* הוסף את האתר: ${t.url}\nולחץ ✔️ לשמירה.`, copy: t.bio },
    { text: `*שלב 6 מתוך 6* 🔗\nכמעט סיימנו! שלח לי את *שם המשתמש* החדש עם @ לפני, למשל @${t.usernames[0]}.\nאני אחבר את האינסטגרם לאתר שלך.`, last: true },
  ];
}

export const PLATFORM_NAME = { fb: 'פייסבוק', ig: 'אינסטגרם' };
