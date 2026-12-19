/**
 * Potential customers (leads) and data analytics for the admin.
 *
 * Leads are businesses without a website, collected outside SiteUp (Yellow Pages + search check)
 * and imported here from a CSV export. The admin calls them, marks a status, writes notes and a
 * follow-up date. The lead list itself is never in the repository (it is public): it is uploaded
 * from the admin and lives only in the server's database.
 */

import { stageOf, ilTime } from './funnel.js';

export const LEAD_STATUS = [
  ['', 'טרם התקשרו'],
  ['noans', 'אין מענה'],
  ['callback', 'לחזור אליו'],
  ['interested', 'מעוניין'],
  ['sent', 'נשלחה דוגמה'],
  ['closed', 'נסגר 🎉'],
  ['no', 'לא מעוניין'],
  ['dnc', 'לא להתקשר שוב'],
];
export const LEAD_STATUS_KEYS = LEAD_STATUS.map(([k]) => k);

/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF, BOM). */
export function parseCsv(text) {
  const s = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

// Hebrew (and English) header names -> our fields.
const HEADERS = {
  '#': 'id', id: 'id', 'מס': 'id', 'מספר': 'id',
  'אזור': 'region', region: 'region',
  'שם העסק': 'name', 'שם': 'name', name: 'name', business: 'name',
  'תחום': 'trade', trade: 'trade', category: 'trade',
  'עיר': 'city', city: 'city',
  'כתובת': 'address', address: 'address',
  'טלפון': 'phone', phone: 'phone',
  'מקור': 'source', source: 'source',
  'איך אומת': 'verified', verified: 'verified',
  'ביטחון': 'confidence', confidence: 'confidence',
  'הערה': 'note', note: 'note',
};

/** Israeli phone -> 9725XXXXXXXX (same form as WhatsApp numbers in the users table). */
export function phoneKey(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '972' + d.slice(1);
  return d;
}

/** CSV text -> lead rows. Rows without a name or phone are skipped. */
export function leadsFromCsv(text) {
  const [head, ...body] = parseCsv(text);
  if (!head) return { leads: [], error: 'הקובץ ריק' };
  const cols = head.map((h) => HEADERS[h.trim().toLowerCase()] || HEADERS[h.trim()] || null);
  if (!cols.includes('name') || !cols.includes('phone')) return { leads: [], error: 'לא נמצאו עמודות "שם העסק" ו"טלפון" בשורה הראשונה' };
  const leads = [];
  for (const r of body) {
    const o = {};
    cols.forEach((c, i) => { if (c) o[c] = String(r[i] ?? '').trim(); });
    if (!o.name || !o.phone) continue;
    o.id = Number.parseInt(o.id, 10) || null;
    leads.push(o);
  }
  return { leads };
}

const count = (arr, key) => {
  const m = new Map();
  for (const x of arr) { const k = (typeof key === 'function' ? key(x) : x[key]) || 'לא ידוע'; m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

const DAY = 86400000;
const sqlTime = (s) => Date.parse(String(s || '').replace(' ', 'T') + (String(s || '').includes('Z') ? '' : 'Z'));

/** Weekly counts for the last `weeks` weeks (oldest first), by a date field. */
function perWeek(items, getTime, now, weeks = 8) {
  const out = Array.from({ length: weeks }, (_, i) => ({ from: now - (weeks - i) * 7 * DAY, n: 0 }));
  for (const it of items) {
    const t = getTime(it);
    if (!Number.isFinite(t)) continue;
    const w = weeks - 1 - Math.floor((now - t) / (7 * DAY));
    if (w >= 0 && w < weeks) out[w].n++;
  }
  return out.map((w) => ({ label: new Date(w.from + 7 * DAY).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' }), n: w.n }));
}

/** Everything the "data & leads" tab shows, computed from the DB rows. */
export function analytics({ leads = [], users = [], sites = [], now = Date.now() }) {
  const userPhones = new Set(users.filter((u) => u.approved).map((u) => u.phone)); // paid customers only (unpaid bot contacts are leads)
  const today = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const byStatus = Object.fromEntries(LEAD_STATUS_KEYS.map((k) => [k, 0]));
  for (const l of leads) byStatus[l.status || '']++;
  const called = leads.filter((l) => l.status).length;
  const positive = byStatus.interested + byStatus.sent + byStatus.closed;
  const becameCustomers = leads.filter((l) => userPhones.has(phoneKey(l.phone))).length;
  const due = leads.filter((l) => l.follow_up && l.follow_up <= today && !['closed', 'no', 'dnc'].includes(l.status)).length;

  // Which trades / cities answer best: share of called leads that were interested or more.
  const tradeRate = count(leads, 'trade').slice(0, 12).map(([t, n]) => {
    const inT = leads.filter((l) => (l.trade || 'לא ידוע') === t);
    const c = inT.filter((l) => l.status).length;
    const p = inT.filter((l) => ['interested', 'sent', 'closed'].includes(l.status)).length;
    return { label: t, n, called: c, positive: p };
  });

  const approved = users.filter((u) => u.approved);
  return {
    leads: {
      total: leads.length, called, positive, closed: byStatus.closed, due, becameCustomers, byStatus,
      byTrade: tradeRate,
      byCity: count(leads, 'city').slice(0, 15).map(([label, n]) => ({ label, n })),
      byRegion: count(leads, 'region').map(([label, n]) => ({ label, n })),
      callsPerWeek: perWeek(leads.filter((l) => l.last_call), (l) => sqlTime(l.last_call), now),
    },
    site: {
      sites: sites.length,
      users: users.length,
      approved: approved.length,
      sitesPerWeek: perWeek(sites, (s) => sqlTime(s.created_at), now),
      usersPerWeek: perWeek(users, (u) => sqlTime(u.created_at), now),
      byCategory: count(sites, (s) => s.business?.category).slice(0, 10).map(([label, n]) => ({ label, n })),
      byArea: count(sites, (s) => s.business?.area).slice(0, 10).map(([label, n]) => ({ label, n })),
      stores: sites.filter((s) => s.business?.siteType === 'store' || (s.content?.products || []).length).length,
      domains: sites.filter((s) => s.domain && s.domain_status === 'active').length,
    },
  };
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Leads with call progress, as CSV (Excel opens Hebrew correctly thanks to the BOM). */
export function leadsToCsv(leads) {
  const label = Object.fromEntries(LEAD_STATUS);
  const head = ['#', 'אזור', 'שם העסק', 'תחום', 'עיר', 'כתובת', 'טלפון', 'סטטוס', 'הערות שיחה', 'מעקב', 'ניסיונות', 'שיחה אחרונה', 'מקור', 'הערה'];
  const rows = leads.map((l) => [l.id, l.region, l.name, l.trade, l.city, l.address, l.phone, label[l.status || ''], l.call_note, l.follow_up, l.attempts, l.last_call, l.source, l.note]);
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Israeli display form: 972501234567 -> 050-1234567. */
export function localPhone(intl) {
  const d = String(intl || '').replace(/\D/g, '');
  const local = d.startsWith('972') ? `0${d.slice(3)}` : d;
  return local.length === 10 ? `${local.slice(0, 3)}-${local.slice(3)}` : local;
}

/**
 * People who wrote to the bot and haven't paid (not approved), as leads for the sales reps.
 * Archived customers and numbers in `exclude` (the owner's own number, "הסר" opt-outs) are left out.
 */
export function botLeads(users, { exclude = new Set(), now = Date.now() } = {}) {
  const today = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  return users.filter((u) => !u.approved && !u.archived && !exclude.has(u.phone)).map((u) => {
    let d = {};
    try { d = typeof u.draft === 'string' ? JSON.parse(u.draft || '{}') : (u.draft || {}); } catch {}
    const stage = stageOf(u.state).label;
    return {
      phone: localPhone(u.phone), phone_key: phoneKey(u.phone),
      name: d.name || u.name || 'פנה לבוט (בלי שם)',
      trade: d.category || null, city: d.area || null,
      note: `🤖 כתב לבוט ב-${ilTime(u.created_at)} · עצר ב: ${stage} · פעילות אחרונה ${ilTime(u.updated_at)}${u.name && d.name ? ` · שם בוואטסאפ: ${u.name}` : ''}`,
      at: u.created_at, today,
    };
  });
}
