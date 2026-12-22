import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-leadreply-'));
process.env.ADMIN_PASSWORD = 'pw';

const db = await import('../src/db.js');
const { config } = await import('../src/config.js');
const { handleIncoming } = await import('../src/bot.js');
const { createApp } = await import('../src/server.js');
const { noteIncoming, replyWindow, setQuiet, quietUntil } = await import('../src/replyWindow.js');

const OWNER = '972500000001';
const H = 3600e3;
before(() => {
  db.openDb(':memory:');
  config.admin.whatsapp = OWNER;
  config.requireApproval = true;
});

test('the reply window is open for 24 hours after the last message', () => {
  const now = Date.now();
  assert.equal(replyWindow('972501110009', now).open, false);
  noteIncoming('972501110009', now - 20 * H);
  assert.equal(Math.round(replyWindow('972501110009', now).hoursLeft), 4);
  assert.equal(replyWindow('972501110009', now + 5 * H).open, false);
});

test('a number that wrote before the window was recorded is found in the incoming log', () => {
  db.setSetting('incoming_log', JSON.stringify([{ from: '972501110008', at: new Date(Date.now() - H).toISOString() }]));
  assert.equal(replyWindow('972501110008').open, true);
  db.setSetting('incoming_log', '[]');
});

test('the admin answers a new contact from the bot number, only while WhatsApp allows it', async () => {
  const sent = [];
  const send = async (to, text) => { sent.push({ to, text }); };
  const io = { sendText: send, sendButtons: send, sendImageButtons: async (to, _link, text) => send(to, text), sendTemplate: async () => {}, sendList: send, sendImage: async () => {} };
  const open = '972501110001', closed = '972501110002', out = '972501110003';
  for (const from of [open, closed, out]) await handleIncoming({ id: `m${from}`, from, name: 'דנה', type: 'text', text: 'היי' }, io);
  noteIncoming(open);
  noteIncoming(closed, Date.now() - 30 * H);
  noteIncoming(out);
  db.setSetting(`optout:${out}`, 'x');
  // the owner's alert links to the reply box
  assert.ok(sent.some((m) => m.to === OWNER && m.text.includes(`/admin/journey/${open}#reply`)));

  const server = createApp({ io }).listen(0);
  try {
    const base = `http://localhost:${server.address().port}`;
    const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
    const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
    const page = async (p) => (await fetch(`${base}${p}`, { headers })).text();
    const form = 'שלח מהמספר של SiteUp</button>';
    assert.ok((await page(`/admin/journey/${open}`)).includes(form));
    const late = await page(`/admin/journey/${closed}`);
    assert.ok(!late.includes(form));
    assert.match(late, /עברו יותר מ-24 שעות/);
    assert.match(await page(`/admin/journey/${out}`), /ביקש הסרה, אי אפשר/);
    assert.equal((await page('/admin')).split('id="custList"')[1].split(form).length - 1, 1);

    sent.length = 0;
    const r = await fetch(`${base}/admin/users/message`, { method: 'POST', redirect: 'manual', headers, body: new URLSearchParams({ phone: open, text: 'איזה עסק יש לך?' }) });
    assert.equal(r.status, 302);
    assert.deepEqual(sent, [{ to: open, text: 'איזה עסק יש לך?' }]);
    assert.ok(quietUntil(open)); // the owner wrote: the bot steps aside
    assert.match(await page(`/admin/journey/${open}`), /הבוט שותק אצלו עד/);
    await fetch(`${base}/admin/users/quiet`, { method: 'POST', redirect: 'manual', headers, body: new URLSearchParams({ phone: open, action: 'off' }) });
    assert.equal(quietUntil(open), 0);
  } finally { server.close(); }
});

test('while the owner is talking to a contact the bot only passes messages on, until a button or 24 hours', async () => {
  const sent = [];
  const send = async (to, text) => { sent.push({ to, text }); };
  const io = { sendText: send, sendButtons: send, sendImageButtons: async (to, _link, text) => send(to, text), sendTemplate: async () => {}, sendList: send, sendImage: async () => {} };
  config.admin.whatsapp = OWNER; // createApp above reloads the saved settings
  const lead = '972501110004';
  let n = 0;
  const write = async (m) => { sent.length = 0; await handleIncoming({ id: `q${n++}`, from: lead, type: 'text', ...m }, io); };
  const toLead = () => sent.filter((m) => m.to === lead);
  await write({ text: 'היי' });
  const before = db.findUser(lead);
  setQuiet(lead, true);

  await write({ text: 'מסגרייה' });
  assert.equal(toLead().length, 0);
  assert.ok(sent.some((m) => m.to === OWNER && m.text.includes('מסגרייה')));
  assert.equal(db.findUser(lead).state, before.state); // not taken as the business name

  await write({ type: 'image', mediaId: 'p1' });
  assert.equal(toLead().length, 0);
  assert.ok(sent.some((m) => m.to === OWNER && m.text.includes('[תמונה]')));

  await write({ text: 'שילמתי' });
  assert.equal(toLead().length, 1); // payment is still confirmed
  assert.ok(quietUntil(lead));

  await write({ type: 'button', buttonId: 'examples', text: 'עוד דוגמאות' });
  assert.ok(toLead().length > 0);
  assert.equal(quietUntil(lead), 0);

  setQuiet(lead, true, Date.now() - 25 * H);
  await write({ text: 'מה המחיר?' });
  assert.ok(toLead().length > 0);
});

test('an approved customer keeps getting the bot, even if they were muted before paying', async () => {
  const sent = [];
  const send = async (to) => { sent.push(to); };
  const io = { sendText: send, sendButtons: send, sendImageButtons: send, sendTemplate: async () => {}, sendList: send, sendImage: async () => {} };
  const phone = '972501110005';
  db.setApproved(phone, true);
  setQuiet(phone, true);
  await handleIncoming({ id: 'z1', from: phone, type: 'text', text: 'היי' }, io);
  assert.ok(sent.includes(phone));
});
