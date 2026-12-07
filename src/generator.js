import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config, sitesDir } from './config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

/**
 * Makes a phone photo look more professional: fixes rotation, crops to a max size,
 * stretches contrast a little, warms up colors and sharpens. Falls back to the original.
 */
export async function enhancePhoto(buffer) {
  try {
    const out = await sharp(buffer, { failOn: 'none' })
      .rotate()
      .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
      .normalise({ lower: 1, upper: 99 })
      .modulate({ brightness: 1.04, saturation: 1.15 })
      .linear(1.06, -6)
      .sharpen({ sigma: 0.9 })
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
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

export const DESIGNS = [
  { id: 1, name: 'מודרני', desc: 'תמונה גדולה במסך מלא, כרטיסים נקיים' },
  { id: 2, name: 'אלגנטי', desc: 'רקע בהיר, גופן קלאסי, תמונה בצד' },
  { id: 3, name: 'נועז', desc: 'רקע כהה, כותרות גדולות וצבעוניות' },
];

const THEME_CSS = {
  1: '',
  2: `
  body { background: #fbf8f3; font-family: "Assistant", system-ui, Arial, sans-serif; }
  h1, h2, h3 { font-family: "Frank Ruhl Libre", "David Libre", David, Georgia, serif; font-weight: 700; }
  header.hero { min-height: auto; padding: 56px 0; color: #1c1c1c; background: linear-gradient(180deg, #fff, #fbf8f3); border-bottom: 1px solid #eee3d3; }
  .hero-inner { display: grid; grid-template-columns: 1fr; gap: 32px; align-items: center; }
  @media (min-width: 760px) { .hero-inner.has-img { grid-template-columns: 1.1fr 1fr; } }
  .hero-img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 4px; box-shadow: -14px 14px 0 var(--a); margin-left: 14px; }
  header.hero h1 { color: var(--p); }
  .btn-call { border: 2px solid var(--p); }
  h2 { text-align: center; }
  h2::after { content: ""; display: block; width: 56px; height: 2px; background: var(--a); margin: .4em auto 0; }
  section .wrap > p { text-align: center; max-width: 44em; margin: 0 auto; }
  .card { box-shadow: none; border: 1px solid #eee3d3; border-top: 1px solid #eee3d3; border-radius: 4px; text-align: center; }
  .gallery img { border-radius: 4px; }
  section.alt { background: #fff; }
  footer { background: #fbf8f3; color: #777; border-top: 1px solid #eee3d3; }`,
  3: `
  body { background: #0f0f13; color: #e9e9ee; }
  header.hero { min-height: 88vh; background: ${'${HERO3}'}; }
  header.hero h1 { font-size: clamp(2.8rem, 9vw, 5.2rem); font-weight: 900; letter-spacing: -.02em; }
  header.hero p { font-size: 1.4rem; opacity: .92; }
  .btn { border-radius: 10px; text-transform: none; }
  .btn-call { background: transparent; color: #fff; border: 2px solid #fff; }
  h2 { color: var(--a); font-size: 2.4rem; font-weight: 900; }
  .card { background: #1a1a22; color: #e9e9ee; box-shadow: none; border-top: 0; border-right: 4px solid var(--a); border-radius: 8px; }
  .card a { color: var(--a); }
  .gallery { gap: 6px; }
  .gallery img { border-radius: 0; transition: transform .3s; }
  .gallery img:hover { transform: scale(1.03); }
  section.alt { background: #15151b; }
  footer { background: #000; }`,
};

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
  return `<button class="cart-btn" id="cartBtn">🛒 הסל שלי (<span id="cartCount">0</span>)</button>
<div class="cart" id="cart"><div class="panel">
  <h2 style="margin-top:0">הסל שלי</h2>
  <div id="cartLines"></div>
  <p style="font-weight:700;font-size:1.1rem">סה"כ: <span id="cartTotal"></span></p>
  <input id="cName" placeholder="שם מלא">
  <textarea id="cNote" rows="2" placeholder="כתובת למשלוח / הערות להזמנה"></textarea>
  <button class="send" id="cartSend">שליחת ההזמנה בוואטסאפ</button>
  ${business.paymentLink ? `<a class="pay" href="${esc(business.paymentLink)}" target="_blank" rel="noopener">💳 לתשלום</a>` : ''}
  <p style="text-align:center"><a href="#" id="cartClose">המשך קנייה</a></p>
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
    $('cartCount').textContent = count; $('cartBtn').style.display = count ? 'block' : 'none';
    $('cartLines').innerHTML = items.map(([i, q]) => '<div class="line"><span>' + P[i].name.replace(/</g, '&lt;') + (P[i].price != null ? ' · ' + fmt(P[i].price) : '') + '</span><span class="qty"><button data-d="-1" data-i="' + i + '">−</button> ' + q + ' <button data-d="1" data-i="' + i + '">+</button></span></div>').join('');
    const total = items.reduce((s, [i, q]) => s + (P[i].price || 0) * q, 0);
    $('cartTotal').textContent = fmt(total) + (items.some(([i]) => P[i].price == null) ? ' + פריטים במחיר לפי בירור' : '');
  }
  document.querySelectorAll('.product .add').forEach((b) => b.onclick = () => { const i = b.dataset.i; cart[i] = (cart[i] || 0) + 1; save(); b.textContent = '✓ נוסף'; setTimeout(() => { b.textContent = 'הוסף לסל'; }, 1200); });
  $('cartLines').onclick = (e) => { const i = e.target.dataset.i; if (i == null) return; cart[i] = Math.max(0, (cart[i] || 0) + Number(e.target.dataset.d)); save(); };
  $('cartBtn').onclick = () => $('cart').classList.add('open');
  $('cartClose').onclick = (e) => { e.preventDefault(); $('cart').classList.remove('open'); };
  $('cart').onclick = (e) => { if (e.target.id === 'cart') $('cart').classList.remove('open'); };
  $('cartSend').onclick = () => {
    const items = Object.entries(cart).filter(([i, q]) => P[i] && q > 0);
    if (!items.length) return;
    const lines = items.map(([i, q]) => q + ' × ' + P[i].name + (P[i].price != null ? ' (' + fmt(P[i].price * q) + ')' : ''));
    const text = 'היי, אני רוצה להזמין מהאתר:\\n' + lines.join('\\n') + '\\nסה"כ: ' + $('cartTotal').textContent
      + ($('cName').value ? '\\nשם: ' + $('cName').value : '') + ($('cNote').value ? '\\nהערות: ' + $('cNote').value : '');
    window.open('https://wa.me/${phone}?text=' + encodeURIComponent(text), '_blank');
    cart = {}; save(); $('cart').classList.remove('open');
  };
  draw();
})();
</script>`;
}

function creditHtml() {
  const name = config.brand.name;
  if (!name) return '';
  const num = intlPhone(config.brand.whatsapp || config.admin.whatsapp);
  const label = `נבנה עם ${esc(name)}`;
  const link = num ? `<a href="https://wa.me/${esc(num)}?text=${encodeURIComponent('היי, ראיתי אתר שבניתם ואני רוצה גם אתר לעסק שלי')}" target="_blank" rel="noopener">${label}</a>` : label;
  return `<div class="credit">${link}</div>`;
}

export function renderSite({ business, content, photos }, { theme = content.theme || 1, preview = false, baseHref = '' } = {}) {
  const c = content;
  const phone = intlPhone(business.phone);
  const wa = `https://wa.me/${phone}?text=${encodeURIComponent(`היי, הגעתי מהאתר של ${business.name}`)}`;
  const hero = photos[0] ? `img/${photos[0]}` : null;
  const gallery = photos.slice(1);
  const mapUrl = business.area ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${business.name} ${business.area}`)}` : null;
  const social = socialLinks(business);

  const title = (k) => (c.titles?.[k] || '').trim() || SECTION_NAMES[k];
  const secPhotos = (k) => {
    const list = (c.sectionPhotos?.[k] || []).filter(Boolean);
    return list.length ? `\n  <div class="sec-photos">${list.map((p) => `<img src="img/${esc(p)}" alt="${esc(business.name)}" loading="lazy">`).join('')}</div>` : '';
  };
  const products = (c.products || []).filter((p) => p && p.name);
  const isStore = business.siteType === 'store';
  const SECTIONS = {
    products: () => (products.length ? `<section id="shop"><div class="wrap">
  <h2>${esc(title('products'))}</h2>${secPhotos('products')}
  <div class="products">
    ${products.map((p, i) => `<div class="product">
      ${p.photo ? `<img src="img/${esc(p.photo)}" alt="${esc(p.name)}" loading="lazy">` : ''}
      <div class="pbody"><h3>${esc(p.name)}</h3>${p.desc ? `<p>${esc(p.desc)}</p>` : ''}
      <div class="prow"><b>${formatPrice(p.price) || 'מחיר בטלפון'}</b>${isStore ? `<button class="add" data-i="${i}">הוסף לסל</button>` : ''}</div></div>
    </div>`).join('\n    ')}
  </div>
</div></section>` : ''),
    about: () => `<section><div class="wrap">
  <h2>${esc(title('about'))}</h2>${secPhotos('about')}
  <p>${esc(c.about)}</p>
</div></section>`,
    services: () => (c.services?.length ? `<section><div class="wrap">
  <h2>${esc(title('services'))}</h2>${secPhotos('services')}
  <div class="services">
    ${c.services.map((s) => `<div class="card"><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('\n    ')}
  </div>
</div></section>` : ''),
    gallery: () => (gallery.length ? `<section><div class="wrap">
  <h2>${esc(title('gallery'))}</h2>${secPhotos('gallery')}
  <div class="gallery">
    ${gallery.map((p) => `<img src="img/${esc(p)}" alt="${esc(business.name)}" loading="lazy">`).join('\n    ')}
  </div>
</div></section>` : ''),
    contact: () => `<section><div class="wrap">
  <h2>${esc(title('contact'))}</h2>${secPhotos('contact')}
  <div class="info">
    <div class="card"><h3>טלפון</h3><p><a href="tel:+${esc(phone)}">${esc(business.phone)}</a></p></div>
    ${business.area ? `<div class="card"><h3>איפה אנחנו</h3><p>${mapUrl ? `<a href="${esc(mapUrl)}" target="_blank" rel="noopener">${esc(business.area)}</a>` : esc(business.area)}</p></div>` : ''}
    ${business.hours ? `<div class="card"><h3>שעות פעילות</h3><p>${esc(business.hours)}</p></div>` : ''}
    ${social.length ? `<div class="card"><h3>עקבו אחרינו</h3><p class="social">${social.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener" aria-label="${s.label}">${s.icon}<span>${s.label}</span></a>`).join(' ')}</p></div>` : ''}
  </div>
</div></section>`,
  };
  // Alternate backgrounds by position, so any order looks right.
  const sectionsHtml = sectionOrder(c).map((k) => SECTIONS[k]()).filter(Boolean)
    .map((h, i) => (i % 2 ? h.replace('<section>', '<section class="alt">') : h)).join('\n\n');

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
${baseHref ? `<base href="${esc(baseHref)}">` : ''}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(business.name)} | ${esc(c.tagline)}</title>
<meta name="description" content="${esc(c.about)}">
<meta property="og:title" content="${esc(business.name)}">
<meta property="og:description" content="${esc(c.tagline)}">
${hero ? `<meta property="og:image" content="${esc(hero)}">` : ''}
<style>
  :root { --p: ${c.primaryColor}; --a: ${c.accentColor}; }
  .hero-img { display: none; }
  .preview-bar { position: sticky; top: 0; z-index: 9; background: #111; color: #fff; text-align: center; padding: 8px; font-size: .95rem; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Assistant", "Rubik", system-ui, -apple-system, "Segoe UI", Arial, sans-serif; color: #1c1c1c; line-height: 1.6; background: #fafafa; }
  .wrap { max-width: 1000px; margin: 0 auto; padding: 0 20px; }
  header.hero { position: relative; min-height: 70vh; display: flex; align-items: center; color: #fff;
    background: ${hero ? `linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.6)), url('${esc(hero)}') center/cover` : 'var(--p)'}; }
  header.hero h1 { font-size: clamp(2.2rem, 6vw, 3.6rem); margin: 0 0 .3em; line-height: 1.15; }
  header.hero p { font-size: 1.25rem; margin: 0 0 1.5em; max-width: 36em; }
  .btn { display: inline-block; padding: .85em 1.6em; border-radius: 999px; font-weight: 700; text-decoration: none; margin: 0 0 .5em .5em; }
  .btn-wa { background: #25d366; color: #fff; }
  .btn-call { background: #fff; color: var(--p); }
  section { padding: 56px 0; }
  h2 { color: var(--p); font-size: 1.9rem; margin: 0 0 .6em; }
  .services { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
  .card { background: #fff; border-radius: 14px; padding: 20px; box-shadow: 0 2px 10px rgba(0,0,0,.06); border-top: 4px solid var(--a); }
  .card h3 { margin: 0 0 .3em; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
  .gallery img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 10px; }
  .info { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
  footer { background: #111; color: #bbb; text-align: center; padding: 24px 0; font-size: .9rem; }
  .float-wa { position: fixed; bottom: 18px; left: 18px; width: 58px; height: 58px; border-radius: 50%; background: #25d366;
    display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,.25); }
  .float-wa svg { width: 32px; height: 32px; fill: #fff; }
  section.alt { background: #fff; }
  .sec-photos { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin: 0 0 18px; }
  .sec-photos img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 12px; }
  .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(155px, 1fr)); gap: 12px; }
  .product { background: #fff; color: #1c1c1c; border-radius: 14px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,.07); display: flex; flex-direction: column; }
  .product img { width: 100%; aspect-ratio: 1; object-fit: cover; background: #f3f3f3; }
  .product .pbody { padding: 12px 14px 14px; display: flex; flex-direction: column; flex: 1; }
  .product h3 { margin: 0 0 4px; font-size: 1.05rem; } .product p { margin: 0 0 10px; font-size: .9rem; color: #555; }
  .product .prow { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .product .prow b { color: var(--p); font-size: 1.1rem; }
  .product .add { border: 0; border-radius: 999px; padding: 8px 14px; background: var(--p); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  .cart-btn { position: fixed; bottom: 18px; right: 18px; z-index: 8; border: 0; border-radius: 999px; padding: 14px 20px; background: var(--p); color: #fff; font: inherit; font-weight: 700; box-shadow: 0 4px 14px rgba(0,0,0,.25); cursor: pointer; display: none; }
  .cart { position: fixed; inset: 0; z-index: 9; background: rgba(0,0,0,.45); display: none; }
  .cart.open { display: block; }
  .cart .panel { position: absolute; bottom: 0; right: 0; left: 0; max-height: 88vh; overflow: auto; background: #fff; color: #1c1c1c; border-radius: 18px 18px 0 0; padding: 18px; max-width: 560px; margin: 0 auto; }
  .cart .line { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid #eee; }
  .cart .qty button { width: 30px; height: 30px; border-radius: 50%; border: 1px solid #ccc; background: #fff; font-size: 1rem; cursor: pointer; }
  .cart input, .cart textarea { width: 100%; padding: 10px; border: 1px solid #ccc; border-radius: 10px; font: inherit; margin-top: 8px; }
  .cart .send { width: 100%; margin-top: 12px; border: 0; border-radius: 999px; padding: 14px; background: #25d366; color: #fff; font: inherit; font-weight: 700; font-size: 1.05rem; cursor: pointer; }
  .cart .pay { display: block; text-align: center; margin-top: 10px; padding: 12px; border-radius: 999px; border: 2px solid var(--p); color: var(--p); font-weight: 700; text-decoration: none; }
  .social a { display: inline-flex; align-items: center; gap: 6px; margin-left: 14px; color: var(--p); text-decoration: none; font-weight: 700; }
  .social svg { width: 26px; height: 26px; fill: currentColor; }
  .credit { margin-top: 6px; font-size: .8rem; opacity: .75; }
  .credit a { color: inherit; }
${(THEME_CSS[theme] || '').replace('${HERO3}', hero ? `linear-gradient(135deg, color-mix(in srgb, var(--p) 85%, transparent), rgba(0,0,0,.75)), url('${esc(hero)}') center/cover` : 'linear-gradient(135deg, var(--p), #000)')}
${theme === 2 ? '  .hero-img { display: block; }' : ''}
</style>
</head>
<body>
${preview ? `<div class="preview-bar">תצוגה מקדימה: עיצוב ${theme} (${esc(DESIGNS[theme - 1]?.name)})</div>` : ''}
<header class="hero">
  <div class="wrap hero-inner${hero ? ' has-img' : ''}">
    <div class="hero-text">
      <h1>${esc(c.headline)}</h1>
      <p>${esc(c.tagline)}</p>
      ${isStore && products.length ? '<a class="btn btn-wa" href="#shop">🛒 לחנות</a>' : `<a class="btn btn-wa" href="${esc(wa)}">${esc(c.cta)}</a>`}
      <a class="btn btn-call" href="tel:+${esc(phone)}">התקשרו: ${esc(business.phone)}</a>
    </div>
    ${hero ? `<img class="hero-img" src="${esc(hero)}" alt="${esc(business.name)}">` : ''}
  </div>
</header>

${sectionsHtml}

<footer>© ${new Date().getFullYear()} ${esc(business.name)}${creditHtml()}</footer>

${isStore && products.length ? cartHtml(products, business, phone) : ''}
<a class="float-wa" href="${esc(wa)}" aria-label="וואטסאפ">
  <svg viewBox="0 0 32 32"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.2.6 4.4 1.7 6.3L3.2 29l7.3-1.9c1.8 1 3.9 1.5 5.9 1.5 7 0 12.7-5.7 12.7-12.6C29.1 8.6 23 3 16 3zm0 23.1c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.3 1.1 1.2-4.2-.3-.4c-1-1.6-1.5-3.5-1.5-5.4 0-5.8 4.8-10.5 10.6-10.5s10.6 4.7 10.6 10.5S21.8 26.1 16 26.1zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1c-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.6-1.8-1.7-2.1s0-.5.1-.6l.5-.6c.2-.2.2-.4.3-.6s0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4s-1.2 1.1-1.2 2.7 1.2 3.1 1.4 3.3 2.4 3.6 5.7 5c.8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5s.3-1.4.2-1.5c-.1-.2-.3-.3-.7-.4z"/></svg>
</a>
</body>
</html>
`;
}

export function writeSite(site) {
  const dir = path.join(sitesDir(), site.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), renderSite(site));
  // Previews of all designs, so the owner can compare and switch at any time.
  for (const d of DESIGNS) fs.writeFileSync(path.join(dir, `design-${d.id}.html`), renderSite(site, { theme: d.id, preview: true }));
  return dir;
}
