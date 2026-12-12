// SiteUp's own homepage (the brand domain root, e.g. https://siteup.co.il/), built with the premium
// design (7) and a promo clip, like a customer site. Photos: assets/home/img/ (the WhatsApp chat and
// screenshots of sites we built, in phone/browser frames). Run after changing the texts or photos:
//   node scripts/make-home.mjs        (needs ffmpeg)
import fs from 'node:fs';
import path from 'node:path';

process.env.DATA_DIR ||= '/tmp/home-data';
const { renderSite } = await import('../src/generator.js');
const { makePromoVideo, PROMO } = await import('../src/video.js');
const dir = path.resolve('assets/home');
const photos = ['siteup-1.jpg', 'example-1.jpg', 'example-3.jpg', 'example-4.jpg', 'example-2.jpg'];
if (!(await makePromoVideo(path.join(dir, 'img'), photos))) throw new Error('promo clip not built (ffmpeg missing?)');
fs.rmSync(path.join(dir, 'img', PROMO.meta), { force: true });
const site = {
  business: { name: 'SiteUp', category: 'אתרים לעסקים, ישר מהוואטסאפ', phone: '055-2669264', area: 'בכל הארץ', hours: 'א-ה 9:00-19:00', siteType: 'showcase' },
  content: {
    theme: 7, headline: 'אתר לעסק. ישר מהוואטסאפ.', tagline: 'שולחים כמה הודעות ותמונות, ותוך דקות יש לכם אתר מקצועי שנראה מעולה בנייד ובגוגל.',
    cta: 'בואו נבנה לכם אתר', primaryColor: '#0a84ff', accentColor: '#30d158',
    about: 'בלי מתכנתים, בלי מחשב ובלי לחכות שבועות. אתם מספרים לנו על העסק בוואטסאפ, שולחים תמונות, בוחרים עיצוב, והאתר שלכם באוויר עם דומיין משלכם, כפתור חיוג ווואטסאפ, נגישות ותקנון לפי החוק.',
    services: [
      { title: 'שולחים הודעה', text: 'מספרים בכמה מילים מה העסק עושה ואיפה הוא נמצא. את הטקסטים אנחנו כותבים בשבילכם.' },
      { title: 'בוחרים עיצוב', text: 'מקבלים סקיצות לבחירה ושולחים תמונות. אנחנו משפרים אותן אוטומטית שייראו מקצועיות.' },
      { title: 'האתר באוויר', text: 'תוך דקות יש לכם אתר עם דומיין משלכם, מותאם לנייד ולגוגל.' },
      { title: 'עדכונים מהוואטסאפ', text: 'רוצים לשנות מחיר, תמונה או טקסט? שולחים הודעה, והאתר מתעדכן.' },
    ],
    sections: ['about', 'services', 'gallery', 'contact'], titles: { gallery: 'אתרים שבנינו' },
  },
  photos,
};
let html = renderSite(site, { promo: PROMO });
// Served at the domain root: photos live under /home/img, legal pages are the service's own.
html = html.replace(/(["'(])img\//g, '$1/home/img/')
  .replace(/<div class="legal-links">[\s\S]*?<\/div>/, '<div class="legal-links"><a href="/accessibility">הצהרת נגישות</a> · <a href="/privacy">מדיניות פרטיות</a> · <a href="/terms">תנאי שימוש</a> · <a href="/data-deletion">מחיקת מידע</a></div>')
  .replace(/<div class="credit">[\s\S]*?<\/div>/g, '');
fs.writeFileSync(path.join(dir, 'index.html'), html);
console.log('home written', path.join(dir, 'index.html'));
