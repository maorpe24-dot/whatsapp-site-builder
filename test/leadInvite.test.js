import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-invite-'));
process.env.ADMIN_WHATSAPP = '972599999999';
delete process.env.ANTHROPIC_API_KEY;
const db = await import('../src/db.js');
const { sendLeadInvite, mobileOf, senderName } = await import('../src/leadInvite.js');
const { handleIncoming } = await import('../src/bot.js');
const { phoneKey } = await import('../src/leads.js');

before(() => {
  db.openDb(':memory:');
  db.importLeads([
    { id: 1, name: 'פיצה משה', phone: '050-1234567' },
    { id: 2, name: 'משרד', phone: '04-9912345' },
    { id: 3, name: 'הסיר', phone: '052-7654321' },
  ], phoneKey);
});
const fakeIO = () => { const sent = []; return { sent, sendText: async (to, text) => sent.push({ to, text }), sendButtons: async (to, text, b) => sent.push({ to, text, b }),
  sendTemplate: async (to, name, lang, params, quick, price) => sent.push({ to, name, params, quick, price }) }; };

test('phone and sender helpers', () => {
  assert.equal(mobileOf('050-1234567'), '972501234567');
  assert.equal(mobileOf('04-9912345'), '');
  assert.equal(senderName({ name: 'ארין כהן' }), 'ארין מ-SiteUp');
  assert.equal(senderName(null), 'SiteUp');
});

test('waits for Meta to approve the template, then sends once from the bot number', async () => {
  const io = fakeIO();
  let calls = 0;
  const pending = async () => { calls++; return { ok: false, status: 'PENDING', wabaId: '1234567890123', lines: [] }; };
  let r = await sendLeadInvite(io, db.getLead(1), { id: 7, name: 'ארין' }, { setup: pending });
  assert.equal(r.ok, false); assert.equal(r.pending, true); assert.equal(io.sent.length, 0);
  assert.equal(db.getSetting('whatsapp_waba_id'), '1234567890123');

  const approved = async () => { calls++; return { ok: true, status: 'APPROVED', lines: [] }; };
  r = await sendLeadInvite(io, db.getLead(1), { id: 7, name: 'ארין' }, { setup: approved });
  assert.equal(r.ok, true);
  assert.deepEqual(io.sent[0].params, ['פיצה משה', 'ארין מ-SiteUp']);
  assert.equal(io.sent[0].to, '972501234567');
  assert.equal(io.sent[0].quick[0], 'lead_start');
  assert.equal(db.getLead(1).wa_sent_by, 7);

  // Approved is remembered (no more checks with Meta); a second press the same day is refused.
  r = await sendLeadInvite(io, db.getLead(1), null, { setup: approved });
  assert.equal(r.ok, false); assert.match(r.error, /12 השעות/);
  assert.equal(calls, 2); assert.equal(io.sent.length, 1);
});

test('landlines, opted-out numbers and "do not call" leads are not messaged', async () => {
  const io = fakeIO();
  db.setSetting('lead_template_status', 'APPROVED');
  assert.match((await sendLeadInvite(io, db.getLead(2), null)).error, /נייד/);
  db.setSetting('optout:972527654321', '1');
  assert.match((await sendLeadInvite(io, db.getLead(3), null)).error, /הסר/);
  assert.equal(io.sent.length, 0);
});

test('"בואו נתחיל" starts the bot; pressing it again mid-build starts the greeting over', async () => {
  const io = fakeIO();
  const from = '972501234567';
  await handleIncoming({ from, name: 'משה', type: 'button', buttonId: 'lead_start', text: 'בואו נתחיל' }, io, { ackDelayMs: 0 });
  assert.equal(db.findUser(from).state, 'ask_name');
  await handleIncoming({ from, name: 'משה', type: 'button', buttonId: 'lead_start', text: 'בואו נתחיל' }, io, { ackDelayMs: 0 });
  assert.equal(db.findUser(from).state, 'ask_name');
  assert.ok(!db.findUser(from).draft.name, 'the button text is not taken as the business name');
});
