import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-costs-'));
process.env.ADMIN_PASSWORD = 'pw';
process.env.USD_TO_ILS = '4';

const db = await import('../src/db.js');
const costs = await import('../src/costs.js');
const { createApp } = await import('../src/server.js');

before(() => db.openDb(':memory:'));

test('Claude cost comes from the token usage and the model price', () => {
  const c = costs.claudeCost({ model: 'claude-opus-5-5', usage: { input_tokens: 1_000_000, output_tokens: 100_000, server_tool_use: { web_search_requests: 2 } } });
  assert.equal(Math.round(c * 1000) / 1000, 4 + 2 + 0.02);
  assert.equal(costs.claudeCost({ model: 'claude-haiku-5-5', usage: { input_tokens: 2_000_000 } }), 0.2);
});

test('fixed costs pile up: monthly by the day, yearly in advance, once on its date', () => {
  const at = new Date('2027-03-01T00:00:00Z');
  assert.equal(costs.accrued({ period: 'once', amount: 50, start: '2027-02-01' }, at), 50);
  assert.equal(costs.accrued({ period: 'once', amount: 50, start: '2027-04-01' }, at), 0);
  assert.equal(costs.accrued({ period: 'year', amount: 100, start: '2026-03-01' }, at), 200); // 2nd year starts today
  assert.equal(costs.accrued({ period: 'year', amount: 100, start: '2026-03-02' }, at), 100);
  const m = costs.accrued({ period: 'month', amount: 10, start: '2026-03-01' }, at);
  assert.ok(Math.abs(m - 120) < 0.01, `a year of a monthly cost is 12 months (${m})`);
  assert.equal(costs.accrued({ period: 'month', amount: 10, start: '2026-03-01', end: '2026-02-01' }, at), 0);
});

test('usage is tracked per customer and summed with fixed costs and income', async () => {
  costs.runAs('972501111111', () => { costs.track('gemini', 0.04); costs.track('gemini', 0.04); });
  await costs.runAs('972501111111', async () => { await Promise.resolve(); costs.trackClaude({ model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1000 } }); });
  costs.track('whatsapp', 0.0053, { who: '' });
  db.addExpense({ category: 'server', label: 'שרת', amount: 10, currency: 'USD', period: 'once', start: '2026-01-01' });
  db.addExpense({ kind: 'income', category: 'other', label: 'דמי הקמה', amount: 500, currency: 'ILS', period: 'once', start: '2026-01-01' });
  const s = costs.summary({ customers: { '972501111111': 'מספרת רון' } });
  const g = s.categories.find((c) => c.key === 'gemini');
  assert.equal(g.units, 2);
  assert.ok(Math.abs(g.total - 0.32) < 1e-9); // 2 × $0.04 × ₪4
  assert.equal(s.perCustomer.length, 1);
  assert.equal(s.perCustomer[0].name, 'מספרת רון');
  assert.ok(s.perCustomer[0].kinds.claude > 0);
  assert.equal(s.income, 500);
  assert.ok(s.total > 40 && s.total < 41); // $10 server + usage
  assert.ok(Math.abs(s.profit - (500 - s.total)) < 1e-9);
});

test('admin costs tab shows totals and adds/deletes entries', async () => {
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    let r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    r = await fetch(`${base}/admin/costs`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ action: 'add', kind: 'cost', category: 'domain', label: 'דומיין siteup.co.il', amount: '70', currency: 'ILS', period: 'year', start: '2026-12-01' }) });
    assert.match(r.headers.get('location'), /#costs$/);
    const row = db.listExpenses().find((e) => e.label === 'דומיין siteup.co.il');
    assert.equal(row.amount, 70);
    r = await fetch(`${base}/admin/costs`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ action: 'add', label: '', amount: '5', start: '2026-12-01' }) });
    assert.match(decodeURIComponent(r.headers.get('location')), /צריך שם/);
    const html = await (await fetch(`${base}/admin`, { headers: { cookie } })).text();
    assert.match(html, /data-tab="costs"/);
    assert.match(html, /כמה עלה להחזיק את SiteUp/);
    assert.match(html, /דומיין siteup.co.il/);
    assert.match(html, /Hetzner CAX11/); // known costs are filled in on first open
    assert.equal(db.listExpenses().filter((e) => /siteup\.co\.il לשנה/.test(e.label)).length, 1);
    await fetch(`${base}/admin/costs`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ action: 'delete', id: String(row.id) }) });
    assert.ok(!db.listExpenses().some((e) => e.id === row.id));
    // a deleted default does not come back
    const main = db.listExpenses().find((e) => /siteup\.co\.il לשנה/.test(e.label));
    await fetch(`${base}/admin/costs`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ action: 'delete', id: String(main.id) }) });
    await fetch(`${base}/admin`, { headers: { cookie } });
    assert.ok(!db.listExpenses().some((e) => /siteup\.co\.il לשנה/.test(e.label)));
    // not logged in: no access
    const n = db.listExpenses().length;
    await fetch(`${base}/admin/costs`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ action: 'delete', id: String(db.listExpenses()[0].id) }) });
    assert.equal(db.listExpenses().length, n);
  } finally { server.close(); }
});

test('servers that already had the first seed get only the new defaults', () => {
  for (const e of db.listExpenses()) db.deleteExpense(e.id);
  db.deleteSettingsWithPrefix('costs_seed');
  db.setSetting('costs_seeded', '2026-12-13');
  costs.seedDefaults();
  const labels = db.listExpenses().map((e) => e.label);
  assert.ok(!labels.some((l) => /Hetzner/.test(l)));
  assert.ok(labels.some((l) => /siteup\.co\.il/.test(l)));
  costs.seedDefaults();
  assert.equal(db.listExpenses().length, labels.length);
});

test('the wrong Claude Pro entry is replaced by Claude Max', () => {
  db.addExpense({ category: 'claude', label: 'מנוי Claude Pro (הכלי שבונה את SiteUp, מחושב מתחילת הפרויקט)', amount: 20, currency: 'USD', period: 'month', start: '2026-12-06' });
  db.setSetting('costs_seed:claude-pro', '2026-12-13');
  costs.seedDefaults();
  const labels = db.listExpenses().map((e) => e.label);
  assert.ok(!labels.some((l) => /Claude Pro/.test(l)));
  assert.equal(labels.filter((l) => /Claude Max/.test(l)).length, 1);
});
