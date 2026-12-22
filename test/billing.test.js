import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-billing-'));
process.env.ADMIN_PASSWORD = 'pw';
process.env.ADMIN_WHATSAPP = '972599999999';

const db = await import('../src/db.js');
const billing = await import('../src/billing.js');
const costs = await import('../src/costs.js');
const { config } = await import('../src/config.js');
const { handleIncoming } = await import('../src/bot.js');
const { createApp } = await import('../src/server.js');

before(() => db.openDb(':memory:'));

function fakeIO() {
  const sent = [];
  return {
    sent,
    sendText: async (to, text) => sent.push({ to, text }),
    sendButtons: async (to, text, buttons) => sent.push({ to, text, buttons }),
    sendTemplate: async (to, name, lang, params, quick) => sent.push({ to, name, params, quick }),
  };
}
// The admin approved the number and pressed "💰 אשר תשלום" on that day.
const pay = (phone, day) => { db.setApproved(phone, true); costs.recordCustomerIncome(phone, '', day); billing.onApprove(phone, day); };
// Tuesday 11:00 in Israel
const TUE = (day) => new Date(`${day}T09:00:00Z`);

test('addMonth keeps the day, or the last day of a short month', () => {
  assert.equal(billing.addMonth('2026-12-14'), '2027-01-14');
  assert.equal(billing.addMonth('2027-01-31'), '2027-02-28');
  assert.equal(billing.addMonth('2026-12-31', 2), '2027-02-28');
});

test('only at reasonable hours: weekdays 10-19, Friday until 13, never Shabbat', () => {
  assert.equal(billing.goodTime(new Date('2026-12-15T09:00:00Z')), true); // Tue 11:00
  assert.equal(billing.goodTime(new Date('2026-12-15T05:00:00Z')), false); // Tue 07:00
  assert.equal(billing.goodTime(new Date('2026-12-18T12:00:00Z')), false); // Fri 14:00
  assert.equal(billing.goodTime(new Date('2026-12-19T09:00:00Z')), false); // Sat
});

test('approval covers a month; on the due day a reminder goes out, again 3 days later, then the owner is told', async () => {
  const phone = '972501110001';
  pay(phone, '2026-12-15');
  db.setUserName(phone, 'דנה כהן');

  const io = fakeIO();
  db.setSetting('billing_on', '1');


  // not due yet
  assert.equal(await billing.runReminders(io, TUE('2027-01-14')), 0);
  // due day, template approved -> template with the Bit details and the "שילמתי" payload
  config.brand.bitUrl = 'https://www.bitpay.co.il/app/me/ABC';
  db.setSetting('pay_template_status', 'APPROVED');
  assert.equal(await billing.runReminders(io, new Date('2027-01-15T09:00:00Z')), 1);
  const t = io.sent.at(-1);
  assert.equal(t.name, 'siteup_payment_reminder');
  assert.deepEqual(t.params, ['דנה', 'SiteUp', '39', '15.01', 'https://www.bitpay.co.il/app/me/ABC']);
  assert.deepEqual(t.quick, ['pay_claimed']);
  // the same day / next day: nothing more
  assert.equal(await billing.runReminders(io, new Date('2027-01-15T12:00:00Z')), 0);
  assert.equal(await billing.runReminders(io, new Date('2027-01-17T09:00:00Z')), 0);
  // 3 days later: second (last) reminder, and the owner hears about it
  assert.equal(await billing.runReminders(io, new Date('2027-01-18T09:00:00Z')), 1);
  assert.match(io.sent.find((m) => m.to === '972599999999').text, /עוד לא שילם/);
  assert.equal(await billing.runReminders(io, new Date('2027-01-25T09:00:00Z')), 0);
  const s = billing.status(db.findUser(phone), '2027-01-25');
  assert.equal(s.due, true);
  assert.equal(s.reminders, 2);
  assert.equal(s.daysLate, 10);

  // admin confirms -> next month, reminders reset
  assert.equal(billing.markPaid(phone, '2027-01-25'), '2027-02-15');
  assert.equal(billing.status(db.findUser(phone), '2027-01-25').due, false);
  assert.equal(await billing.runReminders(io, new Date('2027-02-16T09:00:00Z')), 1);
  db.setSetting('pay_template_status', '');
  config.brand.bitUrl = '';
});

