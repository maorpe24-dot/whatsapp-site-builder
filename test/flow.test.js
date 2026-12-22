import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-'));
process.env.DATA_DIR = tmp;
process.env.BASE_DOMAIN = 'example.co.il';
process.env.ADMIN_WHATSAPP = '972599999999';
process.env.ADMIN_PASSWORD = 'pw';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.PORKBUN_API_KEY;

const db = await import('../src/db.js');
const { handleIncoming, onApproved, localPhone } = await import('../src/bot.js');
const { slugify, normalizeDomain } = await import('../src/slug.js');
const { parseWebhook } = await import('../src/whatsapp.js');
const { createApp } = await import('../src/server.js');
const { config } = await import('../src/config.js');
const { writeSite } = await import('../src/generator.js');

before(() => db.openDb(':memory:'));

function fakeIO() {
  const sent = [];
  return {
    sent,
    sendText: async (to, text) => sent.push({ to, text }),
    sendButtons: async (to, text, buttons) => sent.push({ to, text, buttons }),
    fetchMedia: async () => ({ buffer: Buffer.from('fakejpg'), mime: 'image/jpeg' }),
  };
}
const PHONE = '972501234567';
const say = (io, m) => handleIncoming({ from: PHONE, type: m.buttonId ? 'button' : 'text', text: '', ...m }, io, { ackDelayMs: 0 });
const last = (io) => io.sent.at(-1);

test('unapproved number starts building right away (no price wall first) and admin is notified once', async () => {
  const io = fakeIO();
  await say(io, { text: 'היי' });
  assert.match(last(io).text, /מה שם העסק/);
  assert.doesNotMatch(last(io).text, /300 ₪/);
  await say(io, { text: 'שוב' });
  assert.deepEqual(last(io).buttons.map((b) => b.id), ['type_showcase', 'type_store']);
  const toAdmin = io.sent.filter((m) => m.to === '972599999999');
  assert.equal(toAdmin.length, 1);
  assert.match(toAdmin[0].text, /לקוח חדש/);
  assert.match(toAdmin[0].text, /הודעה ראשונה: היי/);
  assert.match(toAdmin[0].text, /wa\.me\/972501234567/);
});

test('new-customer alert: approved template is used (works outside 24h), plain text as fallback', async () => {
  const { setupAlertTemplate } = await import('../src/whatsapp.js');
  const io = fakeIO();
  io.sendTemplate = async (to, name, lang, params) => io.sent.push({ to, name, lang, params });
  db.setSetting('alert_template_status', 'APPROVED');
  try {
    await handleIncoming({ from: '972507770001', name: 'דנה\nכהן', type: 'text', text: 'היי,\tמה    המחיר?' }, io, { ackDelayMs: 0 });
    const alert = io.sent.find((m) => m.to === '972599999999');
    assert.equal(alert.name, 'siteup_new_lead');
    assert.deepEqual(alert.params, ['דנה כהן', '+972507770001', 'היי, מה   המחיר?']);
    // template refused by Meta -> plain text still goes out
    const io2 = fakeIO();
    io2.sendTemplate = async () => { throw new Error('132001 template not found'); };
    await handleIncoming({ from: '972507770002', type: 'text', text: 'שלום' }, io2, { ackDelayMs: 0 });
    assert.match(io2.sent.find((m) => m.to === '972599999999').text, /לקוח חדש/);
  } finally { db.setSetting('alert_template_status', ''); }

  // with approval off, a brand-new number still alerts the owner, once
  config.requireApproval = false;
  try {
    const io3 = fakeIO();
    await handleIncoming({ from: '972507770003', type: 'text', text: 'היי' }, io3, { ackDelayMs: 0 });
    await handleIncoming({ from: '972507770003', type: 'text', text: 'משה' }, io3, { ackDelayMs: 0 });
    assert.equal(io3.sent.filter((m) => m.to === '972599999999').length, 1);
    // the owner's own messages never alert
    await handleIncoming({ from: '972599999999', type: 'text', text: 'היי' }, io3, { ackDelayMs: 0 });
    assert.equal(io3.sent.filter((m) => m.to === '972599999999' && /לקוח חדש/.test(m.text || '')).length, 1);
  } finally { config.requireApproval = true; }

  // template setup: finds the WABA from the token, creates it, then reports its status
  const savedToken = config.whatsapp.token;
  config.whatsapp.token = 'tok';
  const calls = [];
  let created = false;
  const fakeFetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    const json = (d, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => d });
    if (url.includes('debug_token')) return json({ data: { granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['111'] }] } });
    if (opts.method === 'POST') { created = true; return json({ id: 't1', status: 'PENDING' }); }
    return json({ data: created ? [{ name: 'siteup_new_lead', language: 'he', status: 'APPROVED' }] : [] });
  };
  try {
    let r = await setupAlertTemplate({ adminUrl: 'https://siteup.co.il/admin' }, fakeFetch);
    assert.equal(r.wabaId, '111');
    assert.equal(r.status, 'PENDING');
    const body = JSON.parse(calls.find((c) => c.opts.method === 'POST').opts.body);
    assert.equal(body.category, 'UTILITY');
    // Meta refuses a template that starts or ends with a variable
    const text = body.components.find((c) => c.type === 'BODY').text;
    assert.doesNotMatch(text, /^\{\{|\}\}$/);
    assert.match(calls.find((c) => c.opts.method === 'POST').url, /111\/message_templates/);
    r = await setupAlertTemplate({ wabaId: '111', adminUrl: 'https://siteup.co.il/admin' }, fakeFetch);
    assert.equal(r.status, 'APPROVED');
    assert.equal(r.ok, true);
  } finally { config.whatsapp.token = savedToken; }
});

test('a customer who is not approved yet and sends the Bit screenshot / "שילמתי" alerts the owner (template when approved)', async () => {
  const io = fakeIO();
  const P = '972507770099';
  await handleIncoming({ from: P, name: 'רוני', type: 'text', text: 'היי' }, io, { ackDelayMs: 0 });
  io.sent.length = 0;
  await handleIncoming({ from: P, name: 'רוני', type: 'text', text: 'שילמתי' }, io, { ackDelayMs: 0 });
  const alert = io.sent.find((m) => m.to === '972599999999');
  assert.match(alert.text, /שילם ומחכה לאישור/);
  assert.match(alert.text, /שילמתי/);
  assert.match(io.sent.find((m) => m.to === P).text, /נבדוק את התשלום/);
  // a second one right after doesn't alert again
  await handleIncoming({ from: P, type: 'text', text: 'העברתי' }, io, { ackDelayMs: 0 });
  assert.equal(io.sent.filter((m) => m.to === '972599999999').length, 1);
  // with the approved owner template, the alert goes as a template
  db.setSetting(`paid_alert:${P}`, '');
  db.setSetting('owner_alert_template_status', 'APPROVED');
  io.sendTemplate = async (to, name, lang, params) => io.sent.push({ to, name, params });
  try {
    await handleIncoming({ from: P, type: 'text', text: 'העברתי בביט' }, io, { ackDelayMs: 0 });
    const t = io.sent.filter((m) => m.to === '972599999999').at(-1);
    assert.equal(t.name, 'siteup_owner_alert');
    assert.match(t.params[1], /\+972507770099/);
  } finally { db.setSetting('owner_alert_template_status', ''); }
});

test('full flow after approval: details, photos, site built', async () => {
  const io = fakeIO();
  db.setApproved(PHONE, true);
  await onApproved(PHONE, io);
  assert.match(io.sent[0].text, /אושר/);
  assert.match(last(io).text, /מה שם העסק/);

  await say(io, { text: 'פיצה משה' });
  assert.deepEqual(last(io).buttons.map((b) => b.id), ['type_showcase', 'type_store']);
  await say(io, { buttonId: 'type_showcase' });
  await say(io, { text: 'פיצריה עם תנור אבן' });
  await say(io, { buttonId: 'same_phone' });
  await say(io, { text: 'חיפה' });
  await say(io, { buttonId: 'skip' });
  // sketches of the 3 showcase designs come before any photos
  const sketches = io.sent.slice(-6);
  assert.deepEqual(sketches.map((m) => m.buttons[0].id), ['sketch_6', 'sketch_5', 'sketch_4', 'sketch_1', 'sketch_3', 'sketch_7']);
  assert.match(sketches[0].text, /1\. גרדיאנט/);
  assert.match(sketches[4].text, /\/sketches\/showcase-3\.html/);
  assert.match(sketches[5].text, /פרימיום/);
  assert.doesNotMatch(sketches[5].text, /תשלום/); // free for now
  assert.match(io.sent.at(-7).text, /6 סקיצות/);
  await say(io, { text: 'משהו' });
  assert.match(last(io).text, /איזו סקיצה/);
  await say(io, { buttonId: 'sketch_2' });
  assert.match(last(io).text, /בחרת \*אלגנטי\*/);
  await handleIncoming({ from: PHONE, type: 'image', mediaId: 'm1' }, io, { ackDelayMs: 0 });
  await handleIncoming({ from: PHONE, type: 'image', mediaId: 'm2' }, io, { ackDelayMs: 0 });
  assert.match(last(io).text, /קיבלתי 2 תמונות/);
  await say(io, { buttonId: 'build' });

  // design was chosen up front: the site is built in that design, previews of the others still exist
  for (const n of [1, 2, 3]) assert.ok(fs.existsSync(path.join(tmp, 'sites', 'pitza-msha', `design-${n}.html`)));
  assert.equal(db.getSiteBySlug('pitza-msha').content.theme, 2);
  assert.match(fs.readFileSync(path.join(tmp, 'sites', 'pitza-msha', 'index.html'), 'utf8'), /Frank Ruhl Libre/);

  assert.match(io.sent.at(-2).text, /האתר שלך מוכן/);
  assert.match(io.sent.at(-2).text, /https:\/\/pitza-msha\.example\.co\.il/);
  // then offers to connect Facebook / Instagram
  assert.deepEqual(last(io).buttons.map((b) => b.id), ['social_have', 'social_help', 'social_skip']);
  await say(io, { buttonId: 'social_help' });
  assert.match(last(io).text, /איזה דף לפתוח/);
  await say(io, { text: 'הנה: facebook.com/pizzamoshe וגם @pizza.moshe' });
  assert.match(last(io).text, /חיברתי את פייסבוק ואינסטגרם/);
  const withSocial = fs.readFileSync(path.join(tmp, 'sites', 'pitza-msha', 'index.html'), 'utf8');
  assert.match(withSocial, /https:\/\/facebook\.com\/pizzamoshe/);
  assert.match(withSocial, /https:\/\/www\.instagram\.com\/pizza\.moshe/);
  assert.equal(db.getUser(PHONE).state, 'site_ready');
  const site = db.getSiteBySlug('pitza-msha');
  assert.equal(site.business.phone, '050-1234567');
  assert.equal(site.business.hours, '');
  assert.equal(site.photos.length, 2);
  const html = fs.readFileSync(path.join(tmp, 'sites', site.slug, 'index.html'), 'utf8');
  assert.match(html, /dir="rtl"/);
  assert.match(html, /wa\.me\/972501234567/);
  assert.match(html, /img\/photo-1\.jpg/);
});

test('domain request flow (demo mode) creates a lead for the admin', async () => {
  const io = fakeIO();
  await say(io, { buttonId: 'domain' });
  await say(io, { text: 'pizzamoshe' });
  const offer = last(io);
  assert.ok(offer.buttons.length >= 1, 'offers buttons');
  assert.match(offer.text, /כלול בדמי ההקמה/);
  assert.ok(offer.buttons.some((b) => b.title.endsWith('.co.il')), 'offers a .co.il domain');
  await say(io, { buttonId: 'pick_0' });
  assert.match(last(io).text, /שמרתי לך/);
  assert.doesNotMatch(last(io).text, /₪/);
  assert.ok(io.sent.some((m) => m.to === '972599999999' && /ליד חדש/.test(m.text) && /🛒 לקנייה: https:\/\//.test(m.text)));
  const site = db.getSiteBySlug('pitza-msha');
  assert.equal(site.domain_status, 'requested');
  assert.equal(site.domain, offer.buttons[0].title);
});

test('extra photo after build updates the site', async () => {
  const io = fakeIO();
  await handleIncoming({ from: PHONE, type: 'image', mediaId: 'm3' }, io, { ackDelayMs: 0 });
  assert.match(last(io).text, /עודכן/);
  assert.equal(db.getSiteBySlug('pitza-msha').photos.length, 3);
});

test('http: host routing, caddy ask, admin auth, webhook verify', async () => {
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // fetch() ignores a custom Host header, so use http.get for host routing.
    const page = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: server.address().port, path: '/', headers: { host: 'pitza-msha.example.co.il' } }, (res) => {
        let body = ''; res.on('data', (c) => { body += c; }); res.on('end', () => resolve({ status: res.statusCode, body }));
      }).on('error', reject);
    });
    assert.equal(page.status, 200);
    assert.match(page.body, /dir="rtl"/);
    let r;
    // The service's own homepage: SiteUp in the premium design, opening with the bot-chat demo; customer sites are untouched.
    r = await fetch(`${base}/`); assert.equal(r.status, 200);
    const home = await r.text();
    assert.match(home, /<video id="liveDemo" src="\/home\/img\/how-it-works\.mp4"/);
    assert.match(home, /href="\/privacy"/);
    assert.doesNotMatch(page.body, /\/home\/img\//);
    r = await fetch(`${base}/home/img/how-it-works.mp4`, { headers: { range: 'bytes=0-99' } }); assert.equal(r.status, 206);
    r = await fetch(`${base}/caddy/ask?domain=pitza-msha.example.co.il`); assert.equal(r.status, 200);
    r = await fetch(`${base}/caddy/ask?domain=evil.com`); assert.equal(r.status, 404);
    // requested (unpaid) custom domain must not get a certificate yet
    const site = db.getSiteBySlug('pitza-msha');
    r = await fetch(`${base}/caddy/ask?domain=${site.domain}`); assert.equal(r.status, 404);
    r = await fetch(`${base}/admin`, { redirect: 'manual' }); assert.equal(r.headers.get('location'), '/login?next=%2Fadmin');
    r = await fetch(`${base}/admin`, { headers: { authorization: 'Basic ' + Buffer.from('admin:pw').toString('base64') } });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /פיצה משה/);
    r = await fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=x`); assert.equal(r.status, 403);
    for (const [u, re] of [['/privacy', /מדיניות פרטיות/], ['/terms', /תנאי שימוש/], ['/data-deletion', /מחק את המידע שלי/]]) {
      r = await fetch(`${base}${u}`); assert.equal(r.status, 200); assert.match(await r.text(), re);
    }
  } finally { server.closeAllConnections(); server.close(); }
});

test('first-run setup sets a hashed admin password', async () => {
  const saved = process.env.ADMIN_PASSWORD;
  const { config } = await import('../src/config.js');
  config.admin.password = '';
  const server = createApp({ io: fakeIO() }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/admin`, { redirect: 'manual' });
    assert.equal(r.headers.get('location'), '/setup');
    r = await fetch(`${base}/setup`, { method: 'POST', body: new URLSearchParams({ password: 'short', password2: 'short' }) });
    assert.match(await r.text(), /לפחות 10/);
    r = await fetch(`${base}/setup`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'correct horse battery', password2: 'correct horse battery' }) });
    assert.equal(r.status, 302);
    r = await fetch(`${base}/admin`, { headers: { authorization: 'Basic ' + Buffer.from('admin:correct horse battery').toString('base64') } });
    assert.equal(r.status, 200);
    r = await fetch(`${base}/admin`, { redirect: 'manual', headers: { authorization: 'Basic ' + Buffer.from('admin:wrong').toString('base64') } });
    assert.equal(r.status, 302);
    // setup can't be used again once a password exists
    r = await fetch(`${base}/setup`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'attacker-password', password2: 'attacker-password' }) });
    assert.equal(r.headers.get('location'), '/admin');
  } finally { server.closeAllConnections(); server.close(); config.admin.password = saved; }
});

