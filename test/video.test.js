import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'video-test-'));
const { makePromoVideo, promoReady, ffmpegAvailable, PROMO } = await import('../src/video.js');
const { renderSite } = await import('../src/generator.js');
const { isPremium, offeredDesigns } = await import('../src/templates.js');

const site = (theme) => ({
  business: { name: 'SiteUp', phone: '055-2669264', area: 'עכו', siteType: 'showcase' },
  content: { theme, headline: 'אתר לעסק', tagline: 'ישר מהוואטסאפ', cta: 'דברו איתנו', about: 'מילה ועוד מילה', services: [{ title: 'א', text: 'ב' }], primaryColor: '#0a84ff', accentColor: '#30d158' },
  photos: ['a.jpg', 'b.jpg', 'c.jpg'],
});

test('premium design is offered last, marked as paid, for both site types', () => {
  for (const type of ['showcase', 'store']) {
    const d = offeredDesigns(type).at(-1);
    assert.equal(d.id, 7);
    assert.match(d.desc, /בתוספת תשלום/);
    assert.ok(isPremium(type, 7));
    assert.ok(!isPremium(type, 6));
  }
});

test('premium page: promo clip as hero (wide + tall), pause button, words of the statement, reveal script', () => {
  const html = renderSite(site(7), { promo: PROMO });
  assert.match(html, /<video id="promo" src="img\/promo\.mp4" poster="img\/promo\.jpg" data-tall="img\/promo-tall\.mp4"[^>]* muted loop playsinline/);
  assert.match(html, /id="pp"[^>]*aria-label="עצירת הסרטון"/);
  assert.match(html, /<span class="w">מילה<\/span>/);
  assert.match(html, /prefers-reduced-motion/);
  // Until the clip is ready the hero photo shows.
  const noClip = renderSite(site(7));
  assert.doesNotMatch(noClip, /<video/);
  assert.match(noClip, /class="stage"><img src="img\/a\.jpg"/);
});

test('promo clip is built from the photos with ffmpeg, and only rebuilt when they change', { skip: !(await ffmpegAvailable()) && 'no ffmpeg' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'promo-'));
  for (const [i, c] of ['#ff6b6b', '#4dabf7', '#51cf66'].entries()) {
    await sharp({ create: { width: 800, height: 600, channels: 3, background: c } }).jpeg().toFile(path.join(dir, `p${i}.jpg`));
  }
  const photos = ['p0.jpg', 'p1.jpg', 'p2.jpg'];
  assert.equal(promoReady(dir, photos), false);
  assert.equal(await makePromoVideo(dir, photos), true);
  for (const f of [PROMO.file, PROMO.tall, PROMO.poster, PROMO.tallPoster]) assert.ok(fs.statSync(path.join(dir, f)).size > 1000, f);
  assert.equal(promoReady(dir, photos), true);
  assert.equal(promoReady(dir, ['p1.jpg', 'p0.jpg', 'p2.jpg']), false);
  assert.equal(await makePromoVideo(dir, ['p0.jpg']), false); // one photo is not a clip
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('.promo-')), []); // temp folder cleaned
});
