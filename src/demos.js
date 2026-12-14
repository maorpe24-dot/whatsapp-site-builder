/**
 * Example sites for SiteUp's own homepage: one per common trade, each in a different design
 * (premium included), with professional stock photos from our photo source. They are real, live
 * sites on <slug>.<our domain>, built once on the server (in the background, when stock photos are
 * set up) and listed on the homepage next to real customer sites the admin chose to show.
 * Demos are clearly labeled as examples; their phone is SiteUp's, so a call reaches us.
 */
import { config, siteUrl } from './config.js';
import * as db from './db.js';
import { writeSite, designsFor } from './generator.js';
import { addStockPhotos, stockOn } from './stock.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = (title, text) => ({ title, text });

export const DEMOS = [
  {
    slug: 'demo-cosmetics', theme: 7, colors: ['#b4537a', '#e8b4c8'],
    business: { name: 'סטודיו נועה לקוסמטיקה', category: 'קוסמטיקה וטיפולי פנים', area: 'רמת גן', hours: 'א-ה 9:00-19:00' },
    content: {
      headline: 'עור זוהר מתחיל כאן', tagline: 'טיפולי פנים מותאמים אישית, בסטודיו שקט ומפנק.', cta: 'לקביעת טיפול',
      about: 'כבר שנים שאנחנו מלוות נשים לעור בריא ונקי. כל טיפול מתחיל באבחון אישי, עם מוצרים איכותיים ויחס חם.',
      services: [S('טיפול פנים קלאסי', 'ניקוי עמוק, פילינג עדין ומסכה מרגיעה.'), S('טיפולי אקנה', 'תוכנית טיפול מותאמת עם מעקב צמוד.'), S('אנטי אייג׳ינג', 'טיפולים למיצוק, לחות וזוהר.')],
    },
  },
  {
    slug: 'demo-barber', theme: 4, colors: ['#c8a15a', '#3b82f6'],
    business: { name: 'הברבר של דני', category: 'מספרה לגברים', area: 'חיפה', hours: 'א-ו 10:00-20:00' },
    content: {
      headline: 'תספורת חדה. סטייל שלך.', tagline: 'מספרת גברים עם תור מהיר בוואטסאפ.', cta: 'לקביעת תור',
      about: 'מספרה שכונתית עם אווירה טובה, מוזיקה טובה ותספורת שיוצאים איתה מחויכים. עובדים רק בתורים, בלי לחכות.',
      services: [S('תספורת גברים', 'פיידים, קלאסי ומה שתבקשו.'), S('עיצוב זקן', 'קווים נקיים ומגבת חמה.'), S('תספורת ילדים', 'בסבלנות ובחיוך.')],
    },
  },
  {
    slug: 'demo-nails', theme: 6, colors: ['#db2777', '#f59e0b'],
    business: { name: 'מיכל ציפורניים', category: 'ציפורניים ומניקור', area: 'ראשון לציון', hours: 'א-ה 9:00-20:00' },
    content: {
      headline: 'ציפורניים שכולן שואלות עליהן', tagline: 'לק ג׳ל, בניה ועיצובים אישיים.', cta: 'לקביעת תור',
      about: 'סטודיו קטן ונעים לציפורניים, עם הקפדה על סטריליות וחומרים מהשורה הראשונה. כל עיצוב נעשה במיוחד בשבילך.',
      services: [S('לק ג׳ל', 'עמיד, מבריק ובמגוון ענק של צבעים.'), S('בניית ציפורניים', 'טבעי ועדין, או ארוך ונועז.'), S('מניקור ופדיקור', 'טיפול מלא ומפנק.')],
    },
  },
  {
    slug: 'demo-plumber', theme: 1, colors: ['#0e7490', '#f97316'],
    business: { name: 'יוסי אינסטלציה', category: 'אינסטלטור', area: 'השרון', hours: 'א-ה 7:00-19:00, חירום 24/7' },
    content: {
      headline: 'אינסטלטור שמגיע מהר', tagline: 'סתימות, נזילות ודודים. מחיר הוגן ואחריות על כל עבודה.', cta: 'לקריאה מהירה',
      about: 'מעל 15 שנה בתחום, עם רכב מאובזר וכל החלפים. מגיעים בזמן, עובדים נקי ומשאירים אחרינו בית מסודר.',
      services: [S('פתיחת סתימות', 'ציוד מקצועי, בלי לשבור.'), S('איתור נזילות', 'מכשור מתקדם לאיתור מדויק.'), S('דודים וברזים', 'התקנה, החלפה ותיקון.')],
    },
  },
  {
    slug: 'demo-carpenter', theme: 5, colors: ['#92400e', '#16a34a'],
    business: { name: 'נגרות העץ הטוב', category: 'נגרות ורהיטים בהזמנה', area: 'עמק יזרעאל', hours: 'א-ה 8:00-17:00' },
    content: {
      headline: 'רהיטים מעץ, בדיוק בשבילך', tagline: 'מטבחים, ארונות ושולחנות בעבודת יד.', cta: 'לקבלת הצעת מחיר',
      about: 'נגרייה משפחתית שמתכננת ובונה כל רהיט לפי המידות והסגנון של הבית שלכם, מעץ איכותי ובגימור מוקפד.',
      services: [S('מטבחים', 'תכנון ובנייה לפי מידה.'), S('ארונות קיר', 'ניצול מקסימלי של כל סנטימטר.'), S('שולחנות ורהיטים', 'עץ מלא, עבודת יד.')],
    },
  },
  {
    slug: 'demo-bakery', theme: 2, colors: ['#b45309', '#e11d48'], store: true,
    business: { name: 'המאפייה של רחל', category: 'מאפייה ועוגות', area: 'עכו', hours: 'א-ו 6:30-14:00' },
    content: {
      headline: 'טרי מהתנור, כל בוקר', tagline: 'לחמים, עוגות ומאפים. מזמינים בוואטסאפ ואוספים חם.', cta: 'להזמנה בוואטסאפ',
      about: 'מאפייה שכונתית עם מתכונים של סבתא. אופים כל בוקר מחדש, בלי חומרים משמרים.',
      services: [],
      products: [['חלה מתוקה', 22, 'קלועה ביד, אוורירית'], ['עוגת שמרים', 45, 'שוקולד או קינמון'], ['קרואסון חמאה', 9, 'פריך ושכבתי'], ['לחם מחמצת', 28, 'תסיסה של 24 שעות']],
    },
  },
];