test('helpers', () => {
  assert.equal(slugify('Pizza Moshe!'), 'pizza-moshe');
  assert.equal(slugify('מספרת יוסי'), 'msprt-yosi');
  assert.equal(normalizeDomain('https://www.Pizza-Moshe.com/'), 'pizza-moshe.com');
  assert.equal(normalizeDomain('not a domain'), null);
  assert.equal(localPhone('972501234567'), '050-1234567');
  const msgs = parseWebhook({ entry: [{ changes: [{ value: { contacts: [{ profile: { name: 'Dana' } }], messages: [
    { id: 'a', from: '9725', type: 'text', text: { body: 'hi' } },
    { id: 'b', from: '9725', type: 'image', image: { id: 'img1' } },
    { id: 'c', from: '9725', type: 'interactive', interactive: { button_reply: { id: 'build', title: 'בנה' } } },
  ] } }] }] });
  assert.deepEqual(msgs.map((m) => [m.type, m.text || m.mediaId || '', m.buttonId || '']), [['text', 'hi', ''], ['image', 'img1', ''], ['button', 'בנה', 'build']]);
});

test('login page sets a session cookie; settings page saves keys', async () => {
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const savedToken = config.whatsapp.token, savedAdmin = config.admin.whatsapp;
  try {
    let r = await fetch(`${base}/login`, { method: 'POST', body: new URLSearchParams({ password: 'nope' }) });
    assert.equal(r.status, 401);
    r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: config.admin.password || 'pw', next: '//evil.com' }) });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), '/admin');
    const cookie = r.headers.get('set-cookie').split(';')[0];
    assert.match(r.headers.get('set-cookie'), /HttpOnly/);
    r = await fetch(`${base}/admin`, { headers: { cookie } });
    assert.equal(r.status, 200);
    // forged cookie is rejected
    r = await fetch(`${base}/admin`, { redirect: 'manual', headers: { cookie: `sb_admin=${Date.now() + 1e9}.abcd` } });
    assert.equal(r.status, 302);
    // POST without session -> 401
    r = await fetch(`${base}/admin/settings`, { method: 'POST', body: new URLSearchParams({ 'whatsapp.token': 'x' }) });
    assert.equal(r.status, 401);
    r = await fetch(`${base}/admin/settings`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ 'whatsapp.token': 'tok-123', 'whatsapp.phoneNumberId': '555', 'admin.whatsapp': '050-1234567' }) });
    assert.equal(r.status, 302);
    assert.equal(config.whatsapp.token, 'tok-123');
    assert.equal(config.admin.whatsapp, '972501234567');
    r = await fetch(`${base}/admin/settings`, { headers: { cookie } });
    const html = await r.text();
    assert.doesNotMatch(html, /tok-123/); // secrets are never shown back
    assert.match(html, /value="555"/);
    // empty secret field keeps the old value; "clear" removes it
    await fetch(`${base}/admin/settings`, { method: 'POST', headers: { cookie }, body: new URLSearchParams({ 'whatsapp.token': '', 'whatsapp.phoneNumberId': '555' }) });
    assert.equal(config.whatsapp.token, 'tok-123');
    await fetch(`${base}/admin/settings`, { method: 'POST', headers: { cookie }, body: new URLSearchParams({ 'clear:whatsapp.token': 'on', 'whatsapp.phoneNumberId': '' }) });
    assert.equal(config.whatsapp.token, savedToken);
    assert.equal(config.admin.whatsapp, savedAdmin);
    // "connect new number" refuses a phone number typed where Meta's id belongs, and changes nothing
    const pnBefore = config.whatsapp.phoneNumberId;
    r = await fetch(`${base}/admin/settings/connect`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ phoneNumberId: '0505556757', wabaId: '972505556757' }) });
    assert.match(decodeURIComponent(r.headers.get('location')), /לא חיברתי כלום/);
    assert.equal(config.whatsapp.phoneNumberId, pnBefore);
    assert.equal(db.getSetting('whatsapp_waba_id') || '', '');
    // a phone number typed as WABA id for the alert template is refused before calling Meta
    r = await fetch(`${base}/admin/settings/alert-template`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ wabaId: '0505556757' }) });
    assert.match(decodeURIComponent(r.headers.get('location')), /לא מזהה חשבון/);
    // the new-customer alert box is on the settings page
    assert.match(await (await fetch(`${base}/admin/settings`, { headers: { cookie } })).text(), /הפעל התראות/);
  } finally { server.closeAllConnections(); server.close(); }
});

test('restart from the middle of the questions', async () => {
  const io = fakeIO();
  const p = '972501112233';
  db.setApproved(p, true);
  await onApproved(p, io);
  await handleIncoming({ from: p, type: 'text', text: 'עסק כלשהו' }, io);
  await handleIncoming({ from: p, type: 'button', buttonId: 'type_showcase' }, io);
  await handleIncoming({ from: p, type: 'text', text: 'משהו' }, io);
  assert.ok(last(io).buttons.some((b) => b.id === 'restart'), 'restart button offered');
  await handleIncoming({ from: p, type: 'button', buttonId: 'restart' }, io);
  assert.match(last(io).text, /מה שם העסק/);
  await handleIncoming({ from: p, type: 'text', text: 'מההתחלה' }, io);
  assert.match(last(io).text, /מה שם העסק/);
  assert.equal(db.getUser(p).state, 'ask_name');
});

test('photos are enhanced (rotated, resized, jpeg)', async () => {
  const { enhancePhoto } = await import('../src/generator.js');
  const sharp = (await import('sharp')).default;
  const png = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#808080' } }).png().toBuffer();
  const out = await enhancePhoto(png);
  assert.equal(out.mime, 'image/jpeg');
  const meta = await sharp(out.buffer).metadata();
  assert.equal(meta.width, 1800);
  assert.equal(await enhancePhoto(Buffer.from('not an image')), null);
});

test('customer edits the site text and photos from WhatsApp (no AI key)', async () => {
  const io = fakeIO();
  const html = () => fs.readFileSync(path.join(tmp, 'sites', 'pitza-msha', 'index.html'), 'utf8');
  await say(io, { buttonId: 'edit' });
  assert.match(last(io).text, /שעות:/);
  await say(io, { text: 'שעות: א-ה 8:00-20:00' });
  assert.match(last(io).text, /עדכנתי את שעות הפעילות/);
  assert.match(html(), /א-ה 8:00-20:00/);
  await say(io, { text: 'הוסף שירות: משלוחים - עד הבית תוך 30 דקות' });
  assert.match(html(), /משלוחים/);
  assert.match(html(), /עד הבית תוך 30 דקות/);
  await say(io, { buttonId: 'undo' });
  assert.doesNotMatch(html(), /משלוחים/);
  const before = db.getSiteBySlug('pitza-msha').photos;
  await say(io, { text: 'תמונה ראשית 3' });
  assert.equal(db.getSiteBySlug('pitza-msha').photos[0], before[2]);
  await say(io, { text: 'מחק תמונה 2' });
  assert.equal(db.getSiteBySlug('pitza-msha').photos.length, before.length - 1);
  await say(io, { text: 'מחק תמונה 99' });
  assert.match(last(io).text, /לא מצאתי/);
  await say(io, { text: 'בלה בלה' }); // unknown, no AI -> help
  assert.match(last(io).text, /בפורמט הזה/);
  await say(io, { buttonId: 'done_edit' });
  assert.equal(db.getUser(PHONE).state, 'site_ready');
  // free text from the main menu also works as an edit
  await say(io, { text: 'טלפון: 052-7654321' });
  assert.match(html(), /052-7654321/);
});

