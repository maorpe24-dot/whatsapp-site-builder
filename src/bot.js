import fs from 'node:fs';
import path from 'node:path';
import { config, siteUrl } from './config.js';
import * as db from './db.js';
import { generateContent } from './ai.js';
import { savePhotos, writeSite } from './generator.js';
import { candidates, checkDomains } from './domains.js';
import { slugify, uniqueSlug } from './slug.js';

const MAX_PHOTOS = 12;
const SKIP = /^(דלג|לדלג|אין|skip|-)$/i;
const DONE = /^(סיום|סיימתי|זהו|done|בנה|תבנה)/i;
const RESTART = /^(התחל מחדש|אתר חדש|restart)$/i;
const MENU = /^(תפריט|menu|עזרה|help)$/i;

const T = {
  welcome: (name) => `היי${name ? ` ${name}` : ''}! 👋\nאני בונה לך אתר לעסק תוך כמה דקות, ישר מהוואטסאפ.\n\nנתחיל: *מה שם העסק?*`,
  askCategory: 'מעולה! *במה העסק עוסק?* (למשל: "מספרה לגברים", "שיפוצים כלליים", "קונדיטוריה ביתית")\nכמה מילים על מה שאתם עושים יעזרו לי לכתוב אתר טוב יותר.',
  askPhone: (p) => `איזה *מספר טלפון* להציג באתר?\nאפשר ללחוץ על הכפתור כדי להשתמש במספר הזה (${p}), או לכתוב מספר אחר.`,
  askArea: '*איפה העסק נמצא?* (עיר, כתובת או אזור שירות)\nאפשר לכתוב "דלג".',
  askHours: '*מה שעות הפעילות?* (למשל: "א-ה 9:00-19:00, ו 9:00-13:00")\nאפשר לכתוב "דלג".',
  askPhotos: '📸 עכשיו שלח *תמונות* של העסק: העבודות, המקום, המוצרים. עד 12 תמונות.\nהתמונה הראשונה תהיה התמונה הגדולה בראש האתר.\nכשתסיים, לחץ על "בנה את האתר".',
  gotPhotos: (n) => `${n === 1 ? 'קיבלתי תמונה אחת' : `קיבלתי ${n} תמונות`} ✅ אפשר לשלוח עוד, או לבנות את האתר עכשיו.`,
  building: '⏳ בונה לך את האתר... זה לוקח בערך דקה.',
  built: (url) => `🎉 האתר שלך מוכן!\n${url}\n\nרוצה כתובת משלך, כמו www.העסק-שלך.com? לחץ על "דומיין משלי".\nשליחת תמונות נוספות תעדכן את האתר אוטומטית.`,
  updated: (url) => `✅ האתר עודכן עם התמונות החדשות:\n${url}`,
  askDomain: 'איזה דומיין היית רוצה? כתוב שם באנגלית (למשל *pizzamoshe*) או דומיין מלא (למשל *pizzamoshe.com*).',
  checking: '🔎 בודק זמינות...',
  noneAvailable: 'לצערי אף אחד מהם לא פנוי. נסה שם אחר באנגלית:',
  offer: (list) => `אלה הדומיינים הפנויים (מחיר לשנה, כולל חיבור לאתר ו-SSL):\n${list}\n\nבחר אחד מהכפתורים:`,
  requested: (d, p) => `מעולה! שמרתי לך את *${d}* ב-${p} ₪ לשנה.\nנציג יחזור אליך בקרוב עם קישור לתשלום, ואחרי התשלום האתר יעבור לכתובת החדשה אוטומטית.`,
  menu: 'מה תרצה לעשות?',
  pending: 'היי! 👋 תודה שפנית אלינו.\nהשירות פתוח ללקוחות רשומים בלבד. קיבלנו את הפנייה שלך ונציג יחזור אליך בקרוב לגבי ההרשמה והתשלום.\nאחרי האישור תוכל להתחיל לבנות את האתר ישר מכאן.',
  approved: 'החשבון שלך אושר ✅ אפשר להתחיל!',
  error: 'אופס, משהו השתבש אצלי 😅 נסה שוב עוד רגע.',
  needText: 'כרגע אני מחכה לתשובה בטקסט 🙂',
};

const menuButtons = (hasSite) => hasSite
  ? [{ id: 'domain', title: 'דומיין משלי' }, { id: 'view', title: 'הצג את האתר' }, { id: 'restart', title: 'אתר חדש' }]
  : [{ id: 'restart', title: 'בניית אתר' }];

