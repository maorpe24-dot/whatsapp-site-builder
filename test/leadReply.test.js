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
const { noteIncoming, replyWindow } = await import('../src/replyWindow.js');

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
  } finally { server.close(); }
});
