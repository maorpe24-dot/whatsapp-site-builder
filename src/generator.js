import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config, sitesDir, siteUrl } from './config.js';
import { homeUrl, siteHeadTags, siteRobotsTxt } from './seo.js';
import { SHOWCASE_DESIGNS, designsFor, templateFor, isPremium } from './templates.js';
import { PROMO, promoReady, schedulePromo } from './video.js';
import { CLICK_SCRIPT } from './visits.js';
import { A11Y_CSS, a11yWidget, legalLinks, accessibilityPage, privacyPage, termsPage, LEGAL_FILES, readableColor } from './sitelegal.js';
export { readableColor };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

/**
 * Makes a phone photo look more professional: fixes rotation, crops to a max size,
 * stretches contrast a little, warms up colors and sharpens. Falls back to the original.
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/**
 * Makes a customer's phone photo look like a professional shot, without changing what is in it:
 * fixes color casts (yellow bulbs, blue shade) from the highlights, brings exposure up to a bright
 * clean level, adds local contrast only to flat/dark photos, a touch of color and crisp sharpening.
 * No text, no overlays, no AI re-drawing: it stays the customer's own photo.
 */
export async function enhancePhoto(buffer) {
  try {
    const raw = await sharp(buffer, { failOn: 'none' }).rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .removeAlpha().toColourspace('srgb').jpeg({ quality: 95 }).toBuffer();
    // Measure on a small copy: brightness, contrast, and the color of the brightest 4% (should be neutral).
    const { data } = await sharp(raw).resize(96, 96, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    const px = [];
    for (let i = 0; i + 2 < data.length; i += 3) px.push([data[i], data[i + 1], data[i + 2], data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722]);
    const lum = px.reduce((s, p) => s + p[3], 0) / px.length;
    const sd = Math.sqrt(px.reduce((s, p) => s + (p[3] - lum) ** 2, 0) / px.length);
    px.sort((a, b) => b[3] - a[3]);
    const top = px.slice(0, Math.max(10, Math.round(px.length * 0.04)));
    const hi = [0, 1, 2].map((c) => top.reduce((s, p) => s + p[c], 0) / top.length);
    const hiMean = (hi[0] + hi[1] + hi[2]) / 3;
    const tint = Math.max(...hi) - Math.min(...hi);
    const wb = tint > 14 && hiMean > 60 ? hi.map((v) => clamp(1 + (hiMean / v - 1) * 0.85, 0.75, 1.45)) : [1, 1, 1];
    const bright = clamp(112 / Math.max(lum, 1), 0.95, 1.22);
    let p = sharp(raw)
      .recomb([[wb[0], 0, 0], [0, wb[1], 0], [0, 0, wb[2]]])
      .normalise({ lower: 0.5, upper: 99.6 })
      .modulate({ brightness: bright, saturation: 1.14 });
    if (sd < 36 || lum < 70) p = p.clahe({ width: 240, height: 240, maxSlope: 2 });
    const out = await p.linear(1.08, -9).sharpen({ sigma: 0.8, m1: 0.5, m2: 1.6 })
      .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 86, mozjpeg: true, progressive: true }).toBuffer();
    return { buffer: out, mime: 'image/jpeg' };
  } catch {
    return null;
  }
}

/** Saves incoming photos (enhanced) into the site's folder and returns their file names. */
export async function savePhotos(slug, photos, startIndex = 0) {
  const dir = path.join(sitesDir(), slug, 'img');
  fs.mkdirSync(dir, { recursive: true });
  const names = [];
  for (const [i, p] of photos.entries()) {
    const photo = (await enhancePhoto(p.buffer)) || p;
    const name = `photo-${startIndex + i + 1}.${EXT[photo.mime] || 'jpg'}`;
    fs.writeFileSync(path.join(dir, name), photo.buffer);
    names.push(name);
  }
  return names;
}

/** Israeli local number → international digits for wa.me / tel links. */
export function intlPhone(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `972${d.slice(1)}`;
  return d;
}

