import crypto from 'node:crypto';
import { config } from './config.js';
import { track, PRICES } from './costs.js';

const graph = (p) => `https://graph.facebook.com/${config.whatsapp.graphVersion}/${p}`;

async function post(body) {
  const res = await fetch(graph(`${config.whatsapp.phoneNumberId}/messages`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.whatsapp.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
  });
  if (!res.ok) throw new Error(`WhatsApp send failed ${res.status}: ${await res.text()}`);
  return res.json();
}

/** Outgoing transport for the real WhatsApp Cloud API. */
export const whatsappIO = {
  sendText: (to, text) => post({ to, type: 'text', text: { body: text, preview_url: true } }),
  // Up to 3 reply buttons; titles max 20 chars.
  sendButtons: (to, text, buttons) => post({
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  }),
  // A list picker: one button opens up to 10 rows (title max 24 chars).
  sendList: (to, text, button, rows) => post({
    to,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text },
      action: { button: button.slice(0, 20), sections: [{ title: 'אפשרויות', rows: rows.slice(0, 10).map((r) => ({ id: r.id, title: r.title.slice(0, 24), ...(r.description && { description: r.description.slice(0, 72) }) })) }] },
    },
  }),
  // An approved message template (works even outside the 24-hour window).
  // quickReplies: payloads for the template's quick-reply buttons, in order (they come back as buttonId).
  // price: what Meta charges for it (default: a utility template; marketing ones cost more).
  sendTemplate: (to, name, lang, params = [], quickReplies = [], price = PRICES.whatsappTemplate) => post({
    to,
    type: 'template',
    template: {
      name,
      language: { code: lang },
      ...((params.length || quickReplies.length) && {
        components: [
          ...(params.length ? [{ type: 'body', parameters: params.map((t) => ({ type: 'text', text: t })) }] : []),
          ...quickReplies.map((payload, i) => ({ type: 'button', sub_type: 'quick_reply', index: String(i), parameters: [{ type: 'payload', payload }] })),
        ],
      }),
    },
  }).then((r) => { track('whatsapp', price, { who: '' }); return r; }), // templates are paid (Meta, per message)
  // A plain image with a caption (image must be a public https URL).
  sendImage: (to, link, caption) => post({ to, type: 'image', image: { link, caption } }),
  // Pause before a text that must arrive after an image (WhatsApp delivers images later than text).
  afterImageMs: 1500,
  // Buttons message with an image on top (image must be a public https URL).
  sendImageButtons: (to, link, text, buttons) => post({
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      header: { type: 'image', image: { link } },
      body: { text },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  }),
  // A recording uploaded with uploadMedia (WhatsApp shows it as a playable voice/audio message).
  sendAudio: (to, mediaId) => post({ to, type: 'audio', audio: { id: mediaId } }),
  /** Uploads a file to WhatsApp so it can be sent; returns its media id. */
  async uploadMedia(buffer, mime) {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mime);
    form.append('file', new Blob([buffer], { type: mime }), `file.${(mime.split('/')[1] || 'bin').replace(/\W/g, '')}`);
    const res = await fetch(graph(`${config.whatsapp.phoneNumberId}/media`), { method: 'POST', headers: { Authorization: `Bearer ${config.whatsapp.token}` }, body: form });
    if (!res.ok) throw new Error(`WhatsApp media upload failed ${res.status}: ${await res.text()}`);
    return (await res.json()).id;
  },
  async fetchMedia(mediaId) {
    const auth = { Authorization: `Bearer ${config.whatsapp.token}` };
    const meta = await (await fetch(graph(mediaId), { headers: auth })).json();
    if (!meta.url) throw new Error(`No media url for ${mediaId}`);
    const res = await fetch(meta.url, { headers: auth });
    if (!res.ok) throw new Error(`Media download failed ${res.status}`);
    return { buffer: Buffer.from(await res.arrayBuffer()), mime: meta.mime_type || 'image/jpeg' };
  },
};