export const isDemo = (site) => !!site?.business?.demo;

/** Builds the demo sites that are still missing (needs stock photos). Safe to call on every start. */
export async function ensureDemoSites({ log = console } = {}) {
  if (!stockOn()) return 0;
  let made = 0;
  for (const d of DEMOS) {
    if (db.getSiteBySlug(d.slug)) continue;
    const business = { ...d.business, phone: '055-2669264', siteType: d.store ? 'store' : 'showcase', demo: true };
    const stock = await addStockPhotos(d.slug, business.category, d.store ? 6 : 5).catch((e) => { log.error('demo stock failed', d.slug, e.message); return []; });
    if (stock.length < 2) continue; // try again on the next start
    const content = {
      ...d.content, theme: d.theme, primaryColor: d.colors[0], accentColor: d.colors[1], stock,
      sections: d.store ? ['products', 'about', 'gallery', 'contact'] : ['about', 'services', 'gallery', 'contact'],
    };
    let photos = stock.map((x) => x.file);
    if (d.store) {
      content.products = d.content.products.map(([name, price, desc], i) => ({ name, price, desc, photo: photos[(i + 1) % photos.length] }));
      content.titles = { products: 'המוצרים שלנו' };
    }
    const site = db.createSite({ owner_phone: 'demo', slug: d.slug, business, content, photos });
    writeSite(site);
    made++;
  }
  return made;
}

/** The sites shown on SiteUp's homepage: chosen customer sites first, then the demos. */
export function homeSites() {
  const chosen = String(config.home.sites || '').split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const all = db.listSites();
  const real = all.filter((s) => !isDemo(s) && s.photos?.length && (chosen.length ? chosen.includes(s.slug) : /אמיל/.test(s.business?.name || '')));
  real.sort((a, b) => chosen.indexOf(a.slug) - chosen.indexOf(b.slug));
  const demos = DEMOS.map((d) => all.find((s) => s.slug === d.slug)).filter((s) => s?.photos?.length);
  return [...real, ...demos];
}

/** The "sites we built" section of the homepage (replaces the static gallery). */
export function portfolioSection(sites = homeSites()) {
  if (!sites.length) return null;
  const card = (s) => {
    const design = designsFor(s).find((d) => d.id === Number(s.content.theme)) || {};
    const tag = isDemo(s) ? `אתר לדוגמה · עיצוב ${design.name || ''}` : `לקוח שלנו · עיצוב ${design.name || ''}`;
    const p = s.content.primaryColor || '#0a84ff';
    return `<a class="pf" href="${esc(siteUrl(s))}" target="_blank" rel="noopener">
    <div class="pf-shot" style="--c:${esc(p)}"><div class="pf-bar"><i></i><i></i><i></i></div>
      <img src="/s/${esc(s.slug)}/img/${esc(s.photos[0])}" alt="" loading="lazy">
      <div class="pf-over"><b>${esc(s.business.name)}</b><span>${esc(s.content.headline || '')}</span></div></div>
    <div class="pf-meta"><b>${esc(s.business.category || s.business.name)}</b><small>${esc(tag)}</small><em>לצפייה באתר ‹</em></div>
  </a>`;
  };
  return `<section id="gallery" class="pf-sec"><style>
  .pf-sec .pf-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 22px; }
  .pf { display: block; text-decoration: none; color: inherit; background: #fff; border-radius: 26px; overflow: hidden; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 18px 40px -24px rgba(0,0,0,.35); transition: transform .3s; }
  .pf:hover { transform: translateY(-4px); }
  .pf-shot { position: relative; aspect-ratio: 4/3; background: var(--c); overflow: hidden; }
  .pf-bar { position: absolute; top: 0; right: 0; left: 0; z-index: 2; height: 26px; background: rgba(255,255,255,.85); backdrop-filter: blur(6px); display: flex; gap: 6px; align-items: center; padding: 0 12px; direction: ltr; }
  .pf-bar i { width: 9px; height: 9px; border-radius: 50%; background: #ff5f57; } .pf-bar i:nth-child(2) { background: #febc2e; } .pf-bar i:nth-child(3) { background: #28c840; }
  .pf-shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .pf-over { position: absolute; inset: auto 0 0 0; padding: 40px 18px 16px; color: #fff; background: linear-gradient(transparent, color-mix(in srgb, var(--c) 85%, #000)); }
  .pf-over b { display: block; font-size: 1.3rem; line-height: 1.2; } .pf-over span { font-size: .95rem; opacity: .9; }
  .pf-meta { padding: 14px 18px 18px; display: grid; gap: 2px; } .pf-meta small { color: #6e6e73; } .pf-meta em { font-style: normal; color: var(--p); font-weight: 600; margin-top: 6px; }
</style><div class="wrap">
  <div class="center rv"><p class="kick">תיק עבודות</p><h2>אתרים שבנינו</h2><p class="sub" style="color:#6e6e73;margin:-10px auto 34px;max-width:32em">אתרים של לקוחות ואתרים לדוגמה, כל אחד בעיצוב אחר. לחצו כדי לראות אותם באוויר.</p></div>
  <div class="pf-grid rv">${sites.map(card).join('\n  ')}</div>
</div></section>`;
}

