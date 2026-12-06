import fs from 'node:fs';
import path from 'node:path';
import { sitesDir } from './config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

/** Saves incoming photos into the site's folder and returns their file names. */
export function savePhotos(slug, photos, startIndex = 0) {
  const dir = path.join(sitesDir(), slug, 'img');
  fs.mkdirSync(dir, { recursive: true });
  return photos.map((p, i) => {
    const name = `photo-${startIndex + i + 1}.${EXT[p.mime] || 'jpg'}`;
    fs.writeFileSync(path.join(dir, name), p.buffer);
    return name;
  });
}

/** Israeli local number → international digits for wa.me / tel links. */
export function intlPhone(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `972${d.slice(1)}`;
  return d;
}

export function renderSite({ business, content, photos }) {
  const c = content;
  const phone = intlPhone(business.phone);
  const wa = `https://wa.me/${phone}?text=${encodeURIComponent(`היי, הגעתי מהאתר של ${business.name}`)}`;
  const hero = photos[0] ? `img/${photos[0]}` : null;
  const gallery = photos.slice(1);
  const mapUrl = business.area ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${business.name} ${business.area}`)}` : null;

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(business.name)} | ${esc(c.tagline)}</title>
<meta name="description" content="${esc(c.about)}">
<meta property="og:title" content="${esc(business.name)}">
<meta property="og:description" content="${esc(c.tagline)}">
${hero ? `<meta property="og:image" content="${esc(hero)}">` : ''}
<style>
  :root { --p: ${c.primaryColor}; --a: ${c.accentColor}; }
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
</style>
</head>
<body>
<header class="hero">
  <div class="wrap">
    <h1>${esc(c.headline)}</h1>
    <p>${esc(c.tagline)}</p>
    <a class="btn btn-wa" href="${esc(wa)}">${esc(c.cta)}</a>
    <a class="btn btn-call" href="tel:+${esc(phone)}">התקשרו: ${esc(business.phone)}</a>
  </div>
</header>

<section><div class="wrap">
  <h2>מי אנחנו</h2>
  <p>${esc(c.about)}</p>
</div></section>

${c.services?.length ? `<section style="background:#fff"><div class="wrap">
  <h2>מה אנחנו מציעים</h2>
  <div class="services">
    ${c.services.map((s) => `<div class="card"><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('\n    ')}
  </div>
</div></section>` : ''}

${gallery.length ? `<section><div class="wrap">
  <h2>גלריה</h2>
  <div class="gallery">
    ${gallery.map((p) => `<img src="img/${esc(p)}" alt="${esc(business.name)}" loading="lazy">`).join('\n    ')}
  </div>
</div></section>` : ''}

<section style="background:#fff"><div class="wrap">
  <h2>יצירת קשר</h2>
  <div class="info">
    <div class="card"><h3>טלפון</h3><p><a href="tel:+${esc(phone)}">${esc(business.phone)}</a></p></div>
    ${business.area ? `<div class="card"><h3>איפה אנחנו</h3><p>${mapUrl ? `<a href="${esc(mapUrl)}" target="_blank" rel="noopener">${esc(business.area)}</a>` : esc(business.area)}</p></div>` : ''}
    ${business.hours ? `<div class="card"><h3>שעות פעילות</h3><p>${esc(business.hours)}</p></div>` : ''}
  </div>
</div></section>

<footer>© ${new Date().getFullYear()} ${esc(business.name)}</footer>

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
  return dir;
}