/** Checks Meta's X-Hub-Signature-256 header against the raw body. */
export function verifySignature(rawBody, header) {
  if (!config.whatsapp.appSecret) return true; // not configured (dev)
  if (!header?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', config.whatsapp.appSecret).update(rawBody).digest('hex');
  const got = header.slice(7);
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

/** Flattens a Cloud API webhook payload into simple incoming messages. */
export function parseWebhook(body) {
  const out = [];
  for (const entry of body?.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const name = value.contacts?.[0]?.profile?.name;
      for (const m of value.messages || []) {
        const msg = { id: m.id, from: m.from, name, type: m.type };
        if (m.type === 'text') msg.text = m.text?.body || '';
        else if (m.type === 'image') { msg.mediaId = m.image?.id; msg.text = m.image?.caption || ''; }
        else if (m.type === 'audio' || m.type === 'voice') { msg.mediaId = m.audio?.id || m.voice?.id; }
        else if (m.type === 'interactive') {
          msg.type = 'button';
          msg.buttonId = m.interactive?.button_reply?.id || m.interactive?.list_reply?.id;
          msg.text = m.interactive?.button_reply?.title || '';
        } else if (m.type === 'button') { msg.buttonId = m.button?.payload; msg.text = m.button?.text || ''; }
        out.push(msg);
      }
    }
  }
  return out;
}

/** Delivery reports (sent / delivered / read / failed) for messages the bot sent. */
export function parseStatuses(body) {
  const out = [];
  for (const entry of body?.entry || []) {
    for (const change of entry.changes || []) {
      for (const st of change.value?.statuses || []) {
        const err = st.errors?.[0];
        out.push({ id: st.id, to: st.recipient_id, status: st.status, code: err?.code, error: err ? (err.error_data?.details || err.title || err.message || '') : '' });
      }
    }
  }
  return out;
}

const FAIL_HE = {
  131047: 'עברו יותר מ-24 שעות מאז שהלקוח כתב למספר הזה (או שלא כתב אליו בכלל). צריך שהלקוח יכתוב קודם, או לשלוח תבנית מאושרת.',
  131026: 'המספר לא יכול לקבל את ההודעה (אין לו וואטסאפ או גרסה ישנה).',
  131049: 'מטא עצרו את ההודעה כדי לא להציף את הלקוח. נסה מאוחר יותר.',
  131042: 'בעיית תשלום בחשבון הוואטסאפ העסקי (צריך אמצעי תשלום).',
};
export const failReason = (code, error) => FAIL_HE[code] || error || 'סיבה לא ידועה';

/**
 * Checks the saved WhatsApp token and phone number with Meta, without sending a message.
 * Returns lines in Hebrew for the settings page. Never returns the token itself.
 */
export async function checkWhatsApp(fetchImpl = fetch) {
  const { token, phoneNumberId } = config.whatsapp;
  if (!token) return { ok: false, lines: ['❌ לא הוגדר טוקן של WhatsApp.'] };
  if (!phoneNumberId) return { ok: false, lines: ['❌ לא הוגדר Phone number ID.'] };
  const lines = [];
  let ok = true;
  const auth = { headers: { Authorization: `Bearer ${token}` } };
  try {
    const r = await fetchImpl(graph(`debug_token?input_token=${encodeURIComponent(token)}`), auth);
    const d = (await r.json()).data;
    if (d && d.is_valid) {
      const exp = Number(d.expires_at || 0);
      lines.push(`✅ הטוקן תקין (${d.type === 'SYSTEM_USER' ? 'משתמש מערכת' : d.type || 'סוג לא ידוע'}).`);
      lines.push(exp ? `⚠️ הטוקן יפוג ב-${new Date(exp * 1000).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}. צריך טוקן קבוע (Never).` : '✅ הטוקן לא פג אף פעם.');
      const scopes = d.scopes || [];
      for (const s of ['whatsapp_business_messaging', 'whatsapp_business_management']) {
        if (!scopes.includes(s)) { ok = false; lines.push(`❌ חסרה הרשאה: ${s}`); }
      }
    } else if (d) {
      ok = false; lines.push(`❌ הטוקן לא תקין: ${d.error?.message || 'פג תוקף או בוטל'}`);
    }
  } catch (e) { lines.push(`⚠️ לא הצלחתי לבדוק את תוקף הטוקן (${e.message}).`); }
  try {
    const r = await fetchImpl(graph(`${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,name_status,status,code_verification_status`), auth);
    const p = await r.json();
    if (r.ok) lines.push(`✅ המספר מחובר: ${p.display_phone_number || ''} (${p.verified_name || ''})${p.quality_rating ? `, איכות: ${p.quality_rating}` : ''}${p.name_status ? `, שם תצוגה: ${p.name_status}` : ''}${p.status ? `, סטטוס: ${p.status}` : ''}`);
    else { ok = false; lines.push(`❌ אין גישה למספר: ${p.error?.message || r.status}`); }
  } catch (e) { ok = false; lines.push(`❌ לא הצלחתי להתחבר ל-Meta (${e.message}).`); }
  return { ok, lines };
}

/**
 * Connects a newly verified production number to the bot: subscribes this app to the
 * WhatsApp Business Account (so webhooks arrive) and registers the number on the Cloud API
 * with a two-step PIN. Returns Hebrew result lines. Never returns the token.
 */
export async function connectNumber({ phoneNumberId, wabaId, pin }, fetchImpl = fetch) {
  const { token } = config.whatsapp;
  if (!token) return { ok: false, lines: ['❌ לא הוגדר טוקן של WhatsApp.'] };
  const post = (path, body) => fetchImpl(graph(path), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  }).then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => ({})) }));
  const lines = [];
  let ok = true;
  if (wabaId) {
    const r = await post(`${wabaId}/subscribed_apps`);
    if (r.ok) lines.push('✅ האפליקציה מחוברת לחשבון הוואטסאפ (הודעות יגיעו לבוט).');
    else { ok = false; lines.push(`❌ חיבור האפליקציה לחשבון נכשל: ${r.data.error?.message || 'שגיאה'}`); }
  }
  const r = await post(`${phoneNumberId}/register`, { messaging_product: 'whatsapp', pin });
  if (r.ok) lines.push('✅ המספר נרשם ב-WhatsApp Cloud API.');
  else { ok = false; lines.push(`❌ רישום המספר נכשל: ${r.data.error?.error_user_msg || r.data.error?.message || 'שגיאה'}`); }
  return { ok, lines };
}