/** The homepage HTML with the live portfolio in place of the static gallery. */
export function homeWithPortfolio(html) {
  const pf = portfolioSection();
  if (!pf) return html;
  return html.replace(/<section id="gallery"[\s\S]*?<\/section>/, () => pf);
}

/**
 * "How it works" on the homepage: the reel of a customer building a site with the bot
 * (assets/home/img/how-it-works.mp4, made from ads/reel-bot-chat/reel.html). Plays muted when it
 * scrolls into view (not with reduced motion); the controls let visitors pause or turn the sound on.
 */
export function howItWorksSection() {
  const wa = 'https://wa.me/972552669264?text=%D7%94%D7%99%D7%99%2C%20%D7%90%D7%A0%D7%99%20%D7%A8%D7%95%D7%A6%D7%94%20%D7%90%D7%AA%D7%A8%20%D7%9C%D7%A2%D7%A1%D7%A7';
  return `<section id="how" class="alt"><style>
  #how .how-grid { display: grid; gap: 34px; align-items: center; justify-items: center; }
  @media (min-width: 800px) { #how .how-grid { grid-template-columns: 1fr auto; } }
  #how .how-txt { max-width: 30em; }
  #how .how-txt ol { margin: 18px 0 26px; padding-inline-start: 1.3em; display: grid; gap: 8px; font-size: 1.1rem; }
  #how video { width: min(320px, 82vw); aspect-ratio: 9/16; border-radius: 30px; background: #0b1220; display: block; box-shadow: 0 30px 60px -30px rgba(0,0,0,.55); }
  #how .note { color: #6e6e73; font-size: .85rem; margin-top: 10px; text-align: center; }
</style><div class="wrap">
  <div class="center rv"><p class="kick">איך זה עובד</p><h2>ככה בונים אתר בוואטסאפ</h2></div>
  <div class="how-grid">
    <div class="how-txt rv">
      <ol><li>כותבים "היי" לבוט שלנו בוואטסאפ</li><li>עונים על כמה שאלות קצרות על העסק</li><li>בוחרים עיצוב ושולחים תמונות</li><li>מקבלים קישור לאתר מוכן, תוך דקות</li></ol>
      <a class="btn btn-main" href="${wa}">💬 שלחו "היי" ל-055-2669264</a>
    </div>
    <div class="rv"><video id="howVid" src="/home/img/how-it-works.mp4" poster="/home/img/how-it-works.jpg" muted loop playsinline controls preload="none" aria-label="סרטון: לקוחה בונה אתר לחנות הפרחים שלה בשיחה עם הבוט של SiteUp בוואטסאפ"></video>
    <p class="note">המחשה עם עסק לדוגמה</p></div>
  </div>
</div><script>
(() => {
  const v = document.getElementById('howVid');
  if (!v || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  let touched = false; v.addEventListener('pause', () => { if (!v.dataset.auto) touched = true; delete v.dataset.auto; });
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !touched) v.play().catch(() => {});
    else if (!e.isIntersecting && !v.paused) { v.dataset.auto = '1'; v.pause(); }
  }, { threshold: 0.4 }).observe(v);
})();
</script></section>`;
}

/** The homepage HTML with the "how it works" video right after the about section (once). */
export function homeWithHowItWorks(html) {
  if (html.includes('id="how"')) return html;
  return html.replace(/(<section id="about"[\s\S]*?<\/section>)/, (m) => `${m}\n\n${howItWorksSection()}`)
    .replace('<a href="#about">אודות</a>', '<a href="#about">אודות</a><a href="#how">איך זה עובד</a>');
}
