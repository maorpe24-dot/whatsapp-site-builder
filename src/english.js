import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { runAs, track, trackClaude } from './costs.js';

/**
 * "אנגלית בכיף": kids' English game served at /english, plus Ollie, a small AI chat buddy.
 * The Claude API key stays on the server; the page only sends the short chat.
 */
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'english');
export const OLLIE_MODEL = 'claude-haiku-5-5';
const PER_IP = { max: 40, windowMs: 10 * 60e3 }; // messages per player per 10 minutes
const PER_DAY = 1500; // messages for everyone, per day (a hard cap on cost)
const MAX_TURNS = 12, MAX_CHARS = 300;

// ---------- read-aloud voices (Gemini TTS), cached on disk so each word is paid for once ----------
export const TTS_MODEL = 'gemini-3.8-flash-tts';
export const VOICES = { female: 'Achernar', male: 'Achird', girl: 'Leda', boy: 'Puck' };
const STYLE = 'Soft, gentle and warm, smiling, calm and natural, like a kind teacher speaking slowly and clearly to a young child learning English.';
const TTS_PER_IP = { max: 120, windowMs: 10 * 60e3 };
const TTS_PER_DAY = 3000; // new (not cached) clips per day
// After Gemini refuses (quota, billing, outage), stop asking it for a while; the page reads with the phone's own voice.
const TTS_PAUSE_MS = 15 * 60e3;
let ttsDown = { until: 0, reason: '' };
export const ttsStatus = (now = Date.now()) => (now < ttsDown.until ? { ok: false, reason: ttsDown.reason } : { ok: true });
const ttsReason = (msg) => (/Gemini 429|quota|billing|prepay|credit|payment/i.test(msg) ? 'quota' : /Gemini 40[03]/.test(msg) ? 'key' : 'error');
const ttsDir = () => path.join(config.dataDir, 'english-tts');

/** Adds a WAV header to raw 16-bit mono PCM. */
export function pcmToWav(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function geminiSpeak(text, voice) {
  const call = (body) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': config.gemini.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  // Current request shape (style in speech_metadata); older API versions want prebuiltVoiceConfig and no metadata.
  let res = await call({
    contents: [{ role: 'user', parts: [{ text, speech_metadata: { style: STYLE } }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: VOICES[voice] } } },
  });
  if (res.status === 400) {
    res = await call({
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES[voice] } } } },
    });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gemini ${res.status} ${String(data.error?.message || '').slice(0, 200)}`);
  const part = data.candidates?.[0]?.content?.parts?.find((x) => x.inlineData?.data);
  if (!part) throw new Error('Gemini: no audio');
  const buf = Buffer.from(part.inlineData.data, 'base64');
  const mime = String(part.inlineData.mimeType || '');
  const usage = data.usageMetadata || {};
  track('gemini', ((usage.promptTokenCount || 0) * 0.5 + (usage.candidatesTokenCount || 0) * 10) / 1e6);
  if (buf.subarray(0, 4).toString() === 'RIFF') return buf;
  const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
  return pcmToWav(buf, rate);
}

const system = (name) => `You are Ollie, a warm, playful owl who helps a young Israeli child (about 6-10, beginner) practise English. The child's name in the app: "${name}". Rules: reply in 1-3 very short, simple English sentences (A1 level), friendly, end with one easy question to keep them talking. If they write Hebrew or makes mistakes, gently show the correct English once, no scolding. Keep everything child-safe; never ask for personal details like address, school, phone or photos; if they raise anything scary or unsafe, kindly suggest they talk to a parent. Use topics like animals, colors, food, family, games. Answer ONLY with JSON, nothing else: {"en":"your English reply","he":"natural Hebrew translation"}.`;

let client, clientKey;
const getClient = () => {
  if (!client || clientKey !== config.ai.apiKey) {
    client = new Anthropic({ apiKey: config.ai.apiKey });
    clientKey = config.ai.apiKey;
  }
  return client;
};

