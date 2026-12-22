/**
 * What running SiteUp has cost so far.
 *
 * Two sources:
 * 1. Usage costs counted automatically by the code: every paid API call (Claude tokens, Gemini images,
 *    Photoroom edits, WhatsApp template messages, Porkbun domain purchases) adds its price to a daily
 *    total in the `usage_costs` table, credited to the customer it was made for (when known).
 * 2. Fixed costs the owner enters in the admin (server per month, domains per year, one-off payments),
 *    each with a start date. Income (setup fees, monthly fees) is entered the same way, to compare.
 *
 * Prices are list prices in USD (Dec 2026). They are estimates: the real bill is on each provider's site.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { config } from './config.js';
import * as db from './db.js';
import { planOf, googlePrice } from './plans.js';

/** The day SiteUp started (first server). Synced provider costs are counted from here. */
export const PROJECT_START = '2026-12-06';

// ---------- price list (USD) ----------
/** Claude prices per million tokens [input, output] (platform.claude.com/docs/en/about-claude/pricing). */
export const CLAUDE_PRICES = {
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25],
  'claude-opus-4-7': [5, 25],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-haiku-4-5': [1, 5],
  'claude-fable-5-2': [8, 40],
};
export const PRICES = {
  webSearch: 0.01, // Claude web search: $10 per 1,000 searches
  geminiImage: 0.04, // Nano Banana image at 1K (~$0.034-0.039)
  photoroomWhite: 0.02,
  photoroomStudio: 0.1,
  // Meta, Israel, utility template outside the 24h window (marketing is ~$0.035). Replies inside the 24h window are free.
  whatsappTemplate: 0.0053,
  whatsappMarketing: 0.0353, // Meta, Israel, marketing template (first message from the bot to a lead)
};

/** Categories shown in the admin. Usage kinds and fixed-cost categories share these keys. */
export const CATEGORIES = {
  server: '🖥️ שרת (Hetzner)',
  domain: '🌐 דומיינים',
  whatsapp: '💬 וואטסאפ (Meta)',
  claude: '🤖 Claude (כתיבת תוכן)',
  gemini: '🎨 Gemini (תמונות AI)',
  photoroom: '🖼️ Photoroom',
  marketing: '📣 פרסום ושיווק',
  other: '📦 אחר',
};
/** Usage kinds that belong to another category (synced from the providers). */
const KIND_CAT = { claude_actual: 'claude', whatsapp_actual: 'whatsapp', ads: 'marketing' };
/** A provider's real bill (synced) replaces our own estimate for the same day. */
const ACTUAL_OF = { claude: 'claude_actual', whatsapp: 'whatsapp_actual' };
export const PERIODS = { month: 'כל חודש', year: 'כל שנה', once: 'חד פעמי' };

// ---------- who is this cost for ----------
const als = new AsyncLocalStorage();
/** Runs fn so that every cost tracked inside it (even later, in its async work) is credited to this customer's phone. */
export const runAs = (who, fn) => als.run({ who: String(who || '') }, fn);
export const currentWho = () => als.getStore()?.who || '';

const usd = (n) => Math.round(n * 1e6) / 1e6;
const today = (d = new Date()) => d.toISOString().slice(0, 10);

/** Adds a usage cost. Never throws: cost tracking must not break the bot. */
export function track(kind, costUsd, { units = 1, who = currentWho(), day = today() } = {}) {
  try {
    if (!(costUsd >= 0)) return;
    db.addUsageCost({ day, kind, who: who || '', units, costUsd: usd(costUsd) });
  } catch (e) { console.error('cost tracking failed', e.message); }
}