test('photos: "הצג תמונות" sends each photo with its number; reorder by number', async () => {
  const io = fakeIO();
  io.sendImage = async (to, link, caption) => io.sent.push({ to, link, caption });
  let site = db.getSiteBySlug('pitza-msha');
  db.updateSite(site.id, { photos: ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'] });
  await say(io, { text: 'הצג תמונות' });
  const imgs = io.sent.filter((m) => m.link);
  assert.deepEqual(imgs.map((m) => m.caption), ['תמונה 1 (ראשית, בראש האתר)', 'תמונה 2', 'תמונה 3', 'תמונה 4']);
  assert.match(imgs[1].link, /\/img\/b\.jpg$/);
  assert.match(last(io).text, /הזז תמונה 4 למקום 1/);
  assert.equal(db.getUser(PHONE).state, 'editing');
  await say(io, { text: 'הזז תמונה 3 למקום 1' });
  assert.deepEqual(db.getSiteBySlug('pitza-msha').photos, ['c.jpg', 'a.jpg', 'b.jpg', 'd.jpg']);
  await say(io, { text: 'סדר תמונות: 4,2' });
  assert.deepEqual(db.getSiteBySlug('pitza-msha').photos, ['d.jpg', 'a.jpg', 'c.jpg', 'b.jpg']);
  await say(io, { text: 'הזז תמונה 9 למקום 1' });
  assert.match(last(io).text, /בדוק את המספר/);
  db.updateSite(site.id, { photos: site.photos });
  site = db.getSiteBySlug('pitza-msha');
  (await import('../src/generator.js')).writeSite(site);
});

test('every site has a "built with" credit linking to the owner WhatsApp', async () => {
  const html = fs.readFileSync(path.join(tmp, 'sites', 'pitza-msha', 'index.html'), 'utf8');
  assert.match(html, /נבנה עם/);
  assert.match(html, /wa\.me\/972599999999\?text=/);
});

test('online editor: private link, live preview, upload, approve to publish', async () => {
  const { editorUrl } = await import('../src/editor.js');
  const io = fakeIO();
  const app = createApp({ io });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let site = db.getSiteBySlug('pitza-msha');
    const url = new URL(editorUrl(site));
    const t = url.searchParams.get('t');
    let r = await fetch(`${base}/edit/pitza-msha?t=wrong`); assert.equal(r.status, 403);
    r = await fetch(`${base}/edit/pitza-msha?t=${t}`); assert.equal(r.status, 200);
    assert.match(await r.text(), /אישור ופרסום/);
    const post = (p, body) => fetch(`${base}/edit/pitza-msha/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = { business: { ...site.business, name: 'פיצה משה החדשה', facebook: 'javascript:alert(1)' },
      content: { ...site.content, headline: 'כותרת <b>חדשה</b>', theme: 3, sections: ['gallery', 'about'], primaryColor: 'red' },
      photos: [...site.photos].reverse().concat(['../../etc/passwd']) };
    r = await post('preview', { t: 'nope', data }); assert.equal(r.status, 403);
    r = await post('preview', { t, data });
    const prev = await r.text();
    assert.match(prev, /<base href="\/s\/pitza-msha\/">/);
    assert.match(prev, /כותרת &lt;b&gt;חדשה&lt;\/b&gt;/);
    assert.ok(prev.indexOf('<h2>גלריה</h2>') < prev.indexOf('<h2>מי אנחנו</h2>'), 'section order applied');
    // preview doesn't publish
    assert.equal(db.getSiteBySlug('pitza-msha').business.name, 'פיצה משה');
    const sharp = (await import('sharp')).default;
    const jpg = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#f00' } }).jpeg().toBuffer();
    r = await post('photo', { t, image: `data:image/jpeg;base64,${jpg.toString('base64')}` });
    const { name } = await r.json();
    assert.ok(fs.existsSync(path.join(tmp, 'sites', 'pitza-msha', 'img', name)));
    data.photos.push(name);
    data.content.titles = { about: 'הסיפור שלנו' };
    data.content.sectionPhotos = { about: [name], contact: ['../bad.jpg'] };
    r = await post('save', { t, data });
    assert.equal(r.status, 200);
    site = db.getSiteBySlug('pitza-msha');
    assert.equal(site.business.name, 'פיצה משה החדשה');
    assert.equal(site.business.facebook, '');
    assert.equal(site.content.theme, 3);
    assert.match(site.content.primaryColor, /^#[0-9a-fA-F]{6}$/);
    assert.ok(!site.photos.includes('../../etc/passwd'));
    assert.equal(site.photos.at(-1), name);
    const published = fs.readFileSync(path.join(tmp, 'sites', 'pitza-msha', 'index.html'), 'utf8');
    assert.match(published, /פיצה משה החדשה/);
    assert.match(published, /<h2>הסיפור שלנו<\/h2>/);
    assert.match(published, new RegExp(`class="sec-photos"><img src="img/${name}"`));
    assert.deepEqual(site.content.sectionPhotos, { about: [name] });
    assert.ok(io.sent.some((m) => /פורסמו/.test(m.text)));
  } finally { server.closeAllConnections(); server.close(); }
});

test('professional photo editing via Photoroom (mocked): bot command and editor', async () => {
  const sharp = (await import('sharp')).default;
  const fakeJpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#fff' } }).jpeg().toBuffer();
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('photoroom.com')) { calls.push(String(url)); return new Response(fakeJpg, { status: 200 }); }
    return realFetch(url, opts);
  };
  config.photoroom.apiKey = 'test-key';
  const io = fakeIO();
  try {
    await say(io, { text: 'שפר תמונה 1' });
    assert.deepEqual(last(io).buttons.map((b) => b.id), ['enh_white', 'enh_studio', 'enh_cancel']);
    const before = db.getSiteBySlug('pitza-msha').photos;
    await say(io, { buttonId: 'enh_studio' });
    assert.match(calls.at(-1), /image-api\.photoroom\.com\/v2\/edit/);
    const after = db.getSiteBySlug('pitza-msha').photos;
    assert.match(after[0], /^photo-studio-\d+\.jpg$/);
    assert.deepEqual(after.slice(1), before.slice(1));
    assert.match(last(io).text, /שופרה/);
    await say(io, { buttonId: 'undo' });
    assert.deepEqual(db.getSiteBySlug('pitza-msha').photos, before);
    await say(io, { text: 'שפר תמונה 99' });
    assert.match(last(io).text, /אין תמונה 99/);

    const { editorUrl } = await import('../src/editor.js');
    const site = db.getSiteBySlug('pitza-msha');
    const t = new URL(editorUrl(site)).searchParams.get('t');
    const app = createApp({ io });
    config.photoroom.apiKey = 'test-key'; // createApp re-applies saved settings
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      let r = await realFetch(`${base}/edit/pitza-msha?t=${t}`);
      assert.match(await r.text(), /"styles":\["white"/);
      r = await realFetch(`${base}/edit/pitza-msha/enhance`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, photo: site.photos[1], style: 'white' }) });
      const body = await r.json();
      assert.equal(r.status, 200, JSON.stringify(body));
      const { name } = body;
      assert.match(calls.at(-1), /sdk\.photoroom\.com\/v1\/segment/);
      assert.ok(fs.existsSync(path.join(tmp, 'sites', 'pitza-msha', 'img', name)));
      r = await realFetch(`${base}/edit/pitza-msha/enhance`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, photo: '../x', style: 'white' }) });
      assert.equal(r.status, 400);
    } finally { server.closeAllConnections(); server.close(); }
  } finally {
    globalThis.fetch = realFetch;
    config.photoroom.apiKey = '';
  }
});

test('free white-background editing on our own server (rembg, mocked)', async () => {
  const sharp = (await import('sharp')).default;
  const cutout = await sharp({ create: { width: 60, height: 30, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await sharp({ create: { width: 20, height: 20, channels: 4, background: '#f00' } }).png().toBuffer(), left: 20, top: 5 }]).png().toBuffer();
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith('http://rembg:7000')) { calls.push(String(url)); return new Response(cutout, { status: 200 }); }
    return realFetch(url, opts);
  };
  config.rembgUrl = 'http://rembg:7000';
  const io = fakeIO();
  try {
    await say(io, { text: 'שפר תמונה 2' });
    assert.deepEqual(last(io).buttons.map((b) => b.id), ['enh_white', 'enh_cancel'], 'no studio without Photoroom');
    await say(io, { buttonId: 'enh_white' });
    assert.equal(calls.at(-1), 'http://rembg:7000/api/remove');
    const name = db.getSiteBySlug('pitza-msha').photos[1];
    assert.match(name, /^photo-white-/);
    const img = sharp(fs.readFileSync(path.join(tmp, 'sites', 'pitza-msha', 'img', name)));
    const meta = await img.metadata();
    assert.equal(meta.width, meta.height, 'square product shot');
    const { data } = await img.raw().toBuffer({ resolveWithObject: true });
    assert.ok(data[0] > 200 && data[1] > 200 && data[2] > 200, 'corner is white: ' + [...data.slice(0, 3)] + ' ' + JSON.stringify(meta));
  } finally {
    globalThis.fetch = realFetch;
    config.rembgUrl = '';
  }
});

test('background that fits the business (Gemini, mocked): bot buttons, list with rembg, editor', async () => {
  const sharp = (await import('sharp')).default;
  const fakeJpg = await sharp({ create: { width: 80, height: 60, channels: 3, background: '#cfa' } }).jpeg().toBuffer();
  const realFetch = globalThis.fetch;
  const prompts = [];
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('generativelanguage.googleapis.com')) {
      prompts.push(JSON.parse(opts.body).contents[0].parts.at(-1).text);
      return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: fakeJpg.toString('base64') } }] } }] });
    }
    return realFetch(url, opts);
  };
  config.gemini.apiKey = 'test-key';
  const io = fakeIO();
  try {
    await say(io, { text: 'שפר תמונה 1' });
    assert.deepEqual(last(io).buttons.map((b) => b.id), ['enh_ai', 'enh_scene', 'enh_cancel']);
    assert.match(last(io).text, /רקע שמתאים לעסק/);
    const before = db.getSiteBySlug('pitza-msha').photos;
    fs.writeFileSync(path.join(tmp, 'sites', 'pitza-msha', 'img', before[0]), fakeJpg);
    await say(io, { buttonId: 'enh_scene' });
    assert.match(prompts.at(-1), /Replace ONLY the background/);
    assert.match(prompts.at(-1), /EXACTLY as it is/);
    const after = db.getSiteBySlug('pitza-msha').photos;
    assert.match(after[0], /^photo-scene-\d+\.jpg$/);
    assert.deepEqual(after.slice(1), before.slice(1));
    await say(io, { buttonId: 'undo' });
    assert.deepEqual(db.getSiteBySlug('pitza-msha').photos, before);

    // With rembg too there are 4 choices: a WhatsApp list.
    config.rembgUrl = 'http://rembg:7000';
    const lists = [];
    io.sendList = async (to, text, button, rows) => lists.push(rows.map((r) => r.id));
    await say(io, { text: 'שפר תמונה 1' });
    assert.deepEqual(lists.at(-1), ['enh_ai', 'enh_white', 'enh_scene', 'enh_cancel']);
    config.rembgUrl = '';

    const { editorUrl } = await import('../src/editor.js');
    const site = db.getSiteBySlug('pitza-msha');
    const t = new URL(editorUrl(site)).searchParams.get('t');
    const app = createApp({ io });
    config.gemini.apiKey = 'test-key';
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      let r = await realFetch(`${base}/edit/pitza-msha?t=${t}`);
      assert.match(await r.text(), /"styles":\["ai","scene"\]/);
      r = await realFetch(`${base}/edit/pitza-msha/enhance`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, photo: site.photos[0], style: 'scene' }) });
      assert.equal(r.status, 200);
      assert.match((await r.json()).name, /^photo-scene-/);
    } finally { server.closeAllConnections(); server.close(); }
  } finally {
    globalThis.fetch = realFetch;
    config.gemini.apiKey = '';
    config.rembgUrl = '';
  }
});

test('online store: products from WhatsApp (photo + caption), catalog with cart on the site', async () => {
  const io = fakeIO();
  const p = '972507770000';
  const S = (m) => handleIncoming({ from: p, type: m.buttonId ? 'button' : (m.image ? 'image' : 'text'), ...m }, io, { ackDelayMs: 0 });
  db.setApproved(p, true);
  await onApproved(p, io);
  await S({ text: 'הקונדיטוריה של דנה' });
  await S({ buttonId: 'type_store' });
  await S({ text: 'עוגות בעבודת יד' });
  await S({ buttonId: 'same_phone' });
  await S({ buttonId: 'skip' });
  await S({ buttonId: 'skip' });
  assert.match(io.sent.at(-2).text, /5\. תפריט/); // store sketches (the premium one is last)
  await S({ buttonId: 'sketch_2' });
  await S({ type: 'image', image: true, mediaId: 'm1' });
  await S({ buttonId: 'build' });
  assert.match(last(io).text, /מוצרים/);
  await S({ buttonId: 'build' });
  assert.match(last(io).text, /עוד לא הוספת מוצרים/);
  await S({ type: 'image', image: true, mediaId: 'm2', text: 'עוגת שוקולד - 120 - ללא גלוטן' });
  assert.match(last(io).text, /נוסף: \*עוגת שוקולד\* – 120 ₪/);
  await S({ type: 'image', image: true, mediaId: 'm3' }); // photo without caption
  assert.match(last(io).text, /השם והמחיר/);
  await S({ text: 'עוגת גבינה: 95 ₪' });
  assert.match(last(io).text, /עוגת גבינה/);
  await S({ text: 'משלוח עד הבית - 25' }); // product without photo
  await S({ buttonId: 'build' });
  const site = db.listSites().find((x) => x.owner_phone === p);
  assert.equal(site.business.siteType, 'store');
  assert.deepEqual(site.content.products.map((x) => [x.name, x.price, !!x.photo]), [['עוגת שוקולד', 120, true], ['עוגת גבינה', 95, true], ['משלוח עד הבית', 25, false]]);
  const html = fs.readFileSync(path.join(tmp, 'sites', site.slug, 'index.html'), 'utf8');
  assert.match(html, /class="cart-btn"/);
  assert.match(html, /הוסף לסל/);
  assert.match(html, /href="#shop"/);
  assert.ok(html.indexOf('id="shop"') < html.indexOf('<h2>מי אנחנו</h2>'), 'products come first');
  // Store designs are different layouts, with their own names in the design list.
  assert.match(last(io).text + io.sent.map((m) => m.text || '').join('\n'), /בוטיק/);
  const menu = fs.readFileSync(path.join(tmp, 'sites', site.slug, 'design-2.html'), 'utf8');
  assert.match(menu, /class="cbar"/);
  assert.match(menu, /data-add="0"/);
  assert.match(fs.readFileSync(path.join(tmp, 'sites', site.slug, 'design-3.html'), 'utf8'), /Bellefair/);
});

test('store: manage products from WhatsApp and the online editor', async () => {
  const io = fakeIO();
  const p = '972507770000';
  const S = (m) => handleIncoming({ from: p, type: m.buttonId ? 'button' : (m.image ? 'image' : 'text'), ...m }, io, { ackDelayMs: 0 });
  const site0 = db.listSites().find((x) => x.owner_phone === p);
  await S({ buttonId: 'social_skip' });
  await S({ text: 'מחיר מוצר 1: 99' });
  assert.match(last(io).text, /עודכן ל-99 ₪/);
  await S({ text: 'הוסף מוצר: עוגיות - 30' });
  await S({ type: 'image', image: true, mediaId: 'm9', text: 'מגש פירות - 150' });
  assert.match(last(io).text, /מגש פירות/);
  await S({ text: 'מחק מוצר 3' });
  let site = db.getSite(site0.id);
  assert.deepEqual(site.content.products.map((x) => [x.name, x.price]), [['עוגת שוקולד', 99], ['עוגת גבינה', 95], ['עוגיות', 30], ['מגש פירות', 150]]);
  assert.ok(site.content.products[3].photo);

  const { editorUrl } = await import('../src/editor.js');
  const t = new URL(editorUrl(site)).searchParams.get('t');
  const app = createApp({ io });
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    let r = await fetch(`${base}/edit/${site.slug}?t=${t}`);
    assert.match(await r.text(), /הוסף מוצר/);
    const data = { business: { ...site.business, paymentLink: 'https://pay.example.co.il/dana' },
      content: { ...site.content, products: [{ name: 'עוגה חדשה', price: '45.5', desc: 'טעים', photo: site.content.products[3].photo }, { name: '', price: 3 }, { name: 'בלי מחיר', price: '' }, { name: 'רע', price: 5, photo: '../../x' }] },
      photos: site.photos };
    r = await fetch(`${base}/edit/${site.slug}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, data }) });
    assert.equal(r.status, 200);
    site = db.getSite(site0.id);
    assert.deepEqual(site.content.products, [{ name: 'עוגה חדשה', price: 45.5, desc: 'טעים', photo: data.content.products[0].photo }, { name: 'בלי מחיר', price: null, desc: '' }, { name: 'רע', price: 5, desc: '' }]);
    const html = fs.readFileSync(path.join(tmp, 'sites', site.slug, 'index.html'), 'utf8');
    assert.match(html, /href="https:\/\/pay\.example\.co\.il\/dana"/);
    assert.match(html, /מחיר בטלפון/);
    // switching to a showcase site keeps the catalog but removes the cart
    data.business.siteType = 'showcase';
    await fetch(`${base}/edit/${site.slug}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, data }) });
    const html2 = fs.readFileSync(path.join(tmp, 'sites', site.slug, 'index.html'), 'utf8');
    assert.doesNotMatch(html2, /class="cart-btn"/);
    assert.match(html2, /עוגה חדשה/);
  } finally { server.closeAllConnections(); server.close(); }
});

test('whatsapp connection check reports token and number status without leaking the token', async () => {
  const { checkWhatsApp } = await import('../src/whatsapp.js');
  const { config } = await import('../src/config.js');
  const saved = { ...config.whatsapp };
  Object.assign(config.whatsapp, { token: 'SECRET-TOKEN', phoneNumberId: '123' });
  try {
    const fake = async (url) => ({
      ok: true,
      json: async () => (url.includes('debug_token')
        ? { data: { is_valid: true, type: 'SYSTEM_USER', expires_at: 0, scopes: ['whatsapp_business_messaging'] } }
        : { display_phone_number: '+972 50-000-0000', verified_name: 'Site Bot' }),
    });
    const r = await checkWhatsApp(fake);
    const text = r.lines.join('\n');
    assert.match(text, /הטוקן תקין/);
    assert.match(text, /לא פג/);
    assert.match(text, /חסרה הרשאה: whatsapp_business_management/);
    assert.match(text, /המספר מחובר/);
    assert.doesNotMatch(text, /SECRET-TOKEN/);
  } finally { Object.assign(config.whatsapp, saved); }
});

test('admin can delete unused sites; files move to trash and the owner is reset', async () => {
  const site = db.createSite({ owner_phone: '972500000777', slug: 'to-delete', business: { name: 'למחיקה', phone: '050-0000777' }, content: { headline: 'x', tagline: 'y', about: 'z', primaryColor: '#111111', accentColor: '#222222' }, photos: [] });
  writeSite(site);
  const u = db.getUser('972500000777'); u.site_id = site.id; u.state = 'site_ready'; db.saveUser(u);
  const server = createApp({ io: fakeIO() }).listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const auth = { authorization: 'Basic ' + Buffer.from('admin:pw').toString('base64') };
    const admin = await (await fetch(`${base}/admin`, { headers: auth })).text();
    assert.match(admin, new RegExp(`name="ids" value="${site.id}"`));
    const r = await fetch(`${base}/admin/sites/delete`, { method: 'POST', redirect: 'manual', headers: { ...auth, 'content-type': 'application/x-www-form-urlencoded' }, body: `ids=${site.id}` });
    assert.match(decodeURIComponent(r.headers.get('location')), /נמחקו: למחיקה/);
    assert.equal(db.getSite(site.id), null);
    assert.ok(!fs.existsSync(path.join(tmp, 'sites', 'to-delete')));
    assert.ok(fs.readdirSync(path.join(tmp, 'deleted-sites')).some((d) => d.startsWith('to-delete-')));
    const after = db.getUser('972500000777');
    assert.equal(after.site_id, null);
    assert.equal(after.state, 'new');
  } finally { server.closeAllConnections(); server.close(); }
});

test('stock photos: matched to business type, added after own photos, credited, and "עוד תמונות" adds more', async () => {
  const sharp = (await import('sharp')).default;
  const jpg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#c86' } }).jpeg().toBuffer();
  const { queryFor, addStockPhotos } = await import('../src/stock.js');
  const queries = [];
  let nextId = 100;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    url = String(url);
    if (url.startsWith('https://api.pexels.com/')) {
      assert.equal(opts.headers.Authorization, 'pexels-key');
      queries.push(new URL(url).searchParams.get('query'));
      return { ok: true, json: async () => ({ photos: Array.from({ length: 8 }, () => { const id = nextId++; return { id, url: `https://www.pexels.com/photo/${id}/`, alt: `${new URL(url).searchParams.get('query')} photo`, photographer: 'Dana Cohen', src: { large2x: `https://images.pexels.com/${id}.jpg` } }; }) }) };
    }
    if (url.startsWith('https://images.pexels.com/')) return { ok: true, arrayBuffer: async () => jpg.buffer.slice(jpg.byteOffset, jpg.byteOffset + jpg.length) };
    return realFetch(url, opts);
  };
  config.pexels.apiKey = 'pexels-key';
  try {
    assert.equal(await queryFor('מספרה לגברים'), 'barber shop');
    const added = await addStockPhotos('stock-test', 'אינסטלטור', 3);
    assert.equal(added.length, 3);
    assert.equal(queries[queries.length - 3], 'plumber at work');
    assert.ok(fs.existsSync(path.join(tmp, 'sites', 'stock-test', 'img', added[0].file)));

    // Existing site gets more photos from WhatsApp, with credit in the footer.
    const io = fakeIO();
    const site0 = db.listSites().find((x) => x.owner_phone === PHONE);
    const before = site0.photos.length;
    await say(io, { text: 'עוד תמונות' });
    assert.match(last(io).text, /הוספתי 3 תמונות מקצועיות/);
    const site = db.getSite(site0.id);
    assert.equal(site.photos.length, before + 3);
    assert.deepEqual(site.photos.slice(0, before), site0.photos, 'own photos stay first');
    const html = fs.readFileSync(path.join(tmp, 'sites', site.slug, 'index.html'), 'utf8');
    assert.match(html, /Dana Cohen/);
    assert.match(html, /href="https:\/\/www\.pexels\.com"/);

    // Pixabay is used when its key is set (photos downloaded, never hotlinked).
    config.pixabay.apiKey = 'pixa-key';
    globalThis.fetch = async (url) => {
      url = String(url);
      if (url.startsWith('https://pixabay.com/api/')) {
        assert.equal(new URL(url).searchParams.get('key'), 'pixa-key');
        return { ok: true, json: async () => ({ hits: [1, 2, 3, 4].map((i) => ({ id: 900 + i, tags: 'flowers, bouquet, roses', pageURL: `https://pixabay.com/photos/x-${i}/`, user: 'pixuser', largeImageURL: `https://cdn.pixabay.com/${i}.jpg` })) }) };
      }
      return { ok: true, arrayBuffer: async () => jpg.buffer.slice(jpg.byteOffset, jpg.byteOffset + jpg.length) };
    };
    const px = await addStockPhotos('stock-test2', 'פרחים', 2);
    assert.deepEqual(px.map((x) => [x.file, x.source]), [['stock-px901.jpg', 'Pixabay'], ['stock-px902.jpg', 'Pixabay']]);
  } finally {
    globalThis.fetch = realFetch;
    config.pexels.apiKey = '';
    config.pixabay.apiKey = '';
  }
});