/** Keeps only a short, well-formed chat: user/assistant turns, starting and ending with the child. */
export function cleanChat(messages) {
  if (!Array.isArray(messages)) return null;
  const out = [];
  for (const m of messages.slice(-MAX_TURNS)) {
    const role = m?.role === 'assistant' ? 'assistant' : m?.role === 'user' ? 'user' : null;
    const content = typeof m?.content === 'string' ? m.content.trim().slice(0, MAX_CHARS) : '';
    if (!role || !content) continue;
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += `\n${content}`;
    else out.push({ role, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  if (!out.length || out[out.length - 1].role !== 'user') return null;
  return out;
}

const hits = new Map();
let day = '', dayCount = 0;
/** True when this player (by IP) and the whole game are still under their limits; counts the message. */
export function allow(ip, now = Date.now()) {
  const d = new Date(now).toISOString().slice(0, 10);
  if (d !== day) { day = d; dayCount = 0; }
  if (dayCount >= PER_DAY) return false;
  const list = (hits.get(ip) || []).filter((t) => now - t < PER_IP.windowMs);
  if (list.length >= PER_IP.max) { hits.set(ip, list); return false; }
  list.push(now);
  hits.set(ip, list);
  dayCount++;
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < PER_IP.windowMs)) hits.delete(k);
  return true;
}
export const resetLimits = () => { ttsDown = { until: 0, reason: '' }; hits.clear(); day = ''; dayCount = 0; ttsHits.clear(); ttsDay = ''; ttsCount = 0; };

const ttsHits = new Map();
let ttsDay = '', ttsCount = 0;
function allowTts(ip, now = Date.now()) {
  const d = new Date(now).toISOString().slice(0, 10);
  if (d !== ttsDay) { ttsDay = d; ttsCount = 0; }
  if (ttsCount >= TTS_PER_DAY) return false;
  const list = (ttsHits.get(ip) || []).filter((t) => now - t < TTS_PER_IP.windowMs);
  if (list.length >= TTS_PER_IP.max) { ttsHits.set(ip, list); return false; }
  list.push(now); ttsHits.set(ip, list); ttsCount++;
  if (ttsHits.size > 5000) for (const [k, v] of ttsHits) if (!v.some((t) => now - t < TTS_PER_IP.windowMs)) ttsHits.delete(k);
  return true;
}
/** Only short English text: letters, digits, spaces and simple punctuation. */
export const cleanSpeech = (t) => String(t || '').replace(/[^A-Za-z0-9 ,.!?'’-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);

export function englishRouter({ ask, speak } = {}) {
  const r = express.Router();
  // The iPhone app runs the page from its own files and calls these APIs.
  const APP_ORIGINS = new Set(['capacitor://localhost', 'ionic://localhost', 'app://localhost', 'null']);
  r.use('/api', (req, res, next) => {
    const origin = req.get('origin');
    if (origin && APP_ORIGINS.has(origin)) {
      res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' });
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  r.get('/api/tts/status', (_req, res) => res.set('Cache-Control', 'no-store').json(ttsStatus()));

  r.get('/api/tts', async (req, res) => {
    const voice = Object.hasOwn(VOICES, req.query.voice) ? req.query.voice : 'female';
    const text = cleanSpeech(req.query.text);
    if (!text) return res.status(400).end();
    const file = path.join(ttsDir(), VOICES[voice], `${crypto.createHash('sha1').update(text.toLowerCase()).digest('hex')}.wav`);
    // sendFile answers Range requests (206), which iPhone Safari needs before it will play audio.
    const send = () => res.sendFile(file, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'public, max-age=31536000, immutable' } });
    if (fs.existsSync(file)) return send();
    if (!speak && !config.gemini.apiKey) return res.status(503).json({ error: 'unavailable', reason: 'key' });
    if (!ttsStatus().ok) return res.status(503).json({ error: 'unavailable', reason: ttsDown.reason });
    if (!allowTts(req.ip || '')) return res.status(429).end();
    try {
      const wav = await (speak || geminiSpeak)(text, voice);
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, wav);
      send();
    } catch (e) {
      console.error('english tts failed', e.message);
      const reason = ttsReason(e.message);
      ttsDown = { until: Date.now() + TTS_PAUSE_MS, reason };
      res.status(502).json({ error: 'failed', reason });
    }
  });

  r.post('/api/ollie', express.json({ limit: '8kb' }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const messages = cleanChat(req.body?.messages);
    if (!messages) return res.status(400).json({ error: 'bad_request' });
    if (!ask && !config.ai.apiKey) return res.status(503).json({ error: 'unavailable' });
    if (!allow(req.ip || '')) return res.status(429).json({ error: 'rate_limited' });
    const name = String(req.body?.name || '').replace(/["\n\r]/g, '').trim().slice(0, 20) || 'friend';
    try {
      const reply = await (ask || askClaude)(system(name), messages);
      res.json(reply);
    } catch (e) {
      console.error('ollie failed', e.message);
      res.status(502).json({ error: 'failed' });
    }
  });
  r.use(express.static(ASSETS, { maxAge: 0 }));
  return r;
}

async function askClaude(sys, messages) {
  const res = await runAs('english-game', () => getClient().messages.create({
    model: OLLIE_MODEL,
    max_tokens: 400,
    system: sys,
    messages,
  }));
  trackClaude(res);
  if (res.stop_reason === 'refusal') return { en: "Let's talk about something else! What is your favorite animal?", he: 'בואי נדבר על משהו אחר! מה החיה האהובה עלייך?' };
  const text = res.content.find((b) => b.type === 'text')?.text || '';
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    return { en: String(j.en || '').slice(0, 600), he: String(j.he || '').slice(0, 600) };
  } catch {
    return { en: text.slice(0, 600), he: '' };
  }
}