test('turned off, or the template is not approved: plain message with a "שילמתי" button', async () => {
  const phone = '972501110002';
  pay(phone, '2026-12-15');

  const io = fakeIO();
  db.setSetting('billing_on', '0');
  assert.equal(await billing.runReminders(io, new Date('2027-01-15T09:00:00Z')), 0);
  db.setSetting('billing_on', '1');
  config.brand.bitUrl = '0501234567';
  await billing.runReminders(io, new Date('2027-01-15T09:00:00Z'));
  const m = io.sent.find((x) => x.to === phone);
  assert.match(m.text, /39 ₪/);
  assert.match(m.text, /למספר 0501234567/);
  assert.deepEqual(m.buttons.map((b) => b.id), ['pay_claimed']);
  config.brand.bitUrl = '';
  db.setSetting('billing_on', '0');
});

test('a failed send is kept for the admin and retried the next day', async () => {
  const phone = '972501110003';
  pay(phone, '2026-12-15');

  db.setSetting('billing_on', '1');
  const bad = { sendText: async () => {}, sendButtons: async () => { throw new Error('131047 re-engagement'); } };
  await billing.runReminders(bad, new Date('2027-01-15T09:00:00Z'));
  let u = db.findUser(phone);
  assert.match(billing.status(u, '2027-01-15').error, /131047/);
  assert.equal(u.reminders, 0);
  const io = fakeIO();
  assert.equal(billing.dueCustomers('2027-01-15').some((x) => x.phone === phone), false);
  assert.equal(billing.dueCustomers('2027-01-16').some((x) => x.phone === phone), true);
  await billing.runReminders(io, new Date('2027-01-18T09:00:00Z'));
  u = db.findUser(phone);
  assert.equal(u.reminders, 1);
  assert.equal(u.remind_error, null);
  db.setSetting('billing_on', '0');
});

test('customer presses "שילמתי": thanked, owner told, no more reminders this month', async () => {
  const phone = '972501110004';
  pay(phone, '2026-11-01');

  const io = fakeIO();
  // "שילמתי" typed when nothing is due goes to the normal bot flow, not the payment handler
  db.setBilling(phone, { paid_until: '2099-01-01' });
  await handleIncoming({ from: phone, type: 'text', text: 'שילמתי' }, io, { ackDelayMs: 0 });
  assert.equal(io.sent.some((m) => m.to === '972599999999'), false);
  db.setBilling(phone, { paid_until: '2026-12-01' });
  await handleIncoming({ from: phone, type: 'button', buttonId: 'pay_claimed', text: 'שילמתי' }, io, { ackDelayMs: 0 });
  assert.match(io.sent.find((m) => m.to === phone && /תודה רבה/.test(m.text)).text, /קיבלנו/);
  assert.match(io.sent.find((m) => m.to === '972599999999').text, /כתב ששילם/);
  const s = billing.status(db.findUser(phone));
  assert.equal(s.claimed, true);
  assert.equal(billing.dueCustomers().some((x) => x.phone === phone), false);
});

test('a customer approved before this feature gets the next date counted from approval, not a reminder right away', () => {
  const phone = '972501110005';
  db.setApproved(phone, true);
  db.addExpense({ kind: 'income', category: 'other', label: 'מנוי', amount: 39, period: 'month', start: '2026-10-20', ref: `income-monthly:${phone}` });
  assert.equal(billing.paidUntil(db.findUser(phone), '2026-12-14'), '2026-12-20');
});