/** Price of one Claude response, from its usage block. */
export function claudeCost(res) {
  const u = res?.usage || {};
  const [inP, outP] = CLAUDE_PRICES[res?.model] || CLAUDE_PRICES[config.ai.model] || CLAUDE_PRICES['claude-opus-5-5'];
  const tokens = (u.input_tokens || 0) * inP + (u.cache_creation_input_tokens || 0) * inP * 1.25
    + (u.cache_read_input_tokens || 0) * inP * 0.1 + (u.output_tokens || 0) * outP;
  return tokens / 1e6 + (u.server_tool_use?.web_search_requests || 0) * PRICES.webSearch;
}
export const trackClaude = (res) => track('claude', claudeCost(res));

// ---------- fixed costs and income ----------
const DAY = 86400000;
const toDate = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);

/**
 * How much of a fixed cost has piled up by `at`:
 * monthly = by the day (₪ per month × 12 / 365 per day, like a server that bills by the hour),
 * yearly = the full year when each year starts (domains are paid in advance), once = on its date.
 */
export function accrued(e, at = new Date()) {
  const start = toDate(e.start);
  const end = e.end ? new Date(toDate(e.end).getTime() + DAY) : null;
  const until = end && end < at ? end : at;
  if (until < start) return 0;
  if (e.period === 'once') return e.amount;
  if (e.period === 'year') {
    let years = 0;
    for (let d = new Date(start); d <= until; d.setUTCFullYear(d.getUTCFullYear() + 1)) years++;
    return e.amount * years;
  }
  return e.amount * ((until - start) / DAY) * 12 / 365;
}

/** An entry's amount in ₪ (entries in $ use the exchange rate from the settings). */
export const ils = (amount, currency) => (currency === 'USD' ? amount * config.usdToIls : amount);

/**
 * Known costs added once each (the owner can edit or delete them; a deleted one does not come back).
 * key: remembered in the settings so each entry is added only one time.
 */
export const DEFAULT_EXPENSES = [
  { key: 'server', kind: 'cost', category: 'server', label: 'שרת Hetzner CAX11 (site-bot-2, כולל גיבויים)', amount: 8.99, currency: 'USD', period: 'month', start: '2026-12-06' },
  { key: 'fb-ads-dec10-12', kind: 'cost', category: 'marketing', label: 'קידום פוסטים בפייסבוק 10-12.12 (קבלות Meta)', amount: 6.56, currency: 'USD', period: 'once', start: '2026-12-12' },
  { key: 'claude-max', kind: 'cost', category: 'claude', label: 'מנוי Claude Max (הכלי שבונה את SiteUp, מחושב מתחילת הפרויקט)', amount: 100, currency: 'USD', period: 'month', start: '2026-12-06' },
  { key: 'main-domain', kind: 'cost', category: 'domain', label: 'דומיין siteup.co.il לשנה (LiveDNS, כולל מע"מ)', amount: 92, currency: 'ILS', period: 'year', start: '2026-12-13' },
  { key: 'tiktok-ads-dec14', kind: 'cost', category: 'marketing', label: 'קידום בטיקטוק (14.12)', amount: 118, currency: 'ILS', period: 'once', start: '2026-12-14' },
];
/** Defaults that turned out wrong: removed from servers that already added them. */
const RETIRED = { 'claude-pro': 'מנוי Claude Pro' }; // the owner pays Claude Max, not Pro
export function seedDefaults() {
  for (const [key, prefix] of Object.entries(RETIRED)) {
    if (!db.getSetting(`costs_seed:${key}`) || db.getSetting(`costs_retired:${key}`)) continue;
    for (const e of db.listExpenses()) if (e.label.startsWith(prefix)) db.deleteExpense(e.id);
    db.setSetting(`costs_retired:${key}`, new Date().toISOString());
  }
  const legacy = db.getSetting('costs_seeded'); // before keys: the server entry was already added
  for (const { key, ...e } of DEFAULT_EXPENSES) {
    if (db.getSetting(`costs_seed:${key}`) || (legacy && key === 'server')) continue;
    db.addExpense(e);
    db.setSetting(`costs_seed:${key}`, new Date().toISOString());
  }
}

