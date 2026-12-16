/**
 * Pulls real costs from the providers' own APIs, so the costs tab updates by itself
 * (runs when the server starts and every 6 hours). Each source is optional: it runs only when
 * its key is set in the admin settings.
 *
 * - Anthropic (Admin API key, sk-ant-admin...): the real daily Claude API bill (cost_report).
 *   Replaces the estimate from token counting for the days it covers.
 * - Meta ads (ad account id + a token with ads_read): daily ad spend from the Marketing API.
 * - WhatsApp (the bot's own token): Meta's daily cost of the paid template messages (pricing_analytics).
 *   Replaces our own count (messages x rate) for the days it covers.
 * - Hetzner Cloud (API token): the monthly price of all servers (+ backups). When it changes
 *   (a server added, removed or resized), the server cost line is closed and a new one starts.
 */
import { config } from './config.js';
import * as db from './db.js';
import { PROJECT_START } from './costs.js';
import { findWabaId } from './whatsapp.js';

const today = () => new Date().toISOString().slice(0, 10);
const log = (src, ok, msg) => db.setSetting(`costs_sync:${src}`, JSON.stringify({ at: new Date().toISOString(), ok, msg: String(msg || '').slice(0, 300) }));
export const syncStatus = () => Object.fromEntries(['anthropic', 'whatsapp', 'meta', 'hetzner'].map((k) => [k, JSON.parse(db.getSetting(`costs_sync:${k}`) || 'null')]));

// ---------- Anthropic: real daily cost ----------
export async function syncAnthropic(fetchImpl = fetch) {
  const key = config.costs.anthropicAdminKey;
  if (!key) return null;
  const days = {};
  let page = '';
  for (let i = 0; i < 20; i++) {
    const q = new URLSearchParams({ starting_at: `${PROJECT_START}T00:00:00Z`, ending_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), bucket_width: '1d', limit: '31' });
    if (page) q.set('page', page);
    const res = await fetchImpl(`https://api.anthropic.com/v1/organizations/cost_report?${q}`, {
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'user-agent': 'site-bot/1.0' },
      signal: AbortSignal.timeout(30_000),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${j.error?.message || ''}`);
    for (const b of j.data || []) {
      const day = String(b.starting_at).slice(0, 10);
      // amount: USD in cents, as a decimal string
      days[day] = (days[day] || 0) + (b.results || []).reduce((s, r) => s + Number(r.amount || 0), 0) / 100;
    }
    if (!j.has_more || !j.next_page) break;
    page = j.next_page;
  }
  for (const [day, usd] of Object.entries(days)) db.setUsageCost({ day, kind: 'claude_actual', costUsd: usd });
  return Object.keys(days).length;
}

// ---------- WhatsApp: what Meta charges for template messages ----------
export async function syncWhatsApp(fetchImpl = fetch) {
  const { token } = config.whatsapp;
  if (!token) return null;
  const wabaId = await findWabaId(fetchImpl, db.getSetting('whatsapp_waba_id'));
  if (!wabaId) throw new Error('לא מצאתי את מזהה חשבון הוואטסאפ העסקי (WABA)');
  const graph = `https://graph.facebook.com/${config.whatsapp.graphVersion}`;
  const get = async (q) => {
    const j = await (await fetchImpl(`${graph}/${wabaId}?fields=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${token}` } })).json().catch(() => ({}));
    if (j.error) throw new Error(`WhatsApp: ${j.error.message}`);
    return j;
  };
  const { currency = 'USD' } = await get('currency');
  const start = Math.floor(Date.parse(`${PROJECT_START}T00:00:00Z`) / 1000);
  const end = Math.floor(Date.now() / 1000);
  const j = await get(`pricing_analytics.start(${start}).end(${end}).granularity(DAILY).metric_types(["COST","VOLUME"])`);
  const days = {};
  for (const d of j.pricing_analytics?.data || []) {
    for (const p of d.data_points || []) {
      const day = new Date(Number(p.start) * 1000).toISOString().slice(0, 10);
      const x = (days[day] ||= { cost: 0, paid: 0 });
      const cost = Number(p.cost || 0);
      x.cost += cost;
      if (cost > 0) x.paid += Number(p.volume || 0);
    }
  }
  for (const [day, x] of Object.entries(days)) {
    const usd = currency === 'ILS' ? x.cost / config.usdToIls : currency === 'EUR' ? x.cost * config.eurToUsd : x.cost;
    db.setUsageCost({ day, kind: 'whatsapp_actual', units: x.paid, costUsd: usd });
  }
  return Object.keys(days).length;
}