test('admin: unpaid customer shows on the card with "✅ שולם", which moves the date; settings turn reminders on', async () => {
  const phone = '972501110006';
  pay(phone, '2025-12-01');
  db.setBilling(phone, { paid_until: '2026-01-01' });
  const server = createApp({ io: fakeIO() }).listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    let r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    let html = await (await fetch(`${base}/admin`, { headers: { cookie } })).text();
    assert.match(html, /לא שילמו את המנוי החודשי/);
    assert.match(html, /action="\/admin\/users\/paid"/);
    r = await fetch(`${base}/admin/users/paid`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ phone }) });
    assert.match(decodeURIComponent(r.headers.get('location')), /התשלום הבא: 01\.02/);
    assert.equal(db.findUser(phone).paid_until, '2026-02-01');
    // "💰 אשר תשלום" starts the monthly cycle; "⏹ הפסיק לשלם" ends the reminders
    db.setApproved('972501110008', true);
    await fetch(`${base}/admin/users/payment`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ phone: '972501110008', action: 'paid' }) });
    assert.ok(db.findUser('972501110008').paid_until > new Date().toISOString().slice(0, 10));
    await fetch(`${base}/admin/users/payment`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ phone: '972501110008', action: 'stop' }) });
    assert.equal(billing.status(db.findUser('972501110008')), null);
    html = await (await fetch(`${base}/admin/settings`, { headers: { cookie } })).text();
    assert.match(html, /תזכורת תשלום חודשית/);
    r = await fetch(`${base}/admin/settings/pay-reminders`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({}) });
    assert.equal(db.getSetting('billing_on'), '1');
    r = await fetch(`${base}/admin/settings/pay-reminders`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ action: 'off' }) });
    assert.equal(db.getSetting('billing_on'), '0');
  } finally { server.close(); }
});

test('no reminders for an approved customer whose payment was never confirmed, or who stopped paying', () => {
  const phone = '972501110007';
  db.setApproved(phone, true);
  assert.equal(billing.status(db.findUser(phone)), null);
  pay(phone, '2026-10-01');
  assert.equal(billing.status(db.findUser(phone), '2026-12-14').due, true);
  costs.stopCustomerIncome(phone, '2026-12-14');
  assert.equal(billing.status(db.findUser(phone), '2026-12-14'), null);
  assert.equal(billing.dueCustomers('2026-12-14').some((x) => x.phone === phone), false);
});

test('payment template: utility, does not start or end with a variable, quick reply "שילמתי"', async () => {
  const { setupPayTemplate } = await import('../src/whatsapp.js');
  const saved = config.whatsapp.token;
  config.whatsapp.token = 'tok';
  let body;
  const fakeFetch = async (url, opts = {}) => {
    if (opts.method === 'POST') body = JSON.parse(opts.body);
    return { ok: true, status: 200, json: async () => (opts.method === 'POST' ? { status: 'PENDING' } : { data: [] }) };
  };
  try {
    const r = await setupPayTemplate({ wabaId: '111' }, fakeFetch);
    assert.equal(r.status, 'PENDING');
    assert.equal(body.category, 'UTILITY');
    const text = body.components.find((c) => c.type === 'BODY').text;
    assert.doesNotMatch(text, /^\{\{|\}\}$/);
    assert.equal(body.components.find((c) => c.type === 'BUTTONS').buttons[0].type, 'QUICK_REPLY');
  } finally { config.whatsapp.token = saved; }
});

test('yearly plan: chosen in the bot, a year is covered on approval, a switch applies from the next payment', async () => {
  const phone = '972501110021';
  const io = fakeIO();
  config.brand.bitUrl = '0501234567';
  const say = (m) => handleIncoming({ from: phone, type: m.buttonId ? 'button' : 'text', ...m }, io, { ackDelayMs: 0 });
  const mine = () => io.sent.filter((m) => m.to === phone).at(-1);
  db.getUser(phone);
  db.saveUser({ ...db.getUser(phone), state: 'await_payment' });
  await say({ buttonId: 'pay_now' });
  assert.match(mine().text, /300 ₪/);
  assert.deepEqual(mine().buttons.map((b) => b.id), ['plan_yearly', 'google_add']);
  await say({ buttonId: 'plan_yearly' });
  assert.match(mine().text, /690 ₪/);
  await say({ text: 'שילמתי' });
  assert.match(io.sent.find((m) => m.to === '972599999999' && /מחכה לאישור/.test(m.text)).text, /690 ₪/);

  pay(phone, '2026-12-22');
  assert.equal(db.findUser(phone).paid_until, '2027-12-22');
  const row = () => db.findExpenseByRef(`income-monthly:${phone}`);
  assert.deepEqual([row().amount, row().period], [390, 'year']);
  assert.equal(billing.dueCustomers('2027-06-01').some((x) => x.phone === phone), false);
  await billing.sendReminder(io, db.findUser(phone), '2027-12-22');
  assert.match(mine().text, /השנתי[\s\S]*390 ₪/);
  assert.equal(billing.markPaid(phone, '2027-12-22'), '2028-12-22');

  // back to monthly: the paid year stays, 39 ₪ a month from its end
  billing.setPlan(phone, 'basic', '2028-01-10');
  assert.deepEqual([row().amount, row().period, row().start], [39, 'month', '2028-12-22']);
  const rows = db.listExpenses().filter((e) => e.label.includes(phone) && /מנוי/.test(e.label));
  assert.equal(rows.length, 2);
  assert.equal(rows.reduce((a, e) => a + costs.accrued(e, new Date('2028-12-20T00:00:00Z')), 0), 780); // two years paid
  assert.equal(billing.markPaid(phone, '2028-12-22'), '2029-01-22');
  config.brand.bitUrl = '';
});

