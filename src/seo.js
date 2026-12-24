/**
 * Search engine basics (free, organic Google traffic): SiteUp homepage title/description/structured
 * data + a short pricing & FAQ section with the words people search for, robots.txt and sitemap.xml
 * for the main domain, and canonical/structured data for customer sites.
 */
import { config, siteUrl, cleanDomain } from './config.js';
import { PLANS, yearlyOffered, freeText, googlePrice } from './plans.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

/** Our public homepage address, e.g. https://siteup.co.il ('' while there is no brand domain). */
export function homeUrl() {
  const d = cleanDomain(config.server.domain);
  return d ? `https://${d}` : (config.publicUrl || '').replace(/\/+$/, '');
}

const PHONE = '+972-55-266-9264';
// Prices must match what the bot quotes (src/bot.js, `pending` text).
const PRICE = { setup: 300, setupRegular: 500, monthly: 39 };

export const HOME_TITLE = 'בניית אתר לעסק בוואטסאפ תוך דקות | SiteUp';
export const HOME_DESC = `בניית אתרים לעסקים קטנים ישר מהוואטסאפ: שולחים הודעה ותמונות ומקבלים אתר תדמית או חנות עם דומיין משלכם, מותאם לנייד ולגוגל, עם נגישות. הקמה מ-${PRICE.setup} ₪.`;

export const FAQ = [
  ['כמה עולה לבנות אתר לעסק ב-SiteUp?', `במבצע ההיכרות הקמת האתר עולה ${PRICE.setup} ₪ בלבד (במקום ${PRICE.setupRegular} ₪), כולל דומיין משלכם. אחר כך ${PRICE.monthly} ₪ לחודש, כולל אחסון, חידוש הדומיין ועדכונים קטנים. המחירים כוללים מע״מ, בלי התחייבות.`],
  ['על שם מי רשום הדומיין?', 'על שמכם. אנחנו רושמים ומחדשים אותו בשבילכם, ואם תחליטו להפסיק, הדומיין נשאר שלכם.'],
  ['כמה זמן לוקח לבנות את האתר?', 'דקות ספורות. מספרים בוואטסאפ על העסק, שולחים תמונות ובוחרים עיצוב, והאתר עולה לאוויר. חיבור דומיין משלכם לוקח בדרך כלל עד יום.'],
  ['צריך לדעת לבנות אתרים או להשתמש במחשב?', 'לא. הכל נעשה בשיחת וואטסאפ רגילה מהטלפון. את הטקסטים אנחנו כותבים בשבילכם, ואת התמונות משפרים אוטומטית.'],
  ['האתר יופיע בגוגל?', 'כן. כל אתר נבנה מותאם לנייד ולמנועי חיפוש, עם כותרות, תיאור ונתונים מובנים שגוגל מבין, וכפתור ניווט למפות.'],
  ['אפשר לבנות גם חנות אונליין?', 'כן. אפשר לבחור אתר תדמית (דף נחיתה) או חנות עם מוצרים, מחירים וסל קניות שההזמנה ממנו מגיעה אליכם לוואטסאפ.'],
  ['איך מעדכנים את האתר אחרי שהוא באוויר?', 'שולחים הודעה בוואטסאפ, למשל מחיר חדש או תמונה, והאתר מתעדכן. יש גם עורך אונליין פשוט מהנייד.'],
  ['האתר נגיש ועומד בחוק?', 'כן. בכל אתר יש תפריט נגישות, הצהרת נגישות, מדיניות פרטיות ותקנון, כנדרש בישראל.'],
];