// ---------- Meta: daily ad spend ----------
export async function syncMetaAds(fetchImpl = fetch) {
  const acct = String(config.costs.metaAdAccount || '').replace(/\D/g, '');
  const token = config.costs.metaAdsToken || config.whatsapp.token;
  if (!acct || !token) return null;
  const graph = `https://graph.facebook.com/${config.whatsapp.graphVersion}`;
  const info = await (await fetchImpl(`${graph}/act_${acct}?fields=currency`, { headers: { Authorization: `Bearer ${token}` } })).json();
  if (info.error) throw new Error(`Meta: ${info.error.message}`);
  const q = new URLSearchParams({ fields: 'spend', time_increment: '1', limit: '100', time_range: JSON.stringify({ since: PROJECT_START, until: today() }) });
  let url = `${graph}/act_${acct}/insights?${q}`;
  let n = 0;
  for (let i = 0; url && i < 20; i++) {
    const j = await (await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } })).json();
    if (j.error) throw new Error(`Meta: ${j.error.message}`);
    for (const r of j.data || []) {
      const spend = Number(r.spend || 0);
      const usd = info.currency === 'ILS' ? spend / config.usdToIls : spend; // ad accounts here bill in USD or ILS
      db.setUsageCost({ day: r.date_start, kind: 'ads', costUsd: usd });
      n++;
    }
    url = j.paging?.next || '';
  }
  // The ad spend we entered by hand (Dec 10-12) is now counted from Meta itself.
  if (n) for (const e of db.listExpenses()) if (e.label.startsWith('קידום פוסטים בפייסבוק 10-12.12')) db.deleteExpense(e.id);
  return n;
}

// ---------- Hetzner: monthly server price ----------
export async function syncHetzner(fetchImpl = fetch) {
  const token = config.costs.hetznerToken;
  if (!token) return null;
  const get = async (p) => {
    const res = await fetchImpl(`https://api.hetzner.cloud/v1/${p}`, { headers: { Authorization: `Bearer ${token}` } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Hetzner ${res.status}: ${j.error?.message || ''}`);
    return j;
  };
  const [{ servers = [] }, { pricing = {} }] = await Promise.all([get('servers?per_page=50'), get('pricing')]);
  let monthly = 0;
  const names = [];
  for (const s of servers) {
    const p = (s.server_type?.prices || []).find((x) => x.location === s.datacenter?.location?.name) || s.server_type?.prices?.[0];
    const base = Number(p?.price_monthly?.gross || 0);
    const backup = s.backup_window ? base * Number(pricing.server_backup?.percentage || 20) / 100 : 0;
    monthly += base + backup;
    names.push(s.name);
  }
  monthly = Math.round(monthly * 100) / 100;
  const currency = pricing.currency === 'USD' ? 'USD' : 'EUR';
  const amount = currency === 'EUR' ? Math.round(monthly * config.eurToUsd * 100) / 100 : monthly;
  const label = `שרתי Hetzner (${names.join(', ') || 'אין שרתים'}) – מתעדכן אוטומטית`;
  const open = db.listExpenses().filter((e) => e.category === 'server' && !e.end && e.kind !== 'income');
  const auto = open.find((e) => e.label.includes('מתעדכן אוטומטית'));
  if (auto && Math.abs(auto.amount - amount) < 0.01) return amount;
  const t = today();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  // Close the current server lines (manual or automatic) and start the new price today.
  for (const e of open) db.updateExpense(e.id, { ...e, end: e.start >= t ? e.start : yesterday });
  if (amount > 0) db.addExpense({ category: 'server', label, amount, currency: 'USD', period: 'month', start: auto || open.length ? t : PROJECT_START });
  return amount;
}

/** Runs every configured source; errors are kept per source for the admin to see. */
export async function syncAll(fetchImpl = fetch) {
  for (const [src, fn] of [['anthropic', syncAnthropic], ['whatsapp', syncWhatsApp], ['meta', syncMetaAds], ['hetzner', syncHetzner]]) {
    try {
      const r = await fn(fetchImpl);
      if (r !== null) log(src, true, src === 'hetzner' ? `${r}$ לחודש` : `${r} ימים`);
    } catch (e) { log(src, false, e.message); console.error('cost sync', src, e.message); }
  }
}
