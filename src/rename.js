// The customer changes their site's address (<slug>.siteup.co.il), from the editor or from WhatsApp.
// Only the free SiteUp address changes; a custom domain stays as it is. The old address keeps working
// and redirects to the new one, so links already shared (WhatsApp, Facebook, Google) don't break.
import fs from 'node:fs';
import path from 'node:path';
import { config, sitesDir, siteUrl } from './config.js';
import * as db from './db.js';
import { parseSlug } from './slug.js';
import { writeSite } from './generator.js';

export const MAX_RENAMES = 5;

/** The address a site would get, before any change: { slug, url } or { error }. */
export function checkAddress(site, input) {
  const p = parseSlug(input, [config.baseDomain, ...config.legacyDomains]);
  if (p.error) return p;
  const url = siteUrl({ slug: p.slug });
  if (p.slug === site.slug) return { slug: p.slug, url, same: true };
  const free = (s) => db.slugFreeFor(s, site.id) && !fs.existsSync(path.join(sitesDir(), s));
  if (!free(p.slug)) {
    const alt = [2, 3, 4, 5, 6, 7, 8, 9].map((i) => `${p.slug.slice(0, 37)}-${i}`).find(free);
    return { error: `הכתובת ${p.slug} כבר תפוסה. נסה כתובת אחרת${alt ? `, למשל ${alt}` : ''}.`, slug: p.slug };
  }
  if (db.aliasCount(site.id) >= MAX_RENAMES) return { error: `כבר שינית את הכתובת ${MAX_RENAMES} פעמים. לשינוי נוסף כתוב לנו ונעזור.` };
  return { slug: p.slug, url };
}

/** Changes the address. Returns { site, url, old } or { error }. */
export function changeAddress(site, input) {
  const c = checkAddress(site, input);
  if (c.error) return c;
  if (c.same) return { site, url: c.url, old: c.url, same: true };
  const oldUrl = siteUrl({ slug: site.slug });
  const from = path.join(sitesDir(), site.slug);
  const to = path.join(sitesDir(), c.slug);
  if (fs.existsSync(from)) fs.renameSync(from, to);
  let updated;
  try { updated = db.renameSlug(site.id, c.slug); } catch (e) {
    if (fs.existsSync(to)) fs.renameSync(to, from);
    throw e;
  }
  writeSite(updated);
  return { site: updated, url: siteUrl({ slug: updated.slug }), old: oldUrl, domain: updated.domain_status === 'active' ? updated.domain : null };
}

/** WhatsApp message to the owner after the address changed. */
export const addressChangedText = (r) => `🔗 הכתובת של האתר שלך השתנתה. הכתובת החדשה:\n${r.url}\n\nהכתובת הישנה (${r.old.replace(/^https?:\/\//, '')}) ממשיכה לעבוד ומעבירה אוטומטית לחדשה, אז קישורים ששיתפת לא נשברים. מומלץ לעדכן את הקישור בפייסבוק, באינסטגרם ובגוגל.${r.domain ? `\n(הדומיין שלך ${r.domain} לא השתנה וממשיך לעבוד כרגיל.)` : ''}`;