test('guided Facebook + Instagram opening: steps, ready images and texts, stuck alerts admin, links saved', async () => {
  const io = fakeIO();
  io.sendImageButtons = async (to, link, text, buttons) => io.sent.push({ to, link, text, buttons });
  const site0 = db.listSites().find((x) => x.owner_phone === PHONE);
  db.updateSite(site0.id, { business: { ...site0.business, facebook: '', instagram: '' } });
  await say(io, { text: 'מנו' }).catch(() => {});
  await say(io, { buttonId: 'social_help' });
  assert.match(last(io).text, /איזה דף לפתוח/);
  await say(io, { buttonId: 'g_both' });
  assert.match(io.sent.at(-2).text, /מתחילים עם \*פייסבוק ואחר כך אינסטגרם\*/);
  assert.match(last(io).text, /facebook\.com\/pages\/create/);
  await say(io, { buttonId: 'g_done' });
  // step 2 sends the page name and then the intro text as its own message to copy
  assert.match(io.sent.at(-2).text, /שם הדף/);
  assert.ok(io.sent.at(-1).text.length > 5 && !io.sent.at(-1).buttons);
  await say(io, { buttonId: 'g_done' });
  assert.match(last(io).link, /img\/social-profile\.jpg$/);
  const img = path.join(tmp, 'sites', site0.slug, 'img');
  assert.ok(fs.existsSync(path.join(img, 'social-profile.jpg')) && fs.existsSync(path.join(img, 'social-cover.jpg')));
  const { default: sharp } = await import('sharp');
  const cov = await sharp(path.join(img, 'social-cover.jpg')).metadata();
  assert.deepEqual([cov.width, cov.height], [1640, 624]);
  await say(io, { buttonId: 'g_stuck' });
  assert.match(io.sent.find((m) => m.to === '972599999999' && /צריך עזרה/.test(m.text)).text, /שלב 3 מתוך 6/);
  assert.match(last(io).text, /יחזור אליך בטלפון/);
  await say(io, { text: 'https://www.facebook.com/pirhey.shaked' });
  assert.match(io.sent.at(-2).text, /עכשיו נעבור ל\*אינסטגרם\*/);
  assert.match(last(io).text, /אינסטגרם, שלב 1/);
  await say(io, { buttonId: 'g_later' });
  assert.match(last(io).text, /כשתרצה להמשיך/);
  await say(io, { text: 'אינסטגרם' });
  assert.match(last(io).text, /אינסטגרם, שלב 1/);
  for (let i = 0; i < 5; i++) await say(io, { buttonId: 'g_done' });
  assert.match(io.sent.filter((m) => m.text).at(-1).text + io.sent.at(-1).text, /שם המשתמש|ביו|@/);
  await say(io, { text: 'pirhey.shaked' });
  assert.match(last(io).text, /חיברתי את אינסטגרם/);
  const site = db.getSite(site0.id);
  assert.equal(site.business.facebook, 'https://www.facebook.com/pirhey.shaked');
  assert.equal(site.business.instagram, 'https://www.instagram.com/pirhey.shaked');
  assert.equal(db.getUser(PHONE).state, 'site_ready');
});

test('connectNumber subscribes the app and registers the number', async () => {
  const { connectNumber } = await import('../src/whatsapp.js');
  const { config } = await import('../src/config.js');
  const old = config.whatsapp.token; config.whatsapp.token = 'tok';
  const calls = [];
  const fake = async (url, opt) => { calls.push([url, JSON.parse(opt.body)]); return { ok: true, json: async () => ({ success: true }) }; };
  const r = await connectNumber({ phoneNumberId: '111', wabaId: '222', pin: '123456' }, fake);
  config.whatsapp.token = old;
  assert.equal(r.ok, true);
  assert.match(calls[0][0], /222\/subscribed_apps$/);
  assert.match(calls[1][0], /111\/register$/);
  assert.deepEqual(calls[1][1], { messaging_product: 'whatsapp', pin: '123456' });
});

test('a plain greeting mid-build starts over, and admin reset works', async () => {
  const phone = '972500000777';
  db.setApproved(phone, true, null);
  const io = fakeIO();
  const u = db.getUser(phone); u.state = 'ask_type'; db.saveUser(u);
  await handleIncoming({ from: phone, type: 'text', text: 'היי' }, io, { ackDelayMs: 0 });
  assert.match(io.sent.at(-1).text, /מה שם העסק/);
  assert.equal(db.getUser(phone).state, 'ask_name');
  const u2 = db.getUser(phone); u2.state = 'ask_type'; db.saveUser(u2);
  db.resetUser(phone);
  assert.equal(db.getUser(phone).state, 'new');
});

test('Gemini: AI photos for the trade and AI enhance, falls back cleanly', async () => {
  const { generateImage } = await import('../src/gemini.js');
  const { addStockPhotos } = await import('../src/stock.js');
  const sharpLib = (await import('sharp')).default;
  const png = await sharpLib({ create: { width: 40, height: 30, channels: 3, background: '#888' } }).png().toBuffer();
  const old = { ...config.gemini }; const oldPx = config.pixabay.apiKey;
  config.gemini.apiKey = 'g'; config.pixabay.apiKey = '';
  const calls = [];
  const fake = async (url, opt) => {
    calls.push({ url, body: JSON.parse(opt.body) });
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] } }] }) };
  };
  const one = await generateImage('x', { fetchImpl: fake });
  assert.ok(one.buffer.length > 10);
  assert.match(calls[0].url, /gemini-nano-banana-2\.1:generateContent$/);
  assert.deepEqual(calls[0].body.generationConfig.responseModalities, ['IMAGE']);
  const got = await addStockPhotos('ai-test', 'ציפורניים', 3, { fetchImpl: fake });
  assert.equal(got.length, 3);
  assert.ok(got.every((g) => g.source === 'AI' && /^ai-\d+\.jpg$/.test(g.file)));
  const failing = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'bad key' } }) });
  assert.deepEqual(await addStockPhotos('ai-test', 'ציפורניים', 2, { fetchImpl: failing }), []);
  Object.assign(config.gemini, old); config.pixabay.apiKey = oldPx;
});

test('Gemini billing/quota error pauses AI photo styles instead of failing for every customer', async () => {
  const g = await import('../src/gemini.js');
  const { availableStyles } = await import('../src/photoedit.js');
  const old = { ...config.gemini };
  config.gemini.apiKey = 'g'; g.clearGeminiPause();
  assert.ok(availableStyles().includes('ai') && availableStyles().includes('scene'));
  const quota = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'You exceeded your current quota, please check your plan and billing details.' } }) });
  await assert.rejects(g.generateImage('x', { fetchImpl: quota }), /Gemini 429/);
  assert.equal(g.geminiOn(), false);
  assert.ok(g.geminiPause());
  assert.ok(!availableStyles().includes('ai') && !availableStyles().includes('scene'));
  assert.match(g.explainGeminiError('Gemini 429: You exceeded your current quota'), /אמצעי תשלום/);
  // The admin check still tries (force), and a success clears the pause.
  const png = Buffer.from('x');
  const ok = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] } }] }) });
  await g.generateImage('x', { fetchImpl: ok, force: true });
  assert.equal(g.geminiOn(), true);
  g.clearGeminiPause(); Object.assign(config.gemini, old);
});

test('delivery reports: failed message shows a reason in admin', async () => {
  const { parseStatuses, failReason } = await import('../src/whatsapp.js');
  const body = { entry: [{ changes: [{ value: { statuses: [{ recipient_id: '972522496244', status: 'failed', errors: [{ code: 131047, title: 'Re-engagement message' }] }] } }] }] };
  const [st] = parseStatuses(body);
  assert.equal(st.to, '972522496244');
  assert.equal(st.status, 'failed');
  assert.match(failReason(st.code, st.error), /24 שעות/);
});

test('stock relevance: carpentry keeps wood/work shots, drops unrelated, pushes models down', async () => {
  const { searchStock, planFor } = await import('../src/stock.js');
  const old = config.pixabay.apiKey; config.pixabay.apiKey = 'k';
  const hits = [
    { id: 1, tags: 'woman, model, portrait, fashion' },
    { id: 2, tags: 'woman, wood, beautiful' },
    { id: 3, tags: 'wood, workshop, saw, carpenter' },
    { id: 4, tags: 'furniture, table, wooden' },
    { id: 5, tags: 'sunset, beach' },
  ].map((h) => ({ ...h, largeImageURL: `https://cdn/${h.id}.jpg`, user: 'u', pageURL: 'p' }));
  const fake = async () => ({ ok: true, json: async () => ({ hits }) });
  const got = await searchStock(await planFor('נגר'), 3, { fetchImpl: fake });
  config.pixabay.apiKey = old;
  assert.deepEqual(got.map((g) => g.id), [3, 4, 2]);
});

test('stock: trade named first wins (styrofoam "cake-like" is not a bakery), avoid words drop look-alikes', async () => {
  const { planFor, scorePhoto } = await import('../src/stock.js');
  const plan = await planFor('העסק עוסק במכירת קלקר חתוך לפי הזמנה. אותיות וספרות. דמוי עוגה בצורות וגדלים שונים');
  assert.match(plan.queries[0], /styrofoam/);
  assert.equal(scorePhoto('beers, glasses of beer, foam', plan), null);
  assert.equal(scorePhoto('styrofoam, construction site, waste', plan), null);
  assert.ok(scorePhoto('polystyrene, texture, white', plan) > 0);
  assert.match((await planFor('מאפייה ועוגות')).queries[0], /bakery/);
});

test('admin can edit any site: opens the customer editor, banner, optional customer notice', async () => {
  const io = fakeIO();
  const app = createApp({ io });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const site = db.listSites()[0];
    let r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: config.admin.password || 'pw' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    r = await fetch(`${base}/admin/sites/${site.id}/edit`, { redirect: 'manual' });
    assert.equal(r.status, 302); assert.match(r.headers.get('location'), /^\/login/); // not for strangers
    r = await fetch(`${base}/admin/sites/${site.id}/edit`, { redirect: 'manual', headers: { cookie } });
    const loc = r.headers.get('location');
    assert.match(loc, new RegExp(`^/edit/${site.slug}\\?t=`));
    r = await fetch(base + loc, { headers: { cookie } });
    assert.match(await r.text(), /עריכה מהניהול/);
    r = await fetch(base + loc);
    assert.doesNotMatch(await r.text(), /עריכה מהניהול/); // the customer's own view has no admin banner
    const t = new URL(base + loc).searchParams.get('t');
    const data = { business: site.business, content: { ...site.content, headline: 'כותרת שהמנהל תיקן' }, photos: site.photos };
    const before = io.sent.length;
    r = await fetch(`${base}/edit/${site.slug}/save`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ t, data, notify: false }) });
    assert.equal(r.status, 200);
    assert.equal(db.getSite(site.id).content.headline, 'כותרת שהמנהל תיקן');
    assert.equal(io.sent.length, before); // admin chose not to notify
    await fetch(`${base}/edit/${site.slug}/save`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ t, data, notify: true }) });
    await new Promise((ok) => setTimeout(ok, 20));
    assert.match(io.sent.at(-1).text, /עדכנו עבורך את האתר/);
    r = await fetch(`${base}/admin`, { headers: { cookie } });
    assert.match(await r.text(), new RegExp(`/admin/sites/${site.id}/edit`));
  } finally { server.close(); }
});

test('photo enhancement: removes a yellow-bulb cast and brightens a dark photo, same size and content', async () => {
  const { enhancePhoto } = await import('../src/generator.js');
  const sharp = (await import('sharp')).default;
  // dark, yellow "white wall" with a darker object in the middle
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#8a7a3c"/><rect x="150" y="80" width="100" height="140" fill="#3a3218"/></svg>';
  const input = await sharp(Buffer.from(svg)).jpeg().toBuffer();
  const out = await enhancePhoto(input);
  const meta = await sharp(out.buffer).metadata();
  assert.equal(meta.width, 400); assert.equal(meta.height, 300);
  const [r, g, b] = (await sharp(out.buffer).stats()).channels.map((c) => c.mean);
  const [r0, , b0] = (await sharp(input).stats()).channels.map((c) => c.mean);
  assert.ok(r - b < (r0 - b0) / 2, `cast reduced: before ${Math.round(r0 - b0)}, after ${Math.round(r - b)}`);
  assert.ok((r + g + b) / 3 > (r0 + b0) / 2, 'brighter');
});