export { SHOWCASE_DESIGNS, STORE_DESIGNS, designsFor, offeredDesigns } from './templates.js';
/** Showcase designs; kept for older imports. Use designsFor(site) for the right set. */
export const DESIGNS = SHOWCASE_DESIGNS;

export const SECTION_KEYS = ['products', 'about', 'services', 'gallery', 'contact'];
export const SECTION_NAMES = { products: 'המוצרים שלנו', about: 'מי אנחנו', services: 'מה אנחנו מציעים', gallery: 'גלריה', contact: 'יצירת קשר' };
export function sectionOrder(c) {
  const order = (c.sections || []).filter((k) => SECTION_KEYS.includes(k));
  // Sites saved before the store existed have no "products" in their order: put it first.
  if (order.length && !order.includes('products')) order.unshift('products');
  return [...new Set([...order, ...SECTION_KEYS])];
}

/** "פיצה משפחתית - 59" / "עוגת שוקולד: 120 ₪ - בהזמנה מראש" → { name, price, desc } */
export function parseProduct(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const m = /^(.+?)\s*[-–:]\s*₪?\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:₪|ש"ח|שח|שקל(?:ים)?)?\s*(?:[-–:,]\s*(.+))?$/s.exec(t);
  if (m) return { name: m[1].trim().slice(0, 80), price: Number(m[2].replace(',', '.')), desc: (m[3] || '').trim().slice(0, 300) };
  return { name: t.split('\n')[0].slice(0, 80), price: null, desc: t.split('\n').slice(1).join(' ').trim().slice(0, 300) };
}

export const formatPrice = (p) => (p == null || p === '' || Number.isNaN(Number(p)) ? '' : `${Number(p).toLocaleString('he-IL', { maximumFractionDigits: 2 })} ₪`);

const ICONS = {
  facebook: '<svg viewBox="0 0 24 24"><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24"><path d="M12 2.2c3.2 0 3.6 0 4.8.1 3.3.1 4.8 1.7 4.9 4.9.1 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 3.2-1.7 4.8-4.9 4.9-1.3.1-1.6.1-4.8.1s-3.6 0-4.8-.1c-3.3-.1-4.8-1.7-4.9-4.9C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.8C2.4 3.9 3.9 2.4 7.2 2.3 8.4 2.2 8.8 2.2 12 2.2zM12 0C8.7 0 8.3 0 7.1.1 2.7.3.3 2.7.1 7.1 0 8.3 0 8.7 0 12s0 3.7.1 4.9c.2 4.4 2.6 6.8 7 7 1.2.1 1.6.1 4.9.1s3.7 0 4.9-.1c4.4-.2 6.8-2.6 7-7 .1-1.2.1-1.6.1-4.9s0-3.7-.1-4.9c-.2-4.4-2.6-6.8-7-7C15.7 0 15.3 0 12 0zm0 5.8a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.4-11.8a1.4 1.4 0 1 0 0 2.9 1.4 1.4 0 0 0 0-2.9z"/></svg>',
};

/** Normalizes what a customer sends ("@pizza", "instagram.com/pizza", full URL) into a URL. */
export function socialUrl(kind, value) {
  let v = String(value || '').trim();
  if (!v) return '';
  const host = kind === 'facebook' ? 'facebook.com' : 'instagram.com';
  if (/^@?[\w.]+$/.test(v) && !v.includes(host)) return `https://www.${host}/${v.replace(/^@/, '')}`;
  if (!/^https?:\/\//.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    const ok = kind === 'facebook' ? /(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(u.hostname) : /(^|\.)instagram\.com$/.test(u.hostname);
    return ok ? u.href : '';
  } catch { return ''; }
}

function socialLinks(business) {
  return [
    business.facebook && { url: business.facebook, label: 'פייסבוק', icon: ICONS.facebook },
    business.instagram && { url: business.instagram, label: 'אינסטגרם', icon: ICONS.instagram },
  ].filter(Boolean);
}