function faqSection() {
  const items = FAQ.map(([q, a]) => `<details class="faq-i"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n    ');
  return `<section id="faq" class="faq-sec"><style>
  .faq-sec { padding: clamp(56px, 8vw, 100px) 0; }
  .faq-sec h2 { text-align: center; }
  .faq-lead { text-align: center; color: #6e6e73; max-width: 36em; margin: -6px auto 30px; }
  .faq-list { max-width: 760px; margin: 0 auto; display: grid; gap: 12px; }
  .faq-i { background: #f5f5f7; border-radius: 18px; padding: 4px 22px; }
  .faq-i summary { cursor: pointer; font-weight: 700; font-size: 1.08rem; padding: 16px 0; list-style: none; }
  .faq-i summary::-webkit-details-marker { display: none; }
  .faq-i summary::after { content: '+'; float: left; font-weight: 400; color: var(--p); }
  .faq-i[open] summary::after { content: '−'; }
  .faq-i p { margin: 0 0 18px; color: #424245; }
</style><div class="wrap">
  <p class="kick center">שאלות נפוצות</p>
  <h2>בניית אתר לעסק: כל מה שרציתם לדעת</h2>
  <p class="faq-lead">SiteUp בונה אתרי תדמית, דפי נחיתה וחנויות אונליין לעסקים קטנים בכל הארץ, ישר מהוואטסאפ.</p>
  <div class="faq-list">
    ${items}
  </div>
</div></section>`;
}

/** What it costs: setup, then monthly or a year in advance. Prices come from the settings. */
export function pricesSection() {
  const setup = Number(config.pricing.setup || PRICE.setup);
  const card = (name, price, per, text, tag = '') => `<div class="pr-c">${tag ? `<span class="pr-tag">${esc(tag)}</span>` : ''}<h3>${esc(name)}</h3><p class="pr-n"><b>${price} ₪</b> ${esc(per)}</p><p>${esc(text)}</p></div>`;
  const year = yearlyOffered();
  return `<section id="prices" class="pr-sec alt"><style>
  .pr-sec h2 { text-align: center; }
  .pr-lead { text-align: center; color: #6e6e73; max-width: 34em; margin: -6px auto 30px; font-size: 1.1rem; }
  .pr-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 225px), 1fr)); gap: 16px; max-width: 1040px; margin: 0 auto; }
  .pr-c { position: relative; background: #fff; border-radius: 24px; padding: 26px 24px; } .pr-c h3 { margin: 0 0 6px; font-size: 1.15rem; } .pr-c p { margin: 0; color: #424245; }
  .pr-c .pr-n { margin: 0 0 10px; } .pr-n b { font-size: 2.3rem; line-height: 1.1; color: #1d1d1f; letter-spacing: -.02em; }
  .pr-tag { position: absolute; top: 24px; left: 20px; padding: 3px 12px; border-radius: 99px; background: #dcfce7; color: #166534; font-weight: 700; font-size: .85rem; }
  .pr-own { text-align: center; margin: 22px auto 0; max-width: 40em; color: #424245; }
</style><div class="wrap">
  <p class="kick center">מחירים</p>
  <h2>קודם רואים, אחר כך משלמים</h2>
  <p class="pr-lead">אנחנו בונים בשבילכם, ורואים את האתר לפני שמשלמים. לא התאים? לא משלמים.</p>
  <div class="pr-grid">
    ${card('הקמה', setup, 'חד פעמי', 'האתר, הטקסטים, שיפור התמונות ודומיין משלכם.')}
    ${card('מנוי חודשי', PLANS.basic.amount(), 'לחודש', 'אחסון, חידוש הדומיין ועדכונים קטנים. בלי התחייבות.')}
    ${year ? card('מנוי שנתי', PLANS.yearly.amount(), 'לשנה', 'אותו דבר בדיוק, בתשלום אחד מראש לשנה.', freeText()) : ''}
    ${googlePrice() ? card('חבילת גוגל', googlePrice(), 'חד פעמי', 'פותחים לעסק פרופיל בגוגל ובמפות, על שמכם, עם קישור מוכן לבקשת ביקורות מלקוחות.', 'תוספת') : ''}
  </div>
  <p class="pr-own"><b>הדומיין רשום על שמכם</b> ונשאר שלכם גם אם תפסיקו. המחירים כוללים מע״מ.</p>
</div></section>`;
}

function homeJsonLd(base) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization', '@id': `${base}/#org`, name: 'SiteUp', url: `${base}/`,
        logo: `${base}/home/img/siteup-1.jpg`, telephone: PHONE, areaServed: 'IL',
        contactPoint: { '@type': 'ContactPoint', telephone: PHONE, contactType: 'customer service', availableLanguage: 'he' },
        sameAs: ['https://www.facebook.com/profile.php?id=61597208650075'],
      },
      { '@type': 'WebSite', '@id': `${base}/#site`, url: `${base}/`, name: 'SiteUp', inLanguage: 'he-IL', publisher: { '@id': `${base}/#org` } },
      {
        '@type': 'Service', name: 'בניית אתר לעסק בוואטסאפ', serviceType: 'בניית אתרים לעסקים קטנים',
        provider: { '@id': `${base}/#org` }, areaServed: { '@type': 'Country', name: 'Israel' }, description: HOME_DESC,
        offers: { '@type': 'Offer', price: String(PRICE.setup), priceCurrency: 'ILS', description: `הקמת אתר כולל דומיין, ואחר כך ${PRICE.monthly} ₪ לחודש` },
      },
    ],
  };
}

/** The homepage with full search metadata, structured data and the pricing/FAQ section. */
export function homeSeo(html, base = homeUrl()) {
  const img = `${base}/home/img/promo.jpg`;
  const head = `<title>${esc(HOME_TITLE)}</title>
<meta name="description" content="${esc(HOME_DESC)}">
<link rel="canonical" href="${esc(base)}/">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:locale" content="he_IL">
<meta property="og:site_name" content="SiteUp">
<meta property="og:url" content="${esc(base)}/">
<meta property="og:title" content="${esc(HOME_TITLE)}">
<meta property="og:description" content="${esc(HOME_DESC)}">
<meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0763bf">
<script type="application/ld+json">${json(homeJsonLd(base))}</script>
<script type="application/ld+json">${json({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) })}</script>`;
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/, '')
    .replace(/<meta (name="description"|property="og:[a-z]+")[^>]*>\s*/g, '')
    .replace(/<meta name="viewport"[^>]*>/, (m) => `${m}\n${head}`)
    // Descriptive alt texts for the gallery shots (was just "SiteUp").
    .replace(/alt="SiteUp"/g, 'alt="דוגמה לאתר לעסק שנבנה בוואטסאפ עם SiteUp"')
    .replace(/href="accessibility\.html"/g, 'href="/accessibility"')
    .replace(/<a href="#gallery">גלריה<\/a>/, '<a href="#gallery">אתרים שבנינו</a><a href="#prices">מחירים</a><a href="#faq">שאלות נפוצות</a>')
    .replace(/<section id="contact"/, () => `${pricesSection()}\n\n${faqSection()}\n\n<section id="contact"`);
}

const PRIVATE = ['/admin', '/edit/', '/sim', '/setup', '/login', '/webhook', '/journey', '/caddy/', '/api/', '/_c'];

export function robotsTxt(base = homeUrl()) {
  return `User-agent: *\n${PRIVATE.map((p) => `Disallow: ${p}`).join('\n')}\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
}

/** Homepage + search landing pages/articles + legal pages + live customer sites (demo examples are left out). */
export function sitemapXml(sites = [], base = homeUrl(), pages = []) {
  const day = (s) => String(s || '').slice(0, 10) || undefined;
  const urls = [{ loc: `${base}/`, priority: '1.0' }, ...pages.map((p) => ({ loc: base + p, priority: '0.8' })), ...['/accessibility', '/privacy', '/terms'].map((p) => ({ loc: base + p, priority: '0.2' }))];
  for (const s of sites) {
    if (s.business?.demo || s.business?.gift || s.business?.preview || !s.photos?.length) continue;
    const u = siteUrl(s);
    if (/^https?:\/\//.test(u)) urls.push({ loc: u.endsWith('/') ? u : `${u}/`, lastmod: day(s.updated_at), priority: '0.6' });
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.priority}</priority></url>`).join('\n')}\n</urlset>\n`;
}

/** robots.txt of each customer site (design previews are not indexed; /_c is the click counter, not a page). */
export function siteRobotsTxt(site) {
  if (site.business?.demo || site.business?.gift || site.business?.preview) return 'User-agent: *\nDisallow: /\n';
  return 'User-agent: *\nDisallow: /design-\nDisallow: /_c\nAllow: /\n';
}

/** Extra <head> tags for a customer site: canonical address, social preview, LocalBusiness data. */
export function siteHeadTags(site, { preview = false, hero = null } = {}) {
  if (preview || site.business?.demo) return '<meta name="robots" content="noindex, follow">';
  if (site.business?.gift || site.business?.preview) return '<meta name="robots" content="noindex, nofollow">';
  if (!site.slug) return '';
  const url = siteUrl(site);
  if (!/^https?:\/\//.test(url) || /\/s\//.test(url)) return '';
  const root = url.endsWith('/') ? url : `${url}/`;
  const b = site.business || {}, c = site.content || {};
  const phone = String(b.phone || '').replace(/\D/g, '');
  const intl = phone.startsWith('0') ? `+972-${phone.slice(1)}` : phone ? `+${phone}` : undefined;
  const data = {
    '@context': 'https://schema.org',
    '@type': b.siteType === 'store' ? 'Store' : 'LocalBusiness',
    name: b.name, url: root, description: c.about || c.tagline || undefined,
    telephone: intl, image: hero ? root + hero : undefined,
    address: b.area ? { '@type': 'PostalAddress', addressLocality: b.area, addressCountry: 'IL' } : undefined,
    areaServed: b.area || undefined,
    sameAs: [b.facebook, b.instagram, b.tiktok].filter((x) => /^https?:\/\//.test(x || '')),
  };
  if (!data.sameAs.length) delete data.sameAs;
  return `<link rel="canonical" href="${esc(root)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="he_IL">
<meta property="og:url" content="${esc(root)}">
<script type="application/ld+json">${json(data)}</script>`;
}
