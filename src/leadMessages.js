/**
 * What a lead (a customer who hasn't paid yet) writes to the bot, passed on to the owner's WhatsApp.
 * The owner can't open the bot's chats, so:
 * - voice messages: saved on the server, transcribed (with a Hebrew translation when they are in another
 *   language), and the recording itself is sent to the owner;
 * - text typed while building the site (business name, questions...): collected and sent as one
 *   summary after the lead goes quiet for a couple of minutes, so 8 answers make one alert, not 8.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import { track } from './costs.js';
import { alertOwner, ownerWindowOpen, who } from './ownerAlert.js';
import { stageOf } from './funnel.js';

// A model alias Google keeps pointing at its current Flash model (understands audio, cheap).
export const DEFAULT_TRANSCRIBE_MODEL = 'gemini-flash-latest';
const PROMPT = 'This is a WhatsApp voice message a potential customer sent to an Israeli website-building business. '
  + 'Write exactly what is said, word for word, in the original language and script (do not summarize). '
  + 'If the language is not Hebrew, add a new line starting with "תרגום:" and a Hebrew translation. '
  + 'If nothing can be understood, answer only: (לא ברור)';

const voiceDir = () => path.join(config.dataDir, 'voice');
export const voiceFile = (name) => (/^[\w-]+\.(ogg|mp3|m4a|aac|amr|opus|mp4|webm)$/.test(name) ? path.join(voiceDir(), name) : null);
const EXT = { 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'audio/opus': 'opus', 'audio/webm': 'webm' };
const extOf = (mime) => EXT[String(mime || '').split(';')[0].trim()] || 'ogg';

/** Saves a recording; returns its file name (random, so the link can't be guessed). */
export function saveVoice(phone, { buffer, mime }) {
  fs.mkdirSync(voiceDir(), { recursive: true });
  const name = `${String(phone).replace(/\D/g, '')}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${extOf(mime)}`;
  fs.writeFileSync(path.join(voiceDir(), name), buffer);
  return name;
}

/** Transcribes a recording with Gemini. Returns '' when there is no key or it fails. */
export async function transcribe({ buffer, mime }, fetchImpl = fetch) {
  if (!config.gemini.apiKey) return '';
  const model = config.gemini.transcribeModel || DEFAULT_TRANSCRIBE_MODEL;
  try {
    const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': config.gemini.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [
          { inlineData: { mimeType: String(mime || 'audio/ogg').split(';')[0], data: Buffer.from(buffer).toString('base64') } },
          { text: PROMPT },
        ] }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${data.error?.message || ''}`);
    const u = data.usageMetadata || {};
    track('gemini', ((u.promptTokenCount || 0) * 1 + (u.candidatesTokenCount || 0) * 2.5) / 1e6); // ~audio input + text output, per 1M tokens
    return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  } catch (e) {
    console.error('voice transcription failed', e.message);
    return '';
  }
}

/**
 * A voice message from a lead: download, save, transcribe.
 * Returns { line, listen, media } (line = what to show the owner), or null if it isn't a voice message.
 */
export async function readVoice(io, msg, fetchImpl = fetch) {
  if (!['audio', 'voice'].includes(msg.type) || !(msg.mediaId || msg.media)) return null;
  let media;
  try { media = msg.media || await io.fetchMedia(msg.mediaId); }
  catch (e) { console.error('voice download failed', e.message); return { line: '🎤 [הודעה קולית] (לא הצלחתי להוריד אותה)', listen: '', media: null }; }
  const file = saveVoice(msg.from, media);
  const listen = `${config.publicUrl}/admin/voice/${file}`;
  const text = await transcribe(media, fetchImpl);
  return { line: `🎤 הודעה קולית${text ? `:\n${text}` : ' (התמלול לא הצליח)'}\n🎧 להאזנה: ${listen}`, listen, media };
}

/**
 * Sends the recording itself to the owner. WhatsApp allows that only while the owner's 24-hour window is
 * open; otherwise the alert's listen link is the way to hear it.
 */
export async function sendVoiceToOwner(io, media) {
  if (!media || !config.admin.whatsapp || !ownerWindowOpen() || !io.uploadMedia || !io.sendAudio) return false;
  try {
    const id = await io.uploadMedia(media.buffer, String(media.mime || 'audio/ogg').split(';')[0]);
    await io.sendAudio(config.admin.whatsapp, id);
    return true;
  } catch (e) { console.error('voice to owner failed', e.message); return false; }
}

// ---------- messages typed while building the site: one summary per burst ----------
export const leadDigest = { delayMs: 2 * 60 * 1000 };
const pending = new Map(); // phone -> { name, lines, media: [], timer }

/** Adds a lead's message to their summary; the summary goes out after `delayMs` of quiet. */
export function queueLeadLine(io, { phone, name, state }, line, media = null) {
  const p = pending.get(phone) || { name, lines: [], media: [] };
  if (name) p.name = name;
  p.lines.push(`${stageLabel(state)}: ${line}`);
  if (media) p.media.push(media);
  clearTimeout(p.timer);
  p.timer = setTimeout(() => flushLead(io, phone).catch((e) => console.error('lead digest', e.message)), leadDigest.delayMs);
  p.timer.unref?.(); // never keeps the process alive on its own
  pending.set(phone, p);
}

const stageLabel = (state) => `[${stageOf(state).label}]`;

/** Sends a lead's collected messages to the owner now. */
export async function flushLead(io, phone) {
  const p = pending.get(phone);
  if (!p) return false;
  clearTimeout(p.timer);
  pending.delete(phone);
  const body = p.lines.map((l) => `• ${l.trim()}`).join('\n');
  await alertOwner(io, {
    title: '💬 ליד כתב לבוט',
    customer: who(p.name, phone),
    detail: body.slice(0, 400),
    text: `💬 ליד כתב לבוט (באמצע בניית האתר):\n${p.name ? `${p.name}\n` : ''}מספר: +${phone}\n\n${body.slice(0, 3000)}\n\n💬 לענות לו: https://wa.me/${phone}`,
  });
  for (const m of p.media) await sendVoiceToOwner(io, m);
  return true;
}

/** For tests. */
export const pendingLeads = () => pending;