/** The template the bot uses to tell the owner about a new customer (outside the 24h window too). */
export const ALERT_TEMPLATE = { name: 'siteup_new_lead', lang: 'he' };

/** Template parameters may not contain new lines, tabs or more than 4 spaces in a row. */
export const templateParam = (s, max = 200) => String(s || '-').replace(/[\n\r\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, max) || '-';

/** Finds the WhatsApp Business Account id: saved one, else the one the token has access to. */
export async function findWabaId(fetchImpl, saved) {
  if (saved) return saved;
  const { token } = config.whatsapp;
  const r = await fetchImpl(graph(`debug_token?input_token=${encodeURIComponent(token)}`), { headers: { Authorization: `Bearer ${token}` } });
  const d = (await r.json().catch(() => ({}))).data || {};
  const scope = (d.granular_scopes || []).find((g) => g.scope === 'whatsapp_business_management');
  return scope?.target_ids?.[0] || '';
}

/**
 * Creates (once) a message template in the WhatsApp Business Account, or reports its review
 * status if it already exists. Meta reviews it, usually within minutes.
 * `def` = { name, lang, components, label } (label: Hebrew name for the result lines, e.g. "תבנית ההתראות").
 * Returns { ok, wabaId, status, lines } in Hebrew.
 */
async function ensureTemplate({ wabaId: saved, def, approvedLine, pendingLine }, fetchImpl = fetch) {
  const { token } = config.whatsapp;
  if (!token) return { ok: false, lines: ['❌ לא הוגדר טוקן של WhatsApp.'] };
  const auth = { Authorization: `Bearer ${token}` };
  let wabaId = '';
  try { wabaId = await findWabaId(fetchImpl, saved); } catch (e) { /* reported below */ }
  if (!wabaId) return { ok: false, lines: ['❌ לא מצאתי את מזהה חשבון הוואטסאפ העסקי (WABA). הדבק אותו בתיבה שליד "הפעל התראות" (המספר שאחרי asset_id= בכתובת של WhatsApp Manager) ולחץ שוב.'] };
  const { name, lang, label } = def;
  const existing = await fetchImpl(graph(`${wabaId}/message_templates?name=${name}&fields=name,status,language,rejected_reason`), { headers: auth })
    .then((r) => r.json()).catch(() => ({}));
  const found = (existing.data || []).find((t) => t.name === name && t.language === lang);
  const statusLine = (st, reason) => ({
    APPROVED: approvedLine,
    PENDING: pendingLine,
    REJECTED: `❌ Meta דחו את ${label}${reason && reason !== 'NONE' ? ` (${reason})` : ''}.`,
  }[st] || `ℹ️ סטטוס ${label}: ${st}`);
  if (found) return { ok: found.status === 'APPROVED', wabaId, status: found.status, lines: [statusLine(found.status, found.rejected_reason)] };
  const body = { name, language: lang, category: def.category || 'UTILITY', components: def.components };
  const r = await fetchImpl(graph(`${wabaId}/message_templates`), { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, wabaId, lines: [`❌ יצירת ${label} נכשלה: ${d.error?.error_user_msg || d.error?.message || r.status}`] };
  return { ok: d.status === 'APPROVED', wabaId, status: d.status || 'PENDING', lines: [statusLine(d.status || 'PENDING')] };
}

/** The "new customer" alert template to the owner. */
export function setupAlertTemplate({ wabaId, adminUrl }, fetchImpl = fetch) {
  return ensureTemplate({
    wabaId,
    def: {
      ...ALERT_TEMPLATE,
      label: 'תבנית ההתראות',
      components: [
        {
          type: 'BODY',
          text: 'לקוח חדש פנה לבוט של SiteUp.\nשם: {{1}}\nמספר: {{2}}\nהודעה ראשונה: {{3}}\nכדאי לחזור אליו בהקדם.',
          example: { body_text: [['ישראל ישראלי', '+972501234567', 'היי']] },
        },
        { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'לפאנל הניהול', url: adminUrl }] },
      ],
    },
    approvedLine: '✅ תבנית ההתראות מאושרת. התראות על לקוחות חדשים יגיעו אליך תמיד, גם אם לא כתבת לבוט יותר מ-24 שעות.',
    pendingLine: '⏳ תבנית ההתראות נשלחה לאישור של Meta (בדרך כלל כמה דקות). עד אז ההתראות נשלחות כהודעה רגילה.',
  }, fetchImpl);
}

