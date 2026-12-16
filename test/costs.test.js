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

const sync = await import('../src/costsync.js');
const { config } = await import('../src/config.js');
const jsonRes = (body, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => body });

test('real Claude bill from Anthropic replaces the estimate for its days', async () => {
  db.setUsageCost({ day: '2026-12-07', kind: 'claude', costUsd: 1 });
  config.costs.anthropicAdminKey = 'sk-ant-admin-x';
  const urls = [];
  const fake = async (url, opts) => {
    urls.push(url); assert.equal(opts.headers['x-api-key'], 'sk-ant-admin-x');
    return jsonRes(url.includes('page=') ? { data: [{ starting_at: '2026-12-08T00:00:00Z', results: [{ amount: '50' }] }], has_more: false }
      : { data: [{ starting_at: '2026-12-07T00:00:00Z', results: [{ amount: '250.5' }, { amount: '49.5' }] }], has_more: true, next_page: 'p2' });
  };
  assert.equal(await sync.syncAnthropic(fake), 2);
  assert.equal(urls.length, 2);
  const rows = db.listUsageCosts().filter((r) => r.kind === 'claude_actual');
  assert.deepEqual(rows.map((r) => [r.day, r.cost_usd]), [['2026-12-07', 3], ['2026-12-08', 0.5]]);
  await sync.syncAnthropic(fake); // pulling again replaces, never adds
  assert.equal(db.listUsageCosts().filter((r) => r.kind === 'claude_actual').reduce((s, r) => s + r.cost_usd, 0), 3.5);
  const now = new Date('2026-12-20T00:00:00Z');
  const before = costs.summary({ now }).categories.find((c) => c.key === 'claude').total;
  db.setUsageCost({ day: '2026-12-07', kind: 'claude', costUsd: 100 }); // estimate on a day with a real bill: ignored
  assert.equal(costs.summary({ now }).categories.find((c) => c.key === 'claude').total, before);
  config.costs.anthropicAdminKey = '';
});

test('Meta ad spend is pulled per day and replaces the hand-entered boosts', async () => {
  for (const e of db.listExpenses().filter((x) => x.category === 'marketing')) db.deleteExpense(e.id);
  db.addExpense({ category: 'marketing', label: 'קידום פוסטים בפייסבוק 10-12.12 (קבלות Meta)', amount: 6.56, currency: 'USD', period: 'once', start: '2026-12-12' });
  config.costs.metaAdAccount = 'act_28010186';
  config.costs.metaAdsToken = 'tok';
  const fake = async (url) => jsonRes(url.includes('/insights') ? { data: [{ date_start: '2026-12-10', spend: '1.62' }, { date_start: '2026-12-11', spend: '3.10' }] } : { currency: 'USD' });
  assert.equal(await sync.syncMetaAds(fake), 2);
  const m = costs.summary().categories.find((c) => c.key === 'marketing');
  assert.ok(Math.abs(m.total - 4.72 * 4) < 1e-9);
  assert.ok(!db.listExpenses().some((e) => e.label.startsWith('קידום פוסטים')));
  config.costs.metaAdAccount = '';
});

test('Hetzner price change closes the old server line and starts a new one', async () => {
  for (const e of db.listExpenses()) db.deleteExpense(e.id);
  db.addExpense({ category: 'server', label: 'שרת', amount: 8.99, currency: 'USD', period: 'month', start: '2026-12-06' });
  config.costs.hetznerToken = 'h';
  const servers = [{ name: 'site-bot-2', backup_window: '22-02', datacenter: { location: { name: 'nbg1' } }, server_type: { prices: [{ location: 'nbg1', price_monthly: { gross: '7.4900' } }] } }];
  const fake = async (url) => jsonRes(url.includes('pricing') ? { pricing: { currency: 'USD', server_backup: { percentage: '20.0' } } } : { servers });
  assert.equal(await sync.syncHetzner(fake), 8.99);
  let rows = db.listExpenses().filter((e) => e.category === 'server');
  assert.equal(rows.length, 2);
  assert.ok(rows.find((e) => e.label === 'שרת').end);
  assert.equal(rows.find((e) => /אוטומטית/.test(e.label)).amount, 8.99);
  await sync.syncHetzner(fake); // same price: nothing changes
  assert.equal(db.listExpenses().filter((e) => e.category === 'server').length, 2);
  config.costs.hetznerToken = '';
});