function cartHtml(products, business, phone) {
  const data = JSON.stringify(products.map((p) => ({ name: p.name, price: p.price ?? null }))).replace(/</g, '\\u003c');
  return `<button class="cart-btn" id="cartBtn" data-open-cart>🛒 הסל שלי (<span data-cart-count>0</span>)</button>
<div class="cart" id="cart"><div class="panel" role="dialog" aria-modal="true" aria-labelledby="cartTitle">
  <h2 style="margin-top:0" id="cartTitle" tabindex="-1">הסל שלי</h2>
  <div id="cartLines" aria-live="polite"></div>
  <p style="font-weight:700;font-size:1.1rem">סה"כ: <span id="cartTotal"></span></p>
  <label for="cName" class="sr-only">שם מלא</label><input id="cName" placeholder="שם מלא" autocomplete="name">
  <label for="cNote" class="sr-only">כתובת למשלוח והערות להזמנה</label><textarea id="cNote" rows="2" placeholder="כתובת למשלוח / הערות להזמנה"></textarea>
  <p class="cart-note">הפרטים לא נשמרים באתר: הם מצורפים להודעת הוואטסאפ שתשלחו לעסק. <a href="${LEGAL_FILES.privacy}">מדיניות פרטיות</a> · <a href="${LEGAL_FILES.terms}">תקנון וביטולים</a></p>
  <button class="send" id="cartSend">שליחת ההזמנה בוואטסאפ</button>
  ${business.paymentLink ? `<a class="pay" href="${esc(business.paymentLink)}" target="_blank" rel="noopener">💳 לתשלום</a>` : ''}
  <p style="text-align:center"><a href="#" id="cartClose" role="button">המשך קנייה</a></p>
</div></div>
<script>
(() => {
  const P = ${data}, KEY = 'cart:' + location.pathname, $ = (id) => document.getElementById(id);
  let cart = {}; try { cart = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  const fmt = (n) => n.toLocaleString('he-IL', { maximumFractionDigits: 2 }) + ' ₪';
  const save = () => { localStorage.setItem(KEY, JSON.stringify(cart)); draw(); };
  function draw() {
    const items = Object.entries(cart).filter(([i, q]) => P[i] && q > 0);
    const count = items.reduce((s, [, q]) => s + q, 0);
    document.querySelectorAll('[data-cart-count]').forEach((e) => { e.textContent = count; });
    document.body.classList.toggle('cart-has', count > 0);
    $('cartLines').innerHTML = items.map(([i, q]) => '<div class="line"><span>' + P[i].name.replace(/</g, '&lt;') + (P[i].price != null ? ' · ' + fmt(P[i].price) : '') + '</span><span class="qty"><button data-d="-1" data-i="' + i + '" aria-label="הפחת אחד">−</button> <span aria-label="כמות">' + q + '</span> <button data-d="1" data-i="' + i + '" aria-label="הוסף אחד">+</button></span></div>').join('');
    const total = items.reduce((s, [i, q]) => s + (P[i].price || 0) * q, 0);
    $('cartTotal').textContent = fmt(total) + (items.some(([i]) => P[i].price == null) ? ' + פריטים במחיר לפי בירור' : '');
    document.querySelectorAll('[data-cart-sum]').forEach((e) => { e.textContent = fmt(total); });
  }
  document.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => { const i = b.dataset.add; cart[i] = (cart[i] || 0) + 1; save(); b.textContent = '✓'; setTimeout(() => { b.textContent = b.dataset.label; }, 1100); });
  $('cartLines').onclick = (e) => { const i = e.target.dataset.i; if (i == null) return; cart[i] = Math.max(0, (cart[i] || 0) + Number(e.target.dataset.d)); save(); };
  let opener = null;
  const close = () => { $('cart').classList.remove('open'); if (opener) opener.focus(); };
  document.querySelectorAll('[data-open-cart]').forEach((b) => b.onclick = () => { opener = b; $('cart').classList.add('open'); $('cartTitle').focus(); });
  $('cartClose').onclick = (e) => { e.preventDefault(); close(); };
  $('cart').onclick = (e) => { if (e.target.id === 'cart') close(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('cart').classList.contains('open')) close(); });
  $('cartSend').onclick = () => {
    const items = Object.entries(cart).filter(([i, q]) => P[i] && q > 0);
    if (!items.length) return;
    const lines = items.map(([i, q]) => q + ' × ' + P[i].name + (P[i].price != null ? ' (' + fmt(P[i].price * q) + ')' : ''));
    const text = 'היי, אני רוצה להזמין מהאתר:\\n' + lines.join('\\n') + '\\nסה"כ: ' + $('cartTotal').textContent
      + ($('cName').value ? '\\nשם: ' + $('cName').value : '') + ($('cNote').value ? '\\nהערות: ' + $('cNote').value : '');
    if (window.__siteupClick) window.__siteupClick('order');
    window.open('https://wa.me/${phone}?text=' + encodeURIComponent(text), '_blank');
    cart = {}; save(); $('cart').classList.remove('open');
  };
  draw();
})();
</script>`;
}

