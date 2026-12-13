/**
 * Six site templates with different layouts (not just colors):
 * three for showcase sites ("אתר תדמית") and three for stores ("חנות").
 * Each template gets a prepared context from generator.renderSite and returns
 * { fonts, css, body(sectionsHtml), sections }. Colors always come from
 * --p / --a so the owner can change them in the editor.
 *
 * Layout ideas come from a survey of current small-business and shop sites:
 * contact details above the fold, one clear call to action, a numbered
 * "what we do" list, bento / masonry galleries, Dawn-style product grids,
 * food-delivery style menu rows with a sticky cart bar, and dark luxury shops.
 */

// Display order = the order customers see the sketches. `hidden` designs still render for
// sites that already use them (and in the editor), but are no longer offered as sketches.
export const SHOWCASE_DESIGNS = [
  { id: 6, name: 'גרדיאנט', desc: 'מעבר צבעים חי, כרטיסים לבנים צפים, טלפון ושעות בולטים' },
  { id: 5, name: 'סטודיו', desc: 'בהיר ונועז: אריחים צבעוניים, כותרת ענקית ופס שירותים נע' },
  { id: 4, name: 'טק', desc: 'רקע כהה עם הילות אור, כרטיסי זכוכית וכותרת בגרדיאנט' },
  { id: 1, name: 'מודרני', desc: 'תמונה גדולה במסך מלא, פרטי קשר בולטים וכפתורי חיוג קבועים' },
  { id: 3, name: 'נועז', desc: 'רקע כהה, כותרת ענקית בצבעים, גלריית פסיפס ופס נע' },
  { id: 2, name: 'אלגנטי', desc: 'גופן קלאסי, רקע שמנת, תמונה בקשת ורשימת שירותים מעוצבת', hidden: true },
  { id: 7, name: 'פרימיום', desc: 'חבילת פרימיום: סרטון מהתמונות שלך בראש האתר, כותרות ענק ותנועה בגלילה', premium: true },
];

export const STORE_DESIGNS = [
  { id: 6, name: 'גרדיאנט', desc: 'מעבר צבעים חי, כרטיסי מוצר צפים וסל קבוע' },
  { id: 5, name: 'סטודיו', desc: 'בהיר ונועז: אריחים צבעוניים, כרטיסי מוצר עם מסגרת ופס נע' },
  { id: 4, name: 'טק', desc: 'רקע כהה עם הילות אור וכרטיסי מוצר מזכוכית' },
  { id: 1, name: 'בוטיק', desc: 'חנות נקייה כמו מותגי אופנה: באנר, רשת מוצרים וסל בראש העמוד' },
  { id: 2, name: 'תפריט', desc: 'כמו אפליקציית משלוחים: שורות מוצרים עם תמונה וסל קבוע למטה' },
  { id: 3, name: 'יוקרה', desc: 'רקע כהה, גופן מעוצב, מוצר מוביל גדול ותמונות גבוהות', hidden: true },
  { id: 7, name: 'פרימיום', desc: 'חבילת פרימיום: סרטון מהמוצרים בראש החנות, כותרות ענק ותנועה בגלילה', premium: true },
];

/** Every design of the site's type (old ones included). */
export const designsFor = (siteOrType) =>
  ((typeof siteOrType === 'string' ? siteOrType : siteOrType?.business?.siteType) === 'store' ? STORE_DESIGNS : SHOWCASE_DESIGNS);
/** The designs offered to customers now (sketches, design picker). */
/** Premium designs (the premium package; free for now, may become paid later). */
export const isPremium = (siteOrType, theme) => !!designsFor(siteOrType).find((d) => d.id === Number(theme))?.premium;
export const offeredDesigns = (siteOrType) => designsFor(siteOrType).filter((d) => !d.hidden);

const font = (q) => `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${q}&display=swap">`;

const ICON = {
  phone: '<svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm.5 5v5.3l4.5 2.7-.8 1.2-5.2-3.2V7h1.5z"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M7 7V6a5 5 0 0 1 10 0v1h3l-1 14H5L4 7h3zm2 0h6V6a3 3 0 0 0-6 0v1z"/></svg>',
};

const img = (x, src, alt, cls = '') => (src ? `<img${cls ? ` class="${cls}"` : ''} src="img/${x.esc(src)}" alt="${x.esc(alt)}" loading="lazy">` : '');
const imgEager = (x, src, alt, cls = '') => (src ? `<img${cls ? ` class="${cls}"` : ''} src="img/${x.esc(src)}" alt="${x.esc(alt)}">` : '');
const price = (x, p) => x.formatPrice(p.price) || 'מחיר בטלפון';
const addBtn = (x, i, label = 'הוסף לסל', cls = 'add') => (x.isStore ? `<button class="${cls}" data-add="${i}" data-label="${x.esc(label)}" aria-label="הוסף לסל">${label}</button>` : '');
const heroCta = (x, storeLabel = 'לקנייה') => (x.isStore && x.products.length
  ? `<a class="btn btn-main" href="#shop">${storeLabel}</a>`
  : `<a class="btn btn-main" href="${x.esc(x.wa)}">${x.esc(x.c.cta)}</a>`);
const socialHtml = (x) => (x.social.length ? `<p class="social">${x.social.map((s) => `<a href="${x.esc(s.url)}" target="_blank" rel="noopener" aria-label="${s.label}">${s.icon}<span>${s.label}</span></a>`).join(' ')}</p>` : '');
const areaLink = (x) => (x.mapUrl ? `<a href="${x.esc(x.mapUrl)}" target="_blank" rel="noopener">${x.esc(x.business.area)}</a>` : x.esc(x.business.area));
const sec = (id, cls, inner) => `<section${id ? ` id="${id}"` : ''}${cls ? ` class="${cls}"` : ''}>${inner}</section>`;