test('income is recorded only after "confirm payment"; blocking or "stopped paying" ends the monthly fee', async () => {
  const server = createApp({ io: { sendText: async () => {}, sendButtons: async () => {} } }).listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    const r = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const post = (action) => fetch(`${base}/admin/users`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ phone: '0507777777', action }) });
    const pay = (action) => fetch(`${base}/admin/users/payment`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ phone: '972507777777', action }) });
    const inc = () => db.listExpenses().filter((e) => e.kind === 'income' && /972507777777/.test(e.label));
    await post('approve');
    assert.equal(inc().length, 0); // approving alone records nothing
    assert.match(await (await fetch(`${base}/admin`, { headers: { cookie } })).text(), /אשר תשלום/);
    await pay('paid'); await pay('paid');
    assert.equal(inc().length, 2);
    assert.equal(inc().find((e) => e.period === 'once').amount, 300);
    assert.equal(inc().find((e) => e.period === 'month').amount, 39);
    await post('block');
    assert.ok(inc().find((e) => e.period === 'month').end);
    await post('approve');
    assert.ok(inc().find((e) => e.period === 'month').end); // re-approving doesn't restart the fee
    await pay('paid');
    assert.equal(inc().find((e) => e.period === 'month').end, null);
    await pay('stop');
    assert.ok(inc().find((e) => e.period === 'month').end);
    assert.equal(inc().length, 2);
  } finally { server.close(); }
});

test('WhatsApp: Meta\'s real template cost per day replaces our own count for those days', async () => {
  const now = new Date('2026-12-20T00:00:00Z');
  const wa = () => costs.summary({ now }).categories.find((c) => c.key === 'whatsapp')?.total || 0;
  for (const r of db.listUsageCosts()) if (r.kind.startsWith('whatsapp')) db.setUsageCost({ ...r, costUsd: 0, units: 0 });
  const base = wa();
  db.addUsageCost({ day: '2026-12-15', kind: 'whatsapp', costUsd: 0.0053 * 10, units: 10 }); // our count: 10 templates
  db.addUsageCost({ day: '2026-12-16', kind: 'whatsapp', costUsd: 0.0053 * 2, units: 2 });
  config.whatsapp.token = 'wa';
  db.setSetting('whatsapp_waba_id', '4649410128681150');
  const day = (d) => Date.parse(`${d}T00:00:00Z`) / 1000;
  const seen = [];
  const fake = async (url) => {
    seen.push(decodeURIComponent(url));
    return jsonRes(url.includes('pricing_analytics') ? { pricing_analytics: { data: [{ data_points: [
      { start: day('2026-12-15'), end: day('2026-12-16'), volume: 6, cost: 0.0318, pricing_category: 'UTILITY', pricing_type: 'REGULAR' },
      { start: day('2026-12-15'), end: day('2026-12-16'), volume: 4, cost: 0, pricing_category: 'UTILITY', pricing_type: 'FREE_CUSTOMER_SERVICE' },
    ] }] } } : { currency: 'USD' });
  };
  assert.equal(await sync.syncWhatsApp(fake), 1);
  assert.ok(seen.some((u) => u.includes('/4649410128681150?fields=pricing_analytics.start(')));
  const r = db.listUsageCosts().find((x) => x.kind === 'whatsapp_actual' && x.day === '2026-12-15');
  assert.deepEqual([r.units, r.cost_usd], [6, 0.0318]);
  // Dec 15: Meta's 0.0318$ instead of our 0.053$; Dec 16 (no bill yet): our count stays.
  assert.ok(Math.abs(wa() - base - (0.0318 + 0.0106) * config.usdToIls) < 1e-9);
  await sync.syncWhatsApp(fake); // pulling again replaces, never adds
  assert.ok(Math.abs(wa() - base - (0.0318 + 0.0106) * config.usdToIls) < 1e-9);
  config.whatsapp.token = '';
});