/** Pexels and Pixabay ask to show where their photos come from. */
function stockCredit(c, photos) {
  const used = (c.stock || []).filter((x) => x.source !== 'AI').filter((x) => photos.includes(x.file) || Object.values(c.sectionPhotos || {}).some((l) => l?.includes(x.file)));
  if (!used.length) return '';
  const names = [...new Set(used.map((x) => x.by).filter(Boolean))].slice(0, 4).map(esc).join(', ');
  const sources = [...new Set(used.map((x) => x.source || 'Pexels'))]
    .map((s) => `<a href="https://${s === 'Pixabay' ? 'pixabay.com' : 'www.pexels.com'}" target="_blank" rel="noopener">${s}</a>`).join(', ');
  return `<div class="credit">תמונות נוספות: ${names ? `${names} / ` : ''}${sources}</div>`;
}

/**
 * Top bar of a gift site (see gifts.js): says it is a free draft SiteUp made for the business, with a
 * button that opens a WhatsApp chat with us to claim it.
 */
const GIFT_CSS = `.gift-bar { position: sticky; top: 0; z-index: 30; display: flex; gap: 10px; align-items: center; justify-content: center; padding: 8px 12px; background: #111827; color: #fff; font: 500 .9rem/1.35 system-ui, Arial, sans-serif; text-align: start; }
  .gift-bar b { font-weight: 700; } .gift-bar small { opacity: .75; font-size: .8rem; }
  .gift-bar a { flex: none; background: #25d366; color: #fff; text-decoration: none; font-weight: 700; padding: 7px 14px; border-radius: 99px; white-space: nowrap; }
  @media (max-width: 600px) { .gift-bar small { display: none; } }`;
function giftBar(business, slug) {
  const num = intlPhone(config.brand.whatsapp || config.admin.whatsapp);
  const text = `היי, ראיתי את האתר שהכנתם עבור ${business.name}${slug ? ` (${slug})` : ''} ואני רוצה אותו`;
  const link = num ? `<a href="https://wa.me/${esc(num)}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">אני רוצה אותו</a>` : '';
  return `<style>${GIFT_CSS}</style><div class="gift-bar" role="region" aria-label="על האתר הזה"><span>🎁 <b>אתר מתנה עבור ${esc(business.name)}, בחינם</b> <small>טיוטה: התמונות להמחשה, ואפשר לשנות הכל.</small></span>${link}</div>`;
}