test('admin switches a customer to the yearly plan', async () => {
  const phone = '972501110022';
  pay(phone, '2026-12-22');
  const server = createApp({ io: fakeIO() }).listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    await fetch(`${base}/admin/users/plan`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ phone, plan: 'yearly' }) });
    assert.equal(db.findUser(phone).plan, 'yearly');
    assert.match(await (await fetch(`${base}/admin`, { headers: { cookie } })).text(), /מנוי שנתי/);
    const terms = await (await fetch(`${base}/terms`)).text();
    assert.doesNotMatch(terms, /הגישה לבוט נפתחת אחרי תשלום/);
    assert.match(terms, /הבנייה והצפייה באתר הן בחינם/);
  } finally { server.close(); }
});

test('Google package: one-time 290 ₪, picked in the bot, paid once, review link goes to the customer', async () => {
  const phone = '972501110023';
  const io = fakeIO();
  config.brand.bitUrl = '0501234567';
  const say = (m) => handleIncoming({ from: phone, type: m.buttonId ? 'button' : 'text', ...m }, io, { ackDelayMs: 0 });
  const mine = () => io.sent.filter((m) => m.to === phone).at(-1);
  db.saveUser({ ...db.getUser(phone), state: 'await_payment' });
  await say({ buttonId: 'google_add' });
  assert.match(mine().text, /590 ₪/);
  assert.deepEqual(mine().buttons.map((b) => b.id), ['plan_yearly', 'google_no']);
  assert.ok(mine().buttons.every((b) => b.title.length <= 20));
  await say({ buttonId: 'plan_yearly' });
  assert.match(mine().text, /980 ₪/);
  await say({ buttonId: 'google_no' });
  assert.match(mine().text, /690 ₪/);
  await say({ buttonId: 'plan_basic' });
  await say({ buttonId: 'google_add' });
  await say({ text: 'שילמתי' });
  assert.match(io.sent.find((m) => m.to === '972599999999' && /מחכה לאישור/.test(m.text)).text, /590 ₪/);

  const server = createApp({ io }).listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const post = (p, body) => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ phone, ...body }) });
    db.setApproved(phone, true);
    await post('/admin/users/payment', { action: 'paid', google: '1' });
    assert.equal(db.findUser(phone).google, 'paid');
    await post('/admin/users/google', { action: 'paid' }); // twice is recorded once
    assert.equal(db.listExpenses().filter((e) => e.ref === `income-google:${phone}`).length, 1);
    assert.equal(db.findExpenseByRef(`income-google:${phone}`).amount, 290);
    assert.equal(db.findExpenseByRef(`income-monthly:${phone}`).amount, 39);
    await post('/admin/users/google', { url: 'https://evil.example/google.com' });
    assert.equal(db.findUser(phone).google, 'paid');
    await post('/admin/users/google', { url: 'https://g.page/r/ABC/review' });
    assert.equal(db.findUser(phone).google, 'done');
    assert.match(mine().text, /https:\/\/g\.page\/r\/ABC\/review/);
  } finally { server.close(); config.brand.bitUrl = ''; }
});

test('Google package: a paying customer asks for it by writing "גוגל"', async () => {
  const phone = '972501110024';
  pay(phone, '2026-12-22');
  const io = fakeIO();
  await handleIncoming({ from: phone, type: 'text', text: 'חבילת גוגל' }, io, { ackDelayMs: 0 });
  assert.match(io.sent.at(-1).text, /290 ₪ חד פעמי/);
  await handleIncoming({ from: phone, type: 'button', buttonId: 'google_add' }, io, { ackDelayMs: 0 });
  assert.ok(io.sent.some((m) => m.to === '972599999999' && /חבילת גוגל/.test(m.text)));
  assert.equal(db.findUser(phone).google, 'wanted');
});
