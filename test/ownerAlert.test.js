import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-owner-'));
const db = await import('../src/db.js');
const { config } = await import('../src/config.js');
const { alertOwner, noteOwnerMessage, ownerWindowOpen } = await import('../src/ownerAlert.js');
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
  assert.match(page({ status: 'failed', reason: 'נחסם' }), /ההתראה האחרונה אליך לא נמסרה.*נחסם/);
  assert.doesNotMatch(page({ status: 'read' }), /ההתראה האחרונה אליך לא נמסרה/);
});
