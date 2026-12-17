// Try before you buy: a customer who hasn't paid yet builds the whole site in the bot and sees it live.
// To keep editing (and keep the site) they pay or ask for a call. A preview site nobody paid for is
// deleted after a few days; the customer's number stays in the admin customers list.
import fs from 'node:fs';
import path from 'node:path';
import { config, sitesDir } from './config.js';
import * as db from './db.js';
import { writeSite } from './generator.js';

/** Days an unpaid preview site stays up (setting preview.days, default 7). */
export const previewDays = () => {
  const n = Number(config.preview?.days ?? 7);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 7;
};

export const isPreview = (site) => !!site?.business?.preview;

/** The day (YYYY-MM-DD, UTC) a preview site gets deleted. */
export function previewEnds(site) {
  const at = Date.parse(site?.business?.preview?.at || '');
  if (!at) return null;
  return new Date(at + previewDays() * 864e5).toISOString().slice(0, 10);
}

/** dd.mm of the delete day, for messages. */
export const previewEndsShort = (site) => {
  const d = previewEnds(site);
  return d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : '';
};

/** The customer paid: the site is theirs for good. */
export function keepSite(site) {
  if (!isPreview(site)) return site;
  const { preview, ...business } = site.business;
  const updated = db.updateSite(site.id, { business });
  writeSite(updated);
  return updated;
}

/** Moves a site's files to data/deleted-sites (recoverable by hand) and removes it from the DB. */
export function trashSite(site) {
  const dir = path.join(sitesDir(), site.slug);
  if (fs.existsSync(dir)) {
    const trash = path.join(config.dataDir, 'deleted-sites');
    fs.mkdirSync(trash, { recursive: true });
    fs.renameSync(dir, path.join(trash, `${site.slug}-${Date.now()}`));
  }
  return db.deleteSite(site.id);
}

/**
 * Deletes preview sites that are older than previewDays() and whose owner still isn't approved.
 * The owner stays in the customers list (with a note in their draft, so the bot can explain).
 */
export function deleteExpiredPreviews(now = Date.now()) {
  const gone = [];
  for (const site of db.listSites()) {
    if (!isPreview(site)) continue;
    const at = Date.parse(site.business.preview.at || '');
    if (!at || now - at < previewDays() * 864e5) continue;
    const owner = db.findUser(site.owner_phone);
    if (owner?.approved) { keepSite(site); continue; } // approved by hand without the bot: keep it
    trashSite(site);
    const u = db.findUser(site.owner_phone);
    if (u && !u.site_id) {
      const user = db.getUser(site.owner_phone);
      user.state = 'new';
      user.draft = { previewDeleted: site.business.name };
      db.saveUser(user);
    }
    gone.push(site);
  }
  return gone;
}
