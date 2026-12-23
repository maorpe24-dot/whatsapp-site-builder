import { config } from './config.js';
import * as db from './db.js';
import { welcomeLink } from './welcome.js';
import { OWNER_TEMPLATE, templateParam } from './whatsapp.js';

/** How the owner answers a lead: from the bot's number (the chat the lead knows), or from their own WhatsApp (opens with a welcome message ready). */
export const replyLinks = (phone) => `✉️ לענות מהמספר של SiteUp: ${config.publicUrl}/admin/journey/${phone}#reply\n💬 מהוואטסאפ שלך: ${welcomeLink(phone)}`;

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
  return sendToOwner(io, text, db.getSetting('owner_alert_template_status'), OWNER_TEMPLATE,
    [templateParam(title, 120), templateParam(customer, 80), templateParam(detail, 400)]);
}

/**
 * Every alert to the owner goes through here: plain message while their 24h window is open, else the
 * template. The text is kept until WhatsApp reports it delivered; a lost one is sent again (see below).
 */
export async function sendToOwner(io, text, tmpl, template, params) {
  const to = config.admin.whatsapp;
  if (!to) return;
  const remember = (r, byTemplate = false) => {
    const id = r?.messages?.[0]?.id;
    if (id) db.setSetting(`owner_sent:${id}`, JSON.stringify({ text, byTemplate, at: new Date().toISOString() }));
    return r;
  };
  if (io.sendTemplate && tmpl && tmpl !== 'REJECTED' && !ownerWindowOpen()) {
    try { return remember(await io.sendTemplate(to, template.name, template.lang, params), true); }
    catch (e) { console.error('owner alert template failed, sending plain text', e.message); }
  }
  try { return remember(await io.sendText(to, text)); }
  catch (e) { console.error('owner alert failed', e.message); addMissed(text); }
}

// ---------- the guard: no alert to the owner is ever lost ----------
export const missedAlerts = () => { try { return JSON.parse(db.getSetting('owner_missed') || '[]'); } catch { return []; } };
const addMissed = (text) => db.setSetting('owner_missed', JSON.stringify([...missedAlerts(), { text, at: new Date().toISOString() }].slice(-30)));

/**
 * A delivery report for a message to the owner: forget delivered alerts, keep the failed ones.
 * Returns true when it is worth sending again right now (a blocked template, not a failed plain message,
 * so a lasting problem can never cause an endless resend loop).
 */
export function ownerStatus({ id, status }) {
  const key = `owner_sent:${id}`;
  const saved = id && db.getSetting(key);
  if (!saved) return false;
  const { text, byTemplate } = JSON.parse(saved);
  if (status !== 'sent') db.deleteSetting(key);
  if (status !== 'failed') return false;
  addMissed(text);
  return !!byTemplate;
}

/** Sends the owner every alert that was lost. Works only while the owner's window is open. */
export async function flushMissed(io) {
  if (!config.admin.whatsapp || !ownerWindowOpen()) return 0;
  const list = missedAlerts();
  if (!list.length) return 0;
  db.setSetting('owner_missed', '[]'); // cleared first, so two quick messages don't send them twice
  for (const m of list) await sendToOwner(io, m.text.startsWith('📬') ? m.text : `📬 התראה שלא הגיעה אליך קודם:\n\n${m.text}`);
  return list.length;
}

export const KEEP_BTN = { id: 'owner_here', title: '✅ המשך התראות' };

/**
 * Keeps the owner's 24h window open: half a day after their last message (08:00-22:00 only) the bot
 * sends a free message with one button; a tap opens another 24 hours. Once per window.
 */
export async function keepWindowOpen(io, now = Date.now()) {
  const last = db.getSetting('owner_last_in');
  if (!config.admin.whatsapp || !last || !ownerWindowOpen(now)) return false;
  if (now - Date.parse(last) < 12 * 3600 * 1000 || db.getSetting('owner_nudged_for') === last) return false;
  const hour = Number(new Date(now).toLocaleString('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false }));
  if (hour < 8 || hour >= 22) return false;
  await io.sendButtons(config.admin.whatsapp, '🔔 לחיצה אחת, וההתראות על לקוחות ימשיכו להגיע אליך ב-24 השעות הקרובות.', [KEEP_BTN]);
  db.setSetting('owner_nudged_for', last);
  return true;
}

/** "דנה כהן +972501234567" */
export const who = (name, phone) => `${name || 'לקוח'} +${phone}`;
