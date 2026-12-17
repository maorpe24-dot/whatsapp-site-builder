import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-gifts-'));
process.env.ANTHROPIC_API_KEY = '';
process.env.ADMIN_WHATSAPP = '972552669264';
const db = await import('../src/db.js');
db.openDb();
const { buildGiftSite, giftMessage, giftWaLink, claimGift, giftForLead, designForTrade } = await import('../src/gifts.js');
const { sitemapXml } = await import('../src/seo.js');
const { sitesDir } = await import('../src/config.js');

const lead = { id: 9001, name: 'סלון הדוגמה', trade: 'מספרה / עיצוב שיער', city: 'עכו', phone: '052-1234567', phone_key: '972521234567' };

test('gift site: built for a lead, says it is a free draft, not indexed, message + WhatsApp link', async () => {
  const site = await buildGiftSite(lead);
  assert.equal(site.owner_phone, '972521234567');
  assert.equal(site.business.gift.leadId, 9001);
  assert.equal(site.business.category, 'מספרה, עיצוב שיער');
  assert.equal(site.content.theme, 3);
  assert.equal((await buildGiftSite(lead)).id, site.id, 'built once per lead');
  assert.equal(giftForLead(9001).id, site.id);
  const html = fs.readFileSync(path.join(sitesDir(), site.slug, 'index.html'), 'utf8');
  assert.match(html, /class="gift-bar"/);
  assert.match(html, /אתר מתנה עבור סלון הדוגמה, בחינם/);
  assert.match(html, /wa\.me\/972552669264\?text=/);
  assert.match(html, /noindex/);
  assert.doesNotMatch(fs.readFileSync(path.join(sitesDir(), site.slug, 'design-1.html'), 'utf8'), /gift-bar/);
  assert.equal(fs.readFileSync(path.join(sitesDir(), site.slug, 'robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n');
  assert.doesNotMatch(sitemapXml(db.listSites(), 'https://x.test'), new RegExp(site.slug));
  const msg = giftMessage(site);
  assert.match(msg, /300 ₪ במקום 500 ₪/);
  assert.match(msg, /39 ₪ לחודש/);
  assert.match(msg, /הסר/);
  assert.match(giftWaLink(site), /^https:\/\/wa\.me\/972521234567\?text=/);
  assert.equal(giftWaLink({ ...site, business: { ...site.business, phone: '072-3213482' } }), null);
});

test('a lead with a gift site who writes to the bot sees the gift and the two ways forward', async () => {
  const { handleIncoming } = await import('../src/bot.js');
  const site = giftForLead(9001);
  const sent = [];
  const io = { sendText: async (to, text) => sent.push({ to, text }), sendButtons: async (to, text, buttons) => sent.push({ to, text, buttons }) };
  await handleIncoming({ from: '972521234567', type: 'text', text: 'היי' }, io, { ackDelayMs: 0 });
  const mine = sent.filter((m) => m.to === '972521234567');
  assert.match(mine.at(-1).text, /כבר הכנו לעסק שלך אתר/);
  assert.match(mine.at(-1).text, new RegExp(site.slug));
  assert.deepEqual(mine.at(-1).buttons.map((b) => b.id), ['call_me', 'pay_now']);
  assert.equal(db.findUser('972521234567').site_id, null, 'not theirs until they pay');
  await handleIncoming({ from: '972521234567', type: 'text', text: 'תשנה את הכותרת' }, io, { ackDelayMs: 0 });
  assert.match(sent.at(-1).text, /כדי להמשיך לערוך/);
  assert.match(sent.at(-1).text, new RegExp(site.slug));
});

test('gift site becomes the customer\'s when their number is approved', async () => {
  const site = giftForLead(9001);
  assert.equal(claimGift('972500000000'), null);
  db.setApproved('972521234567', true);
  const claimed = claimGift('972521234567');
  assert.equal(claimed.id, site.id);
  assert.equal(claimed.business.gift, undefined);
  const u = db.findUser('972521234567');
  assert.equal(u.site_id, site.id);
  assert.equal(u.state, 'site_ready');
  assert.doesNotMatch(fs.readFileSync(path.join(sitesDir(), site.slug, 'index.html'), 'utf8'), /gift-bar/);
  assert.equal(claimGift('972521234567'), null, 'only once');
});

test('design per trade', () => {
  assert.equal(designForTrade('קוסמטיקה / יופי'), 6);
  assert.equal(designForTrade('נגר / נגרות'), 5);
  assert.equal(designForTrade('חשמלאי'), 4);
  assert.equal(designForTrade('צבעי / שיפוצים'), 1);
});
