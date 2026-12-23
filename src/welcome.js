/**
 * The owner answers a new contact from their own WhatsApp: the chat opens with a welcome message already
 * written, and the owner only presses send (WhatsApp doesn't let a link send by itself).
 * Alerts carry a short link (/w/<phone>/<signature>), because the full Hebrew wa.me link is ~1,000 characters.
 */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as db from './db.js';

const OWNER_NAME = 'מאור';
// Alerts keep arriving while they chat, so the welcome is offered on the first tap (and shortly after it), not every time.
const REPEAT_MS = 60 * 60 * 1000;

/** The first name from a WhatsApp profile, only when it looks like a name (not an emoji, a dot or a number). */
export function firstName(name) {
  const w = String(name || '').trim().split(/\s+/)[0];
  return /^[\p{L}'׳-]{2,15}$/u.test(w) ? w : '';
}

/** The welcome message: who is writing, and one easy question to answer. */
export function welcomeText({ name, siteUrl } = {}) {
  const first = firstName(name);
  return [
    `היי${first ? ` ${first}` : ''} 👋 ברוכים הבאים ל-SiteUp!`,
    `כאן ${OWNER_NAME}. קיבלתי את הפנייה שלך, ואשמח ללוות אותך אישית 😊`,
    siteUrl ? `ראיתי את האתר שבנית אצלנו: ${siteUrl}\n\nמה דעתך עליו? יש משהו שכדאי לשנות?` : 'איזה עסק יש לך?',
  ].join('\n\n');
}

/** wa.me link that opens the chat, with the text ready when there is one. */
export const waChat = (phone, text = '') => `https://wa.me/${phone}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

function sign(phone) {
  let secret = db.getSetting('welcome_secret');
  if (!secret) { secret = crypto.randomBytes(32).toString('hex'); db.setSetting('welcome_secret', secret); }
  return crypto.createHmac('sha256', secret).update(String(phone)).digest('hex').slice(0, 12);
}

/** The short link for alerts. Signed, because the message behind it holds the contact's name and site. */
export const welcomeLink = (phone) => `${config.publicUrl}/w/${phone}/${sign(phone)}`;
export const validWelcome = (phone, sig) => /^\d{8,15}$/.test(phone) && sig === sign(phone);

/** Should this tap open with the welcome message? Remembers the first tap. */
export function welcomeOnTap(phone, now = Date.now()) {
  if (db.getSetting(`optout:${phone}`)) return false;
  const first = Date.parse(db.getSetting(`welcomed:${phone}`) || '');
  if (first) return now - first < REPEAT_MS;
  db.setSetting(`welcomed:${phone}`, new Date(now).toISOString());
  return true;
}
