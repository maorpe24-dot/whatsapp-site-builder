import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-archive-'));
process.env.ADMIN_PASSWORD = 'pw';

const db = await import('../src/db.js');
const billing = await import('../src/billing.js');
const costs = await import('../src/costs.js');
const { handleIncoming } = await import('../src/bot.js');
const { createApp } = await import('../src/server.js');

before(() => db.openDb(':memory:'));

const io = { sendText: async () => {}, sendButtons: async () => {}, sendTemplate: async () => {}, sendList: async () => {}, sendImage: async () => {} };

test('admin archives a customer (hidden, no reminders), restores, and deletes with the opt-out kept', async () => {
  const a = '972501230001', b = '972501230002';
  db.setApproved(a, true, 'ישן');
  costs.recordCustomerIncome(a, '', '2025-10-01');
  billing.onApprove(a, '2025-10-01');
  db.setApproved(b, true);
  db.setSetting(`optout:${b}`, 'x');
  assert.ok(billing.dueCustomers('2026-12-17').some((u) => u.phone === a));

  const server = createApp({ io }).listen(0);
  const base = `http://localhost:${server.address().port}`;
  const post = (url, body) => fetch(base + url, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams(body) });
  let cookie;
  try {
    let r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
    cookie = r.headers.get('set-cookie').split(';')[0];
    let html = await (await fetch(`${base}/admin`, { headers: { cookie } })).text();
    assert.match(html, /action="\/admin\/users\/archive"/);
    assert.match(html, /action="\/admin\/users\/delete"/);
    assert.doesNotMatch(html, /🗄 ארכיון<\/b>/);

    // archive: out of the list, into the archive box, monthly fee stopped, no reminders
    r = await post('/admin/users/archive', { phone: a, action: 'archive' });
    assert.equal(r.status, 302);
    assert.ok(db.findUser(a).archived);
    assert.ok(!billing.dueCustomers('2026-12-17').some((u) => u.phone === a));
    assert.ok(db.findExpenseByRef(`income-monthly:${a}`).end);
    html = await (await fetch(`${base}/admin`, { headers: { cookie } })).text();
    const [list, archive] = html.split('id="archive"');
    assert.ok(!list.split('id="custList"')[1].includes('050-1230001'));
    assert.match(archive, /050-1230001/);
    assert.match(archive, /value="restore"/);

    // restore
    await post('/admin/users/archive', { phone: a, action: 'restore' });
    assert.equal(db.findUser(a).archived, null);

    // an archived customer who writes again is back in the list
    await post('/admin/users/archive', { phone: a, action: 'archive' });
    await handleIncoming({ from: a, name: 'א', type: 'text', text: 'היי' }, io, { ackDelayMs: 0 });
    assert.equal(db.findUser(a).archived, null);

    // delete: gone for good, opt-out kept
    r = await post('/admin/users/delete', { phone: b });
    assert.equal(r.status, 302);
    assert.equal(db.findUser(b), null);
    assert.ok(db.getSetting(`optout:${b}`));
    assert.match(decodeURIComponent(r.headers.get('location')), /נמחק/);
  } finally {
    server.close();
  }
});