/** General alert to the owner (payments, help requests, domain leads...). Works outside the 24h window. */
export const OWNER_TEMPLATE = { name: 'siteup_owner_alert', lang: 'he' };
export function setupOwnerTemplate({ wabaId, adminUrl }, fetchImpl = fetch) {
  return ensureTemplate({
    wabaId,
    def: {
      ...OWNER_TEMPLATE,
      label: 'תבנית העדכונים',
      components: [
        {
          type: 'BODY',
          text: 'עדכון חדש מהבוט של SiteUp: {{1}}\nלקוח: {{2}}\nפרטים: {{3}}\nאפשר לראות הכל בפאנל הניהול.',
          example: { body_text: [['לקוח חדש שלח אישור תשלום', 'ישראל ישראלי +972501234567', 'שלח צילום מסך של התשלום בביט']] },
        },
        { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'לפאנל הניהול', url: adminUrl }] },
      ],
    },
    approvedLine: '✅ תבנית העדכונים (תשלומים, בקשות עזרה) מאושרת.',
    pendingLine: '⏳ תבנית העדכונים (תשלומים, בקשות עזרה) נשלחה לאישור של Meta. עד אז העדכונים נשלחים כהודעה רגילה.',
  }, fetchImpl);
}

/** The monthly payment reminder to customers (see billing.js). The quick reply comes back as buttonId "pay_claimed". */
export const PAY_TEMPLATE = { name: 'siteup_payment_reminder', lang: 'he' };
export const PAY_TEMPLATE_TEXT = 'שלום {{1}}, תזכורת ידידותית מ-SiteUp 😊\nהגיע מועד התשלום החודשי על האתר שלך ({{2}}): {{3}} ₪, לתאריך {{4}}.\nאפשר לשלם בביט: {{5}}\nאחרי התשלום לחצו על "שילמתי" ונעדכן. תודה!';
export function setupPayTemplate({ wabaId }, fetchImpl = fetch) {
  return ensureTemplate({
    wabaId,
    def: {
      ...PAY_TEMPLATE,
      label: 'תבנית תזכורת התשלום',
      components: [
        {
          type: 'BODY',
          text: PAY_TEMPLATE_TEXT,
          example: { body_text: [['ישראל', 'pizza-moshe.siteup.co.il', '39', '14.01', 'https://www.bitpay.co.il/app/me/XXXX']] },
        },
        { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'שילמתי' }] },
      ],
    },
    approvedLine: '✅ תבנית תזכורת התשלום מאושרת. התזכורות יגיעו ללקוחות תמיד, גם אם לא כתבו לבוט זמן רב.',
    pendingLine: '⏳ תבנית תזכורת התשלום נשלחה לאישור של Meta (בדרך כלל כמה דקות). אפשר ללחוץ שוב כדי לראות אם אושרה.',
  }, fetchImpl);
}

