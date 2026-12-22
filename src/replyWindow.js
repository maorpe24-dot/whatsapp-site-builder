/**
 * WhatsApp lets us write freely from the bot's number only for 24 hours after the customer's last
 * message. This remembers when each number last wrote, so the admin shows how long is left to answer.
 */
import * as db from './db.js';

const WINDOW_MS = 24 * 3600e3;
const key = (phone) => `last_in:${phone}`;

export const noteIncoming = (phone, now = Date.now()) => db.setSetting(key(phone), new Date(now).toISOString());

/** When the number last wrote to the bot (ms), or 0 if unknown. */
function lastIncoming(phone) {
  const saved = Date.parse(db.getSetting(key(phone)) || '');
  if (saved) return saved;
  // Wrote before this was recorded: take it from the log of the last incoming messages.
  try { return Date.parse(JSON.parse(db.getSetting('incoming_log') || '[]').find((m) => m.from === phone)?.at) || 0; } catch { return 0; }
}

/** { open, hoursLeft }: can we still write to this number, and for how long. */
export function replyWindow(phone, now = Date.now()) {
  const left = lastIncoming(phone) + WINDOW_MS - now;
  return { open: left > 0, hoursLeft: Math.max(0, left / 3600e3) };
}

/**
 * The owner is talking to this contact: the bot stays quiet and only passes on what they write.
 * It lasts 24 hours from the owner's last message, so nobody is left without an answer for good.
 */
export const setQuiet = (phone, on, now = Date.now()) => db.setSetting(`quiet:${phone}`, on ? new Date(now).toISOString() : '');

/** When the bot starts answering this contact again (ms), or 0 when it isn't quiet. */
export function quietUntil(phone, now = Date.now()) {
  const until = (Date.parse(db.getSetting(`quiet:${phone}`) || '') || 0) + WINDOW_MS;
  return until > now ? until : 0;
}