/** Shortcuts in the add form for costs the code can't see. */
export const SUGGESTIONS = [
  { category: 'claude', label: 'Claude לפני שהמעקב התחיל (מה שנוצל מהקרדיט)', period: 'once', currency: 'USD' },
  { category: 'gemini', label: 'Gemini לפני שהמעקב התחיל', period: 'once', currency: 'USD' },
  { category: 'whatsapp', label: 'חיובי Meta לפני שהמעקב התחיל', period: 'once', currency: 'USD' },
  { category: 'marketing', label: 'פרסום בפייסבוק / אינסטגרם', period: 'once', currency: 'ILS' },
  { category: 'other', label: 'ראיית חשבון / עוסק', period: 'month', currency: 'ILS' },
];

// ---------- the summary for the admin ----------
const monthStart = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

/**
 * Everything the costs tab shows, in ₪. `customers` maps a phone to a display name.
 */
export function summary({ now = new Date(), customers = {} } = {}) {
  const rate = config.usdToIls;
  const m0 = monthStart(now);
  const mDay = today(m0);
  const cats = Object.fromEntries(Object.keys(CATEGORIES).map((k) => [k, { total: 0, month: 0, auto: 0, units: 0 }]));
  const cat = (k) => cats[KIND_CAT[k] || k] || cats.other;
  const usage = db.listUsageCosts();
  // Days with a real bill (Anthropic, Meta WhatsApp) replace our own estimate for those days.
  const actualDays = new Set(usage.filter((r) => Object.values(ACTUAL_OF).includes(r.kind)).map((r) => `${r.kind}:${r.day}`));
  const perWho = {};
  let firstDay = null;
  for (const r of usage) {
    const v = r.cost_usd * rate;
    const c = cat(r.kind);
    const estimateReplaced = !!ACTUAL_OF[r.kind] && actualDays.has(`${ACTUAL_OF[r.kind]}:${r.day}`);
    if (!estimateReplaced) {
      c.total += v; c.auto += v;
      if (r.day >= mDay) c.month += v;
    }
    if (r.kind !== 'claude_actual' && r.kind !== 'ads' && !(r.kind === 'whatsapp' && estimateReplaced)) c.units += r.units;
    if (r.who && !KIND_CAT[r.kind]) {
      const p = (perWho[r.who] ||= { who: r.who, name: customers[r.who] || '', total: 0, month: 0, kinds: {} });
      p.total += v; if (r.day >= mDay) p.month += v;
      p.kinds[r.kind] = (p.kinds[r.kind] || 0) + v;
    }
    if (!firstDay || r.day < firstDay) firstDay = r.day;
  }
  const expenses = db.listExpenses().map((e) => {
    const total = ils(accrued(e, now), e.currency);
    const month = total - ils(accrued(e, m0), e.currency);
    return { ...e, total, month, amountIls: ils(e.amount, e.currency) };
  });
  let income = 0, incomeMonth = 0, monthlyFixed = 0;
  for (const e of expenses) {
    const active = !e.end || toDate(e.end) >= now;
    if (e.kind === 'income') { income += e.total; incomeMonth += e.month; continue; }
    const c = cat(e.category);
    c.total += e.total; c.month += e.month;
    if (active && toDate(e.start) <= now) monthlyFixed += e.period === 'month' ? e.amountIls : e.period === 'year' ? e.amountIls / 12 : 0;
  }
  const total = Object.values(cats).reduce((s, c) => s + c.total, 0);
  const month = Object.values(cats).reduce((s, c) => s + c.month, 0);
  // Usage this month so far, as a pace for the whole month.
  const dayOfMonth = (now - m0) / DAY;
  const autoMonth = usage.filter((r) => r.day >= mDay && r.kind !== 'domain' && !(r.kind === 'claude' && actualDays.has(r.day))) // a domain purchase is not a monthly pace
    .reduce((s, r) => s + r.cost_usd * rate, 0);
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const monthForecast = monthlyFixed + (dayOfMonth >= 1 ? autoMonth / dayOfMonth * daysInMonth : autoMonth);
  const recent = db.listUsageCosts(today(new Date(now - 30 * DAY)));
  return {
    rate, total, month, income, incomeMonth, profit: income - total, monthlyFixed, monthForecast,
    categories: Object.entries(cats).map(([k, c]) => ({ key: k, label: CATEGORIES[k], ...c })).filter((c) => c.total > 0 || c.units > 0),
    perCustomer: Object.values(perWho).sort((a, b) => b.total - a.total),
    expenses, trackingSince: firstDay, recent,
  };
}