// One message at a time per user (photos often arrive as a burst of parallel webhooks).
const queues = new Map();
export function handleIncoming(msg, io, opts = {}) {
  const prev = queues.get(msg.from) || Promise.resolve();
  const next = prev.then(() => step(msg, io, opts)).catch(async (err) => {
    console.error('bot error', err);
    await io.sendText(msg.from, T.error).catch(() => {});
  });
  queues.set(msg.from, next);
  next.finally(() => { if (queues.get(msg.from) === next) queues.delete(msg.from); });
  return next;
}

// Debounced "got N photos" acknowledgement, so a burst of 8 photos gets one reply.
const ackTimers = new Map();
function scheduleAck(phone, io, text, buttons, delayMs) {
  clearTimeout(ackTimers.get(phone));
  const send = () => { ackTimers.delete(phone); return io.sendButtons(phone, text, buttons).catch((e) => console.error(e)); };
  if (!delayMs) return send();
  ackTimers.set(phone, setTimeout(send, delayMs));
}

const uploadsDir = (phone) => path.join(config.dataDir, 'uploads', phone);

async function readPhoto(msg, io) {
  if (msg.media) return msg.media;
  return io.fetchMedia(msg.mediaId);
}

async function step(msg, io, { ackDelayMs = 2500 } = {}) {
  const user = db.getUser(msg.from);
  db.setUserName(msg.from, msg.name);

  // ----- only approved (paying) customers can use the bot -----
  if (config.requireApproval && !user.approved && msg.from !== config.admin.whatsapp) {
    if (user.state !== 'pending') {
      user.state = 'pending';
      db.saveUser(user);
      if (config.admin.whatsapp) {
        await io.sendText(config.admin.whatsapp,
          `🔔 פנייה חדשה מ-+${msg.from}${msg.name ? ` (${msg.name})` : ''}\nאחרי שישלם, אשר אותו בפאנל: ${config.publicUrl}/admin`).catch(() => {});
      }
    }
    return io.sendText(user.phone, T.pending);
  }
  if (user.state === 'pending') user.state = 'new';

  const text = (msg.text || '').trim();
  const btn = msg.buttonId;
  const say = (t) => io.sendText(user.phone, t);
  const ask = (t, b) => io.sendButtons(user.phone, t, b);
  const site = user.site_id ? db.getSite(user.site_id) : null;
  const go = (state, draft = user.draft) => { user.state = state; user.draft = draft; db.saveUser(user); };

  // ----- global commands -----
  if (btn === 'restart' || RESTART.test(text)) {
    fs.rmSync(uploadsDir(user.phone), { recursive: true, force: true });
    go('ask_name', {});
    return say(T.welcome(msg.name));
  }
  if (MENU.test(text)) return ask(T.menu, menuButtons(!!site));
  if (btn === 'view' && site) return say(siteUrl(site));
  if (btn === 'domain' && site) { go('ask_domain'); return say(T.askDomain); }

  switch (user.state) {
    case 'new':
      go('ask_name', {});
      return say(T.welcome(msg.name));

    case 'ask_name':
      if (!text) return say(T.needText);
      go('ask_category', { ...user.draft, name: text.slice(0, 80) });
      return say(T.askCategory);

    case 'ask_category':
      if (!text) return say(T.needText);
      go('ask_phone', { ...user.draft, category: text.slice(0, 300) });
      return ask(T.askPhone(localPhone(user.phone)), [{ id: 'same_phone', title: 'כן, המספר הזה' }]);

    case 'ask_phone': {
      const phone = btn === 'same_phone' ? localPhone(user.phone) : text.replace(/[^\d+\-\s]/g, '').trim();
      if (!phone || phone.replace(/\D/g, '').length < 9) return ask(T.askPhone(localPhone(user.phone)), [{ id: 'same_phone', title: 'כן, המספר הזה' }]);
      go('ask_area', { ...user.draft, phone });
      return ask(T.askArea, [{ id: 'skip', title: 'דלג' }]);
    }

    case 'ask_area':
      go('ask_hours', { ...user.draft, area: btn === 'skip' || SKIP.test(text) ? '' : text.slice(0, 150) });
      return ask(T.askHours, [{ id: 'skip', title: 'דלג' }]);

    case 'ask_hours':
      go('ask_photos', { ...user.draft, hours: btn === 'skip' || SKIP.test(text) ? '' : text.slice(0, 200), photos: [] });
      return ask(T.askPhotos, [{ id: 'build', title: 'בנה את האתר' }]);

    case 'ask_photos': {
      if (msg.type === 'image') {
        const photos = user.draft.photos || [];
        if (photos.length >= MAX_PHOTOS) return;
        const media = await readPhoto(msg, io);
        const dir = uploadsDir(user.phone);
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${photos.length + 1}-${Date.now()}`);
        fs.writeFileSync(file, media.buffer);
        photos.push({ file, mime: media.mime });
        go('ask_photos', { ...user.draft, photos });
        return scheduleAck(user.phone, io, T.gotPhotos(photos.length), [{ id: 'build', title: 'בנה את האתר' }], ackDelayMs);
      }
      if (btn === 'build' || DONE.test(text)) return buildSite(user, io);
      return ask(T.askPhotos, [{ id: 'build', title: 'בנה את האתר' }]);
    }

    case 'ask_domain': {
      if (!text) return say(T.askDomain);
      await say(T.checking);
      const list = candidates(text, site?.slug || slugify(user.draft.name));
      const results = (await checkDomains(list)).filter((r) => r.available && r.priceIls);
      if (!results.length) return say(T.noneAvailable);
      const top = results.slice(0, 3);
      go('choose_domain', { ...user.draft, offers: top });
      return ask(T.offer(top.map((r) => `• ${r.domain} – ${r.priceIls} ₪`).join('\n')),
        top.map((r, i) => ({ id: `pick_${i}`, title: r.domain })));
    }

    case 'choose_domain': {
      const i = Number(btn?.replace('pick_', ''));
      const offer = user.draft.offers?.[i];
      if (!offer || !site) { go('ask_domain'); return say(T.askDomain); }
      db.updateSite(site.id, { domain: offer.domain, domain_status: 'requested', domain_price_ils: offer.priceIls });
      go('site_ready', { offers: undefined });
      if (config.admin.whatsapp) {
        await io.sendText(config.admin.whatsapp,
          `💰 ליד חדש לדומיין\n${site.business.name}\n${offer.domain} – ${offer.priceIls} ₪ (עלות ${offer.costUsd}$)\nלקוח: +${user.phone}\n${config.publicUrl}/admin`).catch(() => {});
      }
      return say(T.requested(offer.domain, offer.priceIls));
    }

    case 'site_ready':
      if (msg.type === 'image' && site) return addPhotoToSite(site, msg, io, ackDelayMs);
      return ask(T.menu, menuButtons(!!site));

    default:
      go('new', {});
      return say(T.welcome(msg.name));
  }
}

async function buildSite(user, io) {
  await io.sendText(user.phone, T.building);
  const business = { name: user.draft.name, category: user.draft.category, phone: user.draft.phone, area: user.draft.area, hours: user.draft.hours };
  const photos = (user.draft.photos || []).filter((p) => fs.existsSync(p.file)).map((p) => ({ buffer: fs.readFileSync(p.file), mime: p.mime }));
  const content = await generateContent(business, photos);
  const slug = uniqueSlug(business.name, db.slugTaken);
  const photoNames = savePhotos(slug, photos);
  let site = db.createSite({ owner_phone: user.phone, slug, business, content, photos: photoNames });
  writeSite(site);
  fs.rmSync(uploadsDir(user.phone), { recursive: true, force: true });
  user.state = 'site_ready';
  user.draft = {};
  user.site_id = site.id;
  db.saveUser(user);
  return io.sendButtons(user.phone, T.built(siteUrl(site)), menuButtons(true));
}

async function addPhotoToSite(site, msg, io, ackDelayMs) {
  if (site.photos.length >= MAX_PHOTOS) return;
  const media = await readPhoto(msg, io);
  const [name] = savePhotos(site.slug, [media], site.photos.length + Date.now() % 100000);
  const updated = db.updateSite(site.id, { photos: [...site.photos, name] });
  writeSite(updated);
  return scheduleAck(site.owner_phone, io, T.updated(siteUrl(updated)), menuButtons(true), ackDelayMs);
}

/** Called after the admin approves a number: tell the customer and start the flow. */
export async function onApproved(phone, io) {
  const user = db.getUser(phone);
  user.state = 'ask_name';
  user.draft = {};
  db.saveUser(user);
  await io.sendText(phone, `${T.approved}\n\n${T.welcome(user.name)}`);
}

/** 972501234567 → 050-1234567 */
export function localPhone(intl) {
  const d = String(intl).replace(/\D/g, '');
  const local = d.startsWith('972') ? `0${d.slice(3)}` : d;
  return local.length === 10 ? `${local.slice(0, 3)}-${local.slice(3)}` : local;
}
