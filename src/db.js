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

export function setUserName(phone, name) {
  if (name) db.prepare('UPDATE users SET name = ? WHERE phone = ? AND name IS NULL').run(name, phone);
}

/** Admin "start over": the next message from this number starts the conversation from the greeting. */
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
export const slugTaken = (slug) => !!db.prepare('SELECT 1 FROM sites WHERE slug = ?').get(slug);

/** Returns true the first time a WhatsApp message id is seen (Meta retries webhooks). */
export function markProcessed(id) {
  if (!id) return true;
  const r = db.prepare('INSERT OR IGNORE INTO processed_messages (id) VALUES (?)').run(id);
  return r.changes > 0;
}

// ---------- settings ----------
export const getSetting = (key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}
export const settingsWithPrefix = (prefix) => Object.fromEntries(
  db.prepare("SELECT key, value FROM settings WHERE key LIKE ? || '%'").all(prefix).map((r) => [r.key.slice(prefix.length), r.value]),
);