function creditHtml() {
  const name = config.brand.name;
  if (!name) return '';
  const num = intlPhone(config.brand.whatsapp || config.admin.whatsapp);
  const home = config.server.domain ? homeUrl() : '';
  const label = home ? `נבנה עם <a href="${esc(home)}/" target="_blank">${esc(name)}</a>` : `נבנה עם ${esc(name)}`;
  const wa = num ? `https://wa.me/${esc(num)}?text=${encodeURIComponent('היי, ראיתי אתר שבניתם ואני רוצה גם אתר לעסק שלי')}` : '';
  if (!wa) return `<div class="credit">${label}</div>`;
  return home ? `<div class="credit">${label} · <a href="${wa}" target="_blank" rel="noopener">רוצים גם אתר לעסק?</a></div>`
    : `<div class="credit"><a href="${wa}" target="_blank" rel="noopener">${label}</a></div>`;
}

const WA_SVG = '<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.2.6 4.4 1.7 6.3L3.2 29l7.3-1.9c1.8 1 3.9 1.5 5.9 1.5 7 0 12.7-5.7 12.7-12.6C29.1 8.6 23 3 16 3zm0 23.1c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.3 1.1 1.2-4.2-.3-.4c-1-1.6-1.5-3.5-1.5-5.4 0-5.8 4.8-10.5 10.6-10.5s10.6 4.7 10.6 10.5S21.8 26.1 16 26.1zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1c-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.6-1.8-1.7-2.1s0-.5.1-.6l.5-.6c.2-.2.2-.4.3-.6s0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4s-1.2 1.1-1.2 2.7 1.2 3.1 1.4 3.3 2.4 3.6 5.7 5c.8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5s.3-1.4.2-1.5c-.1-.2-.3-.3-.7-.4z"/></svg>';

