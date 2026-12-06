import crypto from 'node:crypto';
import { config } from './config.js';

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