test('product photos become studio shots: cut out (rembg) on a clean background with a shadow; bad masks fall back', async () => {
  const http = await import('node:http');
  const sharp = (await import('sharp')).default;
  const { studioProductShot, saveProductPhoto } = await import('../src/photoedit.js');
  let mode = 'object';
  const srv = http.createServer(async (req, res) => {
    for await (const _ of req) { /* drain */ }
    const w = 400, h = 300;
    const shape = mode === 'object' ? `<circle cx="200" cy="150" r="80" fill="#c02626"/>` : `<rect width="${w}" height="${h}" fill="#c02626"/>`;
    const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${shape}</svg>`)).png().toBuffer();
    res.writeHead(200, { 'content-type': 'image/png' }); res.end(png);
  }).listen(0);
  await new Promise((r) => srv.on('listening', r));
  const old = config.rembgUrl; config.rembgUrl = `http://127.0.0.1:${srv.address().port}`;
  try {
    const photo = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#7a6a40' } }).jpeg().toBuffer();
    const out = await studioProductShot(photo);
    assert.ok(out, 'studio shot made');
    const m = await sharp(out).metadata();
    assert.equal(m.width, m.height);
    const corner = await sharp(await sharp(out).extract({ left: 0, top: 0, width: 20, height: 20 }).toBuffer()).stats();
    assert.ok(corner.channels.every((c) => c.mean > 200), 'light studio background');
    const mid = await sharp(await sharp(out).extract({ left: Math.round(m.width / 2) - 5, top: Math.round(m.height * 0.68) - 5, width: 10, height: 10 }).toBuffer()).stats();
    assert.ok(mid.channels[0].mean > 150 && mid.channels[1].mean < 90, `the red product is there: ${mid.channels.map((c) => Math.round(c.mean))}`);
    mode = 'all'; // mask = whole photo (a room, not a product) -> no studio shot
    assert.equal(await studioProductShot(photo), null);
    const name = await saveProductPhoto('studio-test', { buffer: photo, mime: 'image/jpeg' }, 'photo-501.jpg');
    assert.equal(name, 'photo-501.jpg'); // falls back to the regular enhanced photo
  } finally { config.rembgUrl = old; srv.close(); }
});

test('funnel: stage + stuck/active/done status per customer', async () => {
  const { customerStatus, funnelSummary } = await import('../src/funnel.js');
  const now = Date.parse('2026-12-09T12:00:00Z');
  const mk = (o) => ({ phone: '9725', approved: 1, site_id: null, draft: '{}', updated_at: '2026-12-09 11:00:00', ...o });
  const stuck = customerStatus(mk({ state: 'ask_photos', updated_at: '2026-12-07 10:00:00', draft: '{"name":"נגרות דני"}' }), now);
  assert.equal(stuck.status, 'stuck'); assert.equal(stuck.label, 'שליחת תמונות'); assert.equal(stuck.business, 'נגרות דני');
  assert.equal(customerStatus(mk({ state: 'ask_category' }), now).status, 'active');
  assert.equal(customerStatus(mk({ state: 'site_ready', site_id: 3 }), now).status, 'done');
  assert.equal(customerStatus(mk({ state: 'new', approved: 0 }), now).status, 'waiting');
  const f = funnelSummary([mk({ state: 'ask_photos' }), mk({ state: 'site_ready', site_id: 1 })], now);
  assert.equal(f.reached.find((r) => r.state === 'ask_photos').count, 2);
  assert.equal(f.reached.find((r) => r.state === 'site_ready').count, 1);
  const { funnelSection } = await import('../src/pages.js');
  assert.match(funnelSection([mk({ state: 'ask_photos', updated_at: '2026-12-01 10:00:00' })], now), /נתקע/);
});

test('legal: every site gets accessibility statement, privacy, terms; footer links; a11y menu; opt-out "הסר"', async () => {
  const site = db.listSites()[0];
  site.business = { ...site.business, siteType: 'store' };
  writeSite(site);
  const dir = path.join(tmp, 'sites', site.slug);
  const index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  for (const f of ['accessibility.html', 'privacy.html', 'terms.html']) {
    assert.ok(fs.existsSync(path.join(dir, f)), f);
    assert.match(index, new RegExp(`href="${f}"`));
  }
  assert.match(index, /class="skip" href="#main"/);
  assert.match(index, /<main id="main"/);
  assert.match(index, /id="a11yBtn"/);
  assert.match(index, /for="cName"/);
  assert.match(fs.readFileSync(path.join(dir, 'accessibility.html'), 'utf8'), /5568/);
  const terms = fs.readFileSync(path.join(dir, 'terms.html'), 'utf8');
  assert.match(terms, /14 יום/); assert.match(terms, /100 ₪/);
  const { readableColor } = await import('../src/generator.js');
  assert.notEqual(readableColor('#f5c542'), '#f5c542'); // too light for white text: darkened
  assert.equal(readableColor('#1a1a1a'), '#1a1a1a');
  const { missingLegal } = await import('../src/sitelegal.js');
  assert.ok(missingLegal({ siteType: 'store' }).includes('מספר עוסק / ח.פ.'));

  const io = fakeIO();
  await handleIncoming({ from: '972500000777', type: 'text', text: 'הסר' }, io, { ackDelayMs: 0 });
  assert.match(last(io).text, /הוסרת/);
  assert.ok(db.getSetting('optout:972500000777'));
});

test('sketch flow: "choose for me" builds with stock photos and the picked design', async () => {
  const { config: cfg } = await import('../src/config.js');
  const prev = cfg.pixabay?.apiKey;
  cfg.pixabay = { ...(cfg.pixabay || {}), apiKey: 'test' };
  const realFetch = globalThis.fetch;
  const { default: sharp } = await import('sharp');
  const jpg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#a87' } }).jpeg().toBuffer();
  const TAGS = ['carpentry, wood', 'wood, workshop', 'furniture, table', 'saw, timber', 'cabinet, joinery', 'plank, chisel'];
  globalThis.fetch = async (url) => {
    if (String(url).includes('pixabay.com/api')) return new Response(JSON.stringify({ hits: TAGS.map((tags, i) => ({ id: 100 + i, tags, user: `u${i}`, largeImageURL: `https://img/${i}.jpg` })) }));
    return new Response(jpg, { headers: { 'content-type': 'image/jpeg' } });
  };
  try {
    const io = fakeIO();
    const p = '972507771111';
    const S = (m) => handleIncoming({ from: p, type: m.buttonId ? 'button' : 'text', text: '', ...m }, io, { ackDelayMs: 0 });
    db.setApproved(p, true);
    await onApproved(p, io);
    await S({ text: 'נגרות יוסי' });
    await S({ buttonId: 'type_showcase' });
    await S({ text: 'נגר' });
    await S({ buttonId: 'same_phone' });
    await S({ buttonId: 'skip' });
    await S({ buttonId: 'skip' });
    await S({ text: '3' });
    assert.deepEqual(last(io).buttons.map((b) => b.id), ['photos_mine', 'photos_auto', 'restart']);
    await S({ buttonId: 'photos_auto' });
    const site = db.listSites().find((x) => x.owner_phone === p);
    assert.equal(site.content.theme, 4); // typed 3 = third sketch (טק)
    assert.ok(site.photos.length >= 3, `stock photos: ${site.photos.length}`);
    assert.ok(io.sent.some((m) => /האתר שלך מוכן/.test(m.text)));
  } finally {
    globalThis.fetch = realFetch;
    cfg.pixabay = { ...(cfg.pixabay || {}), apiKey: prev };
  }
});

test('after build: "I don\'t want these photos" swaps stock photos; "delete all photos" clears them; own photos stay', async () => {
  const { config: cfg } = await import('../src/config.js');
  const prev = cfg.pixabay?.apiKey;
  cfg.pixabay = { ...(cfg.pixabay || {}), apiKey: 'test' };
  const realFetch = globalThis.fetch;
  const { default: sharp } = await import('sharp');
  const jpg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#7a8' } }).jpeg().toBuffer();
  let batch = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('pixabay.com/api')) {
      batch++;
      const tags = ['carpentry, wood', 'wood, workshop', 'furniture, table', 'saw, timber', 'cabinet, joinery', 'plank, chisel', 'wood, carpenter', 'timber, furniture'];
      return new Response(JSON.stringify({ hits: tags.map((t, i) => ({ id: 200 + i, tags: t, user: `v${i}`, largeImageURL: `https://img/v${i}.jpg` })) }));
    }
    return new Response(jpg, { headers: { 'content-type': 'image/jpeg' } });
  };
  try {
    const p = '972507771111';
    const io = fakeIO();
    const S = (m) => handleIncoming({ from: p, type: m.buttonId ? 'button' : (m.image ? 'image' : 'text'), text: '', ...m }, io, { ackDelayMs: 0 });
    const site0 = db.listSites().find((x) => x.owner_phone === p);
    const oldIds = site0.content.stock.map((x) => x.id);
    await S({ buttonId: 'social_skip' });
    await S({ text: 'לא רוצה את התמונות האלה' });
    let site = db.getSite(site0.id);
    assert.match(last(io).text, /החלפתי/);
    assert.ok(site.content.stock.length >= 1);
    assert.ok(site.content.stock.every((x) => !oldIds.includes(x.id)), 'new photos are different');
    assert.deepEqual(site.content.rejectedStock.slice(0, oldIds.length), oldIds);
    await S({ text: 'תחליף את כל התמונות' });
    site = db.getSite(site0.id);
    assert.ok(site.content.stock.length === 0 || /החלפתי|לא מצאתי/.test(io.sent.at(-1).text));
    await S({ buttonId: 'undo' });
    await S({ image: true, mediaId: 'own1' }); // the owner's own photo
    site = db.getSite(site0.id);
    const own = site.photos.filter((f) => !site.content.stock.some((x) => x.file === f));
    assert.equal(own.length, 1);
    await S({ text: 'התמונות לא מתאימות' });
    site = db.getSite(site0.id);
    assert.ok(site.photos.includes(own[0]), 'own photo kept on swap');
    await S({ text: 'מחק את כל התמונות' });
    assert.equal(db.getSite(site0.id).photos.length, 0);
    assert.match(last(io).text, /שלח לי תמונות/);
    await S({ buttonId: 'undo' });
    assert.ok(db.getSite(site0.id).photos.length > 0);
    await S({ text: 'אשלח תמונות משלי' });
    site = db.getSite(site0.id);
    assert.deepEqual(site.photos, own, 'only own photos left');
  } finally {
    globalThis.fetch = realFetch;
    cfg.pixabay = { ...(cfg.pixabay || {}), apiKey: prev };
  }
});

test('site pages are served with no-cache so photo swaps show at once', async () => {
  const site = db.listSites()[0];
  writeSite(site);
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  try {
    const port = server.address().port;
    const r = await fetch(`http://127.0.0.1:${port}/s/${site.slug}/`);
    assert.equal(r.status, 200, await r.clone().text());
    assert.equal(r.headers.get('cache-control'), 'no-cache');
    const r2 = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: '/', headers: { host: `${site.slug}.example.co.il` } }, (res) => { res.resume(); resolve(res); }).on('error', reject);
    });
    assert.equal(r2.statusCode, 200);
    assert.equal(r2.headers['cache-control'], 'no-cache');
  } finally { server.close(); }
});

test('domains: server IP from sslip, Porkbun DNS points domain+www at us, DNS check, admin connect flow', async () => {
  const D = await import('../src/domains.js');
  const savedBase = config.baseDomain, savedPb = { ...config.porkbun };
  config.baseDomain = '162-55-51-97.sslip.io';
  const savedIp = config.server.ip; config.server.ip = '';
  assert.equal(D.serverIp(), '162.55.51.97');
  config.porkbun.apiKey = 'pk'; config.porkbun.secretKey = 'sk';
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => {
    const u = String(url);
    if (!u.includes('porkbun.com')) return realFetch(url, opt);
    calls.push([u.replace(/^.*\/v3/, ''), JSON.parse(opt.body)]);
    if (u.includes('/dns/retrieve/')) return new Response(JSON.stringify({ status: 'SUCCESS', records: [
      { id: '1', name: 'shop.com', type: 'ALIAS', content: 'pixie.porkbun.com' }, { id: '2', name: '*.shop.com', type: 'CNAME', content: 'pixie.porkbun.com' },
      { id: '3', name: 'shop.com', type: 'MX', content: 'mx' }, { id: '4', name: 'www.shop.com', type: 'CNAME', content: 'x' }] }));
    return new Response(JSON.stringify({ status: 'SUCCESS' }));
  };
  try {
    await D.pointDns('shop.com');
    const paths = calls.map((c) => c[0]);
    assert.deepEqual(paths.filter((p) => p.startsWith('/dns/delete')), ['/dns/delete/shop.com/1', '/dns/delete/shop.com/2', '/dns/delete/shop.com/4']);
    assert.deepEqual(calls.filter((c) => c[0].startsWith('/dns/create')).map((c) => [c[1].name, c[1].type, c[1].content]), [['', 'A', '162.55.51.97'], ['www', 'A', '162.55.51.97']]);
    const st = await D.dnsStatus('shop.com', '162.55.51.97', async (h) => (h === 'shop.com' ? ['162.55.51.97'] : ['1.2.3.4']));
    assert.deepEqual([st.root, st.www], [true, false]);
    assert.match(D.dnsInstructions('shop.com'), /162\.55\.51\.97/);

    // admin: connect a domain the customer owns that doesn't point to us yet -> waiting for DNS + instructions
    const site = db.listSites()[0];
    const app = createApp({ io: fakeIO() });
    config.baseDomain = '162-55-51-97.sslip.io'; // createApp re-applies settings
    const server = app.listen(0);
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      let r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: config.admin.password || 'pw' }) });
      const cookie = r.headers.get('set-cookie').split(';')[0];
      r = await fetch(`${base}/admin/sites/${site.id}/domain`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ action: 'connect', domain: 'https://www.Not-Ours-Test.invalid/' }) });
      const msg = decodeURIComponent(r.headers.get('location').split('msg=')[1]);
      assert.match(msg, /עוד לא מפנה/);
      assert.match(msg, /162\.55\.51\.97/);
      const s2 = db.getSite(site.id);
      assert.deepEqual([s2.domain, s2.domain_status], ['not-ours-test.invalid', 'dns_pending']);
      r = await fetch(`${base}/admin`, { headers: { cookie } });
      assert.match(await r.text(), /ממתין ל-DNS/);
      r = await fetch(`${base}/admin/sites/${site.id}/domain`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ action: 'cancel' }) });
      assert.equal(db.getSite(site.id).domain, null);
    } finally { server.close(); }
  } finally {
    globalThis.fetch = realFetch;
    config.baseDomain = savedBase; config.server.ip = savedIp; Object.assign(config.porkbun, savedPb);
  }
});