/** Shared styles every template gets: cart drawer, floating WhatsApp, preview bar, section photos. */
const BASE_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; line-height: 1.6; -webkit-font-smoothing: antialiased; }
  img { max-width: 100%; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 0 20px; }
  .preview-bar { position: sticky; top: 0; z-index: 20; background: #111; color: #fff; text-align: center; padding: 8px; font: 600 .95rem system-ui, Arial, sans-serif; }
  .sec-photos { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin: 0 0 22px; }
  .sec-photos img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 12px; display: block; }
  .float-wa { position: fixed; bottom: 18px; left: 18px; z-index: 8; width: 58px; height: 58px; border-radius: 50%; background: #25d366;
    display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,.25); transition: bottom .2s; }
  .float-wa svg { width: 32px; height: 32px; fill: #fff; }
  .social a { display: inline-flex; align-items: center; gap: 6px; margin-left: 14px; color: var(--p); text-decoration: none; font-weight: 700; }
  .social svg { width: 24px; height: 24px; fill: currentColor; }
  .credit { margin-top: 6px; font-size: .8rem; opacity: .75; } .credit a { color: inherit; }
  .cart-btn { position: fixed; bottom: 18px; right: 18px; z-index: 8; border: 0; border-radius: 999px; padding: 14px 20px; background: var(--p); color: #fff; font: inherit; font-weight: 700; box-shadow: 0 4px 14px rgba(0,0,0,.25); cursor: pointer; display: none; }
  body.cart-has .cart-btn { display: block; }
  .cart { position: fixed; inset: 0; z-index: 30; background: rgba(0,0,0,.5); display: none; font-family: system-ui, Arial, sans-serif; }
  .cart.open { display: block; }
  .cart .panel { position: absolute; bottom: 0; right: 0; left: 0; max-height: 88vh; overflow: auto; background: #fff; color: #1c1c1c; border-radius: 18px 18px 0 0; padding: 18px; max-width: 560px; margin: 0 auto; }
  .cart h2 { text-align: right; font-size: 1.4rem; } .cart h2::before, .cart h2::after { display: none; }
  .cart .line { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid #eee; }
  .cart .qty button { width: 30px; height: 30px; border-radius: 50%; border: 1px solid #ccc; background: #fff; font-size: 1rem; cursor: pointer; }
  .cart input, .cart textarea { width: 100%; padding: 10px; border: 1px solid #ccc; border-radius: 10px; font: inherit; margin-top: 8px; }
  .cart .send { width: 100%; margin-top: 12px; border: 0; border-radius: 999px; padding: 14px; background: #25d366; color: #fff; font: inherit; font-weight: 700; font-size: 1.05rem; cursor: pointer; }
  .cart .pay { display: block; text-align: center; margin-top: 10px; padding: 12px; border-radius: 999px; border: 2px solid var(--p); color: var(--p); font-weight: 700; text-decoration: none; }
  .cart a { color: #333; }
  .cart-note { font-size: .82rem; color: #555; margin: 8px 0 0; }
  .credit { opacity: 1; }
${A11Y_CSS}`;

/** Tap any photo on the page to see it full screen: swipe or arrows between the photos of the same section, close with ✕, Esc or a tap outside. */
const LIGHTBOX_CSS = `
  .zoomable { cursor: zoom-in; }
  .zoomable:focus-visible { outline: 3px solid var(--p); outline-offset: 3px; }
  .lb { position: fixed; inset: 0; z-index: 100; background: rgba(0,0,0,.95); display: none; align-items: center; justify-content: center; touch-action: pan-y pinch-zoom; font-family: system-ui, Arial, sans-serif; }
  .lb.open { display: flex; animation: lbin .18s ease-out; }
  @keyframes lbin { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .lb.open { animation: none; } }
  .lb figure { margin: 0; max-width: 100vw; max-height: 100vh; display: flex; flex-direction: column; align-items: center; }
  .lb img { max-width: 96vw; max-height: 86vh; object-fit: contain; border-radius: 6px; user-select: none; -webkit-user-drag: none; }
  .lb figcaption { color: #eee; font-size: .9rem; margin-top: 10px; min-height: 1.2em; text-align: center; }
  .lb button { position: absolute; border: 0; border-radius: 50%; width: 48px; height: 48px; background: rgba(255,255,255,.16); color: #fff; font-size: 26px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; }
  .lb button:hover, .lb button:focus-visible { background: rgba(255,255,255,.32); outline: 2px solid #fff; }
  .lb .lb-x { top: 14px; left: 14px; }
  .lb .lb-prev { right: 12px; top: 50%; transform: translateY(-50%); }
  .lb .lb-next { left: 12px; top: 50%; transform: translateY(-50%); }
  .lb.single .lb-prev, .lb.single .lb-next { display: none; }
  @media (max-width: 640px) { .lb .lb-prev, .lb .lb-next { top: auto; bottom: 16px; transform: none; } .lb img { max-height: 78vh; } }`;

const LIGHTBOX_HTML = `<div class="lb" id="lb" role="dialog" aria-modal="true" aria-label="תצוגת תמונה מוגדלת" hidden>
  <figure><img id="lbImg" alt=""><figcaption id="lbCap" aria-live="polite"></figcaption></figure>
  <button type="button" class="lb-x" id="lbX" aria-label="סגירה">✕</button>
  <button type="button" class="lb-prev" id="lbPrev" aria-label="התמונה הקודמת">›</button>
  <button type="button" class="lb-next" id="lbNext" aria-label="התמונה הבאה">‹</button>
</div>
<script>
(() => {
  const $ = (id) => document.getElementById(id), lb = $('lb'), big = $('lbImg'), cap = $('lbCap');
  const imgs = [...document.querySelectorAll('main img[src^="img/"]')].filter((i) => !i.closest('a,button,label,.lb'));
  if (!imgs.length) { lb.remove(); return; }
  let group = [], at = 0, opener = null;
  const show = (n) => {
    at = (n + group.length) % group.length;
    const src = group[at];
    big.src = src.currentSrc || src.src; big.alt = src.alt || '';
    cap.textContent = group.length > 1 ? (at + 1) + ' / ' + group.length : '';
  };
  const open = (el) => {
    const box = el.closest('section') || document.body;
    group = imgs.filter((i) => box.contains(i));
    opener = el; lb.hidden = false; lb.classList.add('open'); lb.classList.toggle('single', group.length < 2);
    document.documentElement.style.overflow = 'hidden';
    show(group.indexOf(el)); $('lbX').focus();
  };
  const close = () => {
    lb.classList.remove('open'); lb.hidden = true; big.removeAttribute('src');
    document.documentElement.style.overflow = '';
    if (opener) opener.focus({ preventScroll: true });
  };
  imgs.forEach((i) => {
    i.classList.add('zoomable'); i.tabIndex = 0; i.setAttribute('role', 'button');
    i.setAttribute('aria-label', 'הגדלת התמונה' + (i.alt ? ': ' + i.alt : ''));
    i.addEventListener('click', () => open(i));
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); } });
  });
  $('lbX').onclick = close;
  $('lbPrev').onclick = () => show(at - 1);
  $('lbNext').onclick = () => show(at + 1);
  lb.addEventListener('click', (e) => { if (e.target === lb || e.target.tagName === 'FIGURE') close(); });
  document.addEventListener('keydown', (e) => {
    if (lb.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(at + 1); // RTL: left moves forward
    else if (e.key === 'ArrowRight') show(at - 1);
    else if (e.key === 'Tab') { // keep focus inside the viewer
      const f = [...lb.querySelectorAll('button')].filter((b) => b.offsetParent);
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  let sx = null, sy = 0;
  lb.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } else sx = null; }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (sx == null || group.length < 2) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) show(at + (dx > 0 ? 1 : -1)); // RTL: swipe right = next
  });
})();
</script>`;


export function renderSite({ slug, domain, domain_status, business, content, photos }, { theme = content.theme || 1, preview = false, baseHref = '', promo = null } = {}) {
  const c = content;
  const phone = intlPhone(business.phone);
  const isStore = business.siteType === 'store';
  const tpl = templateFor(business.siteType, theme);
  const designs = designsFor(isStore ? 'store' : 'showcase');
  const products = (c.products || []).filter((p) => p && p.name);
  const x = {
    esc, formatPrice, business, c, phone, isStore, products,
    wa: `https://wa.me/${phone}?text=${encodeURIComponent(`היי, הגעתי מהאתר של ${business.name}`)}`,
    hero: photos[0] || null,
    promo, // premium: { file, poster } of the promo clip made from the photos, when it is ready
    gallery: photos.slice(1),
    mapUrl: business.area ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${business.name} ${business.area}`)}` : null,
    social: socialLinks(business),
    year: new Date().getFullYear(),
    credit: legalLinks() + creditHtml() + stockCredit(c, photos),
    title: (k) => (c.titles?.[k] || '').trim() || SECTION_NAMES[k],
    secPhotos: (k) => {
      const list = (c.sectionPhotos?.[k] || []).filter(Boolean);
      return list.length ? `\n  <div class="sec-photos">${list.map((p) => `<img src="img/${esc(p)}" alt="${esc(business.name)}" loading="lazy">`).join('')}</div>` : '';
    },
  };
  // Alternate backgrounds by position, so any order looks right.
  let n = 0;
  const sectionsHtml = sectionOrder(c).map((k) => tpl.sections[k](x)).filter(Boolean)
    .map((h) => (n++ % 2 ? h.replace(/^<section(?: id="([^"]*)")?(?: class="([^"]*)")?>/, (m, id, cls) => `<section${id ? ` id="${id}"` : ''} class="${cls ? `${cls} ` : ''}alt">`) : h))
    .join('\n\n');
  const hero = x.hero ? `img/${x.hero}` : null;
  const root = slug ? siteUrl({ slug, domain, domain_status }) : '';
  const absUrl = (u) => (/^https?:\/\//.test(root) && !/\/s\//.test(root) ? `${root.replace(/\/$/, '')}/${u}` : u);

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
${baseHref ? `<base href="${esc(baseHref)}">` : ''}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pageTitle(business, c))}</title>
<meta name="description" content="${esc(metaDescription(c.about || c.tagline))}">
<meta property="og:title" content="${esc(business.name)}">
<meta property="og:description" content="${esc(c.tagline)}">
${hero ? `<meta property="og:image" content="${esc(absUrl(hero))}">` : ''}
${siteHeadTags({ slug, domain, domain_status, business, content }, { preview, hero })}
${tpl.fonts}
<style>
  :root { --p: ${readableColor(c.primaryColor)}; --a: ${c.accentColor}; ${tpl.vars ? tpl.vars(x) : ''} }
${BASE_CSS}
${LIGHTBOX_CSS}
${tpl.css}
</style>
</head>
<body>
${business.gift && !preview ? giftBar(business, slug) : ''}
${preview ? `<div class="preview-bar">תצוגה מקדימה: עיצוב ${Number(theme)} (${esc(designs.find((d) => d.id === Number(theme))?.name || designs[0].name)})</div>` : ''}
<a class="skip" href="#main">דלג לתוכן</a>
${tpl.body(x, `<main id="main" tabindex="-1">\n${sectionsHtml}\n</main>`)}
${isStore && products.length ? cartHtml(products, business, phone) : ''}
<a class="float-wa" href="${esc(x.wa)}" aria-label="שליחת הודעת וואטסאפ לעסק" target="_blank" rel="noopener">${WA_SVG}</a>
${LIGHTBOX_HTML}
${a11yWidget()}
${preview ? '' : CLICK_SCRIPT}
</body>
</html>
`;
}

/** "שם העסק | תחום באזור" (short, with the words people search for), not the whole tagline. */
function pageTitle(b, c) {
  const what = [b.category, b.area && !/בכל הארץ/.test(b.area) ? `ב${b.area.replace(/^ב/, '')}` : ''].filter(Boolean).join(' ');
  const t = what ? `${b.name} | ${what}` : `${b.name} | ${c.tagline || ''}`;
  return t.length > 70 ? `${t.slice(0, 67).trim()}...` : t.replace(/ \| $/, '');
}
function metaDescription(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > 160 ? `${t.slice(0, 157).replace(/\s+\S*$/, '')}...` : t;
}

const lastWrite = new Map();
export function writeSite(site) {
  const dir = path.join(sitesDir(), site.slug);
  fs.mkdirSync(dir, { recursive: true });
  // Premium package: the hero is a promo clip made from the site's photos. Built in the background with
  // ffmpeg; until it is ready the hero photo shows, and the page is rewritten once the clip exists.
  const premium = isPremium(site, site.content.theme);
  const imgDir = path.join(dir, 'img');
  const promo = premium && promoReady(imgDir, site.photos || []) ? PROMO : null;
  fs.writeFileSync(path.join(dir, 'index.html'), renderSite(site, { promo }));
  const stamp = Symbol(site.slug);
  lastWrite.set(site.slug, stamp);
  if (premium && !promo && (site.photos || []).length >= 2 && !process.env.NO_PROMO_VIDEO) {
    schedulePromo(site.slug, imgDir, site.photos, () => {
      if (lastWrite.get(site.slug) !== stamp) return; // a newer write of this site will get its own callback
      try { fs.writeFileSync(path.join(dir, 'index.html'), renderSite(site, { promo: PROMO })); } catch (e) { console.error('promo rewrite failed', site.slug, e.message); }
    });
  }
  // Legal pages required in Israel: accessibility statement, privacy policy, terms (with cancellations for stores).
  fs.writeFileSync(path.join(dir, LEGAL_FILES.accessibility), accessibilityPage(site));
  fs.writeFileSync(path.join(dir, LEGAL_FILES.privacy), privacyPage(site));
  fs.writeFileSync(path.join(dir, LEGAL_FILES.terms), termsPage(site));
  fs.writeFileSync(path.join(dir, 'robots.txt'), siteRobotsTxt(site));
  // Previews of all designs, so the owner can compare and switch at any time.
  for (const d of designsFor(site)) fs.writeFileSync(path.join(dir, `design-${d.id}.html`), renderSite(site, { theme: d.id, preview: true, promo: d.premium && promoReady(imgDir, site.photos || []) ? PROMO : null }));
  return dir;
}