/**
 * The first message from the bot to a lead who agreed on the phone (sent from the leads list by
 * the admin or a sales rep). Marketing category: it invites them to build a site.
 * Quick replies: "בואו נתחיל" (buttonId lead_start) starts the bot; "הסר" opts out (spam law).
 */
export const LEAD_TEMPLATE = { name: 'siteup_lead_intro', lang: 'he' };
export const LEAD_TEMPLATE_TEXT = 'היי {{1}} 👋\nכאן {{2}}, כמו שדיברנו בטלפון.\nבבוט הזה בונים לעסק שלך אתר מקצועי ישר פה בוואטסאפ, תוך כמה דקות, ורואים אותו מוכן לפני שמשלמים.\nלחצו על "בואו נתחיל" ונתחיל לבנות 🚀';
export const LEAD_START_BTN = 'lead_start';
export function setupLeadTemplate({ wabaId }, fetchImpl = fetch) {
  return ensureTemplate({
    wabaId,
    def: {
      ...LEAD_TEMPLATE,
      category: 'MARKETING',
      label: 'תבנית ההודעה ללידים',
      components: [
        { type: 'BODY', text: LEAD_TEMPLATE_TEXT, example: { body_text: [['פיצה משה', 'דנה מ-SiteUp']] } },
        { type: 'FOOTER', text: 'להסרה השיבו "הסר"' },
        { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'בואו נתחיל' }, { type: 'QUICK_REPLY', text: 'הסר' }] },
      ],
    },
    approvedLine: '✅ תבנית ההודעה ללידים מאושרת.',
    pendingLine: '⏳ תבנית ההודעה ללידים נשלחה לאישור של Meta (בדרך כלל כמה דקות עד שעה). אחרי האישור הכפתור "שלח מהבוט" יעבוד.',
  }, fetchImpl);
}

