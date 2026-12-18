import { config } from './config.js';
import * as db from './db.js';
import { OWNER_TEMPLATE, templateParam } from './whatsapp.js';

/**
 * Did the owner write to the bot in the last 24 hours (with an hour to spare)? Then a plain message is
 * free and always delivered. Templates are the fallback only: Meta reclassified ours as marketing, and
 * silently drops marketing templates when many are sent to the same number (error 131049).
 */
export function ownerWindowOpen(now = Date.now()) {
  const last = Date.parse(db.getSetting('owner_last_in') || '') || 0;
  return now - last < 23 * 60 * 60 * 1000;
}

/** Called for every incoming message; remembers when the owner last wrote. */
export function noteOwnerMessage(from) {
  if (config.admin.whatsapp && from === config.admin.whatsapp) db.setSetting('owner_last_in', new Date().toISOString());
}

/**
 * Sends the owner (settings: admin.whatsapp) an alert. A plain WhatsApp message only reaches the
 * owner if they wrote to the bot in the last 24 hours, so when the approved "siteup_owner_alert"
 * template exists it is used; otherwise (or if Meta refuses it) the plain text goes out.
 * { title, customer, detail } fill the template; `text` is the full plain message.
 */
export async function alertOwner(io, { title, customer, detail, text }) {
  const to = config.admin.whatsapp;
  if (!to) return;
  const tmpl = db.getSetting('owner_alert_template_status');
  if (io.sendTemplate && tmpl && tmpl !== 'REJECTED' && !ownerWindowOpen()) {
    try {
      return await io.sendTemplate(to, OWNER_TEMPLATE.name, OWNER_TEMPLATE.lang,
        [templateParam(title, 120), templateParam(customer, 80), templateParam(detail, 400)]);
    } catch (e) { console.error('owner alert template failed, sending plain text', e.message); }
  }
  await io.sendText(to, text).catch((e) => console.error('owner alert failed', e.message));
}

/** "דנה כהן +972501234567" */
export const who = (name, phone) => `${name || 'לקוח'} +${phone}`;