// ---------- income from customers (recorded when the admin confirms the payment) ----------
/**
 * The admin confirmed this customer paid: record the setup fee once and the monthly fee from today.
 * Prices come from the settings. Safe to call again: each row is added only once, and a stopped
 * monthly fee starts again.
 */
export function recordCustomerIncome(phone, name = '', day = today()) {
  const user = db.findUser(phone);
  const plan = planOf(user);
  const who = name ? `${name} (+${phone})` : `+${phone}`;
  const setup = Number(config.pricing.setup || 300);
  const amount = plan.amount();
  if (setup > 0 && !db.findExpenseByRef(`income-setup:${phone}`)) {
    db.addExpense({ kind: 'income', category: 'other', label: `דמי הקמה – ${who}`, amount: setup, currency: 'ILS', period: 'once', start: day, ref: `income-setup:${phone}` });
  }
  const m = db.findExpenseByRef(`income-monthly:${phone}`);
  if (amount > 0 && !m) {
    db.addExpense({ kind: 'income', category: 'other', label: `${plan.name} – ${who}`, amount, currency: 'ILS', period: plan.period, start: day, ref: `income-monthly:${phone}` });
  } else if (m?.end) { // approved again after a block or a stop
    // Another plan, or a new year to pay for: a new line from today. Otherwise the same line goes on.
    if (m.period !== plan.period || (plan.period === 'year' && !(user?.paid_until > day))) changeIncomePlan(phone, plan, day);
    else db.updateExpense(m.id, { ...m, end: null });
  }
}
/** Closes the customer's subscription line the day before `from` and opens one with the plan's price. */
export function changeIncomePlan(phone, plan, from = today()) {
  const m = db.findExpenseByRef(`income-monthly:${phone}`);
  if (!m) return;
  const lastDay = today(new Date(toDate(from).getTime() - DAY));
  if (m.start < from) db.addExpense({ ...m, ref: null, end: m.end && m.end < lastDay ? m.end : lastDay });
  db.updateExpense(m.id, { ...m, label: `${plan.name} – ${m.label.replace(/^[^–]*– /, '')}`, amount: plan.amount(), period: plan.period, start: from, end: null });
}
/** The one-time Google package was paid. Added once per customer. */
export function recordGoogleIncome(phone, name = '', day = today()) {
  const ref = `income-google:${phone}`;
  if (googlePrice() > 0 && !db.findExpenseByRef(ref)) db.addExpense({ kind: 'income', category: 'other', label: `חבילת גוגל – ${name ? `${name} (+${phone})` : `+${phone}`}`, amount: googlePrice(), currency: 'ILS', period: 'once', start: day, ref });
}
/** What the costs tab knows about a customer's payments, for the buttons in the customers list. */
export function customerPayment(phone) {
  const m = db.findExpenseByRef(`income-monthly:${phone}`);
  return { setup: !!db.findExpenseByRef(`income-setup:${phone}`), monthly: !!m && !m.end };
}
/** A customer was blocked or stopped paying: their monthly fee stops today. */
export function stopCustomerIncome(phone, day = today()) {
  const m = db.findExpenseByRef(`income-monthly:${phone}`);
  if (m && !m.end) db.updateExpense(m.id, { ...m, end: day });
}