test('journey page: visual path shows where the customer stopped', async () => {
  const { journeyPage } = await import('../src/pages.js');
  const now = Date.parse('2026-12-10T08:00:00Z');
  const user = { phone: '972501112233', name: 'דני', approved: 1, state: 'ask_photos', site_id: null, updated_at: '2026-12-08 08:00:00', draft: JSON.stringify({ name: 'נגרות דני', siteType: 'showcase', category: 'נגר', theme: 2, photos: [] }) };
  const html = journeyPage({ user, site: null, now, siteUrl: () => '' });
  assert.match(html, /איפה הוא נעצר: שליחת תמונות/);
  assert.match(html, /נתקע כאן/);
  assert.equal((html.match(/class="dot" style="background:#1a7f37/g) || []).length, 8); // 8 steps done before photos
  assert.match(html, /2\. אלגנטי/);
  assert.doesNotMatch(html, /הוספת מוצרים/); // showcase: no products step
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    let r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: config.admin.password || 'pw' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    r = await fetch(`${base}/admin/journey/${PHONE}`, { headers: { cookie } });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /class="path"/);
    r = await fetch(`${base}/admin`, { headers: { cookie } });
    assert.match(await r.text(), /\/admin\/journey\//);
  } finally { server.close(); }
});

test('.co.il availability is read from the ISOC-IL whois answer', async () => {
  const { checkIlDomain, isIlDomain } = await import('../src/domains.js');
  assert.ok(isIlDomain('pizza.co.il'));
  assert.ok(!isIlDomain('pizza.com'));
  const free = await checkIlDomain('free.co.il', async () => '% No data was found to match the request criteria.');
  assert.equal(free.available, true);
  const taken = await checkIlDomain('taken.co.il', async () => 'domain:       taken.co.il\nstatus: Transfer Locked');
  assert.equal(taken.available, false);
  const down = await checkIlDomain('x.co.il', async () => { throw new Error('timeout'); });
  assert.equal(down.available, null);
});

test('buy links: LiveDNS for .co.il, Porkbun for the rest', async () => {
  const { buyUrl } = await import('../src/domains.js');
  assert.equal(buyUrl('pizza.co.il'), 'https://domains.livedns.co.il/DomainWhois.aspx?Domain=pizza.co.il');
  assert.equal(buyUrl('pizza.com'), 'https://porkbun.com/checkout/search?q=pizza.com');
});

test('unpaid customer builds the whole site first, sees it, then gets "call me" / "pay" and edits are locked until approval', async () => {
  const { config } = await import('../src/config.js');
  const { siteHeadTags, siteRobotsTxt, sitemapXml } = await import('../src/seo.js');
  const prev = config.brand.bitUrl;
  config.brand.bitUrl = 'https://www.bitpay.co.il/app/me/TEST';
  try {
    const io = fakeIO();
    const from = '972511112222';
    const s = (m) => handleIncoming({ from, type: m.buttonId ? 'button' : 'text', text: '', ...m }, io, { ackDelayMs: 0 });
    const toUser = () => io.sent.filter((m) => m.to === from);
    const toOwner = () => io.sent.filter((m) => m.to === '972599999999');
    await s({ text: 'היי' });
    assert.match(toUser().at(-1).text, /מה שם העסק/);
    await s({ text: 'מספרת יוסי' });
    await s({ buttonId: 'type_showcase' });
    await s({ text: 'מספרה לגברים' });
    await s({ buttonId: 'same_phone' });
    await s({ text: 'עכו' });
    await s({ buttonId: 'skip' });
    await s({ buttonId: 'sketch_6' });
    await handleIncoming({ from, type: 'image', mediaId: 'm1' }, io, { ackDelayMs: 0 });
    assert.match(toUser().at(-1).text, /קיבלתי תמונה אחת/); // a photo while building is a photo, not a payment
    await s({ buttonId: 'build' });

    // the finished site, then the two ways forward
    const site = db.getSiteBySlug('msprt-yosi');
    assert.ok(site.business.preview?.at);
    const offer = toUser().at(-1);
    assert.match(offer.text, /האתר שלך מוכן/);
    assert.match(offer.text, /https:\/\/msprt-yosi\.example\.co\.il/);
    assert.match(offer.text, /300 ₪/);
    assert.match(offer.text, /39 ₪ לחודש/);
    assert.match(offer.text, /שמור בשבילך עד \d\d\.\d\d/);
    assert.deepEqual(offer.buttons.map((b) => b.id), ['call_me', 'pay_now']);
    assert.equal(db.getUser(from).state, 'await_payment');
    assert.ok(toOwner().some((m) => /בנה אתר/.test(m.text) && /msprt-yosi/.test(m.text)));
    // a preview isn't indexed by Google
    assert.match(siteHeadTags(site), /noindex/);
    assert.match(siteRobotsTxt(site), /Disallow: \/\n/);
    assert.doesNotMatch(sitemapXml([site], 'https://x.test'), /msprt-yosi/);

    // editing, restarting, design changes: all locked
    for (const m of [{ text: 'תשנה את הכותרת לספר הכי טוב בעכו' }, { buttonId: 'edit' }, { text: 'התחל מחדש' }, { buttonId: 'design' }]) {
      await s(m);
      assert.match(toUser().at(-1).text, /כדי להמשיך לערוך/);
      assert.deepEqual(toUser().at(-1).buttons.map((b) => b.id), ['call_me', 'pay_now']);
    }
    assert.equal(db.listSites().filter((x) => x.owner_phone === from).length, 1);
    // the free text among them reached the owner word for word; button taps didn't
    assert.ok(toOwner().some((m) => /עוד לא שילם כתב לבוט/.test(m.text) && /תשנה את הכותרת לספר הכי טוב בעכו/.test(m.text) && /972511112222/.test(m.text)));
    assert.equal(toOwner().filter((m) => /כתב לבוט/.test(m.text)).length, 2);

    // a question / a voice note -> forwarded to the owner, the customer is told so
    let n = toOwner().length;
    await s({ text: 'כמה זמן לוקח עד שהאתר עולה?' });
    assert.equal(toOwner().length, n + 1);
    assert.match(toOwner().at(-1).text, /כמה זמן לוקח עד שהאתר עולה\?/);
    assert.match(toOwner().at(-1).text, /wa\.me\/972511112222/);
    assert.match(toUser().at(-1).text, /ההודעה שלך הועברה אלינו/);
    assert.deepEqual(toUser().at(-1).buttons.map((b) => b.id), ['call_me', 'pay_now']);
    await handleIncoming({ from, type: 'audio', mediaId: 'a1' }, io, { ackDelayMs: 0 });
    assert.match(toOwner().at(-1).text, /🎤 הודעה קולית/);
    assert.match(toOwner().at(-1).text, /admin\/voice\/972511112222-/); // saved, with a link to listen

    // call me -> the owner gets an alert with the site
    const before = toOwner().length;
    await s({ buttonId: 'call_me' });
    assert.match(toUser().at(-1).text, /נציג יתקשר אליך/);
    assert.equal(toOwner().length, before + 1);
    assert.match(toOwner().at(-1).text, /מבקש שתחזרו אליו/);
    assert.match(toOwner().at(-1).text, /msprt-yosi/);
    await s({ text: 'תתקשרו אליי' }); // no second call alert within 10 minutes, but the words still reach the owner
    assert.equal(toOwner().length, before + 2);
    assert.match(toOwner().at(-1).text, /כתב לבוט/);
    assert.match(toOwner().at(-1).text, /תתקשרו אליי/);
    await s({ buttonId: 'call_me' });
    assert.equal(toOwner().length, before + 2);

    // pay -> the Bit link
    await s({ buttonId: 'pay_now' });
    assert.match(toUser().at(-1).text, /bitpay\.co\.il\/app\/me\/TEST/);
    config.brand.bitUrl = '0501234567';
    await s({ text: 'איך משלמים?' });
    assert.match(toUser().at(-1).text, /בביט למספר 0501234567/);
    // the Bit screenshot -> owner alert
    await handleIncoming({ from, type: 'image', mediaId: 'm9' }, io, { ackDelayMs: 0 });
    assert.match(toUser().at(-1).text, /נבדוק את התשלום/);
    assert.match(toOwner().at(-1).text, /שילם ומחכה לאישור/);

    // approved: the site stays for good and editing works
    db.setApproved(from, true);
    await onApproved(from, io);
    assert.match(toUser().at(-2).text, /אושר/);
    assert.match(toUser().at(-2).text, /msprt-yosi/);
    assert.deepEqual(toUser().at(-1).buttons.map((b) => b.id), ['social_have', 'social_help', 'social_skip']);
    assert.equal(db.getSiteBySlug('msprt-yosi').business.preview, undefined);
    assert.doesNotMatch(siteHeadTags(db.getSiteBySlug('msprt-yosi')), /noindex/);
    await s({ buttonId: 'edit' });
    assert.doesNotMatch(toUser().at(-1).text, /כדי להמשיך לערוך/);
  } finally { config.brand.bitUrl = prev; }
});

test('unpaid preview sites are deleted after the preview days; the customer stays and can build again', async () => {
  const { deleteExpiredPreviews, previewDays } = await import('../src/preview.js');
  const io = fakeIO();
  const from = '972511113333';
  const s = (m) => handleIncoming({ from, type: m.buttonId ? 'button' : 'text', text: '', ...m }, io, { ackDelayMs: 0 });
  for (const m of [{ text: 'היי' }, { text: 'גינון אבי' }, { buttonId: 'type_showcase' }, { text: 'גנן' }, { buttonId: 'same_phone' }, { buttonId: 'skip' }, { buttonId: 'skip' }, { buttonId: 'sketch_5' }, { buttonId: 'build' }]) await s(m);
  const site = db.getSiteBySlug('ginon-abi');
  assert.ok(site.business.preview);
  // an approved customer's site (and a gift / a normal site) is never touched
  const kept = db.listSites().filter((x) => !x.business.preview).length;
  assert.equal(previewDays(), 7);
  assert.deepEqual(deleteExpiredPreviews(Date.now() + 6 * 864e5), []);
  const gone = deleteExpiredPreviews(Date.now() + 8 * 864e5);
  assert.deepEqual(gone.map((x) => x.slug), ['ginon-abi']);
  assert.equal(db.getSiteBySlug('ginon-abi'), null);
  assert.ok(!fs.existsSync(path.join(tmp, 'sites', 'ginon-abi')));
  assert.ok(fs.readdirSync(path.join(tmp, 'deleted-sites')).some((d) => d.startsWith('ginon-abi-')));
  assert.equal(db.listSites().filter((x) => !x.business.preview).length, kept);
  const u = db.findUser(from);
  assert.ok(u, 'the number stays in the customers list');
  assert.equal(u.site_id, null);
  await s({ text: 'היי' });
  assert.match(io.sent.filter((m) => m.to === from).at(-3).text, /נמחק, כי עברו 7 ימים בלי תשלום/);
  assert.match(io.sent.filter((m) => m.to === from).at(-1).text, /מה שם העסק/);
});

test('RDAP fallback: 404 means free, 200 means taken, errors are unknown', async () => {
  const { checkRdap } = await import('../src/domains.js');
  assert.equal((await checkRdap('a.com', async () => ({ status: 404, ok: false }))).available, true);
  assert.equal((await checkRdap('b.com', async () => ({ status: 200, ok: true }))).available, false);
  assert.equal((await checkRdap('c.com', async () => { throw new Error('net'); })).available, null);
});

test('admin domain box: buy button opens the registrar, no Porkbun auto-buy without keys', async () => {
  const { adminPage } = await import('../src/pages.js');
  const site = { id: 1, slug: 'x', business: { name: 'X', category: '' }, content: {}, owner_phone: '972500000000', domain: 'pizza.co.il', domain_status: 'requested' };
  const html = adminPage({ sites: [site], users: [], siteUrl: () => 'https://x', serverIp: '1.2.3.4' });
  assert.match(html, /domains\.livedns\.co\.il/);
  assert.match(html, /🛒 קנה את הדומיין/);
  assert.doesNotMatch(html, /value="register"/);
  assert.match(adminPage({ sites: [site], users: [], siteUrl: () => 'https://x', serverIp: '1.2.3.4', porkbunReady: true }), /value="register"/);
});

test('admin shows the last incoming webhook messages (to see if a customer message arrived)', async () => {
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const body = { entry: [{ changes: [{ value: { metadata: { display_phone_number: '972552669264' }, contacts: [{ profile: { name: 'יוסי' } }], messages: [{ id: 'wamid.log1', from: '972541234000', type: 'audio' }] } }] }] };
    let r = await fetch(`${base}/webhook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(r.status, 200);
    r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: config.admin.password || 'pw' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const html = await (await fetch(`${base}/admin`, { headers: { cookie } })).text();
    assert.match(html, /הודעות אחרונות שהגיעו לבוט/);
    assert.match(html, /\+972541234000/);
    assert.match(html, /audio/);
  } finally { server.close(); }
});

test('social links: "I have both" -> simple copy-the-link steps, user name or pasted share text works', async () => {
  const { pickSocial } = await import('../src/bot.js');
  assert.equal(pickSocial('ig', 'pizza.moshe'), 'https://www.instagram.com/pizza.moshe');
  assert.equal(pickSocial('ig', 'https://www.instagram.com/pizza.moshe?igsh=abc123'), 'https://www.instagram.com/pizza.moshe');
  assert.match(pickSocial('fb', 'תראה את הדף שלי https://www.facebook.com/share/1AbCdEf/ בפייסבוק'), /^https:\/\/www\.facebook\.com\/share\/1AbCdEf/);
  assert.equal(pickSocial('fb', 'pizzamoshe'), 'https://www.facebook.com/pizzamoshe');
  assert.equal(pickSocial('fb', 'יש לי דף'), '');

  const io = fakeIO();
  const p = '972507771111';
  const S = (m) => handleIncoming({ from: p, type: m.buttonId ? 'button' : 'text', text: '', ...m }, io, { ackDelayMs: 0 });
  await S({ buttonId: 'social_have' });
  assert.deepEqual(last(io).buttons.map((b) => b.id), ['have_fb', 'have_ig', 'have_both']);
  await S({ buttonId: 'have_both' });
  assert.match(last(io).text, /העתק קישור/);
  await S({ text: 'לא יודע' });
  assert.match(last(io).text, /לא הצלחתי לזהות/);
  await S({ text: 'https://www.facebook.com/share/XyZ123/' });
  assert.match(last(io).text, /אינסטגרם/);
  await S({ text: 'yossi.wood' });
  const site = db.listSites().find((x) => x.owner_phone === p);
  assert.equal(site.business.instagram, 'https://www.instagram.com/yossi.wood');
  assert.match(site.business.facebook, /facebook\.com\/share\/XyZ123/);
  assert.equal(db.getUser(p).state, 'site_ready');
});

test('social: with AI the bot finds the pages itself and the owner just confirms', async () => {
  const savedKey = config.ai.apiKey;
  config.ai.apiKey = 'test-anthropic-key';
  const realFetch = globalThis.fetch;
  let asked = null;
  globalThis.fetch = async (url, opt) => {
    if (String(url).includes('api.anthropic.com')) {
      asked = JSON.parse(opt.body);
      return new Response(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: 'text', text: 'Found them.\n{"facebook": "https://www.facebook.com/ngrotyosi", "instagram": "https://www.instagram.com/yossi_wood/?hl=he"}' }] }), { headers: { 'content-type': 'application/json' } });
    }
    return realFetch(url, opt);
  };
  try {
    const p = '972507771111';
    const site0 = db.listSites().find((x) => x.owner_phone === p);
    db.updateSite(site0.id, { business: { ...site0.business, facebook: '', instagram: '' } });
    const u = db.getUser(p); u.draft = {}; u.state = 'ask_social'; db.saveUser(u);
    const io = fakeIO();
    const S = (m) => handleIncoming({ from: p, type: m.buttonId ? 'button' : 'text', text: '', ...m }, io, { ackDelayMs: 0 });
    await S({ buttonId: 'social_have' });
    assert.equal(asked.tools[0].type, 'web_search_20260318');
    assert.match(last(io).text, /facebook\.com\/ngrotyosi/);
    assert.deepEqual(last(io).buttons.map((b) => b.id), ['found_yes', 'found_no']);
    await S({ buttonId: 'found_yes' });
    assert.match(last(io).text, /instagram\.com\/yossi_wood/);
    await S({ buttonId: 'found_no' });
    assert.match(last(io).text, /שם המשתמש/); // not theirs -> simple instructions for Instagram
    await S({ text: 'yossi.real' });
    const site = db.getSite(site0.id);
    assert.equal(site.business.facebook, 'https://www.facebook.com/ngrotyosi');
    assert.equal(site.business.instagram, 'https://www.instagram.com/yossi.real');
  } finally {
    globalThis.fetch = realFetch;
    config.ai.apiKey = savedKey;
  }
});

test('main brand domain: saved only when DNS points here; sites move to it, old domain keeps working', async () => {
  const { setResolve4 } = await import('../src/domains.js');
  const { siteUrl } = await import('../src/config.js');
  const io = fakeIO();
  const server = createApp({ io }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: 'Basic ' + Buffer.from(`admin:${config.admin.password || 'pw'}`).toString('base64') };
  const savedIp = db.getSetting('cfg:server.ip');
  let dns = {};
  setResolve4(async (h) => dns[h.startsWith('dns-check-') ? '*' : h] || []);
  const site = db.createSite({ owner_phone: '972501110000', slug: 'brand-test', business: { name: 'בדיקה', category: 'שירותים' }, content: {}, photos: [] });
  writeSite(db.getSiteBySlug('brand-test'));
  const viaHost = (host, p) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path: p, headers: { host } }, (res) => {
      let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; }); res.on('end', () => resolve([res.statusCode, b]));
    }).on('error', reject);
  });
  const post = (body) => fetch(`${base}/admin/settings`, { method: 'POST', redirect: 'manual', headers: auth, body: new URLSearchParams({ 'server.ip': '1.2.3.4', ...body }) });
  try {
    // DNS not ready yet: refused, nothing changes
    let r = await post({ 'server.domain': 'https://www.SiteUp.co.il/' });
    assert.match(decodeURIComponent(r.headers.get('location')), /לא נשמר.*@ \(siteup\.co\.il\)/);
    assert.equal(config.baseDomain, 'example.co.il');
    dns = { 'siteup.co.il': ['1.2.3.4'] };
    r = await post({ 'server.domain': 'siteup.co.il' });
    assert.match(decodeURIComponent(r.headers.get('location')), /\* \(תת-דומיינים\)/);
    // both records OK -> live
    dns = { 'siteup.co.il': ['1.2.3.4'], '*': ['1.2.3.4'] };
    r = await post({ 'server.domain': 'siteup.co.il' });
    assert.match(decodeURIComponent(r.headers.get('location')), /עברו ל-siteup\.co\.il/);
    assert.equal(config.baseDomain, 'siteup.co.il');
    assert.equal(config.publicUrl, 'https://siteup.co.il');
    assert.equal(siteUrl(db.getSiteBySlug('brand-test')), 'https://brand-test.siteup.co.il');
    // served on the new and the legacy host; Caddy may issue certs for both
    for (const host of ['brand-test.siteup.co.il', 'brand-test.example.co.il']) {
      const [status, body] = await viaHost(host, '/');
      assert.equal(status, 200, host);
      assert.match(body, /בדיקה/);
    }
    for (const d of ['siteup.co.il', 'www.siteup.co.il', 'brand-test.siteup.co.il', 'example.co.il', 'brand-test.example.co.il']) {
      assert.equal((await fetch(`${base}/caddy/ask?domain=${d}`)).status, 200, d);
    }
    assert.equal((await fetch(`${base}/caddy/ask?domain=nope.siteup.co.il`)).status, 404);
    // the bare legacy host still reaches the app (Meta webhook URL)
    assert.match((await viaHost('example.co.il', '/privacy'))[1], /פרטיות/);
    // clearing it goes back to the .env domain
    r = await post({ 'server.domain': '' });
    assert.equal(config.baseDomain, 'example.co.il');
    assert.deepEqual(config.legacyDomains, []);
  } finally {
    db.setSetting('cfg:server.ip', savedIp || ''); db.setSetting('cfg:server.domain', '');
    server.closeAllConnections(); server.close();
  }
});

test('homepage: demo sites per trade are built with stock photos and listed with links next to chosen customer sites', async () => {
  process.env.NO_PROMO_VIDEO = '1';
  const sharp = (await import('sharp')).default;
  const jpg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#7a9' } }).jpeg().toBuffer();
  const { ensureDemoSites, homeSites, DEMOS } = await import('../src/demos.js');
  const realFetch = globalThis.fetch;
  let id = 5000;
  globalThis.fetch = async (url) => {
    url = String(url);
    if (url.startsWith('https://pixabay.com/api/')) {
      const q = new URL(url).searchParams.get('q');
      return { ok: true, json: async () => ({ hits: Array.from({ length: 6 }, () => ({ id: id++, tags: `${q}, nail, manicure, barber, haircut, plumb, pipe, wood, furniture, bread, bakery, spa, facial, skincare`, pageURL: 'https://pixabay.com/photos/x/', user: 'pixuser', largeImageURL: 'https://cdn.pixabay.com/x.jpg' })) }) };
    }
    return { ok: true, arrayBuffer: async () => jpg.buffer.slice(jpg.byteOffset, jpg.byteOffset + jpg.length) };
  };
  config.pixabay.apiKey = 'pixa-key';
  try {
    assert.equal(await ensureDemoSites(), DEMOS.length);
    assert.equal(await ensureDemoSites(), 0, 'built only once');
  } finally {
    globalThis.fetch = realFetch;
    config.pixabay.apiKey = '';
  }
  const bakery = db.getSiteBySlug('demo-bakery');
  assert.equal(bakery.business.siteType, 'store');
  assert.equal(bakery.content.products.length, 4);
  assert.ok(fs.existsSync(path.join(tmp, 'sites', 'demo-cosmetics', 'index.html')));
  assert.equal(new Set(DEMOS.map((d) => d.theme)).size, DEMOS.length, 'every demo in a different design');

  // A customer site chosen in the settings is shown first; the rest stay private.
  const real = db.listSites().find((s) => !s.business.demo && s.photos.length);
  config.home.sites = real.slug;
  db.setSetting('cfg:home.sites', real.slug); // createApp re-applies the saved settings
  try {
    const list = homeSites();
    assert.equal(list[0].slug, real.slug);
    assert.equal(list.length, DEMOS.length + 1);
    const app = createApp({ io: fakeIO() });
    const server = app.listen(0);
    try {
      const html = await (await fetch(`http://127.0.0.1:${server.address().port}/`)).text();
      assert.match(html, /אתרים שבנינו/);
      assert.match(html, /href="https:\/\/demo-barber\.example\.co\.il"/);
      assert.match(html, /אתר לדוגמה · עיצוב טק/);
      assert.match(html, /לקוח שלנו · עיצוב/);
      assert.match(html, /src="\/s\/demo-nails\/img\/stock-px\d+\.jpg"/);
      assert.doesNotMatch(html, /class="rail"/, 'the static gallery is replaced');
    } finally { server.close(); }
  } finally { config.home.sites = ''; db.setSetting('cfg:home.sites', ''); }
});

test('admin data & leads tab: import CSV (re-import keeps progress), update status, analytics, export', async () => {
  const { leadsFromCsv, parseCsv, phoneKey } = await import('../src/leads.js');
  assert.deepEqual(parseCsv('a,"b,""c"""\r\n1,2\n'), [['a', 'b,"c"'], ['1', '2']]);
  assert.equal(phoneKey('052-5962713'), '972525962713');
  const csv = '﻿#,אזור,שם העסק,תחום,עיר,כתובת,טלפון,מקור,איך אומת,ביטחון,הערה\n'
    + '1,צפון,עופר הצבעי,צבעי / שיפוצים,חיפה,שפרינצק 6,052-5962713,https://www.d.co.il/1/,x,גבוה,\n'
    + '2,צפון,"מנעולן ""המהיר""",מנעולן,עכו,,050-1234567,https://www.d.co.il/2/,x,גבוה,הערה\n';
  assert.equal(leadsFromCsv(csv).leads.length, 2);
  assert.match(leadsFromCsv('a,b\n1,2').error, /שם העסק/);
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: 'Basic ' + Buffer.from('admin:pw').toString('base64') };
  const post = (u, body) => fetch(base + u, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    let r = await fetch(`${base}/admin`, { headers: auth });
    assert.match(await r.text(), /data-tab="data">📈 נתונים ולידים/);
    r = await fetch(`${base}/admin/leads/data`, { redirect: 'manual' }); assert.equal(r.status, 302); // admin only
    r = await post('/admin/leads/import', { csv, script: 'היי, מדבר עם [שם]?' });
    assert.deepEqual(await r.json(), { script: true, added: 2, updated: 0, skipped: 0 });
    r = await post('/admin/leads/2', { status: 'interested', call_note: 'לשלוח דוגמה', follow_up: '2026-12-20' });
    assert.equal((await r.json()).at, 1);
    assert.equal((await post('/admin/leads/2', { status: 'bogus' })).status, 400);
    // older export with other numbering: same phone is skipped, details of #1 refreshed, progress kept
    r = await post('/admin/leads/import', { csv: csv.replace('2,צפון,"מנעולן', '7,צפון,"מנעולן').replace('שפרינצק 6', 'שפרינצק 8') });
    assert.deepEqual(await r.json(), { added: 0, updated: 1, skipped: 1 });
    r = await fetch(`${base}/admin/leads/data`, { headers: auth });
    const d = await r.json();
    assert.equal(d.leads.filter((l) => l.src !== 'בוט SiteUp').length, 2); // plus unpaid bot contacts from earlier tests
    assert.equal(d.script, 'היי, מדבר עם [שם]?');
    const l2 = d.leads.find((l) => l.id === 2);
    assert.equal(l2.s, 'interested'); assert.equal(l2.cn, 'לשלוח דוגמה'); assert.equal(l2.n, 'מנעולן "המהיר"');
    assert.equal(d.leads.find((l) => l.id === 1).a, 'שפרינצק 8');
    assert.equal(d.stats.leads.total, d.leads.length); assert.equal(d.stats.leads.called, 1); assert.equal(d.stats.leads.positive, 1);
    assert.equal(d.stats.site.sitesPerWeek.length, 8); assert.equal(d.stats.site.sites, db.listSites().length);
    r = await fetch(`${base}/admin/leads/export.csv`, { headers: auth });
    const buf = Buffer.from(await r.arrayBuffer());
    assert.equal(buf.subarray(0, 3).toString('hex'), 'efbbbf'); // BOM so Excel shows Hebrew
    const out = buf.toString('utf8');
    assert.match(out, /#,אזור,שם העסק/); assert.match(out, /מעוניין,לשלוח דוגמה,2026-12-20/);
  } finally { server.closeAllConnections(); server.close(); }
});

test('whoever wrote to the bot and has not paid shows up as a lead to call (admin and the rep), first in the list', async () => {
  const { botLeads } = await import('../src/leads.js');
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: 'Basic ' + Buffer.from('admin:pw').toString('base64') };
  const post = (u, body) => fetch(base + u, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = async () => (await (await fetch(`${base}/admin/leads/data`, { headers: auth })).json()).leads;
  try {
    // a new number stopped at "business type"; one from the CSV list wrote too; one paid; one archived; one said "הסר"
    db.saveUser({ ...db.getUser('972541230001'), state: 'ask_category', draft: { name: 'שיווק נכסים' } });
    db.setUserName('972541230001', 'דני');
    await post('/admin/leads/import', { csv: '#,שם העסק,תחום,עיר,טלפון\n9001,הנגר של עכו,נגר,עכו,054-1230002\n' });
    await post('/admin/leads/9001', { call_note: 'שיחה ראשונה' });
    db.saveUser({ ...db.getUser('972541230002'), state: 'await_payment', draft: { name: 'נגרות עכו' } });
    db.getUser('972541230003'); db.setApproved('972541230003', true);
    db.getUser('972541230004'); db.setArchived('972541230004', true);
    db.getUser('972541230005'); db.setSetting('optout:972541230005', '1');
    db.getUser(config.admin.whatsapp);
    let leads = await data();
    const byPhone = (p) => leads.filter((l) => l.p === p);
    const a = byPhone('054-1230001')[0];
    assert.equal(a.n, 'שיווק נכסים'); assert.equal(a.src, 'בוט SiteUp'); assert.equal(a.cu, 0); assert.ok(a.bot);
    assert.match(a.bn, /עצר ב: תחום העסק/); assert.match(a.bn, /שם בוואטסאפ: דני/);
    assert.equal(a.f, new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }), 'shows under "לחזור היום"');
    const b = leads.filter((l) => l.p === '054-1230002');
    assert.equal(b.length, 1, 'already a lead: not added twice');
    assert.equal(b[0].id, 9001); assert.equal(b[0].n, 'הנגר של עכו'); assert.equal(b[0].cn, 'שיחה ראשונה'); assert.ok(b[0].bot);
    assert.match(b[0].bn, /מחכה לתשלום או לשיחה/);
    assert.equal(byPhone('054-1230003').length, 0, 'paid customer is not a lead');
    assert.equal(byPhone('054-1230004').length, 0, 'archived');
    assert.equal(byPhone('054-1230005').length, 0, 'opted out');
    assert.ok(!leads.some((l) => l.p.replace(/\D/g, '') === '0' + config.admin.whatsapp.slice(3)), "owner's own number");
    // loading again changes nothing; # stays; moving on in the bot refreshes the note
    const n = leads.length;
    db.saveUser({ ...db.getUser('972541230001'), state: 'ask_phone' });
    leads = await data();
    assert.equal(leads.length, n); assert.equal(byPhone('054-1230001')[0].id, a.id);
    assert.match(byPhone('054-1230001')[0].bn, /עצר ב: טלפון לאתר/);
    // after paying they are a customer, not "unpaid"
    db.setApproved('972541230001', true);
    leads = await data();
    assert.equal(byPhone('054-1230001')[0].cu, 1);
    assert.equal(botLeads([{ phone: '972541230009', approved: 0, state: 'new', draft: '{}', created_at: '2026-12-19 10:00:00', updated_at: '2026-12-19 10:00:00' }])[0].name, 'פנה לבוט (בלי שם)');
    // the page shows the "פנו לבוט" filter and puts them first
    const page = await (await fetch(`${base}/admin`, { headers: auth })).text();
    assert.match(page, /פנו לבוט ולא שילמו/);
  } finally { server.closeAllConnections(); server.close(); }
});

