import crypto from 'node:crypto';
import * as db from './db.js';
import { ourHost } from './config.js';

/**
 * Built-in visit counter for SiteUp's homepage and every customer site.
 * No cookies and no outside service: a page view adds 1 to a daily counter. A visitor is
 * recognised for one day only, by a hash of IP + browser with a random salt that is replaced
 * every day, so nobody can be followed across days and no consent banner is needed.
 */

export const HOME = '@home';
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp\/|telegram|skype|preview|headless|lighthouse|pagespeed|curl|wget|python|go-http|node-fetch|undici|axios|java\/|okhttp|monitor|uptime|pingdom|scan|check/i;

export const dayOf = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

const isPage = (p) => p === '/' || p.endsWith('/') || p.endsWith('.html') || !/\.[a-z0-9]{1,5}$/i.test(p);

/** Which counter a request belongs to: HOME, a site slug, or null (not a page we count). */
export function visitSite(req) {
  if (req.method !== 'GET') return null;
  const p = req.path || '/';
  const host = String(req.hostname || '').toLowerCase().replace(/^www\./, '');
  const preview = p.match(/^\/s\/([a-z0-9-]+)(\/.*)?$/);
  let slug = null;
  const ours = host && host !== 'localhost' ? ourHost(host) : '';
  if (ours === '') {
    if (p === '/') return HOME;
    if (preview && isPage(preview[2] || '/')) slug = preview[1];
  } else if (isPage(p)) {
    slug = ours ?? db.getSiteByDomain(host)?.slug;
  }
  return slug && db.getSiteBySlug(slug) ? slug : null;
}

const has = (h, ...names) => names.some((n) => h === n || h.endsWith(`.${n}`));

/** Where the visitor came from: facebook, instagram, google, search, whatsapp, tiktok, siteup, direct, or another site's host. */
export function visitSource(req) {
  const ua = req.get('user-agent') || '';
  const utm = String(req.query?.utm_source || '').toLowerCase();
  if (utm) {
    for (const k of ['facebook', 'instagram', 'google', 'whatsapp', 'tiktok']) if (utm.includes(k)) return k;
    if (utm === 'fb' || utm === 'ig') return utm === 'fb' ? 'facebook' : 'instagram';
  }
  if (/Instagram/.test(ua)) return 'instagram';
  if (/FBAN|FBAV|FB_IAB/.test(ua) || req.query?.fbclid) return 'facebook';
  if (req.query?.gclid) return 'google';
  let ref = '';
  try { ref = new URL(req.get('referer') || '').hostname.toLowerCase().replace(/^www\./, ''); } catch {}
  const self = String(req.hostname || '').toLowerCase().replace(/^www\./, '');
  if (!ref || ref === self) return 'direct';
  if (has(ref, 'facebook.com', 'fb.com', 'fb.me')) return 'facebook';
  if (has(ref, 'instagram.com')) return 'instagram';
  if (/(^|\.)google\.[a-z.]+$/.test(ref)) return 'google';
  if (has(ref, 'bing.com', 'duckduckgo.com', 'yahoo.com', 'yandex.ru')) return 'search';
  if (has(ref, 'whatsapp.com', 'wa.me', 'whatsapp.net')) return 'whatsapp';
  if (has(ref, 'tiktok.com')) return 'tiktok';
  if (ourHost(ref) !== null) return 'siteup';
  return ref.slice(0, 60);
}

function daySalt(day) {
  const key = `visits:salt:${day}`;
  let salt = db.getSetting(key);
  if (!salt) {
    salt = crypto.randomBytes(16).toString('hex');
    db.setSetting(key, salt);
    // A new day: forget yesterday's salt and visitor hashes.
    db.deleteSettingsWithPrefix('visits:salt:', key);
    db.pruneVisitors(day);
  }
  return salt;
}

/** Counts the request if it is a page view by a person (call once the response is sent). */
export function countVisit(req, site, now = Date.now()) {
  const ua = req.get('user-agent') || '';
  if (!ua || BOT.test(ua)) return false;
  if (/prefetch|prerender/i.test(req.get('sec-purpose') || req.get('purpose') || '')) return false;
  const day = dayOf(now);
  const h = crypto.createHash('sha256').update(`${daySalt(day)}|${req.ip}|${ua}`).digest('hex').slice(0, 20);
  db.recordVisit({ day, site, source: visitSource(req), h });
  return true;
}

/** Express middleware: counts successful page views of the homepage and customer sites. */
export function visitCounter({ skip = () => false } = {}) {
  return (req, res, next) => {
    let site = null;
    try { site = visitSite(req); } catch {}
    if (site) {
      res.on('finish', () => {
        if (res.statusCode !== 200 && res.statusCode !== 304) return;
        try { if (!skip(req)) countVisit(req, site); } catch (e) { console.error('visit count failed', e.message); }
      });
    }
    next();
  };
}

/** Numbers for the admin "data" tab: today / 7 / 30 days, a daily chart, sources and top sites. */
export function visitStats(rows, sites, now = Date.now(), days = 14) {
  const today = dayOf(now);
  const dayList = Array.from({ length: 30 }, (_, i) => dayOf(now - (29 - i) * 86400000));
  const since7 = dayList[23];
  const part = (filter) => {
    const r = rows.filter(filter);
    const sum = (from, k) => r.filter((x) => x.day >= from).reduce((a, x) => a + x[k], 0);
    const perDay = dayList.slice(-days).map((d) => {
      const [, m, dd] = d.split('-');
      const inDay = r.filter((x) => x.day === d);
      return { label: `${Number(dd)}.${Number(m)}`, n: inDay.reduce((a, x) => a + x.uniques, 0), views: inDay.reduce((a, x) => a + x.views, 0) };
    });
    const src = new Map();
    for (const x of r) src.set(x.source, (src.get(x.source) || 0) + x.uniques);
    return {
      today: { u: sum(today, 'uniques'), v: sum(today, 'views') },
      d7: { u: sum(since7, 'uniques'), v: sum(since7, 'views') },
      d30: { u: sum(dayList[0], 'uniques'), v: sum(dayList[0], 'views') },
      perDay,
      bySource: [...src.entries()].filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, n]) => ({ label, n })),
    };
  };
  const bySlug = new Map(sites.map((s) => [s.slug, s]));
  const per = new Map();
  for (const x of rows) {
    if (x.site === HOME) continue;
    const p = per.get(x.site) || { u: 0, v: 0, d7: 0 };
    p.u += x.uniques; p.v += x.views; if (x.day >= since7) p.d7 += x.uniques;
    per.set(x.site, p);
  }
  const topSites = [...per.entries()].sort((a, b) => b[1].u - a[1].u).slice(0, 20).map(([slug, p]) => {
    const s = bySlug.get(slug);
    return { label: (s?.business?.name || slug) + (s?.business?.demo ? ' (דוגמה)' : ''), slug, n: p.u, views: p.v, d7: p.d7 };
  });
  return {
    home: part((x) => x.site === HOME),
    sites: part((x) => x.site !== HOME),
    topSites,
    since: rows[0]?.day || null,
  };
}