/**
 * Puts SiteUp's website on the bot's WhatsApp business profile (customers see it under the number,
 * in "business info"). Meta allows up to 2 sites; we keep only ours. Returns Hebrew result lines.
 */
export async function setProfileWebsite(url, fetchImpl = fetch) {
  const { token, phoneNumberId } = config.whatsapp;
  if (!token || !phoneNumberId) return { ok: false, lines: ['❌ לא הוגדרו טוקן ו-Phone number ID של WhatsApp.'] };
  if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url || '')) return { ok: false, lines: [`❌ כתובת אתר לא תקינה: ${url}`] };
  try {
    const r = await fetchImpl(graph(`${phoneNumberId}/whatsapp_business_profile`), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', websites: [url] }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, lines: [`❌ שמירת כתובת האתר בפרופיל נכשלה: ${d.error?.error_user_msg || d.error?.message || r.status}`] };
    return { ok: true, lines: [`✅ כתובת האתר ${url.replace(/^https?:\/\//, '')} נוספה לפרופיל הוואטסאפ של הבוט.`] };
  } catch (e) {
    return { ok: false, lines: [`❌ לא הצלחתי להתחבר ל-Meta (${e.message}).`] };
  }
}

/**
 * Sets the bot's WhatsApp profile picture (the round photo customers see next to "SiteUp").
 * Meta flow: open a resumable upload session on the app, send the image bytes to get a handle,
 * then save that handle on the number's business profile. Returns Hebrew result lines.
 */
export async function setProfilePicture(image, { type = 'image/jpeg' } = {}, fetchImpl = fetch) {
  const { token, phoneNumberId } = config.whatsapp;
  if (!token) return { ok: false, lines: ['❌ לא הוגדר טוקן של WhatsApp.'] };
  if (!phoneNumberId) return { ok: false, lines: ['❌ לא הוגדר Phone number ID.'] };
  const json = (r) => r.json().catch(() => ({}));
  const why = (d, r) => d.error?.error_user_msg || d.error?.message || r.status;
  try {
    const dbg = await fetchImpl(graph(`debug_token?input_token=${encodeURIComponent(token)}`), { headers: { Authorization: `Bearer ${token}` } });
    const appId = (await json(dbg)).data?.app_id;
    if (!appId) return { ok: false, lines: ['❌ לא הצלחתי לזהות את אפליקציית Meta של הטוקן.'] };
    let r = await fetchImpl(graph(`${appId}/uploads?file_length=${image.length}&file_type=${encodeURIComponent(type)}`), {
      method: 'POST', headers: { Authorization: `Bearer ${token}` },
    });
    let d = await json(r);
    if (!r.ok || !d.id) return { ok: false, lines: [`❌ פתיחת העלאה ב-Meta נכשלה: ${why(d, r)}`] };
    r = await fetchImpl(graph(d.id), {
      method: 'POST', headers: { Authorization: `OAuth ${token}`, file_offset: '0' }, body: image,
    });
    d = await json(r);
    if (!r.ok || !d.h) return { ok: false, lines: [`❌ העלאת התמונה ל-Meta נכשלה: ${why(d, r)}`] };
    r = await fetchImpl(graph(`${phoneNumberId}/whatsapp_business_profile`), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', profile_picture_handle: d.h }),
    });
    d = await json(r);
    if (!r.ok) return { ok: false, lines: [`❌ שמירת תמונת הפרופיל נכשלה: ${why(d, r)}`] };
    return { ok: true, lines: ['✅ הלוגו של SiteUp הוגדר כתמונת הפרופיל של הבוט בוואטסאפ. אצל לקוחות זה יכול להתעדכן תוך כמה דקות.'] };
  } catch (e) {
    return { ok: false, lines: [`❌ לא הצלחתי להתחבר ל-Meta (${e.message}).`] };
  }
}