test('sales rep (Erin): own login at /calls, leads only, updates show in admin, commission on closed deals', async () => {
  const csv = '#,שם העסק,תחום,עיר,טלפון\n101,נגר הצפון,נגר,כרמיאל,052-1110000\n102,ספרית רינה,ספרות,נהריה,052-1110002\n';
  const io = fakeIO();
  const app = createApp({ io });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: 'Basic ' + Buffer.from('admin:pw').toString('base64') };
  const post = (u, body, headers = auth) => fetch(base + u, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    await post('/admin/leads/import', { csv });
    // admin adds Erin
    assert.equal((await post('/admin/callers', { action: 'add', name: 'ארין', password: 'short', commission: 150 })).status, 400);
    assert.match((await (await post('/admin/callers', { action: 'add', name: 'מנהל', password: 'pw' })).json()).error, /8 תווים|ניהול/);
    assert.match((await (await post('/admin/callers', { action: 'add', name: 'ארין', password: 'erin-pass-1', commission: 150 })).json()).error, /אחוז/);
    let r = await post('/admin/callers', { action: 'add', name: 'ארין', password: 'erin-pass-1', commission: 80 });
    const erin = (await r.json()).callers.find((c) => c.name === 'ארין');
    assert.equal(erin.kind, 'pct'); assert.equal(erin.commission, 80);
    // not logged in: login page, data refused
    r = await fetch(`${base}/calls`); assert.match(await r.text(), /כניסה ללידים/);
    assert.equal((await fetch(`${base}/calls/data`)).status, 401);
    assert.equal((await post('/calls/leads/101', { status: 'noans' }, {})).status, 401);
    r = await fetch(`${base}/calls/login`, { method: 'POST', body: new URLSearchParams({ password: 'wrong-pass' }), redirect: 'manual' });
    assert.equal(r.status, 401);
    r = await fetch(`${base}/calls/login`, { method: 'POST', body: new URLSearchParams({ password: 'erin-pass-1' }), redirect: 'manual' });
    assert.equal(r.status, 302);
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const as = { cookie };
    // her page: leads only, no admin
    r = await fetch(`${base}/calls`, { headers: as }); const page = await r.text();
    assert.match(page, /שלום ארין/); assert.match(page, /LEADS_CALLER = true/); assert.doesNotMatch(page, /id="importBox"|data-tab="costs"/);
    assert.equal((await fetch(`${base}/admin/leads/data`, { headers: as, redirect: 'manual' })).status, 302, 'her cookie is not an admin login');
    assert.equal((await fetch(`${base}/admin/leads/export.csv`, { headers: as, redirect: 'manual' })).status, 302);
    let d = await (await fetch(`${base}/calls/data`, { headers: as })).json();
    assert.ok(d.leads.find((l) => l.id === 101)); assert.equal(d.stats, undefined); assert.equal(d.callers, undefined);
    assert.equal(d.me.commission, 80); assert.equal(d.me.deals, 0);
    // she calls and closes a deal
    r = await post('/calls/leads/101', { status: 'interested', call_note: 'רוצה דוגמה' }, as);
    assert.equal((await r.json()).ub, 'ארין');
    r = await post('/calls/leads/101', { status: 'closed' }, as);
    let l = await r.json();
    assert.equal(l.cm, null); assert.equal(l.cpct, 80); assert.equal(l.cb, erin.id); assert.equal(l.cbn, 'ארין'); // waits for the deal amount
    l = await (await post('/calls/leads/101', { deal_amount: '390' }, as)).json();
    assert.equal(l.da, 390); assert.equal(l.cm, 312); // 80% of 390
    assert.ok(io.sent.some((m) => /עסקה נסגרה ע"י ארין/.test(m.text || '')) || !config.admin.whatsapp);
    d = await (await fetch(`${base}/calls/data`, { headers: as })).json();
    assert.deepEqual([d.me.deals, d.me.earned, d.me.paid], [1, 312, 0]);
    // the admin sees it, changes the amount and marks it paid
    d = await (await fetch(`${base}/admin/leads/data`, { headers: auth })).json();
    l = d.leads.find((x) => x.id === 101);
    assert.equal(l.s, 'closed'); assert.equal(l.ub, 'ארין'); assert.equal(l.cn, 'רוצה דוגמה'); assert.equal(l.cm, 312);
    assert.ok(d.callers.some((c) => c.name === 'ארין')); assert.match(d.callsUrl, /\/calls$/);
    r = await post('/admin/leads/101/commission', { amount: 200 }); assert.equal((await r.json()).cm, 200);
    r = await post('/admin/leads/101/commission', { paid: true }); assert.ok((await r.json()).cp);
    // paid: she can't move it out of "closed" any more
    assert.equal((await post('/calls/leads/101', { status: 'no' }, as)).status, 400);
    assert.equal((await post('/calls/leads/101', { deal_amount: 1000 }, as)).status, 400);
    d = await (await fetch(`${base}/calls/data`, { headers: as })).json();
    assert.deepEqual([d.me.earned, d.me.paid], [200, 200]);
    // un-closing an unpaid deal cancels its commission
    await post('/calls/leads/102', { status: 'closed' }, as);
    l = await (await post('/calls/leads/102', { status: 'callback' }, as)).json();
    assert.equal(l.cb, 0); assert.equal(l.cm, null);
    // admin closes a deal and credits it to Erin by hand
    await post('/admin/leads/102', { status: 'closed' });
    l = await (await post('/admin/leads/102/commission', { caller_id: erin.id })).json();
    assert.equal(l.cbn, 'ארין'); assert.equal(l.cm, null);
    l = await (await post('/admin/leads/102', { deal_amount: 100 })).json(); assert.equal(l.cm, 80);
    // monthly payments of a customer she closed: she gets 80% of each confirmed payment
    db.getUser('972521110000'); db.saveUser({ ...db.getUser('972521110000'), approved: 1 });
    r = await fetch(`${base}/admin/users/paid`, { method: 'POST', headers: { ...auth, 'content-type': 'application/x-www-form-urlencoded' }, body: 'phone=972521110000', redirect: 'manual' });
    assert.match(decodeURIComponent(r.headers.get('location')), /ארין קיבל\/ה 31\.2 ₪ עמלה/);
    let j = await (await post('/admin/rep-monthly', { action: 'add', lead_id: 102 })).json(); // by hand
    assert.equal(j.leads.find((x) => x.id === 102).mo[0].a, 31.2);
    d = await (await fetch(`${base}/calls/data`, { headers: as })).json();
    assert.equal(d.me.monthly, 62.4); assert.equal(d.leads.find((x) => x.id === 101).mo.length, 1);
    j = await (await post('/admin/rep-monthly', { action: 'payall', caller_id: erin.id })).json();
    d = await (await fetch(`${base}/calls/data`, { headers: as })).json();
    assert.equal(d.me.earned, d.me.paid);
        // a new password or disabling ends her session
    await post('/admin/callers', { action: 'update', id: erin.id, password: 'erin-pass-2' });
    assert.equal((await fetch(`${base}/calls/data`, { headers: as })).status, 401);
    await post('/admin/callers', { action: 'update', id: erin.id, active: false });
    r = await fetch(`${base}/calls/login`, { method: 'POST', body: new URLSearchParams({ password: 'erin-pass-2' }), redirect: 'manual' });
    assert.equal(r.status, 401);
  } finally { server.closeAllConnections(); server.close(); }
});

test('visit counter: homepage and customer sites, people only, sources, admin not counted', async () => {
  const { visitStats, dayOf } = await import('../src/visits.js');
  const site = db.listSites().find((s) => !s.domain) || db.createSite({ owner_phone: '972500000001', slug: 'visit-test', business: { name: 'בדיקת כניסות' }, content: {}, photos: [] });
  writeSite(site);
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  const port = server.address().port;
  const CHROME = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  // node's fetch won't set Host, so use http.get
  const get = (host, p, headers = {}) => new Promise((resolve, reject) => http.get({ port, path: p, headers: { host, 'user-agent': CHROME, ...headers } }, (r) => { r.resume(); r.on('end', () => resolve(r.statusCode)); }).on('error', reject));
  const before = db.listVisits('2000-01-01').length;
  try {
    assert.equal(before, 0);
    const siteHost = `${site.slug}.example.co.il`;
    await get('example.co.il', '/', { referer: 'https://l.facebook.com/' });
    await get('example.co.il', '/', { referer: 'https://l.facebook.com/' }); // same person again: view, not a new visitor
    await get('example.co.il', '/', { 'x-forwarded-for': '10.0.0.9', 'user-agent': CHROME + ' Instagram 300' });
    await get(siteHost, '/');
    await get(siteHost, '/', { 'x-forwarded-for': '10.0.0.7', referer: 'https://www.google.com/' });
    await get(siteHost, '/img/nothing.jpg'); // not a page
    await get(siteHost, '/', { 'user-agent': 'WhatsApp/2.23.20.0 A' }); // link preview
    await get(siteHost, '/', { 'user-agent': 'facebookexternalhit/1.1' });
    await get('example.co.il', '/privacy');
    // the admin browsing the sites is not counted
    const login = await fetch(`http://127.0.0.1:${port}/login`, { method: 'POST', body: new URLSearchParams({ password: 'pw' }), redirect: 'manual' });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    await get(siteHost, '/', { cookie, 'x-forwarded-for': '10.0.0.8' });
    await new Promise((r) => setTimeout(r, 50));
    const rows = db.listVisits('2000-01-01');
    const total = (site_) => rows.filter((r) => r.site === site_).reduce((a, r) => ({ v: a.v + r.views, u: a.u + r.uniques }), { v: 0, u: 0 });
    assert.deepEqual(total('@home'), { v: 3, u: 2 });
    assert.deepEqual(total(site.slug), { v: 2, u: 2 });
    const st = visitStats(rows, db.listSites());
    assert.equal(st.home.today.u, 2); assert.equal(st.home.d30.v, 3);
    assert.deepEqual(st.home.bySource.map((s) => s.label).sort(), ['facebook', 'instagram']);
    assert.deepEqual(st.sites.bySource.map((s) => s.label).sort(), ['direct', 'google']);
    assert.equal(st.topSites[0].slug, site.slug); assert.equal(st.home.perDay.length, 14); assert.equal(st.home.perDay.at(-1).n, 2);
    assert.equal(st.since, dayOf());
    const r = await fetch(`http://127.0.0.1:${port}/admin/leads/data`, { headers: { cookie } });
    assert.equal((await r.json()).stats.visits.sites.d7.u, 2);
  } finally { server.closeAllConnections(); server.close(); }
});

test('bold design: hero photo is a slideshow of the site photos (photo 1 first), with pause button; one photo = plain frame', async () => {
  const { renderSite } = await import('../src/generator.js');
  const base = { slug: 'show', business: { name: 'עסק', phone: '050-1234567', siteType: 'showcase' }, content: { headline: 'h', tagline: 't', cta: 'c', about: 'a', services: [], primaryColor: '#123456', accentColor: '#f59e0b', theme: 3 } };
  const many = renderSite({ ...base, photos: ['p1.jpg', 'p2.jpg', 'p3.jpg'] }, { theme: 3 });
  const hero = many.slice(many.indexOf('id="heroShow"'), many.indexOf('</header>'));
  assert.deepEqual([...hero.matchAll(/src="img\/([^"]+)"/g)].map((m) => m[1]), ['p1.jpg', 'p2.jpg', 'p3.jpg']);
  assert.match(hero, /class="on" src="img\/p1\.jpg" alt="עסק - תמונה 1 מתוך 3"/);
  assert.match(hero, /aria-label="עצירת המצגת"/);
  assert.equal((hero.match(/class="dot"/g) || []).length, 3);
  assert.match(many, /prefers-reduced-motion: reduce\)'\)\.matches/);
  const one = renderSite({ ...base, photos: ['p1.jpg'] }, { theme: 3 });
  assert.doesNotMatch(one, /heroShow|class="pp"/);
  assert.match(one, /<div class="frame"><img class="on" src="img\/p1\.jpg"/);
});

test('setProfilePicture uploads the logo and saves the handle on the business profile', async () => {
  const { setProfilePicture } = await import('../src/whatsapp.js');
  const saved = { ...config.whatsapp };
  config.whatsapp.token = 'tok'; config.whatsapp.phoneNumberId = '555';
  const calls = [];
  const fake = async (url, opts = {}) => {
    calls.push({ url, opts });
    const json = (d) => ({ ok: true, status: 200, json: async () => d });
    if (url.includes('debug_token')) return json({ data: { app_id: '999' } });
    if (url.includes('999/uploads')) return json({ id: 'upload:abc' });
    if (url.includes('upload:abc')) return json({ h: 'HANDLE' });
    return json({ success: true });
  };
  try {
    const r = await setProfilePicture(Buffer.from('img'), {}, fake);
    assert.equal(r.ok, true);
    assert.match(calls[1].url, /999\/uploads\?file_length=3&file_type=image%2Fjpeg/);
    assert.equal(calls[2].opts.headers.Authorization, 'OAuth tok');
    assert.match(calls[3].url, /555\/whatsapp_business_profile/);
    assert.equal(JSON.parse(calls[3].opts.body).profile_picture_handle, 'HANDLE');
  } finally { Object.assign(config.whatsapp, saved); }
});

test('setProfileWebsite saves SiteUp\'s website on the business profile', async () => {
  const { setProfileWebsite } = await import('../src/whatsapp.js');
  const saved = { ...config.whatsapp };
  config.whatsapp.token = 'tok'; config.whatsapp.phoneNumberId = '555';
  const calls = [];
  const fake = async (url, opts = {}) => { calls.push({ url, opts }); return { ok: true, status: 200, json: async () => ({ success: true }) }; };
  try {
    const r = await setProfileWebsite('https://siteup.co.il', fake);
    assert.equal(r.ok, true);
    assert.match(calls[0].url, /555\/whatsapp_business_profile/);
    assert.deepEqual(JSON.parse(calls[0].opts.body), { messaging_product: 'whatsapp', websites: ['https://siteup.co.il'] });
    assert.match(r.lines[0], /siteup\.co\.il/);
    assert.equal((await setProfileWebsite('not a url', fake)).ok, false);
    assert.equal(calls.length, 1);
  } finally { Object.assign(config.whatsapp, saved); }
});

test('click counter: contact-button clicks on homepage and customer sites are counted, bots and admin are not', async () => {
  const { visitStats } = await import('../src/visits.js');
  const site = db.createSite({ owner_phone: '972500000002', slug: 'click-test', business: { name: 'בדיקת לחיצות', phone: '050-1234567' }, content: {}, photos: [] });
  writeSite(site);
  assert.match(fs.readFileSync(path.join(tmp, 'sites', 'click-test', 'index.html'), 'utf8'), /__siteupClick/);
  const app = createApp({ io: fakeIO() });
  const server = app.listen(0);
  const port = server.address().port;
  const CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const beacon = (host, body, headers = {}) => new Promise((resolve, reject) => {
    const r = http.request({ port, method: 'POST', path: '/_c', headers: { host, 'user-agent': CHROME, 'content-type': 'text/plain', ...headers } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    r.on('error', reject); r.end(body);
  });
  try {
    assert.equal(await beacon('example.co.il', 'whatsapp /'), 204);
    await beacon('example.co.il', 'whatsapp /'); // same person twice
    await beacon('example.co.il', 'call /', { 'x-forwarded-for': '10.1.1.1' });
    await beacon('click-test.example.co.il', 'whatsapp /');
    await beacon('click-test.example.co.il', 'order /');
    await beacon('example.co.il', 'whatsapp /s/click-test/');
    await beacon('example.co.il', 'evil /'); // unknown kind
    await beacon('example.co.il', 'whatsapp /privacy'); // not a counted page
    await beacon('click-test.example.co.il', 'whatsapp /', { 'user-agent': 'Googlebot/2.1' });
    const login = await fetch(`http://127.0.0.1:${port}/login`, { method: 'POST', body: new URLSearchParams({ password: 'pw' }), redirect: 'manual' });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    await beacon('click-test.example.co.il', 'call /', { cookie, 'x-forwarded-for': '10.1.1.2' });
    const rows = db.listClicks('2000-01-01');
    const sum = (s, k) => rows.filter((r) => r.site === s && r.kind === k).reduce((a, r) => [a[0] + r.clicks, a[1] + r.uniques], [0, 0]);
    assert.deepEqual(sum('@home', 'whatsapp'), [2, 1]);
    assert.deepEqual(sum('@home', 'call'), [1, 1]);
    assert.deepEqual(sum('click-test', 'whatsapp'), [2, 1]); // own host + preview path, same person
    assert.deepEqual(sum('click-test', 'order'), [1, 1]);
    assert.deepEqual(sum('click-test', 'call'), [0, 0]);
    assert.equal(rows.length, 4);
    const st = visitStats(db.listVisits('2000-01-01'), db.listSites(), Date.now(), 14, rows);
    assert.equal(st.home.contact.today, 2);
    assert.equal(st.sites.byClick.find((k) => k.label === 'whatsapp').clicks, 2);
    assert.equal(st.topSites.find((t) => t.slug === 'click-test').contact, 2);
    const home = await new Promise((resolve) => http.get({ port, path: '/', headers: { host: 'example.co.il' } }, (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => resolve(b)); }));
    if (fs.existsSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'assets', 'home', 'index.html'))) assert.match(home, /__siteupClick/);
  } finally { server.closeAllConnections(); server.close(); }
});

test('first message shows example sites (picture + links), then asks the business name on its own', async () => {
  const sent = [];
  const io = {
    sendText: async (to, text) => sent.push({ to, text }),
    sendButtons: async (to, text, buttons) => sent.push({ to, text, buttons }),
    sendImage: async (to, link, text) => sent.push({ to, link, text }),
  };
  const from = '972511114444';
  const s = (m) => handleIncoming({ from, type: m.buttonId ? 'button' : 'text', text: '', ...m }, io, { ackDelayMs: 0 });
  const mine = () => sent.filter((m) => m.to === from);
  await s({ text: 'היי' });
  assert.equal(mine().length, 2);
  const [first, question] = mine();
  assert.match(first.link, /\/sketches\/welcome\.jpg$/);
  assert.ok(fs.existsSync(new URL('../assets/sketches/welcome.jpg', import.meta.url)));
  assert.match(first.text, /דוגמאות לאתרים/);
  for (const d of ['bakery', 'barber', 'cosmetics', 'carpenter']) assert.ok(first.text.includes(`https://demo-${d}.example.co.il`));
  assert.ok(first.text.length <= 1024); // WhatsApp's caption limit
  assert.doesNotMatch(first.text, /מה שם העסק/);
  assert.match(question.text, /מה שם העסק/);
  // a second "hi" asks again instead of becoming the business name
  await s({ text: 'שלום' });
  assert.match(mine().at(-1).text, /מה שם העסק/);
  // the "more examples" button on messages sent before this change still works
  await s({ buttonId: 'examples' });
  assert.match(mine().at(-2).text, /demo-bakery/);
  assert.match(mine().at(-1).text, /מה שם העסק/);
  // typed too
  await s({ text: 'יש דוגמאות?' });
  assert.match(mine().at(-2).text, /demo-cosmetics/);
  // the business name goes on as usual
  await s({ text: 'מאפיית שרה' });
  assert.deepEqual(mine().at(-1).buttons.map((b) => b.id), ['type_showcase', 'type_store']);
});

test('first message: if the picture cannot be sent, the examples and the question still arrive', async () => {
  const io = fakeIO();
  io.sendImage = async () => { throw new Error('image refused'); };
  const from = '972511114445';
  await handleIncoming({ from, type: 'text', text: 'היי' }, io, { ackDelayMs: 0 });
  const mine = io.sent.filter((m) => m.to === from);
  assert.equal(mine.length, 2);
  assert.match(mine[0].text, /demo-bakery/);
  assert.match(mine[1].text, /מה שם העסק/);
});
