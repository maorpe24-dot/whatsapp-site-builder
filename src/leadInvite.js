/**
 * "שלח מהבוט": after a phone call, the admin or a sales rep presses a button on the lead and the
 * bot's own number (not her private phone) sends the lead the first WhatsApp message.
 *
 * A business may only start a WhatsApp conversation with an approved template, so the message is the
 * siteup_lead_intro template (created on the first press; Meta reviews it, usually within minutes).
 * Its "בואו נתחיל" button starts the bot; "הסר" opts the number out (חוק התקשורת, סעיף 30א).
 */

import * as db from './db.js';
import { PRICES } from './costs.js';
import { LEAD_TEMPLATE, LEAD_START_BTN, setupLeadTemplate, templateParam } from './whatsapp.js';

/** Lead phone -> international mobile digits (9725XXXXXXXX), or '' when it is not an Israeli mobile. */
export function mobileOf(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `972${d.slice(1)}`;
  return /^9725\d{8}$/.test(d) ? d : '';
}

/** What the lead sees as {{2}}: "ארין מ-SiteUp" for a rep, "SiteUp" for the admin. */
export const senderName = (caller) => (caller?.name ? `${String(caller.name).trim().split(/\s+/)[0]} מ-SiteUp` : 'SiteUp');

/**
 * Sends the first bot message to a lead. `caller` = the rep (null = admin).
 * Returns { ok: true, at } or { ok: false, error, pending? } with a Hebrew error.
 * `setup` is injectable for tests.
 */
export async function sendLeadInvite(io, lead, caller, { setup = setupLeadTemplate, now = Date.now() } = {}) {
  if (!lead) return { ok: false, error: 'הליד לא נמצא' };
  const to = mobileOf(lead.phone);
  if (!to) return { ok: false, error: 'זה לא מספר נייד, אי אפשר לשלוח אליו וואטסאפ.' };
  if (db.getSetting(`optout:${to}`)) return { ok: false, error: 'המספר הזה ביקש הסרה ("הסר"). לפי חוק הספאם אסור לשלוח לו הודעה.' };
  if (lead.status === 'dnc') return { ok: false, error: 'הליד מסומן "לא להתקשר שוב".' };
  if (lead.wa_sent_at && now - Date.parse(`${lead.wa_sent_at.replace(' ', 'T')}Z`) < 12 * 3600e3) {
    return { ok: false, error: 'כבר נשלחה לו הודעה מהבוט ב-12 השעות האחרונות.' };
  }
  // The template must be approved by Meta first. Check (and create on the first press) until it is.
  if (db.getSetting('lead_template_status') !== 'APPROVED') {
    const r = await setup({ wabaId: db.getSetting('whatsapp_waba_id') }).catch((e) => ({ ok: false, lines: [`❌ ${e.message}`] }));
    if (r.wabaId) db.setSetting('whatsapp_waba_id', r.wabaId);
    if (r.status) db.setSetting('lead_template_status', r.status);
    if (r.status !== 'APPROVED') {
      const pending = r.status === 'PENDING';
      return { ok: false, pending, error: pending ? 'ההודעה של הבוט עוד מחכה לאישור של Meta (בדרך כלל כמה דקות, לפעמים עד שעה). נסו שוב קצת יותר מאוחר. בינתיים אפשר לשלוח מהוואטסאפ שלכם.' : (r.lines || []).join(' ') || 'לא הצלחתי להכין את ההודעה של הבוט.' };
    }
  }
  try {
    await io.sendTemplate(to, LEAD_TEMPLATE.name, LEAD_TEMPLATE.lang,
      [templateParam(lead.name || 'שלום', 60), templateParam(senderName(caller), 40)], [LEAD_START_BTN, 'lead_optout'], PRICES.whatsappMarketing);
  } catch (e) {
    console.error('lead invite failed', lead.id, e.message);
    // Meta said the template is gone / not approved anymore: check it again next time.
    if (/template/i.test(e.message)) db.setSetting('lead_template_status', '');
    return { ok: false, error: `השליחה נכשלה: ${e.message.slice(0, 200)}` };
  }
  db.markLeadMessaged(lead.id, caller?.id || 0);
  return { ok: true, at: db.getLead(lead.id).wa_sent_at };
}