/* ───────────── Showcase 1: Modern ───────────── */
const S1 = {
  fonts: font('family=Heebo:wght@400;500;700;800;900'),
  css: `
  body { font-family: "Heebo", system-ui, Arial, sans-serif; background: #f6f7f9; color: #15181d; }
  .nav { position: absolute; top: 0; right: 0; left: 0; z-index: 2; display: flex; justify-content: space-between; align-items: center; padding: 18px 22px; color: #fff; }
  .nav b { font-size: 1.15rem; font-weight: 800; }
  .nav a { color: #fff; text-decoration: none; font-weight: 700; border: 1.5px solid rgba(255,255,255,.7); border-radius: 999px; padding: 6px 14px; font-size: .9rem; }
  .hero { position: relative; min-height: 86vh; display: flex; align-items: flex-end; color: #fff; padding: 0 0 110px;
    background: var(--hero-bg); }
  .hero h1 { font-size: clamp(2.4rem, 8vw, 4.4rem); line-height: 1.05; font-weight: 900; margin: 0 0 .25em; letter-spacing: -.01em; max-width: 13em; }
  .hero p { font-size: 1.2rem; margin: 0 0 1.4em; max-width: 32em; opacity: .95; }
  .btn { display: inline-flex; align-items: center; gap: 8px; padding: .9em 1.6em; border-radius: 14px; font-weight: 800; text-decoration: none; margin: 0 0 .5em .5em; }
  .btn-main { background: var(--p); color: #fff; }
  .btn-ghost { background: rgba(255,255,255,.14); color: #fff; backdrop-filter: blur(6px); border: 1px solid rgba(255,255,255,.35); }
  .strip { position: relative; z-index: 2; margin-top: -70px; }
  .strip .box { background: #fff; border-radius: 20px; box-shadow: 0 18px 40px rgba(16,24,40,.12); display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); }
  .strip .it { display: flex; gap: 12px; align-items: center; padding: 18px 20px; border-bottom: 1px solid #eef0f3; }
  .strip .it:last-child { border-bottom: 0; }
  @media (min-width: 700px) { .strip .it { border-bottom: 0; border-left: 1px solid #eef0f3; } .strip .it:last-child { border-left: 0; } }
  .strip svg { width: 40px; height: 40px; padding: 9px; border-radius: 12px; background: color-mix(in srgb, var(--p) 12%, #fff); fill: var(--p); flex: none; }
  .strip small { display: block; color: #6b7280; font-size: .8rem; } .strip a { color: inherit; text-decoration: none; } .strip b { font-weight: 700; }
  section { padding: 64px 0; } section.alt { background: #fff; }
  h2 { font-size: clamp(1.7rem, 4.5vw, 2.4rem); font-weight: 900; margin: 0 0 .7em; letter-spacing: -.01em; }
  h2::before { content: ""; display: block; width: 36px; height: 5px; border-radius: 9px; background: var(--a); margin-bottom: 14px; }
  .lead { font-size: 1.15rem; color: #374151; max-width: 46em; }
  .svc { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; counter-reset: s; }
  .svc .card { background: #fff; border-radius: 18px; padding: 24px; box-shadow: 0 1px 3px rgba(16,24,40,.08); border: 1px solid #eef0f3; }
  section.alt .svc .card { background: #f6f7f9; box-shadow: none; }
  .svc .card::before { counter-increment: s; content: "0" counter(s); display: block; font-weight: 900; font-size: 1.6rem; color: var(--p); margin-bottom: 6px; }
  .svc h3 { margin: 0 0 .3em; font-size: 1.15rem; } .svc p { margin: 0; color: #4b5563; }
  .gal { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  @media (min-width: 760px) { .gal { grid-template-columns: repeat(3, 1fr); } }
  .gal img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 16px; display: block; }
  .info { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
  .info .card { background: #fff; border-radius: 18px; padding: 20px; border: 1px solid #eef0f3; }
  .info h3 { margin: 0 0 .3em; font-size: 1rem; color: #6b7280; font-weight: 500; } .info p { margin: 0; font-weight: 700; font-size: 1.1rem; }
  .info a { color: var(--p); }
  .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 14px; }
  .product { background: #fff; border-radius: 18px; overflow: hidden; border: 1px solid #eef0f3; display: flex; flex-direction: column; }
  .product img { width: 100%; aspect-ratio: 1; object-fit: cover; }
  .product .pb { padding: 12px 14px 14px; display: flex; flex-direction: column; flex: 1; }
  .product h3 { margin: 0 0 4px; font-size: 1.02rem; } .product p { margin: 0 0 10px; color: #6b7280; font-size: .9rem; }
  .product .row { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 6px; }
  .product .row b { color: var(--p); }
  .product .add { border: 0; border-radius: 10px; padding: 8px 12px; background: var(--p); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  footer { background: #0f1115; color: #9ca3af; text-align: center; padding: 28px 0 96px; font-size: .9rem; }
  .mbar { position: fixed; bottom: 0; right: 0; left: 0; z-index: 7; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); background: rgba(255,255,255,.94); backdrop-filter: blur(10px); border-top: 1px solid #e5e7eb; }
  .mbar a { display: flex; justify-content: center; align-items: center; gap: 6px; padding: 12px; border-radius: 12px; font-weight: 800; text-decoration: none; }
  .mbar .call { background: #111827; color: #fff; } .mbar .wa { background: #25d366; color: #fff; }
  .mbar svg { width: 18px; height: 18px; fill: currentColor; }
  .float-wa { display: none; }
  .cart-btn { bottom: 82px; }
  @media (min-width: 900px) { .mbar { display: none; } .float-wa { display: flex; } footer { padding-bottom: 28px; } .cart-btn { bottom: 18px; } }`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <h2>${x.esc(x.title('products'))}</h2>${x.secPhotos('products')}
  <div class="products">${x.products.map((p, i) => `<div class="product">${img(x, p.photo, p.name)}<div class="pb"><h3>${x.esc(p.name)}</h3>${p.desc ? `<p>${x.esc(p.desc)}</p>` : ''}<div class="row"><b>${price(x, p)}</b>${addBtn(x, i)}</div></div></div>`).join('\n  ')}</div>
</div>`) : ''),
    about: (x) => sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('about'))}</h2>${x.secPhotos('about')}
  <p class="lead">${x.esc(x.c.about)}</p>
</div>`),
    services: (x) => (x.c.services?.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('services'))}</h2>${x.secPhotos('services')}
  <div class="svc">${x.c.services.map((s) => `<div class="card"><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}
  <div class="gal">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', '', `<div class="wrap">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  <div class="info">
    <div class="card"><h3>טלפון</h3><p><a href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a></p></div>
    ${x.business.area ? `<div class="card"><h3>איפה אנחנו</h3><p>${areaLink(x)}</p></div>` : ''}
    ${x.business.hours ? `<div class="card"><h3>שעות פעילות</h3><p>${x.esc(x.business.hours)}</p></div>` : ''}
    ${x.social.length ? `<div class="card"><h3>עקבו אחרינו</h3>${socialHtml(x)}</div>` : ''}
  </div>
</div>`),
  },
  vars: (x) => `--hero-bg: ${x.hero ? `linear-gradient(180deg, rgba(0,0,0,.35) 0%, rgba(0,0,0,.15) 40%, rgba(0,0,0,.78) 100%), url('img/${x.esc(x.hero)}') center/cover` : 'linear-gradient(135deg, var(--p), #111)'};`,
  body: (x, sections) => `<nav class="nav"><b>${x.esc(x.business.name)}</b><a href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a></nav>
<header class="hero"><div class="wrap">
  <h1>${x.esc(x.c.headline)}</h1>
  <p>${x.esc(x.c.tagline)}</p>
  ${heroCta(x, '🛒 לחנות')}<a class="btn btn-ghost" href="#contact">איך מגיעים</a>
</div></header>
<div class="strip"><div class="wrap"><div class="box">
  <div class="it">${ICON.phone}<div><small>חייגו עכשיו</small><b><a href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a></b></div></div>
  ${x.business.area ? `<div class="it">${ICON.pin}<div><small>איפה אנחנו</small><b>${areaLink(x)}</b></div></div>` : ''}
  ${x.business.hours ? `<div class="it">${ICON.clock}<div><small>שעות פעילות</small><b>${x.esc(x.business.hours)}</b></div></div>` : ''}
</div></div></div>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>
<div class="mbar"><a class="call" href="tel:+${x.esc(x.phone)}">${ICON.phone}חיוג</a><a class="wa" href="${x.esc(x.wa)}">וואטסאפ</a></div>`,
};

/* ───────────── Showcase 2: Elegant ───────────── */
const S2 = {
  fonts: font('family=Frank+Ruhl+Libre:wght@400;500;700&family=Assistant:wght@400;600;700'),
  css: `
  body { font-family: "Assistant", system-ui, Arial, sans-serif; background: #f7f3ec; color: #2a2520; }
  h1, h2, h3, .serif { font-family: "Frank Ruhl Libre", "David Libre", David, Georgia, serif; font-weight: 500; }
  .top { text-align: center; padding: 22px 20px 16px; border-bottom: 1px solid #e6dccb; }
  .top b { font-family: "Frank Ruhl Libre", Georgia, serif; font-size: 1.6rem; font-weight: 700; color: var(--p); letter-spacing: .02em; }
  .top nav { margin-top: 8px; display: flex; justify-content: center; gap: 22px; font-size: .95rem; }
  .top nav a { color: #6f6455; text-decoration: none; }
  .hero { padding: 48px 0 64px; }
  .hero .wrap { display: grid; gap: 36px; align-items: center; }
  @media (min-width: 800px) { .hero .wrap { grid-template-columns: 1.05fr 1fr; } }
  .eyebrow { letter-spacing: .06em; font-size: .8rem; color: var(--a); font-weight: 700; margin: 0 0 14px; }
  .hero h1 { font-size: clamp(2.4rem, 7vw, 4rem); line-height: 1.1; margin: 0 0 .35em; color: #1f1b17; }
  .hero p { font-size: 1.2rem; color: #5c5246; margin: 0 0 1.6em; max-width: 30em; }
  .arch { width: 100%; max-width: 440px; justify-self: center; aspect-ratio: 4/5; object-fit: cover; border-radius: 999px 999px 0 0; display: block; box-shadow: 0 30px 60px -30px rgba(60,40,20,.45); }
  .btn { display: inline-block; padding: .85em 1.9em; text-decoration: none; font-weight: 700; margin: 0 0 .5em .6em; letter-spacing: .03em; }
  .btn-main { background: var(--p); color: #fff; }
  .btn-line { border: 1.5px solid #2a2520; color: #2a2520; }
  section { padding: 72px 0; } section.alt { background: #fffdf8; }
  h2 { font-size: clamp(2rem, 5vw, 2.8rem); text-align: center; margin: 0 0 .9em; color: #1f1b17; }
  h2::after { content: ""; display: block; width: 60px; height: 1.5px; background: var(--a); margin: .45em auto 0; }
  .zig { display: grid; gap: 34px; align-items: center; }
  @media (min-width: 800px) { .zig { grid-template-columns: 1fr 1fr; } }
  .zig img { width: 100%; aspect-ratio: 1; object-fit: cover; display: block; }
  .zig p { font-size: 1.2rem; line-height: 1.85; color: #4a4137; margin: 0; }
  .zig p::first-letter { font-family: "Frank Ruhl Libre", Georgia, serif; font-size: 3.4rem; float: right; line-height: .9; margin: 6px 0 0 10px; color: var(--p); }
  .list { max-width: 760px; margin: 0 auto; counter-reset: s; }
  .list .row { display: grid; grid-template-columns: 70px 1fr; gap: 16px; padding: 22px 0; border-top: 1px solid #e6dccb; }
  .list .row:last-child { border-bottom: 1px solid #e6dccb; }
  .list .row::before { counter-increment: s; content: counter(s, decimal-leading-zero); font-family: "Frank Ruhl Libre", Georgia, serif; font-size: 2rem; color: var(--a); line-height: 1; }
  .list h3 { margin: 0 0 .2em; font-size: 1.45rem; } .list p { margin: 0; color: #5c5246; }
  .masonry { columns: 2; column-gap: 12px; } @media (min-width: 800px) { .masonry { columns: 3; } }
  .masonry img { width: 100%; margin: 0 0 12px; display: block; break-inside: avoid; }
  .masonry img:nth-child(3n+1) { aspect-ratio: 3/4; object-fit: cover; } .masonry img:nth-child(3n+2) { aspect-ratio: 1; object-fit: cover; } .masonry img:nth-child(3n) { aspect-ratio: 4/5; object-fit: cover; }
  section.band, section.band.alt { background: var(--p); color: #fff; text-align: center; }
  .band h2 { color: #fff; } .band h2::after { background: #fff; opacity: .6; }
  .band .big { font-family: "Frank Ruhl Libre", Georgia, serif; font-size: clamp(2.2rem, 8vw, 3.6rem); color: #fff; text-decoration: none; display: inline-block; margin: 0 0 .3em; direction: ltr; }
  .band .meta { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 32px; opacity: .92; font-size: 1.1rem; }
  .band .meta a { color: #fff; }
  .band .social a { color: #fff; }
  .band .btn-line { border-color: #fff; color: #fff; margin-top: 18px; }
  .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 22px; }
  .product { text-align: center; }
  .product img { width: 100%; aspect-ratio: 4/5; object-fit: cover; display: block; margin-bottom: 12px; }
  .product h3 { margin: 0; font-size: 1.25rem; } .product p { margin: 4px 0; color: #6f6455; font-size: .92rem; }
  .product b { display: block; color: var(--p); margin: 6px 0; }
  .product .add { border: 1.5px solid #2a2520; background: transparent; padding: 7px 18px; font: inherit; font-weight: 700; cursor: pointer; }
  footer { background: #f7f3ec; color: #6b5f4e; text-align: center; padding: 30px 0; font-size: .9rem; border-top: 1px solid #e6dccb; }`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <h2>${x.esc(x.title('products'))}</h2>${x.secPhotos('products')}
  <div class="products">${x.products.map((p, i) => `<div class="product">${img(x, p.photo, p.name)}<h3>${x.esc(p.name)}</h3>${p.desc ? `<p>${x.esc(p.desc)}</p>` : ''}<b>${price(x, p)}</b>${addBtn(x, i)}</div>`).join('\n  ')}</div>
</div>`) : ''),
    about: (x) => sec('about', '', `<div class="wrap">
  <h2>${x.esc(x.title('about'))}</h2>${x.secPhotos('about')}
  <div class="zig">${x.gallery[0] ? img(x, x.gallery[0], x.business.name) : ''}<p>${x.esc(x.c.about)}</p></div>
</div>`),
    services: (x) => (x.c.services?.length ? sec('services', '', `<div class="wrap">
  <h2>${x.esc(x.title('services'))}</h2>${x.secPhotos('services')}
  <div class="list">${x.c.services.map((s) => `<div class="row"><div><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('gallery', '', `<div class="wrap">
  <h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}
  <div class="masonry">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', 'band', `<div class="wrap">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  <a class="big" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  <div class="meta">${x.business.area ? `<span>📍 ${areaLink(x)}</span>` : ''}${x.business.hours ? `<span>🕐 ${x.esc(x.business.hours)}</span>` : ''}</div>
  ${socialHtml(x)}
  <a class="btn btn-line" href="${x.esc(x.wa)}">כתבו לנו בוואטסאפ</a>
</div>`),
  },
  body: (x, sections) => `<div class="top"><b>${x.esc(x.business.name)}</b>
  <nav><a href="#about">אודות</a>${x.c.services?.length ? '<a href="#services">שירותים</a>' : ''}${x.gallery.length ? '<a href="#gallery">גלריה</a>' : ''}<a href="#contact">צור קשר</a></nav></div>
<header class="hero"><div class="wrap">
  <div>
    <p class="eyebrow">${x.esc(x.business.category || x.business.area || x.business.name)}</p>
    <h1>${x.esc(x.c.headline)}</h1>
    <p>${x.esc(x.c.tagline)}</p>
    ${heroCta(x, 'לקולקציה')}<a class="btn btn-line" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  </div>
  ${x.hero ? imgEager(x, x.hero, x.business.name, 'arch') : ''}
</div></header>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>`,
  // Sections alternate cream/white, but the contact band keeps its own color.
};

/* ───────────── Showcase 3: Bold ───────────── */
/**
 * Hero slideshow: the site's photos (in the owner's order, photo 1 first) take turns inside the tilted
 * frame with a slow crossfade. Pause/play button and dots (Israeli accessibility rules: anything that
 * moves by itself must be stoppable); stays on photo 1 under "reduce motion" or the a11y "stop animations".
 */
const HERO_SHOW_MAX = 8;
const heroShow = (x) => {
  if (!x.hero) return '';
  const list = [x.hero, ...x.gallery].slice(0, HERO_SHOW_MAX);
  const n = list.length;
  const alt = (i) => (n > 1 ? `${x.business.name} - תמונה ${i + 1} מתוך ${n}` : x.business.name);
  const imgs = list.map((p, i) => `<img${i ? ' aria-hidden="true"' : ' class="on"'} src="img/${x.esc(p)}" alt="${x.esc(alt(i))}"${i ? ' loading="lazy"' : ''}>`).join('');
  if (n < 2) return `<div class="tilt"><div class="frame">${imgs}</div></div>`;
  const dots = list.map((_, i) => `<button type="button" class="dot" aria-label="תמונה ${i + 1}"${i ? '' : ' aria-current="true"'}></button>`).join('');
  return `<div class="tilt" id="heroShow"><div class="frame" role="group" aria-roledescription="מצגת" aria-label="תמונות ${x.esc(x.business.name)}">${imgs}</div>
  <div class="ss">${dots}<button type="button" class="pp" aria-label="עצירת המצגת">❚❚</button></div></div>`;
};
const HERO_SHOW_JS = `
<script>
(() => {
  const box = document.getElementById('heroShow'); if (!box) return;
  const imgs = [...box.querySelectorAll('.frame img')], dots = [...box.querySelectorAll('.dot')], pp = box.querySelector('.pp');
  const root = document.documentElement;
  let at = 0, timer = null, stopped = matchMedia('(prefers-reduced-motion: reduce)').matches || root.classList.contains('a11y-still'), held = false;
  const show = (n) => {
    at = (n + imgs.length) % imgs.length;
    imgs.forEach((im, i) => { im.classList.toggle('on', i === at); if (i === at) im.removeAttribute('aria-hidden'); else im.setAttribute('aria-hidden', 'true'); });
    dots.forEach((d, i) => d.setAttribute('aria-current', i === at ? 'true' : 'false'));
  };
  const sync = () => {
    clearInterval(timer); timer = null;
    pp.textContent = stopped ? '▶' : '❚❚'; pp.setAttribute('aria-label', stopped ? 'הפעלת המצגת' : 'עצירת המצגת');
    if (!stopped && !held && !document.hidden) timer = setInterval(() => show(at + 1), 4500);
  };
  pp.onclick = () => { stopped = !stopped; sync(); };
  // The accessibility menu's "stop animations" stops the slideshow too.
  new MutationObserver(() => { if (root.classList.contains('a11y-still') && !stopped) { stopped = true; sync(); } }).observe(root, { attributes: true, attributeFilter: ['class'] });
  dots.forEach((d, i) => d.onclick = () => { show(i); sync(); });
  // Hold still while a mouse points at the photos, and while the tab is in the background.
  box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { held = true; sync(); } });
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { held = false; sync(); } });
  document.addEventListener('visibilitychange', sync);
  let sx = null;
  box.addEventListener('touchstart', (e) => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  box.addEventListener('touchend', (e) => {
    if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 40) { show(at + (dx > 0 ? 1 : -1)); sync(); } // RTL: swipe right = next
  });
  sync();
})();
</script>`;
const S3 = {
  fonts: font('family=Rubik:wght@400;500;700;900'),
  css: `
  body { font-family: "Rubik", system-ui, Arial, sans-serif; background: #0c0c10; color: #ececf1; overflow-x: hidden; }
  html { overflow-x: hidden; }
  .top { display: flex; justify-content: space-between; align-items: center; padding: 18px 22px; }
  .top b { font-weight: 900; font-size: 1.2rem; } .top a { color: #0c0c10; background: var(--a); padding: 8px 16px; border-radius: 999px; text-decoration: none; font-weight: 700; font-size: .9rem; }
  .hero { padding: 36px 0 70px; overflow: hidden; }
  .hero .wrap { display: grid; gap: 40px; align-items: center; }
  @media (min-width: 860px) { .hero .wrap { grid-template-columns: 1.2fr 1fr; } }
  .hero h1 { font-size: clamp(3rem, 12vw, 6rem); line-height: .95; font-weight: 900; letter-spacing: -.03em; margin: 0 0 .3em;
    background: linear-gradient(120deg, #fff 20%, var(--a) 55%, var(--p) 90%); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .hero p { font-size: 1.3rem; color: #b9b9c6; margin: 0 0 1.6em; max-width: 26em; }
  .tilt { position: relative; justify-self: center; width: min(100%, 420px); }
  .tilt .frame { position: relative; aspect-ratio: 4/5; border-radius: 28px; overflow: hidden; transform: rotate(-4deg); box-shadow: 0 0 0 6px #0c0c10, 0 0 0 8px var(--a), 0 40px 80px -20px color-mix(in srgb, var(--p) 60%, transparent); background: #1a1a22; }
  .tilt .frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0; transform: scale(1.08); transition: opacity 1.1s ease, transform 7s ease-out; }
  .tilt .frame img.on { opacity: 1; transform: scale(1); }
  .tilt .ss { position: absolute; bottom: -14px; left: 50%; transform: translateX(-50%); z-index: 2; display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; background: rgba(12,12,16,.82); backdrop-filter: blur(6px); }
  .tilt .ss button { border: 0; padding: 0; cursor: pointer; font: inherit; }
  .tilt .ss .dot { width: 9px; height: 9px; border-radius: 50%; background: #5a5a68; transition: width .3s, background .3s; }
  .tilt .ss .dot[aria-current="true"] { width: 22px; border-radius: 6px; background: var(--a); }
  .tilt .ss .pp { width: 30px; height: 30px; border-radius: 50%; background: #fff; color: #0c0c10; font-size: .75rem; font-weight: 900; margin-inline-start: 4px; }
  .tilt .ss button:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .tilt .frame img { transition: none; transform: none; } }
  .tilt::after { content: "★"; position: absolute; top: -18px; left: -10px; width: 74px; height: 74px; border-radius: 50%; background: var(--a); color: #0c0c10; display: grid; place-items: center; font-size: 2rem; transform: rotate(12deg); }
  .btn { display: inline-block; padding: 1em 1.8em; border-radius: 16px; font-weight: 900; text-decoration: none; margin: 0 0 .5em .5em; }
  .btn-main { background: var(--p); color: #fff; box-shadow: 0 10px 30px -8px var(--p); }
  .btn-line { border: 2px solid #fff; color: #fff; }
  .mq-wrap { overflow: hidden; padding: 14px 0; }
  .marquee { background: var(--a); color: #0c0c10; overflow: hidden; white-space: nowrap; padding: 14px 0; font-weight: 900; font-size: 1.3rem; transform: rotate(-1.5deg); margin: 10px -10px; }
  .marquee span { display: inline-block; padding-left: 100%; animation: mq 28s linear infinite; }
  .marquee i { font-style: normal; margin: 0 18px; }
  @keyframes mq { to { transform: translateX(100%); } }
  section { padding: 72px 0; } section.alt { background: #131319; }
  h2 { font-size: clamp(2.2rem, 7vw, 3.6rem); font-weight: 900; letter-spacing: -.02em; margin: 0 0 .6em; line-height: 1; }
  h2::after { content: "."; color: var(--a); }
  .lead { font-size: clamp(1.2rem, 3vw, 1.6rem); line-height: 1.6; color: #d4d4de; max-width: 34em; margin: 0; }
  .svc { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
  .svc .card { border-radius: 22px; padding: 26px; background: #1a1a22; border: 1px solid #2a2a35; transition: transform .2s; }
  .svc .card:nth-child(3n+1) { background: var(--p); border-color: transparent; color: #fff; }
  .svc .card:hover { transform: translateY(-4px); }
  .svc h3 { margin: 0 0 .3em; font-size: 1.4rem; font-weight: 900; } .svc p { margin: 0; opacity: .85; }
  .bento { display: grid; grid-template-columns: repeat(2, 1fr); grid-auto-rows: 160px; gap: 10px; }
  @media (min-width: 760px) { .bento { grid-template-columns: repeat(4, 1fr); grid-auto-rows: 200px; } }
  .bento img { width: 100%; height: 100%; object-fit: cover; border-radius: 18px; display: block; }
  .bento img:first-child { grid-column: span 2; grid-row: span 2; }
  .bento img:nth-child(4) { grid-row: span 2; }
  .cta { text-align: center; }
  .cta h2 { font-size: clamp(2.6rem, 11vw, 5.5rem); }
  .cta .big { display: inline-block; font-size: clamp(1.6rem, 6vw, 2.6rem); font-weight: 900; color: var(--a); text-decoration: none; margin-bottom: 18px; direction: ltr; }
  .cta .meta { color: #b9b9c6; margin: 0 0 22px; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 26px; } .cta .meta a { color: #fff; }
  .cta .social a { color: #fff; }
  .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
  .product { background: #1a1a22; border-radius: 20px; overflow: hidden; display: flex; flex-direction: column; }
  .product img { width: 100%; aspect-ratio: 1; object-fit: cover; }
  .product .pb { padding: 14px; display: flex; flex-direction: column; flex: 1; }
  .product h3 { margin: 0 0 4px; } .product p { margin: 0 0 10px; color: #a1a1b0; font-size: .9rem; }
  .product .row { margin-top: auto; display: flex; justify-content: space-between; align-items: center; } .product b { color: var(--a); font-size: 1.15rem; }
  .product .add { border: 0; border-radius: 12px; padding: 8px 12px; background: var(--a); color: #0c0c10; font: inherit; font-weight: 900; cursor: pointer; }
  footer { background: #000; color: #77778a; text-align: center; padding: 26px 0; font-size: .9rem; }`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <h2>${x.esc(x.title('products'))}</h2>${x.secPhotos('products')}
  <div class="products">${x.products.map((p, i) => `<div class="product">${img(x, p.photo, p.name)}<div class="pb"><h3>${x.esc(p.name)}</h3>${p.desc ? `<p>${x.esc(p.desc)}</p>` : ''}<div class="row"><b>${price(x, p)}</b>${addBtn(x, i, '+ לסל')}</div></div></div>`).join('\n  ')}</div>
</div>`) : ''),
    about: (x) => sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('about'))}</h2>${x.secPhotos('about')}
  <p class="lead">${x.esc(x.c.about)}</p>
</div>`),
    services: (x) => (x.c.services?.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('services'))}</h2>${x.secPhotos('services')}
  <div class="svc">${x.c.services.map((s) => `<div class="card"><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}
  <div class="bento">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', 'cta', `<div class="wrap">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  <a class="big" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  <div class="meta">${x.business.area ? `<span>📍 ${areaLink(x)}</span>` : ''}${x.business.hours ? `<span>🕐 ${x.esc(x.business.hours)}</span>` : ''}</div>
  ${socialHtml(x)}
  <a class="btn btn-main" href="${x.esc(x.wa)}">${x.esc(x.c.cta)}</a>
</div>`),
  },
  body: (x, sections) => {
    const words = (x.c.services || []).map((s) => s.title).filter(Boolean);
    const strip = (words.length ? words : [x.business.name, x.c.tagline]).map((w) => `<i>✦ ${x.esc(w)}</i>`).join('');
    return `<div class="top"><b>${x.esc(x.business.name)}</b><a href="tel:+${x.esc(x.phone)}">חייגו</a></div>
<header class="hero"><div class="wrap">
  <div>
    <h1>${x.esc(x.c.headline)}</h1>
    <p>${x.esc(x.c.tagline)}</p>
    ${heroCta(x, '🛒 לחנות')}<a class="btn btn-line" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  </div>
  ${heroShow(x)}
</div></header>
<div class="mq-wrap"><div class="marquee"><span>${strip}${strip}${strip}</span></div></div>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>${x.hero && x.gallery.length ? HERO_SHOW_JS : ''}`;
  },
};

/* ───────────── Store 1: Boutique (clean grid) ───────────── */
const T1 = {
  fonts: font('family=Assistant:wght@400;600;700;800'),
  css: `
  body { font-family: "Assistant", system-ui, Arial, sans-serif; background: #fff; color: #121212; }
  .ann { background: var(--p); color: #fff; text-align: center; font-size: .88rem; padding: 8px 12px; letter-spacing: .02em; }
  .head { position: sticky; top: 0; z-index: 6; background: rgba(255,255,255,.96); backdrop-filter: blur(8px); border-bottom: 1px solid #ececec; }
  .head .wrap { display: flex; justify-content: space-between; align-items: center; height: 64px; }
  .head b { font-size: 1.35rem; font-weight: 800; letter-spacing: .01em; }
  .head nav { display: flex; gap: 18px; align-items: center; } .head nav a { color: #121212; text-decoration: none; font-size: .95rem; }
  .bag { position: relative; background: none; border: 0; cursor: pointer; padding: 6px; }
  .bag svg { width: 26px; height: 26px; fill: #121212; }
  .bag span { display: none; } body.cart-has .bag span { display: grid; }
  .bag span { position: absolute; top: -2px; left: -4px; min-width: 19px; height: 19px; border-radius: 99px; background: var(--p); color: #fff; font-size: .72rem; font-weight: 700; place-items: center; padding: 0 4px; }
  .banner img { width: 100%; aspect-ratio: 4/3; object-fit: cover; display: block; }
  @media (min-width: 800px) { .banner img { aspect-ratio: 21/8; } }
  .banner .txt { text-align: center; padding: 34px 20px 10px; }
  .banner h1 { font-size: clamp(2rem, 6vw, 3.2rem); font-weight: 800; margin: 0 0 .25em; line-height: 1.1; }
  .banner p { color: #555; font-size: 1.1rem; margin: 0 0 1.4em; }
  .btn { display: inline-block; padding: .85em 2.4em; text-decoration: none; font-weight: 700; border: 1.5px solid #121212; color: #121212; margin: 0 4px 6px; }
  .btn-main { background: #121212; color: #fff; }
  section { padding: 56px 0; } section.alt { background: #f7f7f7; }
  h2 { font-size: 1.7rem; font-weight: 800; margin: 0 0 .9em; text-align: center; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 22px 12px; }
  @media (min-width: 800px) { .grid { grid-template-columns: repeat(4, 1fr); gap: 34px 18px; } }
  .product { display: flex; flex-direction: column; }
  .product .ph { background: #f3f3f3; aspect-ratio: 1; overflow: hidden; margin-bottom: 10px; }
  .product .ph img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .5s; }
  .product:hover .ph img { transform: scale(1.05); }
  .product h3 { margin: 0; font-size: 1rem; font-weight: 600; } .product p { margin: 2px 0 0; font-size: .85rem; color: #666; }
  .product b { display: block; margin: 4px 0 10px; font-weight: 700; }
  .product .add { margin-top: auto; border: 1.5px solid #121212; background: #fff; color: #121212; padding: 9px; font: inherit; font-weight: 700; cursor: pointer; width: 100%; }
  .product .add:hover { background: #121212; color: #fff; }
  .narrow { max-width: 640px; margin: 0 auto; text-align: center; color: #444; font-size: 1.1rem; }
  .perks { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 18px; text-align: center; }
  .perks h3 { margin: 0 0 .2em; font-size: 1.05rem; } .perks p { margin: 0; color: #666; font-size: .95rem; }
  .perks .card::before { content: "✓"; display: grid; place-items: center; width: 42px; height: 42px; margin: 0 auto 10px; border-radius: 50%; background: color-mix(in srgb, var(--p) 12%, #fff); color: var(--p); font-weight: 800; }
  .gal { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; } .gal img { width: 100%; aspect-ratio: 1; object-fit: cover; display: block; }
  .info { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; text-align: center; }
  .info .card { border: 1px solid #e5e5e5; padding: 18px; } .info h3 { margin: 0 0 .2em; font-size: .9rem; color: #666; font-weight: 600; } .info p { margin: 0; font-weight: 700; }
  .info a { color: #121212; }
  footer { background: #f3f3f3; color: #666; text-align: center; padding: 30px 0; font-size: .9rem; }
  .cart-btn { display: none !important; }`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <h2>${x.esc(x.title('products'))}</h2>${x.secPhotos('products')}
  <div class="grid">${x.products.map((p, i) => `<div class="product product-card"><div class="ph">${img(x, p.photo, p.name)}</div><h3>${x.esc(p.name)}</h3>${p.desc ? `<p>${x.esc(p.desc)}</p>` : ''}<b>${price(x, p)}</b>${addBtn(x, i)}</div>`).join('\n  ')}</div>
</div>`) : ''),
    about: (x) => sec('about', '', `<div class="wrap">
  <h2>${x.esc(x.title('about'))}</h2>${x.secPhotos('about')}
  <p class="narrow">${x.esc(x.c.about)}</p>
</div>`),
    services: (x) => (x.c.services?.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('services'))}</h2>${x.secPhotos('services')}
  <div class="perks">${x.c.services.map((s) => `<div class="card"><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}
  <div class="gal">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', '', `<div class="wrap">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  <div class="info">
    <div class="card"><h3>טלפון / וואטסאפ</h3><p><a href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a></p></div>
    ${x.business.area ? `<div class="card"><h3>איסוף / חנות</h3><p>${areaLink(x)}</p></div>` : ''}
    ${x.business.hours ? `<div class="card"><h3>שעות פעילות</h3><p>${x.esc(x.business.hours)}</p></div>` : ''}
    ${x.social.length ? `<div class="card"><h3>עקבו אחרינו</h3>${socialHtml(x)}</div>` : ''}
  </div>
</div>`),
  },
  body: (x, sections) => `<div class="ann">${x.isStore ? 'מזמינים באתר · אישור מהיר בוואטסאפ' : x.esc(x.c.tagline)}</div>
<div class="head"><div class="wrap"><b>${x.esc(x.business.name)}</b>
  <nav><a href="#shop">מוצרים</a><a href="#contact">צור קשר</a>${x.isStore ? `<button class="bag" data-open-cart aria-label="הסל">${ICON.bag}<span data-cart-count>0</span></button>` : ''}</nav></div></div>
<header class="banner">
  ${x.hero ? imgEager(x, x.hero, x.business.name) : ''}
  <div class="txt"><h1>${x.esc(x.c.headline)}</h1><p>${x.esc(x.c.tagline)}</p>${heroCta(x, 'לקנייה')}</div>
</header>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>`,
};

/* ───────────── Store 2: Menu (delivery-app style) ───────────── */
const T2 = {
  fonts: font('family=Rubik:wght@400;500;700;800'),
  css: `
  body { font-family: "Rubik", system-ui, Arial, sans-serif; background: #f4f5f7; color: #1b1d21; }
  .wrap { max-width: 760px; }
  .cover { height: 210px; background: var(--hero-bg); }
  @media (min-width: 800px) { .cover { height: 300px; } }
  .shop-head { background: #fff; border-radius: 22px 22px 0 0; margin-top: -24px; position: relative; padding: 0 0 18px; }
  .logo { width: 84px; height: 84px; border-radius: 50%; background: var(--p); color: #fff; display: grid; place-items: center; font-size: 2.3rem; font-weight: 800; border: 4px solid #fff; margin: -42px 0 8px; box-shadow: 0 6px 16px rgba(0,0,0,.15); }
  .shop-head h1 { font-size: 1.75rem; font-weight: 800; margin: 0; }
  .shop-head .tag { color: #5f6570; margin: 4px 0 12px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { display: inline-flex; align-items: center; gap: 5px; background: #f1f2f4; border-radius: 99px; padding: 6px 12px; font-size: .86rem; color: #333; text-decoration: none; }
  .chip svg { width: 15px; height: 15px; fill: var(--p); }
  .chip.open { background: color-mix(in srgb, #16a34a 14%, #fff); color: #11652f; font-weight: 700; }
  section { padding: 22px 0; } section.alt { background: transparent; }
  section > .wrap { background: #fff; border-radius: 20px; padding: 20px; }
  h2 { font-size: 1.35rem; font-weight: 800; margin: 0 0 .5em; }
  .rows .product { display: flex; gap: 14px; align-items: stretch; padding: 14px 0; border-bottom: 1px solid #eef0f2; }
  .rows .product:last-child { border-bottom: 0; }
  .rows .txt { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .rows h3 { margin: 0 0 3px; font-size: 1.05rem; font-weight: 700; }
  .rows p { margin: 0 0 6px; font-size: .88rem; color: #6b7079; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .rows b { margin-top: auto; font-weight: 700; }
  .rows .ph { position: relative; width: 108px; height: 108px; flex: none; }
  .rows .ph img { width: 100%; height: 100%; object-fit: cover; border-radius: 14px; display: block; }
  .rows .add { position: absolute; bottom: -6px; left: -6px; width: 36px; height: 36px; border-radius: 50%; border: 0; background: #fff; color: var(--p); font-size: 1.5rem; font-weight: 700; line-height: 1; box-shadow: 0 3px 10px rgba(0,0,0,.18); cursor: pointer; }
  .rows .product.nophoto .add { position: static; }
  .rows .product.nophoto .ph { width: auto; height: auto; align-self: center; }
  .about p { margin: 0; color: #444; }
  .svc .card { display: flex; gap: 10px; padding: 10px 0; } .svc .card::before { content: "✓"; color: var(--p); font-weight: 800; }
  .svc h3 { margin: 0; font-size: 1rem; } .svc p { margin: 2px 0 0; color: #6b7079; font-size: .9rem; }
  .gal { display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x mandatory; } .gal img { width: 70%; max-width: 260px; aspect-ratio: 4/3; object-fit: cover; border-radius: 14px; scroll-snap-align: start; flex: none; }
  .info p { margin: 6px 0; } .info a { color: var(--p); font-weight: 700; }
  footer { text-align: center; color: #5f6570; padding: 20px 0 110px; font-size: .88rem; }
  .cart-btn { display: none !important; }
  .cbar { position: fixed; bottom: 12px; right: 12px; left: 12px; z-index: 7; max-width: 736px; margin: 0 auto; display: none; justify-content: space-between; align-items: center; background: var(--p); color: #fff; border: 0; border-radius: 16px; padding: 15px 18px; font: inherit; font-weight: 800; font-size: 1.05rem; box-shadow: 0 10px 30px rgba(0,0,0,.25); cursor: pointer; }
  body.cart-has .cbar { display: flex; }
  .cbar .n { background: rgba(255,255,255,.25); border-radius: 8px; padding: 2px 9px; }
  body.cart-has .float-wa { display: none; }`,
  vars: (x) => `--hero-bg: ${x.hero ? `url('img/${x.esc(x.hero)}') center/cover` : 'linear-gradient(135deg, var(--p), var(--a))'};`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <h2>${x.esc(x.title('products'))}</h2>${x.secPhotos('products')}
  <div class="rows">${x.products.map((p, i) => `<div class="product${p.photo ? '' : ' nophoto'}"><div class="txt"><h3>${x.esc(p.name)}</h3>${p.desc ? `<p>${x.esc(p.desc)}</p>` : ''}<b>${price(x, p)}</b></div><div class="ph">${img(x, p.photo, p.name)}${addBtn(x, i, '+', 'add')}</div></div>`).join('\n  ')}</div>
</div>`) : ''),
    about: (x) => sec('', 'about', `<div class="wrap">
  <h2>${x.esc(x.title('about'))}</h2>${x.secPhotos('about')}
  <p>${x.esc(x.c.about)}</p>
</div>`),
    services: (x) => (x.c.services?.length ? sec('', 'svc', `<div class="wrap">
  <h2>${x.esc(x.title('services'))}</h2>${x.secPhotos('services')}
  ${x.c.services.map((s) => `<div class="card"><div><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div></div>`).join('')}
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}
  <div class="gal">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', 'info', `<div class="wrap">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  <p>📞 <a href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a></p>
  ${x.business.area ? `<p>📍 ${areaLink(x)}</p>` : ''}${x.business.hours ? `<p>🕐 ${x.esc(x.business.hours)}</p>` : ''}
  ${socialHtml(x)}
</div>`),
  },
  body: (x, sections) => `<div class="cover"></div>
<header class="shop-head"><div class="wrap">
  <div class="logo">${x.esc([...(x.business.name || '?').trim()][0] || '?')}</div>
  <h1>${x.esc(x.business.name)}</h1>
  <p class="tag">${x.esc(x.c.tagline)}</p>
  <div class="chips">
    ${x.business.hours ? `<span class="chip open">${ICON.clock}${x.esc(x.business.hours)}</span>` : ''}
    ${x.business.area ? `<a class="chip" href="${x.esc(x.mapUrl || '#')}" target="_blank" rel="noopener">${ICON.pin}${x.esc(x.business.area)}</a>` : ''}
    <a class="chip" href="tel:+${x.esc(x.phone)}">${ICON.phone}${x.esc(x.business.phone)}</a>
  </div>
  ${x.isStore && x.products.length ? '<a href="#shop" style="display:none">לחנות</a>' : `<p style="margin:14px 0 0"><a class="chip" style="background:var(--p);color:#fff;font-weight:700" href="${x.esc(x.wa)}">${x.esc(x.c.cta)}</a></p>`}
</div></header>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>
${x.isStore ? '<button class="cbar" data-open-cart><span>לצפייה בסל <span class="n" data-cart-count>0</span></span><span data-cart-sum></span></button>' : ''}`,
};

/* ───────────── Store 3: Luxe (dark, serif) ───────────── */
const T3 = {
  fonts: font('family=Bellefair&family=Assistant:wght@300;400;600'),
  css: `
  body { font-family: "Assistant", system-ui, Arial, sans-serif; font-weight: 300; background: #0f0e0c; color: #eee8de; }
  h1, h2, h3, .serif { font-family: "Bellefair", "Frank Ruhl Libre", Georgia, serif; font-weight: 400; }
  .head { position: absolute; top: 0; right: 0; left: 0; z-index: 3; }
  .head .wrap { display: flex; justify-content: space-between; align-items: center; height: 70px; }
  .head b { font-family: "Bellefair", Georgia, serif; font-weight: 400; font-size: 1.6rem; letter-spacing: .03em; }
  .head button, .head a { background: none; border: 0; color: #eee8de; font: inherit; font-size: .95rem; cursor: pointer; text-decoration: none; }
  .hero { min-height: 92vh; display: flex; align-items: center; justify-content: center; text-align: center; background: var(--hero-bg); padding: 90px 0 60px; }
  .hero .k { letter-spacing: .05em; font-size: .9rem; color: var(--a); margin: 0 0 18px; }
  .hero h1 { font-size: clamp(2.8rem, 10vw, 5.4rem); line-height: 1.02; margin: 0 0 .3em; }
  .hero p { font-size: 1.15rem; color: #cfc6b8; margin: 0 auto 2em; max-width: 28em; }
  .ul { display: inline-block; color: #eee8de; text-decoration: none; letter-spacing: .04em; font-size: 1rem; padding-bottom: 6px; border-bottom: 1px solid var(--a); }
  section { padding: 80px 0; } section.alt { background: #15130f; }
  h2 { font-size: clamp(2rem, 6vw, 3rem); text-align: center; margin: 0 0 1em; letter-spacing: .03em; }
  h2::after { content: ""; display: block; width: 1px; height: 34px; background: var(--a); margin: 14px auto 0; }
  .feat { display: grid; gap: 28px; align-items: center; margin-bottom: 56px; }
  @media (min-width: 800px) { .feat { grid-template-columns: 1.2fr 1fr; gap: 50px; } }
  .feat img { width: 100%; aspect-ratio: 4/5; object-fit: cover; display: block; }
  .feat .k { letter-spacing: .04em; font-size: .9rem; color: var(--a); }
  .feat h3 { font-size: clamp(2rem, 6vw, 2.8rem); margin: 8px 0 10px; } .feat p { color: #bdb4a6; margin: 0 0 14px; font-size: 1.05rem; }
  .feat b { display: block; font-weight: 400; font-size: 1.4rem; color: var(--a); margin-bottom: 22px; }
  .tall { display: grid; grid-template-columns: repeat(2, 1fr); gap: 26px 14px; }
  @media (min-width: 900px) { .tall { grid-template-columns: repeat(3, 1fr); gap: 40px 24px; } }
  .tall .product .ph { position: relative; aspect-ratio: 4/5; overflow: hidden; background: #1c1a16; }
  .tall .product img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .8s; }
  .tall .product:hover img { transform: scale(1.06); }
  .tall .product .ov { position: absolute; inset: auto 0 0 0; padding: 40px 14px 14px; background: linear-gradient(transparent, rgba(0,0,0,.75)); }
  .tall .product h3 { margin: 0; font-size: 1.35rem; } .tall .product .ov b { font-weight: 400; color: var(--a); }
  .tall .product p { color: #a79e90; font-size: .88rem; margin: 10px 0 4px; }
  .add { background: none; border: 0; border-bottom: 1px solid var(--a); color: #eee8de; font: inherit; font-size: .92rem; padding: 6px 0; margin-top: 8px; cursor: pointer; }
  .quote { max-width: 760px; margin: 0 auto; text-align: center; font-family: "Bellefair", Georgia, serif; font-size: clamp(1.4rem, 4vw, 2rem); line-height: 1.6; color: #e2dacd; }
  .svc { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); border-top: 1px solid #3a352d; }
  .svc .card { padding: 26px 20px; border-bottom: 1px solid #3a352d; text-align: center; }
  .svc h3 { margin: 0 0 6px; font-size: 1.4rem; color: var(--a); } .svc p { margin: 0; color: #bdb4a6; }
  .gal { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; } @media (min-width: 800px) { .gal { grid-template-columns: repeat(4, 1fr); } }
  .gal img { width: 100%; aspect-ratio: 3/4; object-fit: cover; display: block; filter: saturate(.9); }
  .ct { text-align: center; } .ct .big { font-family: "Bellefair", Georgia, serif; font-size: clamp(2rem, 7vw, 3rem); color: #eee8de; text-decoration: none; direction: ltr; display: inline-block; }
  .ct p { color: #bdb4a6; margin: 8px 0; } .ct a { color: #eee8de; } .ct .social a { color: var(--a); }
  footer { border-top: 1px solid #2a2620; color: #8a8275; text-align: center; padding: 28px 0; font-size: .85rem; letter-spacing: .05em; }
  .cart-btn { background: var(--a); color: #0f0e0c; border-radius: 0; }`,
  vars: (x) => `--hero-bg: ${x.hero ? `linear-gradient(rgba(10,9,7,.55), rgba(10,9,7,.75)), url('img/${x.esc(x.hero)}') center/cover` : 'radial-gradient(circle at 50% 30%, color-mix(in srgb, var(--p) 45%, #0f0e0c), #0f0e0c 70%)'};`,
  sections: {
    products: (x) => {
      if (!x.products.length) return '';
      const [f, ...rest] = x.products;
      const feat = `<div class="feat product">${img(x, f.photo || x.hero, f.name)}<div><span class="k">המומלץ שלנו</span><h3>${x.esc(f.name)}</h3>${f.desc ? `<p>${x.esc(f.desc)}</p>` : ''}<b>${price(x, f)}</b>${addBtn(x, 0, 'הוספה לסל')}</div></div>`;
      return sec('shop', '', `<div class="wrap">
  <h2>${x.esc(x.title('products'))}</h2>${x.secPhotos('products')}
  ${feat}
  ${rest.length ? `<div class="tall">${rest.map((p, j) => `<div class="product"><div class="ph">${img(x, p.photo, p.name)}<div class="ov"><h3>${x.esc(p.name)}</h3><b>${price(x, p)}</b></div></div>${p.desc ? `<p>${x.esc(p.desc)}</p>` : ''}${addBtn(x, j + 1, 'הוספה לסל')}</div>`).join('\n  ')}</div>` : ''}
</div>`);
    },
    about: (x) => sec('about', '', `<div class="wrap">
  <h2>${x.esc(x.title('about'))}</h2>${x.secPhotos('about')}
  <p class="quote">${x.esc(x.c.about)}</p>
</div>`),
    services: (x) => (x.c.services?.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('services'))}</h2>${x.secPhotos('services')}
  <div class="svc">${x.c.services.map((s) => `<div class="card"><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('', '', `<div class="wrap">
  <h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}
  <div class="gal">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', 'ct', `<div class="wrap">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  <a class="big" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  ${x.business.area ? `<p>${areaLink(x)}</p>` : ''}${x.business.hours ? `<p>${x.esc(x.business.hours)}</p>` : ''}
  ${socialHtml(x)}
  <p style="margin-top:22px"><a class="ul" href="${x.esc(x.wa)}">לשיחה בוואטסאפ</a></p>
</div>`),
  },
  body: (x, sections) => `<div class="head"><div class="wrap"><b>${x.esc(x.business.name)}</b>${x.isStore ? '<button data-open-cart>סל (<span data-cart-count>0</span>)</button>' : `<a href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>`}</div></div>
<header class="hero"><div class="wrap">
  <p class="k">${x.esc(x.business.area || x.business.category || '')}</p>
  <h1>${x.esc(x.c.headline)}</h1>
  <p>${x.esc(x.c.tagline)}</p>
  ${x.isStore && x.products.length ? '<a class="ul" href="#shop">לקולקציה</a>' : `<a class="ul" href="${x.esc(x.wa)}">${x.esc(x.c.cta)}</a>`}
</div></header>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>`,
};


/* ───────────── Modern set (Dec 2026): tech / studio / gradient ─────────────
 * Fresher, app-like looks: dark glow + glass, a bold bento studio, and a vivid gradient.
 * Shared: soft reveal on scroll (CSS only, off with reduced motion), pill buttons, big rounded photos. */
const REVEAL = `
  @supports (animation-timeline: view()) {
    @media (prefers-reduced-motion: no-preference) {
      main section .wrap > * { animation: rise linear both; animation-timeline: view(); animation-range: entry 0% entry 40%; }
      @keyframes rise { from { opacity: 0; transform: translateY(28px); } to { opacity: 1; transform: none; } }
    }
  }`;
const contactBlock = (x, btnCls = 'btn btn-main') => `<a class="big" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  <div class="meta">${x.business.area ? `<span>📍 ${areaLink(x)}</span>` : ''}${x.business.hours ? `<span>🕐 ${x.esc(x.business.hours)}</span>` : ''}</div>
  ${socialHtml(x)}
  <a class="${btnCls}" href="${x.esc(x.wa)}">${x.esc(x.c.cta)}</a>`;
const productsGrid = (x, label = '+ לסל') => `<div class="products">${x.products.map((p, i) => `<div class="product">${img(x, p.photo, p.name)}<div class="pb"><h3>${x.esc(p.name)}</h3>${p.desc ? `<p>${x.esc(p.desc)}</p>` : ''}<div class="row"><b>${price(x, p)}</b>${addBtn(x, i, label)}</div></div></div>`).join('\n  ')}</div>`;
const navLinks = (x) => `${x.isStore && x.products.length ? '<a href="#shop">מוצרים</a>' : ''}<a href="#about">אודות</a>${x.c.services?.length ? '<a href="#services">שירותים</a>' : ''}${x.gallery.length ? '<a href="#gallery">גלריה</a>' : ''}<a href="#contact">צור קשר</a>`;

/* Tech: dark, glowing color blobs, glass cards, gradient headline. */
const S4 = {
  fonts: font('family=Rubik:wght@400;500;700;800'),
  css: `
  body { font-family: "Rubik", system-ui, Arial, sans-serif; background: #07080d; color: #e8eaf2; overflow-x: hidden; }
  html { overflow-x: hidden; }
  .glow { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; -webkit-mask-image: linear-gradient(#000 55%, transparent); mask-image: linear-gradient(#000 55%, transparent); }
  .glow i { position: absolute; width: 520px; height: 520px; border-radius: 50%; filter: blur(110px); opacity: .55; }
  .glow i:nth-child(1) { background: var(--p); top: -180px; right: -140px; }
  .glow i:nth-child(2) { background: var(--a); top: 200px; left: -220px; opacity: .35; }
  .nav { position: sticky; top: 12px; z-index: 5; margin: 12px auto 0; width: min(1080px, calc(100% - 24px)); display: flex; justify-content: space-between; align-items: center; gap: 12px;
    padding: 10px 12px 10px 18px; border-radius: 999px; background: rgba(18,20,30,.72); backdrop-filter: blur(14px); border: 1px solid rgba(255,255,255,.08); }
  .nav b { font-weight: 800; font-size: 1.05rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nav nav { display: none; gap: 22px; } .nav nav a { color: #b8bccb; text-decoration: none; font-size: .95rem; }
  @media (min-width: 820px) { .nav nav { display: flex; } }
  .nav .call { background: #fff; color: #07080d; text-decoration: none; font-weight: 700; border-radius: 999px; padding: 8px 16px; font-size: .9rem; white-space: nowrap; }
  .hero { position: relative; padding: 70px 0 80px; }
  .hero .wrap { position: relative; z-index: 1; display: grid; gap: 44px; align-items: center; }
  @media (min-width: 860px) { .hero .wrap { grid-template-columns: 1.1fr 1fr; } }
  .chip { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); color: #c9cdda; font-size: .9rem; margin: 0 0 18px; }
  .chip::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 10px #22c55e; }
  .hero h1 { font-size: clamp(2.6rem, 9vw, 4.8rem); line-height: 1.02; font-weight: 800; letter-spacing: -.02em; margin: 0 0 .3em;
    background: linear-gradient(100deg, #fff 30%, color-mix(in srgb, var(--a) 70%, #fff)); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .hero p { font-size: 1.2rem; color: #aeb3c4; margin: 0 0 1.8em; max-width: 30em; line-height: 1.6; }
  .btn { display: inline-flex; align-items: center; gap: 8px; padding: .95em 1.7em; border-radius: 999px; font-weight: 700; text-decoration: none; margin: 0 0 .6em .5em; }
  .btn-main { background: var(--p); color: #fff; box-shadow: 0 10px 34px -8px var(--p); }
  .btn-ghost { background: rgba(255,255,255,.06); color: #fff; border: 1px solid rgba(255,255,255,.18); }
  .shot { position: relative; justify-self: center; width: min(100%, 460px); }
  .shot img { width: 100%; aspect-ratio: 4/5; object-fit: cover; border-radius: 30px; display: block; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 50px 100px -30px color-mix(in srgb, var(--p) 70%, transparent); }
  .shot .badge { position: absolute; bottom: 22px; right: -12px; background: rgba(15,17,26,.8); backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,.14); border-radius: 18px; padding: 12px 16px; font-size: .9rem; color: #dfe2ec; }
  .shot .badge b { display: block; font-size: 1.05rem; color: #fff; }
  section { position: relative; padding: 84px 0; } section.alt { background: #0c0e16; }
  .kicker { color: var(--a); font-weight: 700; letter-spacing: .08em; font-size: .85rem; margin: 0 0 10px; }
  h2 { font-size: clamp(2rem, 6vw, 3.2rem); font-weight: 800; letter-spacing: -.02em; margin: 0 0 .7em; line-height: 1.05; color: #fff; }
  .lead { font-size: clamp(1.15rem, 2.6vw, 1.45rem); line-height: 1.75; color: #c3c7d4; max-width: 36em; margin: 0; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
  .card { position: relative; border-radius: 24px; padding: 28px; background: linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,.02)); border: 1px solid rgba(255,255,255,.09); overflow: hidden; }
  .card::before { content: ""; position: absolute; inset: -1px; border-radius: inherit; padding: 1px; background: linear-gradient(140deg, color-mix(in srgb, var(--p) 80%, transparent), transparent 45%); -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; pointer-events: none; }
  .card .n { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; background: color-mix(in srgb, var(--p) 22%, transparent); color: #fff; font-weight: 800; margin-bottom: 18px; }
  .card h3 { margin: 0 0 .35em; font-size: 1.3rem; color: #fff; } .card p { margin: 0; color: #aeb3c4; line-height: 1.6; }
  .bento { display: grid; grid-template-columns: repeat(2, 1fr); grid-auto-rows: 170px; gap: 12px; }
  @media (min-width: 760px) { .bento { grid-template-columns: repeat(4, 1fr); grid-auto-rows: 210px; } }
  .bento img { width: 100%; height: 100%; object-fit: cover; border-radius: 22px; display: block; border: 1px solid rgba(255,255,255,.08); }
  .bento img:first-child { grid-column: span 2; grid-row: span 2; }
  .contact .box { border-radius: 32px; padding: clamp(32px, 6vw, 64px); text-align: center; background: radial-gradient(120% 140% at 100% 0%, color-mix(in srgb, var(--p) 55%, #07080d), #0e1019 60%); border: 1px solid rgba(255,255,255,.1); }
  .contact h2 { font-size: clamp(2.2rem, 8vw, 4rem); }
  .contact .big { display: inline-block; font-size: clamp(1.7rem, 6vw, 2.6rem); font-weight: 800; color: #fff; text-decoration: none; margin-bottom: 14px; direction: ltr; }
  .contact .meta { color: #c3c7d4; margin: 0 0 24px; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 26px; } .contact .meta a, .contact .social a { color: #fff; }
  .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 14px; }
  .product { border-radius: 22px; overflow: hidden; display: flex; flex-direction: column; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.09); }
  .product img { width: 100%; aspect-ratio: 1; object-fit: cover; }
  .product .pb { padding: 14px 16px 16px; display: flex; flex-direction: column; flex: 1; }
  .product h3 { margin: 0 0 4px; color: #fff; font-size: 1.1rem; } .product p { margin: 0 0 10px; color: #9ca1b3; font-size: .9rem; }
  .product .row { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 8px; } .product b { color: #fff; font-size: 1.15rem; }
  .product .add { border: 0; border-radius: 999px; padding: 8px 14px; background: var(--p); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  footer { border-top: 1px solid rgba(255,255,255,.08); color: #9a9fb0; text-align: center; padding: 28px 0; font-size: .9rem; }
  footer a { color: #c3c7d4; }${REVEAL}`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <p class="kicker">החנות</p><h2>${x.esc(x.title('products'))}</h2>${x.secPhotos('products')}
  ${productsGrid(x)}
</div>`) : ''),
    about: (x) => sec('about', '', `<div class="wrap">
  <p class="kicker">מי אנחנו</p><h2>${x.esc(x.title('about'))}</h2>${x.secPhotos('about')}
  <p class="lead">${x.esc(x.c.about)}</p>
</div>`),
    services: (x) => (x.c.services?.length ? sec('services', '', `<div class="wrap">
  <p class="kicker">מה אנחנו עושים</p><h2>${x.esc(x.title('services'))}</h2>${x.secPhotos('services')}
  <div class="grid">${x.c.services.map((s, i) => `<div class="card"><div class="n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</div><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('gallery', '', `<div class="wrap">
  <p class="kicker">עבודות</p><h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}
  <div class="bento">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', 'contact', `<div class="wrap"><div class="box">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  ${contactBlock(x)}
</div></div>`),
  },
  body: (x, sections) => `<div class="nav"><b>${x.esc(x.business.name)}</b><nav>${navLinks(x)}</nav><a class="call" href="tel:+${x.esc(x.phone)}">חייגו עכשיו</a></div>
<header class="hero"><div class="glow" aria-hidden="true"><i></i><i></i></div><div class="wrap">
  <div>
    <p class="chip">${x.esc(x.business.category && x.business.category.length <= 40 ? x.business.category : x.business.area || 'זמינים עכשיו')}</p>
    <h1>${x.esc(x.c.headline)}</h1>
    <p>${x.esc(x.c.tagline)}</p>
    ${heroCta(x, '🛒 לחנות')}<a class="btn btn-ghost" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  </div>
  ${x.hero ? `<div class="shot">${imgEager(x, x.hero, x.business.name)}<div class="badge"><b>${x.esc(x.business.name)}</b>${x.esc(x.business.area || x.c.cta)}</div></div>` : ''}
</div></header>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>`,
};

/* Studio: light, bold type, colorful bento tiles, rounded everything. */
const S5 = {
  fonts: font('family=Heebo:wght@400;500;700;800;900'),
  css: `
  body { font-family: "Heebo", system-ui, Arial, sans-serif; background: #f4f4f1; color: #111; }
  .nav { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-block: 18px; }
  .nav b { font-weight: 900; font-size: 1.25rem; letter-spacing: -.01em; display: flex; align-items: center; gap: 8px; }
  .nav b::before { content: ""; width: 14px; height: 14px; border-radius: 4px; background: var(--p); transform: rotate(45deg); }
  .nav nav { display: none; gap: 6px; background: #fff; border-radius: 999px; padding: 5px; }
  .nav nav a { color: #222; text-decoration: none; padding: 7px 14px; border-radius: 999px; font-weight: 500; font-size: .95rem; }
  .nav nav a:hover { background: #f0f0ec; }
  @media (min-width: 820px) { .nav nav { display: flex; } }
  .nav .call { background: #111; color: #fff; text-decoration: none; font-weight: 700; border-radius: 999px; padding: 10px 18px; font-size: .92rem; white-space: nowrap; }
  .hero { padding: 26px 0 40px; }
  .hero .tiles { display: grid; gap: 12px; }
  @media (min-width: 880px) { .hero .tiles { grid-template-columns: 1.25fr 1fr; grid-template-rows: auto auto; } .hero .t-photo { grid-row: span 2; } }
  .tile { border-radius: 32px; padding: clamp(26px, 4vw, 44px); position: relative; overflow: hidden; }
  .t-main { background: #fff; }
  .t-main h1 { font-size: clamp(2.6rem, 9vw, 5.2rem); line-height: .98; font-weight: 900; letter-spacing: -.035em; margin: 0 0 .3em; }
  .t-main h1 em { font-style: normal; color: var(--p); }
  .t-main p { font-size: 1.2rem; color: #444; margin: 0 0 1.6em; max-width: 28em; line-height: 1.55; }
  .t-photo { padding: 0; min-height: 340px; background: #ddd; }
  .t-photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .t-photo .tag { position: absolute; top: 18px; right: 18px; background: #fff; border-radius: 999px; padding: 8px 14px; font-weight: 700; font-size: .9rem; }
  .t-color { background: var(--p); color: #fff; display: flex; flex-direction: column; justify-content: space-between; gap: 18px; }
  .t-color .big { font-size: clamp(1.6rem, 5vw, 2.3rem); font-weight: 900; color: #fff; text-decoration: none; direction: ltr; text-align: right; }
  .t-color small { opacity: .9; font-size: 1rem; }
  .btn { display: inline-flex; align-items: center; gap: 8px; padding: .95em 1.7em; border-radius: 999px; font-weight: 700; text-decoration: none; margin: 0 0 .6em .5em; }
  .btn-main { background: #111; color: #fff; }
  .btn-line { background: transparent; color: #111; border: 2px solid #111; }
  .ticker { overflow: hidden; white-space: nowrap; padding: 18px 0; border-block: 2px solid #111; margin: 26px 0 0; font-weight: 900; font-size: clamp(1.3rem, 4vw, 2rem); }
  .ticker span { display: inline-block; animation: tk 30s linear infinite; }
  .ticker i { font-style: normal; margin: 0 22px; } .ticker i::after { content: "✺"; color: var(--p); margin-right: 44px; }
  @keyframes tk { to { transform: translateX(50%); } }
  @media (prefers-reduced-motion: reduce) { .ticker span { animation: none; } }
  section { padding: 72px 0; } section.alt { background: #fff; }
  h2 { font-size: clamp(2.2rem, 7vw, 3.8rem); font-weight: 900; letter-spacing: -.03em; margin: 0 0 .6em; line-height: 1; }
  .about { display: grid; gap: 28px; align-items: center; }
  @media (min-width: 820px) { .about { grid-template-columns: 1fr 1.2fr; } }
  .about img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 32px; display: block; }
  .lead { font-size: clamp(1.2rem, 2.8vw, 1.55rem); line-height: 1.7; color: #222; margin: 0; }
  .svc { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
  .svc .s { border-radius: 28px; padding: 28px; background: #fff; border: 2px solid #111; display: flex; flex-direction: column; gap: 6px; min-height: 180px; }
  section.alt .svc .s { background: #f4f4f1; }
  .svc .s:nth-child(3n+1), section.alt .svc .s:nth-child(3n+1) { background: var(--p); color: #fff; border-color: var(--p); }
  .svc .s:nth-child(3n+2), section.alt .svc .s:nth-child(3n+2) { background: color-mix(in srgb, var(--a) 30%, #fff); }
  .svc h3 { margin: auto 0 .2em; font-size: 1.45rem; font-weight: 900; } .svc p { margin: 0; opacity: .85; line-height: 1.55; }
  .svc .ar { font-size: 1.6rem; font-weight: 900; }
  .bento { display: grid; grid-template-columns: repeat(2, 1fr); grid-auto-rows: 180px; gap: 12px; }
  @media (min-width: 760px) { .bento { grid-template-columns: repeat(3, 1fr); grid-auto-rows: 240px; } .bento img:nth-child(4n+1) { grid-row: span 2; } }
  .bento img { width: 100%; height: 100%; object-fit: cover; border-radius: 28px; display: block; }
  .contact .box { background: #111; color: #fff; border-radius: 36px; padding: clamp(32px, 6vw, 64px); }
  .contact h2 { color: #fff; font-size: clamp(2.4rem, 9vw, 4.6rem); }
  .contact .big { display: inline-block; font-size: clamp(1.7rem, 6vw, 2.8rem); font-weight: 900; color: #fff; text-decoration: none; margin-bottom: 12px; direction: ltr; }
  .contact .meta { color: #d4d4d4; margin: 0 0 22px; display: flex; flex-wrap: wrap; gap: 8px 26px; } .contact .meta a, .contact .social a { color: #fff; }
  .contact .btn-main { background: var(--p); }
  .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 12px; }
  .product { border-radius: 26px; overflow: hidden; display: flex; flex-direction: column; background: #fff; border: 2px solid #111; }
  section.alt .product { background: #f4f4f1; }
  .product img { width: 100%; aspect-ratio: 1; object-fit: cover; border-bottom: 2px solid #111; }
  .product .pb { padding: 14px 16px 16px; display: flex; flex-direction: column; flex: 1; }
  .product h3 { margin: 0 0 4px; font-weight: 900; } .product p { margin: 0 0 10px; color: #555; font-size: .9rem; }
  .product .row { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 8px; } .product b { font-size: 1.2rem; font-weight: 900; }
  .product .add { border: 0; border-radius: 999px; padding: 9px 14px; background: #111; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  footer { color: #555; text-align: center; padding: 28px 0; font-size: .9rem; }${REVEAL}`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <h2>${x.esc(x.title('products'))}</h2>${x.secPhotos('products')}
  ${productsGrid(x)}
</div>`) : ''),
    about: (x) => sec('about', '', `<div class="wrap">
  <div class="about">${x.gallery[0] ? img(x, x.gallery[0], x.business.name) : ''}<div><h2>${x.esc(x.title('about'))}</h2>${x.secPhotos('about')}<p class="lead">${x.esc(x.c.about)}</p></div></div>
</div>`),
    services: (x) => (x.c.services?.length ? sec('services', '', `<div class="wrap">
  <h2>${x.esc(x.title('services'))}</h2>${x.secPhotos('services')}
  <div class="svc">${x.c.services.map((s) => `<div class="s"><span class="ar" aria-hidden="true">↙</span><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('gallery', '', `<div class="wrap">
  <h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}
  <div class="bento">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', 'contact', `<div class="wrap"><div class="box">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  ${contactBlock(x)}
</div></div>`),
  },
  body: (x, sections) => {
    const h = x.esc(x.c.headline).split(' ');
    const head = h.length > 2 ? `${h.slice(0, -1).join(' ')} <em>${h.at(-1)}</em>` : h.join(' ');
    const words = (x.c.services || []).map((s) => s.title).filter(Boolean);
    const strip = (words.length ? words : [x.business.name, x.c.tagline]).map((w) => `<i>${x.esc(w)}</i>`).join('');
    return `<div class="wrap nav"><b>${x.esc(x.business.name)}</b><nav>${navLinks(x)}</nav><a class="call" href="tel:+${x.esc(x.phone)}">חייגו</a></div>
<header class="hero"><div class="wrap"><div class="tiles">
  <div class="tile t-main"><h1>${head}</h1><p>${x.esc(x.c.tagline)}</p>${heroCta(x, '🛒 לחנות')}</div>
  ${x.hero ? `<div class="tile t-photo">${imgEager(x, x.hero, x.business.name)}${x.business.area ? `<span class="tag">📍 ${x.esc(x.business.area)}</span>` : ''}</div>` : ''}
  <div class="tile t-color"><small>דברו איתנו</small><a class="big" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>${x.business.hours ? `<small>🕐 ${x.esc(x.business.hours)}</small>` : ''}</div>
</div></div>
<div class="ticker" aria-hidden="true"><span>${strip}${strip}${strip}${strip}</span></div></header>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>`;
  },
};

/* Gradient: vivid color hero, floating white cards, curved edge, numbered steps. */
const S6 = {
  fonts: font('family=Assistant:wght@400;600;700;800'),
  vars: () => '--grad: linear-gradient(135deg, var(--p), var(--a)); --grad: linear-gradient(135deg in oklch, var(--p), var(--a));',
  css: `
  body { font-family: "Assistant", system-ui, Arial, sans-serif; background: #f7f8fc; color: #141824; }
  .hero { position: relative; background: var(--grad); color: #fff; padding: 0 0 120px; clip-path: ellipse(140% 100% at 50% 0%); overflow: hidden; }
  .hero::before { content: ""; position: absolute; inset: 0; background: radial-gradient(60% 50% at 15% 20%, rgba(255,255,255,.25), transparent 60%), radial-gradient(40% 40% at 90% 80%, rgba(0,0,0,.18), transparent 70%); }
  .hero::after { content: ""; position: absolute; inset: 0; background: rgba(10,12,30,.3); pointer-events: none; }
  .hero > * { position: relative; z-index: 1; }
  .nav { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-block: 20px; }
  .nav b { font-weight: 800; font-size: 1.2rem; }
  .nav nav { display: none; gap: 22px; } .nav nav a { color: #fff; text-decoration: none; font-weight: 600; }
  @media (min-width: 820px) { .nav nav { display: flex; } }
  .nav .call { background: rgba(255,255,255,.18); border: 1px solid rgba(255,255,255,.45); color: #fff; text-decoration: none; font-weight: 700; border-radius: 999px; padding: 8px 16px; backdrop-filter: blur(8px); white-space: nowrap; }
  .hero .in { display: grid; gap: 40px; align-items: center; padding-top: 30px; }
  @media (min-width: 860px) { .hero .in { grid-template-columns: 1.1fr 1fr; } }
  .hero h1 { font-size: clamp(2.6rem, 9vw, 4.6rem); line-height: 1.02; font-weight: 800; letter-spacing: -.02em; margin: 0 0 .3em; text-shadow: 0 2px 24px rgba(0,0,0,.25); }
  .hero p { font-size: 1.25rem; margin: 0 0 1.7em; max-width: 30em; line-height: 1.55; }
  .btn { display: inline-flex; align-items: center; gap: 8px; padding: .95em 1.8em; border-radius: 999px; font-weight: 800; text-decoration: none; margin: 0 0 .6em .5em; }
  .hero .btn-main { background: #fff; color: #141824; box-shadow: 0 14px 30px -10px rgba(0,0,0,.4); }
  .btn-ghost { color: #fff; border: 2px solid rgba(255,255,255,.75); }
  .stack { position: relative; justify-self: center; width: min(100%, 440px); }
  .stack img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 36px; display: block; border: 6px solid rgba(255,255,255,.9); box-shadow: 0 40px 80px -30px rgba(0,0,0,.55); }
  @media (min-width: 860px) { .stack img { transform: rotate(2.5deg); } }
  .stack .pill { position: absolute; left: -10px; bottom: 26px; background: #fff; color: #141824; border-radius: 20px; padding: 12px 16px; box-shadow: 0 20px 40px -14px rgba(0,0,0,.35); font-weight: 700; display: flex; gap: 10px; align-items: center; }
  .stack .pill svg { width: 34px; height: 34px; padding: 7px; border-radius: 12px; background: var(--grad); fill: #fff; }
  .float { position: relative; z-index: 2; margin-top: -70px; }
  .float .row { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
  .float .it { background: #fff; border-radius: 22px; padding: 18px 20px; box-shadow: 0 20px 44px -22px rgba(20,24,36,.35); display: flex; gap: 12px; align-items: center; }
  .float .it svg { width: 40px; height: 40px; padding: 9px; border-radius: 14px; background: var(--grad); fill: #fff; flex: none; }
  .float .it a { color: inherit; } .float .it small { display: block; color: #5b6275; }
  section { padding: 80px 0; } section.alt { background: #fff; }
  h2 { font-size: clamp(2rem, 6vw, 3.2rem); font-weight: 800; letter-spacing: -.02em; margin: 0 0 .7em; line-height: 1.05; }
  h2 span { background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .lead { font-size: clamp(1.15rem, 2.6vw, 1.45rem); line-height: 1.75; color: #3a4152; max-width: 36em; margin: 0; }
  .steps { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); counter-reset: st; }
  .steps .st { background: #fff; border-radius: 26px; padding: 28px; box-shadow: 0 18px 40px -26px rgba(20,24,36,.4); border: 1px solid #edf0f6; }
  section.alt .steps .st { background: #f7f8fc; }
  .steps .st::before { counter-increment: st; content: counter(st); display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; background: var(--grad); color: #fff; font-weight: 800; font-size: 1.2rem; margin-bottom: 16px; }
  .steps h3 { margin: 0 0 .3em; font-size: 1.35rem; } .steps p { margin: 0; color: #4b5266; line-height: 1.6; }
  .gal { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
  @media (min-width: 760px) { .gal { grid-template-columns: repeat(3, 1fr); } }
  .gal img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 26px; display: block; transition: transform .3s; }
  .gal img:hover { transform: scale(1.02) rotate(-.5deg); }
  .contact .box { border-radius: 36px; padding: clamp(32px, 6vw, 64px); background: var(--grad); color: #fff; text-align: center; position: relative; overflow: hidden; }
  .contact .box::after { content: ""; position: absolute; inset: 0; background: rgba(0,0,0,.28); }
  .contact .box > * { position: relative; z-index: 1; }
  .contact h2 { color: #fff; font-size: clamp(2.2rem, 8vw, 4rem); }
  .contact .big { display: inline-block; font-size: clamp(1.7rem, 6vw, 2.7rem); font-weight: 800; color: #fff; text-decoration: none; margin-bottom: 12px; direction: ltr; }
  .contact .meta { margin: 0 0 22px; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 26px; } .contact .meta a, .contact .social a { color: #fff; }
  .contact .btn-main { background: #fff; color: #141824; }
  .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 14px; }
  .product { border-radius: 24px; overflow: hidden; display: flex; flex-direction: column; background: #fff; box-shadow: 0 18px 40px -26px rgba(20,24,36,.45); }
  .product img { width: 100%; aspect-ratio: 1; object-fit: cover; }
  .product .pb { padding: 14px 16px 16px; display: flex; flex-direction: column; flex: 1; }
  .product h3 { margin: 0 0 4px; } .product p { margin: 0 0 10px; color: #5b6275; font-size: .9rem; }
  .product .row { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 8px; } .product b { font-size: 1.2rem; font-weight: 800; }
  .product .add { border: 0; border-radius: 999px; padding: 9px 14px; background: var(--p); color: #fff; font: inherit; font-weight: 800; cursor: pointer; }
  footer { color: #5b6275; text-align: center; padding: 28px 0; font-size: .9rem; }${REVEAL}`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <h2><span>${x.esc(x.title('products'))}</span></h2>${x.secPhotos('products')}
  ${productsGrid(x)}
</div>`) : ''),
    about: (x) => sec('about', '', `<div class="wrap">
  <h2><span>${x.esc(x.title('about'))}</span></h2>${x.secPhotos('about')}
  <p class="lead">${x.esc(x.c.about)}</p>
</div>`),
    services: (x) => (x.c.services?.length ? sec('services', '', `<div class="wrap">
  <h2><span>${x.esc(x.title('services'))}</span></h2>${x.secPhotos('services')}
  <div class="steps">${x.c.services.map((s) => `<div class="st"><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('gallery', '', `<div class="wrap">
  <h2><span>${x.esc(x.title('gallery'))}</span></h2>${x.secPhotos('gallery')}
  <div class="gal">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
</div>`) : ''),
    contact: (x) => sec('contact', 'contact', `<div class="wrap"><div class="box">
  <h2>${x.esc(x.title('contact'))}</h2>${x.secPhotos('contact')}
  ${contactBlock(x)}
</div></div>`),
  },
  body: (x, sections) => `<header class="hero"><div class="wrap nav"><b>${x.esc(x.business.name)}</b><nav>${navLinks(x)}</nav><a class="call" href="tel:+${x.esc(x.phone)}">חייגו</a></div>
<div class="wrap in">
  <div>
    <h1>${x.esc(x.c.headline)}</h1>
    <p>${x.esc(x.c.tagline)}</p>
    ${heroCta(x, '🛒 לחנות')}<a class="btn btn-ghost" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  </div>
  ${x.hero ? `<div class="stack">${imgEager(x, x.hero, x.business.name)}<div class="pill">${ICON.phone}<span>${x.esc(x.business.phone)}</span></div></div>` : ''}
</div></header>
<div class="wrap float"><div class="row">
  <div class="it">${ICON.phone}<div><small>טלפון</small><a href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a></div></div>
  ${x.business.area ? `<div class="it">${ICON.pin}<div><small>איפה</small>${areaLink(x)}</div></div>` : ''}
  ${x.business.hours ? `<div class="it">${ICON.clock}<div><small>שעות</small>${x.esc(x.business.hours)}</div></div>` : ''}
</div></div>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>`,
};

/* ───────────── Premium (Dec 2026): Apple-inspired ─────────────
 * Original design in the spirit of big product launch pages: white and soft-gray bands, a sticky frosted
 * bar, huge tight headlines, the promo clip (or hero photo) in a wide rounded stage that grows as you
 * scroll, a statement paragraph that lights up word by word, a black band of service tiles and a
 * swipeable photo rail. Motion is CSS scroll-driven where supported, an IntersectionObserver reveal
 * everywhere else, and switched off with reduced motion. The premium package (free for now). */
const S7 = {
  fonts: font('family=Heebo:wght@300;400;500;600;700;800;900'),
  css: `
  body { font-family: "Heebo", -apple-system, system-ui, Arial, sans-serif; background: #fff; color: #1d1d1f; letter-spacing: -.005em; overflow-x: hidden; }
  html { overflow-x: hidden; scroll-behavior: smooth; }
  .bar { position: sticky; top: 0; z-index: 9; background: rgba(251,251,253,.78); backdrop-filter: saturate(180%) blur(20px); -webkit-backdrop-filter: saturate(180%) blur(20px); border-bottom: 1px solid rgba(0,0,0,.08); }
  .bar .wrap { display: flex; align-items: center; justify-content: space-between; gap: 16px; height: 52px; }
  .bar b { font-weight: 700; font-size: 1.05rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bar nav { display: none; gap: 26px; } .bar nav a { color: #424245; text-decoration: none; font-size: .88rem; }
  @media (min-width: 820px) { .bar nav { display: flex; } }
  .bar .go { background: var(--p); color: #fff; text-decoration: none; font-size: .85rem; font-weight: 600; border-radius: 999px; padding: 5px 14px; white-space: nowrap; }
  .hero { text-align: center; padding: clamp(48px, 9vw, 110px) 0 0; background: #fff; }
  .eyebrow { margin: 0 0 6px; font-size: clamp(1.05rem, 2.4vw, 1.4rem); font-weight: 600; color: var(--p); }
  .hero h1 { font-size: clamp(2.7rem, 9vw, 6rem); line-height: 1.03; font-weight: 800; letter-spacing: -.03em; margin: 0 auto .22em; max-width: 12em; }
  .hero .sub { font-size: clamp(1.15rem, 2.8vw, 1.75rem); line-height: 1.35; color: #6e6e73; font-weight: 500; margin: 0 auto 1.1em; max-width: 26em; }
  .ctas { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 14px 26px; margin-bottom: clamp(36px, 6vw, 64px); }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: .78em 1.5em; border-radius: 999px; font-weight: 600; font-size: 1.05rem; text-decoration: none; }
  .btn-main { background: var(--p); color: #fff; }
  .more { color: var(--p); text-decoration: none; font-size: 1.1rem; font-weight: 500; } .more::after { content: " ‹"; }
  .more:hover, .btn:hover { opacity: .88; }
  .stage { position: relative; width: min(1180px, calc(100% - 24px)); margin: 0 auto; border-radius: clamp(22px, 3vw, 34px); overflow: hidden; background: #000; aspect-ratio: 4/5; transform-origin: 50% 0; }
  @media (min-width: 700px) { .stage { aspect-ratio: 16/9; } }
  .stage video, .stage > img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .stage .shade { position: absolute; inset: auto 0 0 0; height: 40%; background: linear-gradient(transparent, rgba(0,0,0,.55)); pointer-events: none; }
  .stage .cap { position: absolute; bottom: clamp(16px, 3vw, 30px); right: clamp(18px, 3vw, 34px); color: #fff; text-align: right; font-weight: 600; font-size: clamp(1rem, 2.2vw, 1.35rem); text-shadow: 0 1px 12px rgba(0,0,0,.35); }
  .stage .cap small { display: block; font-weight: 400; opacity: .85; font-size: .8em; }
  .pp { position: absolute; bottom: clamp(14px, 3vw, 26px); left: clamp(14px, 3vw, 26px); width: 40px; height: 40px; border-radius: 50%; border: 0; background: rgba(255,255,255,.22); backdrop-filter: blur(10px); color: #fff; font-size: 14px; cursor: pointer; display: grid; place-items: center; }
  .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); width: min(1180px, calc(100% - 24px)); margin: 0 auto; padding: 30px 0 10px; text-align: center; }
  .facts div { padding: 14px 6px; } .facts small { display: block; color: #6e6e73; font-size: .9rem; } .facts b, .facts a { font-size: clamp(1rem, 3.6vw, 1.2rem); font-weight: 700; color: #1d1d1f; text-decoration: none; }
  section { padding: clamp(70px, 11vw, 130px) 0; background: #fff; } section.alt { background: #f5f5f7; }
  section.dark { background: #000; color: #f5f5f7; }
  h2 { font-size: clamp(2.2rem, 6.5vw, 4rem); line-height: 1.06; font-weight: 800; letter-spacing: -.03em; margin: 0 0 .55em; }
  .center { text-align: center; } .center h2 { margin-inline: auto; max-width: 14em; }
  .kick { color: #6e6e73; font-weight: 600; font-size: clamp(1rem, 2vw, 1.2rem); margin: 0 0 8px; } .dark .kick { color: #86868b; }
  .statement { font-size: clamp(1.6rem, 4.4vw, 3rem); line-height: 1.28; font-weight: 700; letter-spacing: -.02em; margin: 0; max-width: 24em; }
  .tiles { display: grid; grid-template-columns: 1fr; gap: 18px; text-align: right; }
  @media (min-width: 700px) { .tiles { grid-template-columns: repeat(2, 1fr); } .tiles.c3 { grid-template-columns: repeat(3, 1fr); } }
  .tile { background: #161617; border-radius: 28px; padding: clamp(26px, 4vw, 40px); min-height: 220px; display: flex; flex-direction: column; }
  .tile .num { font-size: clamp(2.6rem, 6vw, 3.6rem); font-weight: 800; line-height: 1; letter-spacing: -.04em; margin-bottom: auto; padding-bottom: 26px;
    background: linear-gradient(120deg, var(--p), var(--a)); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .tile h3 { margin: 0 0 .3em; font-size: 1.45rem; letter-spacing: -.01em; color: #f5f5f7; } .tile p { margin: 0; color: #a1a1a6; font-size: 1.05rem; line-height: 1.55; }
  .rail-wrap { position: relative; }
  .rail { display: flex; gap: 18px; overflow-x: auto; scroll-snap-type: x mandatory; padding: 6px max(20px, calc((100% - 1080px) / 2 + 20px)) 18px; scrollbar-width: none; }
  .rail::-webkit-scrollbar { display: none; }
  .rail img { flex: none; width: min(78vw, 760px); aspect-ratio: 4/3; object-fit: cover; border-radius: 28px; scroll-snap-align: center; display: block; }
  .rail-nav { display: flex; justify-content: center; gap: 12px; margin-top: 18px; }
  .rail-nav button { width: 44px; height: 44px; border-radius: 50%; border: 0; background: #e8e8ed; color: #1d1d1f; font-size: 20px; cursor: pointer; }
  .alt .rail-nav button { background: #fff; }
  .contact { text-align: center; }
  .contact .big { display: inline-block; direction: ltr; font-size: clamp(2.4rem, 8vw, 5rem); font-weight: 800; letter-spacing: -.03em; color: #1d1d1f; text-decoration: none; margin: 0 0 12px; }
  .contact .meta { color: #6e6e73; font-size: 1.1rem; margin: 0 0 26px; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 26px; } .contact .meta a { color: var(--p); }
  .contact .social { margin: 0 0 22px; }
  .products { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 18px; text-align: right; }
  .product { background: #fff; border-radius: 26px; overflow: hidden; display: flex; flex-direction: column; }
  section:not(.alt) .product { background: #f5f5f7; }
  .product img { width: 100%; aspect-ratio: 1; object-fit: cover; }
  .product .pb { padding: 18px 20px 20px; display: flex; flex-direction: column; flex: 1; }
  .product h3 { margin: 0 0 4px; font-size: 1.2rem; } .product p { margin: 0 0 12px; color: #6e6e73; font-size: .95rem; }
  .product .row { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 8px; } .product b { font-size: 1.15rem; font-weight: 700; }
  .product .add { border: 0; border-radius: 999px; padding: 8px 16px; background: var(--p); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  footer { background: #f5f5f7; color: #6e6e73; text-align: center; padding: 26px 0; font-size: .85rem; border-top: 1px solid #e8e8ed; } footer a { color: #424245; }
  /* Motion: reveal (works everywhere, only when JS is on) + scroll-driven extras where supported. */
  @media (prefers-reduced-motion: no-preference) {
    .js .rv { opacity: 0; transform: translateY(40px); transition: opacity 1s cubic-bezier(.2,.7,.2,1), transform 1s cubic-bezier(.2,.7,.2,1); }
    .js .rv.in { opacity: 1; transform: none; }
    .js .tiles .tile.rv:nth-child(2) { transition-delay: .12s; } .js .tiles .tile.rv:nth-child(3) { transition-delay: .24s; } .js .tiles .tile.rv:nth-child(4) { transition-delay: .36s; }
    @supports (animation-timeline: view()) {
      .stage { animation: grow linear both; animation-timeline: view(); animation-range: entry 10% cover 45%; }
      @keyframes grow { from { transform: scale(.9); border-radius: 44px; } to { transform: scale(1); } }
      .statement .w { animation: lit linear both; animation-timeline: view(); animation-range: cover 18% cover 42%; }
      @keyframes lit { from { color: #c7c7cc; } to { color: #1d1d1f; } }
      .rail img { animation: pz linear both; animation-timeline: view(inline); }
      @keyframes pz { 0% { transform: scale(.92); opacity: .6; } 50% { transform: scale(1); opacity: 1; } 100% { transform: scale(.92); opacity: .6; } }
    }
  }`,
  sections: {
    products: (x) => (x.products.length ? sec('shop', '', `<div class="wrap">
  <div class="center rv"><p class="kick">החנות</p><h2>${x.esc(x.title('products'))}</h2></div>${x.secPhotos('products')}
  <div class="products rv">${x.products.map((p, i) => `<div class="product">${img(x, p.photo, p.name)}<div class="pb"><h3>${x.esc(p.name)}</h3>${p.desc ? `<p>${x.esc(p.desc)}</p>` : ''}<div class="row"><b>${price(x, p)}</b>${addBtn(x, i, 'הוספה')}</div></div></div>`).join('\n  ')}</div>
</div>`) : ''),
    about: (x) => sec('about', '', `<div class="wrap">
  <p class="kick rv">${x.esc(x.title('about'))}</p>${x.secPhotos('about')}
  <p class="statement rv">${String(x.c.about || '').split(/\s+/).filter(Boolean).map((w) => `<span class="w">${x.esc(w)}</span>`).join(' ')}</p>
</div>`),
    services: (x) => (x.c.services?.length ? sec('services', 'dark', `<div class="wrap">
  <div class="center rv"><p class="kick">מה אנחנו עושים</p><h2>${x.esc(x.title('services'))}</h2></div>${x.secPhotos('services')}
  <div class="tiles${x.c.services.length % 3 === 0 ? ' c3' : ''}">${x.c.services.map((s, i) => `<div class="tile rv"><div class="num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</div><h3>${x.esc(s.title)}</h3><p>${x.esc(s.text)}</p></div>`).join('')}</div>
</div>`) : ''),
    gallery: (x) => (x.gallery.length ? sec('gallery', '', `<div class="wrap center rv"><p class="kick">מקרוב</p><h2>${x.esc(x.title('gallery'))}</h2>${x.secPhotos('gallery')}</div>
  <div class="rail-wrap"><div class="rail" id="rail" tabindex="0" aria-label="גלריית תמונות">${x.gallery.map((p) => img(x, p, x.business.name)).join('')}</div>
  ${x.gallery.length > 1 ? '<div class="rail-nav"><button type="button" data-rail="1" aria-label="התמונה הקודמת">›</button><button type="button" data-rail="-1" aria-label="התמונה הבאה">‹</button></div>' : ''}</div>`) : ''),
    contact: (x) => sec('contact', 'contact', `<div class="wrap rv">
  <p class="kick">${x.esc(x.title('contact'))}</p>${x.secPhotos('contact')}
  <h2>${x.esc(x.c.cta)}</h2>
  <a class="big" href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a>
  <div class="meta">${x.business.area ? `<span>📍 ${areaLink(x)}</span>` : ''}${x.business.hours ? `<span>🕐 ${x.esc(x.business.hours)}</span>` : ''}</div>
  ${socialHtml(x)}
  <a class="btn btn-main" href="${x.esc(x.wa)}">שלחו הודעה בוואטסאפ</a>
</div>`),
  },
  body: (x, sections) => `<div class="bar"><div class="wrap"><b>${x.esc(x.business.name)}</b><nav>${navLinks(x)}</nav><a class="go" href="${x.isStore && x.products.length ? '#shop' : x.esc(x.wa)}">${x.isStore && x.products.length ? 'לקנייה' : 'דברו איתנו'}</a></div></div>
<header class="hero">
  <div class="wrap">
    ${x.business.category && x.business.category.length <= 40 ? `<p class="eyebrow">${x.esc(x.business.category)}</p>` : ''}
    <h1>${x.esc(x.c.headline)}</h1>
    <p class="sub">${x.esc(x.c.tagline)}</p>
    <div class="ctas">${heroCta(x, 'לקנייה')}<a class="more" href="tel:+${x.esc(x.phone)}">או התקשרו ${x.esc(x.business.phone)}</a></div>
  </div>
  ${x.promo ? `<div class="stage"><video id="promo" src="img/${x.esc(x.promo.file)}" poster="img/${x.esc(x.promo.poster)}" data-tall="img/${x.esc(x.promo.tall)}" data-tall-poster="img/${x.esc(x.promo.tallPoster)}" muted loop playsinline preload="metadata" aria-label="סרטון תמונות של ${x.esc(x.business.name)}"></video><div class="shade"></div><div class="cap">${x.esc(x.business.name)}${x.business.area ? `<small>${x.esc(x.business.area)}</small>` : ''}</div><button class="pp" id="pp" type="button" aria-label="עצירת הסרטון">❚❚</button></div>`
    : x.hero ? `<div class="stage">${imgEager(x, x.hero, x.business.name)}<div class="shade"></div><div class="cap">${x.esc(x.business.name)}${x.business.area ? `<small>${x.esc(x.business.area)}</small>` : ''}</div></div>` : ''}
  <div class="facts">
    <div><small>טלפון</small><a href="tel:+${x.esc(x.phone)}">${x.esc(x.business.phone)}</a></div>
    ${x.business.area ? `<div><small>איפה</small><b>${areaLink(x)}</b></div>` : ''}
    ${x.business.hours ? `<div><small>שעות</small><b>${x.esc(x.business.hours)}</b></div>` : ''}
  </div>
</header>
${sections}
<footer>© ${x.year} ${x.esc(x.business.name)}${x.credit}</footer>
<script>
(() => {
  document.documentElement.classList.add('js');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const els = document.querySelectorAll('.rv');
  if (still || !('IntersectionObserver' in window)) els.forEach((e) => e.classList.add('in'));
  else { const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' }); els.forEach((e) => io.observe(e)); }
  const v = document.getElementById('promo'), pp = document.getElementById('pp');
  if (v) {
    // Phones get the tall 4:5 clip, computers the wide one.
    if (matchMedia('(max-width: 699px)').matches && v.dataset.tall) { v.poster = v.dataset.tallPoster; v.src = v.dataset.tall; }
    const set = (on) => { pp.textContent = on ? '❚❚' : '▶'; pp.setAttribute('aria-label', on ? 'עצירת הסרטון' : 'הפעלת הסרטון'); };
    if (still) set(false); else v.play().then(() => set(true)).catch(() => set(false));
    pp.onclick = () => { if (v.paused) { v.play(); set(true); } else { v.pause(); set(false); } };
  }
  const rail = document.getElementById('rail');
  document.querySelectorAll('[data-rail]').forEach((b) => b.onclick = () => rail.scrollBy({ left: Number(b.dataset.rail) * rail.clientWidth * 0.7, behavior: 'smooth' }));
})();
</script>`,
};

export const TEMPLATES = { showcase: { 1: S1, 2: S2, 3: S3, 4: S4, 5: S5, 6: S6, 7: S7 }, store: { 1: T1, 2: T2, 3: T3, 4: S4, 5: S5, 6: S6, 7: S7 } };

export function templateFor(siteType, theme) {
  const set = TEMPLATES[siteType === 'store' ? 'store' : 'showcase'];
  return set[Number(theme)] || set[1];
}
