import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-owner-'));
const db = await import('../src/db.js');
const { config } = await import('../src/config.js');
const { alertOwner, noteOwnerMessage, ownerWindowOpen, ownerStatus, flushMissed, missedAlerts, keepWindowOpen } = await import('../src/ownerAlert.js');
const { alertNewContact } = await import('../src/bot.js');
const { adminPage } = await import('../src/pages.js');

const OWNER = '972500000001';
before(() => {
  db.openDb(':memory:');
  config.admin.whatsapp = OWNER;
  db.setSetting('alert_template_status', 'APPROVED');
  db.setSetting('owner_alert_template_status', 'APPROVED');
});
const fakeIO = () => { const sent = []; return { sent, sendText: async () => { sent.push('text'); }, sendTemplate: async () => { sent.push('template'); } }; };
const both = async (io) => {
  await alertNewContact(io, { from: '972500000002', name: 'דנה', type: 'text', text: 'היי' });
  await alertOwner(io, { title: 'a', customer: 'b', detail: 'c', text: 'd' });
};

test('owner alerts: template when the owner was silent, plain message after they wrote to the bot', async () => {
  noteOwnerMessage('972500000002'); // a customer's message does not open the owner's window
  let io = fakeIO();
  await both(io);
  assert.deepEqual(io.sent, ['template', 'template']);
  noteOwnerMessage(OWNER);
  io = fakeIO();
  await both(io);
  assert.deepEqual(io.sent, ['text', 'text']);
  assert.equal(ownerWindowOpen(Date.now() + 24 * 3600e3), false);
});

test('admin home warns when the last alert to the owner was not delivered', () => {
  const page = (ownerDelivery) => adminPage({ ownerDelivery, sites: [], users: [], siteUrl: () => '', whatsappReady: true });
  assert.match(page({ status: 'failed', reason: 'נחסם' }), /ההתראה האחרונה.*אליך לא נמסרה.*נחסם/);
  assert.doesNotMatch(page({ status: 'read' }), /אליך לא נמסר/);
});

test('the guard: a blocked alert is kept, sent again when the owner writes, and never loops', async () => {
  db.setSetting('owner_last_in', '2020-01-01T00:00:00.000Z');
  let n = 0; const texts = [];
  const res = () => ({ messages: [{ id: `m${++n}` }] });
  const io = { sendTemplate: async () => res(), sendText: async (to, t) => { texts.push(t); return res(); } };
  await alertOwner(io, { title: 'a', customer: 'b', detail: 'c', text: 'לקוח חשוב' }); // m1, template
  assert.equal(ownerStatus({ id: 'm1', status: 'sent' }), false);
  assert.equal(ownerStatus({ id: 'm1', status: 'failed' }), true);
  assert.equal(missedAlerts().length, 1);
  assert.equal(await flushMissed(io), 0); // owner still silent: kept
  noteOwnerMessage(OWNER);
  assert.equal(await flushMissed(io), 1); // m2, plain
  assert.match(texts[0], /לקוח חשוב/);
  assert.equal(missedAlerts().length, 0);
  assert.equal(ownerStatus({ id: 'm2', status: 'failed' }), false); // a failed plain message is kept, not resent at once
  assert.equal(missedAlerts().length, 1);
  await flushMissed(io); // m3
  assert.equal(ownerStatus({ id: 'm3', status: 'delivered' }), false);
  assert.equal(missedAlerts().length, 0);
  assert.equal(texts[1].match(/📬/g).length, 1);
});

test('the guard: one reminder with a button before the 24h window closes, daytime only', async () => {
  let sent = 0; const io = { sendButtons: async () => { sent++; } };
  const last = '2026-12-18T16:00:00.000Z'; // 18:00 in Israel
  db.setSetting('owner_last_in', last);
  const at = (h) => Date.parse(last) + h * 3600e3;
  assert.equal(await keepWindowOpen(io, at(5)), false);   // too early
  assert.equal(await keepWindowOpen(io, at(13)), false);  // 07:00
  assert.equal(await keepWindowOpen(io, at(14.5)), true); // 08:30
  assert.equal(await keepWindowOpen(io, at(15)), false);  // once per window
  db.setSetting('owner_nudged_for', '');
  assert.equal(await keepWindowOpen(io, at(24)), false);  // already closed
  assert.equal(sent, 1);
});

test("webhook: the owner's button is answered by the guard and lost alerts arrive", async () => {
  const { createApp } = await import('../src/server.js');
  config.whatsapp.appSecret = '';
  db.setSetting('owner_last_in', '');
  db.setSetting('owner_missed', JSON.stringify([{ text: 'התראה אבודה' }]));
  const texts = [];
  const io = { sendText: async (to, t) => { texts.push(t); }, sendButtons: async (to, t) => { texts.push(t); } };
  const server = createApp({ io }).listen(0);
  config.admin.whatsapp = OWNER; // createApp loads saved settings over it
  await new Promise((r) => server.once('listening', r));
  try {
    const body = { entry: [{ changes: [{ value: { messages: [{ id: 'wamid.x', from: OWNER, type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'owner_here', title: 'x' } } }] } }] }] };
    const r = await fetch(`http://localhost:${server.address().port}/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 200) {
      await new Promise((res) => setTimeout(res, 100));
      assert.equal(texts.length, 2);
      assert.ok(texts.some((t) => /התראה אבודה/.test(t)) && texts.some((t) => /ההתראות פעילות/.test(t)));
    } else assert.fail(`webhook ${r.status}`);
  } finally { server.closeAllConnections(); server.close(); }
});
