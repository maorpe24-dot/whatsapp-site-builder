// Renders a sample of every design (showcase + store) into assets/sketches/: a full HTML demo and a phone-size JPG.
// The bot sends these "sketches" before asking for photos, so the customer picks a design first.
// Run locally (needs Playwright): node scripts/make-sketches.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';

process.env.DATA_DIR ||= '/tmp/sketch-data';
const { renderSite, designsFor } = await import('../src/generator.js');
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/home/user/')('playwright')); }

const out = path.resolve('assets/sketches');
fs.mkdirSync(path.join(out, 'img'), { recursive: true });

// Soft abstract "photos" so the layout reads as a sketch, not as somebody's real business.
const PALETTE = [['#f6d365', '#fda085'], ['#a1c4fd', '#c2e9fb'], ['#d4fc79', '#96e6a1'], ['#fbc2eb', '#a6c1ee'], ['#fddb92', '#d1fdff'], ['#e0c3fc', '#8ec5fc'], ['#ffecd2', '#fcb69f'], ['#cfd9df', '#e2ebf0']];
for (const [i, [a, b]] of PALETTE.entries()) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
  <rect width="1200" height="900" fill="url(#g)"/><circle cx="${300 + i * 90}" cy="320" r="170" fill="#fff" opacity=".28"/><rect x="${520 - i * 30}" y="430" width="520" height="300" rx="40" fill="#fff" opacity=".22"/>
  <path d="M0 760 Q300 640 600 740 T1200 700 V900 H0Z" fill="#fff" opacity=".3"/></svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toFile(path.join(out, 'img', `s${i + 1}.jpg`));
}

const SAMPLE = {
  showcase: {
    business: { name: 'העסק שלך', category: 'השירות שלך', phone: '050-0000000', area: 'העיר שלך', hours: 'א-ה 9:00-18:00', siteType: 'showcase' },
    content: {
      headline: 'כאן תופיע הכותרת שלך', tagline: 'משפט קצר שמסביר מה העסק נותן', cta: 'דברו איתנו בוואטסאפ',
      about: 'כאן יופיע טקסט על העסק שלך: מי אתם, כמה שנים אתם בתחום ולמה כדאי לבחור בכם. את הטקסט נכתוב בשבילך.',
      services: [{ title: 'שירות ראשון', text: 'תיאור קצר של השירות' }, { title: 'שירות שני', text: 'תיאור קצר של השירות' }, { title: 'שירות שלישי', text: 'תיאור קצר של השירות' }],
      primaryColor: '#1f6feb', accentColor: '#f59e0b',
    },
    photos: ['s1.jpg', 's2.jpg', 's3.jpg', 's4.jpg', 's5.jpg'],
  },
  store: {
    business: { name: 'החנות שלך', category: 'המוצרים שלך', phone: '050-0000000', area: 'העיר שלך', hours: 'א-ה 9:00-18:00', siteType: 'store' },
    content: {
      headline: 'כאן תופיע הכותרת שלך', tagline: 'משפט קצר על החנות', cta: 'להזמנה בוואטסאפ',
      about: 'כאן יופיע טקסט על החנות שלך. את הטקסט נכתוב בשבילך.',
      services: [], primaryColor: '#1f6feb', accentColor: '#f59e0b',
      products: [
        { name: 'מוצר ראשון', price: 89, desc: 'תיאור קצר', photo: 's6.jpg' }, { name: 'מוצר שני', price: 129, desc: 'תיאור קצר', photo: 's7.jpg' },
        { name: 'מוצר שלישי', price: 59, desc: 'תיאור קצר', photo: 's8.jpg' }, { name: 'מוצר רביעי', price: 199, desc: 'תיאור קצר', photo: 's2.jpg' },
      ],
      sections: ['products', 'about', 'gallery', 'services', 'contact'], titles: { products: 'החנות שלנו' },
    },
    photos: ['s1.jpg', 's3.jpg', 's4.jpg'],
  },
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
for (const type of ['showcase', 'store']) {
  for (const d of designsFor(type)) {
    const s = SAMPLE[type];
    const html = renderSite({ business: s.business, content: { ...s.content, theme: d.id }, photos: s.photos }, { theme: d.id });
    const file = path.join(out, `${type}-${d.id}.html`);
    fs.writeFileSync(file, html);
    await page.goto(`file://${file}`, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(400);
    const shot = await page.screenshot({ type: 'png' });
    await sharp(shot).resize({ width: 600 }).jpeg({ quality: 78, mozjpeg: true }).toFile(path.join(out, `${type}-${d.id}.jpg`));
    console.log('sketch', type, d.id, d.name);
  }
}
await browser.close();
