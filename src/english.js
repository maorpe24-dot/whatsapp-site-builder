import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { runAs, trackClaude } from './costs.js';

/**
 * "אנגלית בכיף": kids' English game served at /english, plus Ollie, a small AI chat buddy.
 * The Claude API key stays on the server; the page only sends the short chat.
 */
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'english');
export const OLLIE_MODEL = 'claude-haiku-5-5';
const PER_IP = { max: 40, windowMs: 10 * 60e3 }; // messages per player per 10 minutes
const PER_DAY = 1500; // messages for everyone, per day (a hard cap on cost)
const MAX_TURNS = 12, MAX_CHARS = 300;

const system = (name) => `You are Ollie, a warm, playful owl who helps a young Israeli girl (about 6-10, beginner) practise English. Her name in the app: "${name}". Rules: reply in 1-3 very short, simple English sentences (A1 level), friendly, end with one easy question to keep her talking. If she writes Hebrew or makes mistakes, gently show the correct English once, no scolding. Keep everything child-safe; never ask for personal details like address, school, phone or photos; if she raises anything scary or unsafe, kindly suggest she talk to a parent. Use topics like animals, colors, food, family, games. Answer ONLY with JSON, nothing else: {"en":"your English reply","he":"natural Hebrew translation"}.`;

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
export const resetLimits = () => { hits.clear(); day = ''; dayCount = 0; };

export function englishRouter({ ask } = {}) {
  const r = express.Router();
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
