// Builds assets/sketches/welcome.jpg: four of our example sites side by side, the picture in the bot's first message.
// Takes phone screenshots (780x1688 JPGs named <demo slug>.jpg) from a folder:
//   node scripts/make-welcome.mjs <folder with demo-bakery.jpg, demo-barber.jpg, demo-cosmetics.jpg, demo-carpenter.jpg>
import path from 'node:path';
import sharp from 'sharp';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/make-welcome.mjs <screenshots folder>'); process.exit(1); }

const W = 1080, H = 1350, GAP = 36;
const w = (W - GAP * 3) / 2, h = (H - GAP * 3) / 2, R = 34;
// Right to left, like the links in the message.
const slugs = ['demo-bakery', 'demo-barber', 'demo-cosmetics', 'demo-carpenter'];
const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${R}" fill="#fff"/></svg>`);
const tiles = await Promise.all(slugs.map(async (slug, i) => ({
  input: await sharp(await sharp(path.join(dir, `${slug}.jpg`)).resize({ width: w }).extract({ left: 0, top: 0, width: w, height: h }).toBuffer())
    .composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer(),
  left: i % 2 ? GAP : GAP * 2 + w,
  top: i < 2 ? GAP : GAP * 2 + h,
})));
const shadows = tiles.map((t) => `<rect x="${t.left}" y="${t.top + 10}" width="${w}" height="${h}" rx="${R}" fill="#000" opacity=".35" filter="url(#b)"/>`).join('');
const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b5bf0"/><stop offset="1" stop-color="#22c55e"/></linearGradient><filter id="b"><feGaussianBlur stdDeviation="14"/></filter></defs><rect width="${W}" height="${H}" fill="url(#g)"/>${shadows}</svg>`);
await sharp(bg).composite(tiles).jpeg({ quality: 82, mozjpeg: true }).toFile(path.resolve('assets/sketches/welcome.jpg'));
