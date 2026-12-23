import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

let db;

export function openDb(file = path.join(config.dataDir, 'app.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      phone TEXT PRIMARY KEY,
      state TEXT NOT NULL DEFAULT 'new',
      draft TEXT NOT NULL DEFAULT '{}',
      site_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_phone TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      business TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '{}',
      photos TEXT NOT NULL DEFAULT '[]',
      domain TEXT UNIQUE,
      domain_status TEXT,
      domain_price_ils REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY,
      region TEXT, name TEXT NOT NULL, trade TEXT, city TEXT, address TEXT,
      phone TEXT NOT NULL, phone_key TEXT, source TEXT, verified TEXT, confidence TEXT, note TEXT,
      status TEXT NOT NULL DEFAULT '', call_note TEXT, follow_up TEXT,
      attempts INTEGER NOT NULL DEFAULT 0, last_call TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS leads_phone ON leads (phone_key);
    CREATE TABLE IF NOT EXISTS visits (
      day TEXT NOT NULL, site TEXT NOT NULL, source TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0, uniques INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day, site, source)
    );
    CREATE TABLE IF NOT EXISTS clicks (
      day TEXT NOT NULL, site TEXT NOT NULL, kind TEXT NOT NULL,
      clicks INTEGER NOT NULL DEFAULT 0, uniques INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day, site, kind)
    );
    CREATE TABLE IF NOT EXISTS visitors (
      day TEXT NOT NULL, site TEXT NOT NULL, h TEXT NOT NULL,
      PRIMARY KEY (day, site, h)
    );
    -- Old addresses of sites whose owner changed the address: they keep working and redirect to the new one.
    CREATE TABLE IF NOT EXISTS slug_aliases (
      slug TEXT PRIMARY KEY,
      site_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS usage_costs (
      day TEXT NOT NULL, kind TEXT NOT NULL, who TEXT NOT NULL DEFAULT '',
      units INTEGER NOT NULL DEFAULT 0, cost_usd REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (day, kind, who)
    );
    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL DEFAULT 'cost', category TEXT NOT NULL, label TEXT NOT NULL,
      amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'ILS', period TEXT NOT NULL DEFAULT 'once',
      start TEXT NOT NULL, end TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- Sales reps (e.g. Erin) who call the leads from their own page (/calls) and earn a commission per closed deal.
    CREATE TABLE IF NOT EXISTS callers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, pass_hash TEXT NOT NULL,
      commission REAL NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'pct', active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- A rep's share of the monthly payments of a customer she closed (one row per confirmed payment).
    CREATE TABLE IF NOT EXISTS rep_monthly (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL, caller_id INTEGER NOT NULL, day TEXT NOT NULL,
      base REAL NOT NULL, amount REAL NOT NULL, paid TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS processed_messages (
      id TEXT PRIMARY KEY,
      at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  // v0.2: customers must be approved by the admin (after payment) before using the bot.
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('approved')) db.exec('ALTER TABLE users ADD COLUMN approved INTEGER NOT NULL DEFAULT 0');
  if (!cols.includes('name')) db.exec('ALTER TABLE users ADD COLUMN name TEXT');
  if (!cols.includes('note')) db.exec('ALTER TABLE users ADD COLUMN note TEXT');
  // Monthly payment reminders (billing.js).
  for (const [c, t] of [['paid_until', 'TEXT'], ['reminded_for', 'TEXT'], ['reminders', 'INTEGER NOT NULL DEFAULT 0'], ['reminded_at', 'TEXT'], ['remind_error', 'TEXT'], ['pay_claimed', 'TEXT'], ['archived', 'TEXT'], ['plan', 'TEXT'], ['google', 'TEXT'], ['review_url', 'TEXT']]) {
    if (!cols.includes(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`);
  }
  // Rows added by the code (e.g. a customer's income) carry a ref so they can be found again.
  if (!db.prepare('PRAGMA table_info(expenses)').all().some((c) => c.name === 'ref')) db.exec('ALTER TABLE expenses ADD COLUMN ref TEXT');
  // Who updated a lead (a sales rep's id; 0/null = the admin) and the commission of a deal a rep closed.
  const leadCols = db.prepare('PRAGMA table_info(leads)').all().map((c) => c.name);
  for (const [c, t] of [['updated_by', 'INTEGER'], ['closed_by', 'INTEGER'], ['closed_at', 'TEXT'], ['commission', 'REAL'], ['commission_paid', 'TEXT'], ['commission_pct', 'REAL'], ['deal_amount', 'REAL'], ['bot_at', 'TEXT'], ['bot_note', 'TEXT'], ['wa_sent_at', 'TEXT'], ['wa_sent_by', 'INTEGER']]) {
    if (!leadCols.includes(c)) db.exec(`ALTER TABLE leads ADD COLUMN ${c} ${t}`);
  }
  if (!db.prepare('PRAGMA table_info(callers)').all().some((c) => c.name === 'kind')) db.exec("ALTER TABLE callers ADD COLUMN kind TEXT NOT NULL DEFAULT 'pct'");
  return db;
}

const json = (s, fallback) => {
  try { return JSON.parse(s); } catch { return fallback; }
};

function rowToSite(r) {
  if (!r) return null;
  return { ...r, business: json(r.business, {}), content: json(r.content, {}), photos: json(r.photos, []) };
}

// ---------- users ----------
export function getUser(phone) {
  let r = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  if (!r) {
    db.prepare('INSERT INTO users (phone) VALUES (?)').run(phone);
    r = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  }
  return { ...r, draft: json(r.draft, {}) };
}

export const findUser = (phone) => db.prepare('SELECT * FROM users WHERE phone = ?').get(phone) || null;
export const listUsers = () => db.prepare('SELECT * FROM users ORDER BY approved ASC, updated_at DESC').all();

/** Approve (or block) a customer's WhatsApp number. Creates the user if needed. */
export function setApproved(phone, approved, note) {
  getUser(phone);
  db.prepare(`UPDATE users SET approved = ?, note = COALESCE(?, note), updated_at = datetime('now') WHERE phone = ?`)
    .run(approved ? 1 : 0, note ?? null, phone);
  return findUser(phone);
}

const BILLING_COLS = ['paid_until', 'reminded_for', 'reminders', 'reminded_at', 'remind_error', 'pay_claimed', 'plan', 'google', 'review_url'];
/** Updates a customer's monthly-payment fields (see billing.js). */
export function setBilling(phone, fields) {
  const keys = Object.keys(fields).filter((k) => BILLING_COLS.includes(k));
  if (!keys.length) return;
  db.prepare(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE phone = ?`).run(...keys.map((k) => fields[k] ?? null), phone);
}

export function setUserName(phone, name) {
  if (name) db.prepare('UPDATE users SET name = ? WHERE phone = ? AND name IS NULL').run(name, phone);
}

/** Admin "start over": the next message from this number starts the conversation from the greeting. */
/** Archive (hide from the admin's customer list, restorable) or bring a customer back. */
export function setArchived(phone, on) {
  db.prepare('UPDATE users SET archived = ? WHERE phone = ?').run(on ? new Date().toISOString() : null, phone);
  return findUser(phone);
}

/** Delete a customer for good: the conversation, approval and notes. Their site stays (delete it in the sites tab).
 * The "הסר" opt-out is kept on purpose (spam law). If they write again they start as a new number. */
export function deleteUser(phone) {
  const u = findUser(phone);
  if (!u) return null;
  db.prepare('DELETE FROM users WHERE phone = ?').run(phone);
  db.prepare('DELETE FROM settings WHERE key IN (?, ?, ?, ?)').run(`delivery:${phone}`, `last_in:${phone}`, `quiet:${phone}`, `welcomed:${phone}`);
  return u;
}

export function resetUser(phone) {
  db.prepare(`UPDATE users SET state = 'new', draft = '{}', updated_at = datetime('now') WHERE phone = ?`).run(phone);
}

export function saveUser(u) {
  db.prepare(`UPDATE users SET state = ?, draft = ?, site_id = ?, updated_at = datetime('now') WHERE phone = ?`)
    .run(u.state, JSON.stringify(u.draft || {}), u.site_id ?? null, u.phone);
}

// ---------- sites ----------
export function createSite({ owner_phone, slug, business, content, photos }) {
  const r = db.prepare(`INSERT INTO sites (owner_phone, slug, business, content, photos) VALUES (?, ?, ?, ?, ?)`)
    .run(owner_phone, slug, JSON.stringify(business), JSON.stringify(content), JSON.stringify(photos));
  return getSite(Number(r.lastInsertRowid));
}

export function updateSite(id, fields) {
  const cols = [];
  const vals = [];
  for (const [k, v] of Object.entries(fields)) {
    cols.push(`${k} = ?`);
    vals.push(typeof v === 'object' && v !== null ? JSON.stringify(v) : v);
  }
  db.prepare(`UPDATE sites SET ${cols.join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...vals, id);
  return getSite(id);
}

/**
 * Deletes a site row. Owners whose current site it was move to their newest other site,
 * or back to the start of the flow if they have none.
 */
export function deleteSite(id) {
  const site = getSite(id);
  if (!site) return null;
  db.prepare('DELETE FROM sites WHERE id = ?').run(id);
  db.prepare('DELETE FROM settings WHERE key = ?').run(`edit_token:${id}`);
  db.prepare('DELETE FROM slug_aliases WHERE site_id = ?').run(id);
  for (const u of db.prepare('SELECT phone FROM users WHERE site_id = ?').all(id)) {
    const other = db.prepare('SELECT id FROM sites WHERE owner_phone = ? ORDER BY id DESC').get(site.owner_phone);
    if (other) db.prepare(`UPDATE users SET site_id = ?, state = 'site_ready', updated_at = datetime('now') WHERE phone = ?`).run(other.id, u.phone);
    else db.prepare(`UPDATE users SET site_id = NULL, state = 'new', draft = '{}', updated_at = datetime('now') WHERE phone = ?`).run(u.phone);
  }
  return site;
}

export const getSite = (id) => rowToSite(db.prepare('SELECT * FROM sites WHERE id = ?').get(id));
export const getSiteBySlug = (slug) => rowToSite(db.prepare('SELECT * FROM sites WHERE slug = ?').get(slug));
export const getSiteByDomain = (d) => rowToSite(db.prepare('SELECT * FROM sites WHERE domain = ?').get(d));
export const listSites = () => db.prepare('SELECT * FROM sites ORDER BY id DESC').all().map(rowToSite);
export const slugTaken = (slug) => !!db.prepare('SELECT 1 FROM sites WHERE slug = ?').get(slug)
  || !!db.prepare('SELECT 1 FROM slug_aliases WHERE slug = ?').get(slug);
/** A site by one of its old addresses (after the owner changed it). */
export const getSiteByAlias = (slug) => {
  const a = db.prepare('SELECT site_id FROM slug_aliases WHERE slug = ?').get(slug);
  return a ? getSite(a.site_id) : null;
};
export const aliasCount = (id) => db.prepare('SELECT COUNT(*) AS n FROM slug_aliases WHERE site_id = ?').get(id).n;
/** True if nobody else uses this address now or used it before (a site may take back its own old address). */
export const slugFreeFor = (slug, id) => !db.prepare('SELECT 1 FROM sites WHERE slug = ? AND id != ?').get(slug, id)
  && !db.prepare('SELECT 1 FROM slug_aliases WHERE slug = ? AND site_id != ?').get(slug, id);

/** Moves a site to a new address: the old one becomes an alias and its visit counts move along. */
export function renameSlug(id, slug) {
  const site = getSite(id);
  if (!site || site.slug === slug) return site;
  const old = site.slug;
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM slug_aliases WHERE slug = ?').run(slug);
    db.prepare('INSERT OR REPLACE INTO slug_aliases (slug, site_id) VALUES (?, ?)').run(old, id);
    db.prepare(`UPDATE sites SET slug = ?, updated_at = datetime('now') WHERE id = ?`).run(slug, id);
    db.prepare(`INSERT INTO visits (day, site, source, views, uniques) SELECT day, ?, source, views, uniques FROM visits WHERE site = ?
      ON CONFLICT (day, site, source) DO UPDATE SET views = views + excluded.views, uniques = uniques + excluded.uniques`).run(slug, old);
    db.prepare('DELETE FROM visits WHERE site = ?').run(old);
    db.prepare('INSERT OR IGNORE INTO visitors (day, site, h) SELECT day, ?, h FROM visitors WHERE site = ?').run(slug, old);
    db.prepare('DELETE FROM visitors WHERE site = ?').run(old);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return getSite(id);
}

/** Returns true the first time a WhatsApp message id is seen (Meta retries webhooks). */
export function markProcessed(id) {
  if (!id) return true;
  const r = db.prepare('INSERT OR IGNORE INTO processed_messages (id) VALUES (?)').run(id);
  return r.changes > 0;
}

// ---------- leads (potential customers, imported from CSV) ----------
export const listLeads = () => db.prepare('SELECT * FROM leads ORDER BY id').all();
export const getLead = (id) => db.prepare('SELECT * FROM leads WHERE id = ?').get(id) || null;
/** The bot sent this lead its first WhatsApp message (by = rep id, 0 = the admin). */
export const markLeadMessaged = (id, by) => db.prepare("UPDATE leads SET wa_sent_at = datetime('now'), wa_sent_by = ? WHERE id = ?").run(by || 0, id);

/**
 * Someone who wrote to the bot and hasn't paid becomes a lead for the sales reps to call.
 * New number: a lead is added at the end of the list (its # never changes). Already a lead
 * (e.g. from the CSV): it is marked as a bot contact and keeps its name and call progress.
 * The first time, the follow-up date is set to today so it shows under "לחזור היום".
 * `note` (where they stopped in the bot) is refreshed every time.
 */
export function upsertBotLead({ phone, phone_key, name, trade, city, note, at, today }) {
  const l = db.prepare('SELECT * FROM leads WHERE phone_key = ? ORDER BY id LIMIT 1').get(phone_key);
  if (!l) {
    const id = (db.prepare('SELECT MAX(id) AS m FROM leads').get().m || 0) + 1;
    db.prepare(`INSERT INTO leads (id, name, trade, city, phone, phone_key, source, follow_up, bot_at, bot_note) VALUES (?, ?, ?, ?, ?, ?, 'בוט SiteUp', ?, ?, ?)`)
      .run(id, name, trade || null, city || null, phone, phone_key, today, at, note || null);
    return 'added';
  }
  if (!l.bot_at) {
    db.prepare(`UPDATE leads SET bot_at = ?, bot_note = ?, follow_up = CASE WHEN status IN ('closed', 'no', 'dnc') THEN follow_up ELSE COALESCE(follow_up, ?) END WHERE id = ?`).run(at, note || null, today, l.id);
    return 'marked';
  }
  if (l.bot_note !== (note || null) || (l.source === 'בוט SiteUp' && (l.name !== name || (l.trade || null) !== (trade || null)))) {
    db.prepare(`UPDATE leads SET bot_note = ?, name = CASE WHEN source = 'בוט SiteUp' THEN ? ELSE name END, trade = CASE WHEN source = 'בוט SiteUp' THEN COALESCE(?, trade) ELSE trade END WHERE id = ?`).run(note || null, name, trade || null, l.id);
    return 'updated';
  }
  return null;
}

/**
 * Adds or refreshes leads. A row keeps its number (#) so call progress survives a re-import;
 * the import only updates the business details, never status/notes. A phone already listed
 * under another number is skipped (older exports repeat rows with other numbering).
 */
export function importLeads(rows, phoneKey) {
  let added = 0, updated = 0, skipped = 0;
  const byPhone = db.prepare('SELECT id FROM leads WHERE phone_key = ?');
  const nextId = () => (db.prepare('SELECT MAX(id) AS m FROM leads').get().m || 0) + 1;
  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const key = phoneKey(r.phone);
      const same = byPhone.get(key);
      const id = r.id || same?.id || nextId();
      if (same && same.id !== id) { skipped++; continue; }
      const f = [r.region || null, r.name, r.trade || null, r.city || null, r.address || null, r.phone, key, r.source || null, r.verified || null, r.confidence || null, r.note || null];
      if (getLead(id)) {
        db.prepare(`UPDATE leads SET region = ?, name = ?, trade = ?, city = ?, address = ?, phone = ?, phone_key = ?, source = ?, verified = ?, confidence = ?, note = ? WHERE id = ?`).run(...f, id);
        updated++;
      } else {
        db.prepare(`INSERT INTO leads (region, name, trade, city, address, phone, phone_key, source, verified, confidence, note, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...f, id);
        added++;
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { added, updated, skipped };
}

/**
 * Call progress: status, note, follow-up date, deal amount. A new status counts as a call attempt.
 * `by` is the sales rep who made the change (null = the admin). When a rep marks a lead "closed"
 * the deal is credited to them at their current rate: a percent of the deal amount (kind 'pct'),
 * or a fixed sum. With a percent and no amount yet, the commission waits for the amount. Moving
 * the lead out of "closed" again cancels the commission, unless it was already paid.
 */
export const commissionFor = (pct, amount) => (pct == null || amount == null ? null : Math.round(amount * pct) / 100);
export function updateLead(id, { status, call_note, follow_up, deal_amount }, by = null) {
  const l = getLead(id);
  if (!l) return null;
  const newStatus = status ?? l.status;
  const isCall = status !== undefined && status !== '' && status !== l.status;
  const amount = deal_amount === undefined ? l.deal_amount : deal_amount;
  let { closed_by, closed_at, commission, commission_pct } = l;
  if (newStatus === 'closed' && l.status !== 'closed') {
    closed_at = new Date().toISOString().slice(0, 19).replace('T', ' ');
    if (by) {
      closed_by = by.id;
      if (by.kind === 'fixed') { commission_pct = null; commission = by.commission || 0; } else { commission_pct = by.commission || 0; commission = commissionFor(commission_pct, amount); }
    }
  } else if (newStatus !== 'closed' && l.status === 'closed' && !l.commission_paid) {
    closed_by = null; closed_at = null; commission = null; commission_pct = null;
  } else if (deal_amount !== undefined && closed_by && commission_pct != null && !l.commission_paid) {
    commission = commissionFor(commission_pct, amount);
  }
  db.prepare(`UPDATE leads SET status = ?, call_note = ?, follow_up = ?, attempts = attempts + ?, last_call = CASE WHEN ? THEN datetime('now') ELSE last_call END,
      updated_by = ?, closed_by = ?, closed_at = ?, commission = ?, commission_pct = ?, deal_amount = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(newStatus, call_note ?? l.call_note, follow_up ?? l.follow_up, isCall ? 1 : 0, isCall ? 1 : 0, by?.id ?? 0, closed_by ?? null, closed_at ?? null, commission ?? null, commission_pct ?? null, amount ?? null, id);
  return getLead(id);
}

/**
 * Admin: credit a deal to a rep (at the rep's current rate) or take it away (callerId null),
 * set the commission by hand (a later change of the deal amount recomputes it), mark it paid.
 */
export function setCommission(id, { callerId, amount, paid }) {
  const l = getLead(id);
  if (!l) return null;
  let { commission, commission_pct } = l;
  const closedBy = callerId === undefined ? l.closed_by : callerId;
  if (callerId !== undefined && callerId !== l.closed_by) {
    const c = callerId ? getCaller(callerId) : null;
    commission_pct = c && c.kind !== 'fixed' ? c.commission : null;
    commission = !c ? null : c.kind === 'fixed' ? c.commission : commissionFor(commission_pct, l.deal_amount);
  }
  if (amount !== undefined && closedBy) commission = amount; // the rate stays for her share of monthly payments
  if (!closedBy) { commission = null; commission_pct = null; }
  const paidAt = !closedBy ? null : paid === undefined ? l.commission_paid : paid ? (l.commission_paid || new Date().toISOString().slice(0, 10)) : null;
  db.prepare("UPDATE leads SET closed_by = ?, commission = ?, commission_pct = ?, commission_paid = ?, closed_at = COALESCE(closed_at, datetime('now')) WHERE id = ?").run(closedBy || null, commission ?? null, commission_pct ?? null, paidAt, id);
  return getLead(id);
}

// ---------- a rep's share of monthly payments ----------
export const listRepMonthly = () => db.prepare('SELECT * FROM rep_monthly ORDER BY day, id').all();
/** A confirmed monthly payment of `base` ₪ from the customer of a deal a rep closed with a percent rate. */
export function addRepMonthly(leadId, base, day = new Date().toISOString().slice(0, 10)) {
  const l = getLead(leadId);
  if (!l || !l.closed_by || l.commission_pct == null || !(base > 0)) return null;
  const amount = commissionFor(l.commission_pct, base);
  const id = Number(db.prepare('INSERT INTO rep_monthly (lead_id, caller_id, day, base, amount) VALUES (?, ?, ?, ?, ?)').run(l.id, l.closed_by, day, base, amount).lastInsertRowid);
  return db.prepare('SELECT * FROM rep_monthly WHERE id = ?').get(id);
}
export const setRepMonthlyPaid = (id, paid) => db.prepare('UPDATE rep_monthly SET paid = ? WHERE id = ?').run(paid ? new Date().toISOString().slice(0, 10) : null, id).changes;
export const deleteRepMonthly = (id) => db.prepare('DELETE FROM rep_monthly WHERE id = ? AND paid IS NULL').run(id).changes;
/** Everything still owed to a rep (deals with an amount, and monthly shares) is marked paid today. */
export function payAllFor(callerId) {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare('UPDATE leads SET commission_paid = ? WHERE closed_by = ? AND commission IS NOT NULL AND commission_paid IS NULL').run(today, callerId);
  db.prepare('UPDATE rep_monthly SET paid = ? WHERE caller_id = ? AND paid IS NULL').run(today, callerId);
}

// ---------- sales reps ----------
export const listCallers = () => db.prepare('SELECT * FROM callers ORDER BY id').all();
export const getCaller = (id) => db.prepare('SELECT * FROM callers WHERE id = ?').get(id) || null;
export const addCaller = ({ name, pass_hash, commission, kind = 'pct' }) => getCaller(Number(db.prepare('INSERT INTO callers (name, pass_hash, commission, kind) VALUES (?, ?, ?, ?)').run(name, pass_hash, commission, kind).lastInsertRowid));
export function updateCaller(id, fields) {
  const c = getCaller(id);
  if (!c) return null;
  const f = { ...c, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) };
  db.prepare('UPDATE callers SET name = ?, pass_hash = ?, commission = ?, kind = ?, active = ? WHERE id = ?').run(f.name, f.pass_hash, f.commission, f.kind, f.active ? 1 : 0, id);
  return getCaller(id);
}
/** Removing a rep keeps their deals in the history (shown as "נציג שנמחק"). */
export const deleteCaller = (id) => db.prepare('DELETE FROM callers WHERE id = ?').run(id).changes;

export const deleteAllLeads = () => db.prepare('DELETE FROM leads').run().changes;

// ---------- page visits (daily counts, no cookies) ----------
/**
 * Counts one page view. `h` is a one-day hash of the visitor (see visits.js); the first view of
 * that hash on that site and day also counts as a unique visitor, credited to its source.
 */
export function recordVisit({ day, site, source, h }) {
  const isNew = db.prepare('INSERT OR IGNORE INTO visitors (day, site, h) VALUES (?, ?, ?)').run(day, site, h).changes > 0;
  db.prepare(`INSERT INTO visits (day, site, source, views, uniques) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT (day, site, source) DO UPDATE SET views = views + 1, uniques = uniques + excluded.uniques`).run(day, site, source, isNew ? 1 : 0);
}
/** Counts a click on a contact button (WhatsApp, call...); the first one per visitor, site, kind and day is also a unique. */
export function recordClick({ day, site, kind, h }) {
  const isNew = db.prepare('INSERT OR IGNORE INTO visitors (day, site, h) VALUES (?, ?, ?)').run(day, `${site}|${kind}`, h).changes > 0;
  db.prepare(`INSERT INTO clicks (day, site, kind, clicks, uniques) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT (day, site, kind) DO UPDATE SET clicks = clicks + 1, uniques = uniques + excluded.uniques`).run(day, site, kind, isNew ? 1 : 0);
}
export const listClicks = (sinceDay) => db.prepare('SELECT * FROM clicks WHERE day >= ? ORDER BY day').all(sinceDay);
/** Visitor hashes are only needed for the current day. */
export const pruneVisitors = (beforeDay) => db.prepare('DELETE FROM visitors WHERE day < ?').run(beforeDay).changes;
export const listVisits = (sinceDay) => db.prepare('SELECT * FROM visits WHERE day >= ? ORDER BY day').all(sinceDay);

// ---------- running costs (see costs.js) ----------
/** Adds to the day's total for one kind of paid call, credited to a customer phone ('' = general). */
export function addUsageCost({ day, kind, who = '', units = 1, costUsd }) {
  db.prepare(`INSERT INTO usage_costs (day, kind, who, units, cost_usd) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (day, kind, who) DO UPDATE SET units = units + excluded.units, cost_usd = cost_usd + excluded.cost_usd`).run(day, kind, who, units, costUsd);
}
/** Sets a day's total for a kind (for numbers pulled from a provider, which replace the earlier pull). */
export function setUsageCost({ day, kind, who = '', units = 1, costUsd }) {
  db.prepare(`INSERT INTO usage_costs (day, kind, who, units, cost_usd) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (day, kind, who) DO UPDATE SET units = excluded.units, cost_usd = excluded.cost_usd`).run(day, kind, who, units, costUsd);
}
export const listUsageCosts = (sinceDay = '') => db.prepare('SELECT * FROM usage_costs WHERE day >= ? ORDER BY day').all(sinceDay);
export const listExpenses = () => db.prepare('SELECT * FROM expenses ORDER BY kind, start').all();
export function addExpense({ kind = 'cost', category, label, amount, currency = 'ILS', period = 'once', start, end = null, ref = null }) {
  return Number(db.prepare('INSERT INTO expenses (kind, category, label, amount, currency, period, start, end, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(kind, category, label, amount, currency, period, start, end || null, ref).lastInsertRowid);
}
/** Customers whose payment the admin confirmed (setup fee recorded as income), minus the given phones. */
export function countPaidCustomers(exclude = []) {
  const refs = db.prepare("SELECT DISTINCT ref FROM expenses WHERE kind = 'income' AND ref LIKE 'income-setup:%'").all().map((r) => r.ref.slice('income-setup:'.length));
  return refs.filter((p) => !exclude.includes(p)).length;
}
export const findExpenseByRef = (ref) => db.prepare('SELECT * FROM expenses WHERE ref = ?').get(ref) || null;
export function updateExpense(id, { kind = 'cost', category, label, amount, currency, period, start, end = null }) {
  db.prepare('UPDATE expenses SET kind = ?, category = ?, label = ?, amount = ?, currency = ?, period = ?, start = ?, end = ? WHERE id = ?')
    .run(kind, category, label, amount, currency, period, start, end || null, id);
}
export const deleteExpense = (id) => db.prepare('DELETE FROM expenses WHERE id = ?').run(id).changes;

// ---------- settings ----------
export const getSetting = (key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}
export const settingsWithPrefix = (prefix) => Object.fromEntries(
  db.prepare("SELECT key, value FROM settings WHERE key LIKE ? || '%'").all(prefix).map((r) => [r.key.slice(prefix.length), r.value]),
);
export const deleteSetting = (key) => db.prepare('DELETE FROM settings WHERE key = ?').run(key).changes;
export const deleteSettingsWithPrefix = (prefix, keep) => db.prepare("DELETE FROM settings WHERE key LIKE ? || '%' AND key != ?").run(prefix, keep ?? '').changes;
