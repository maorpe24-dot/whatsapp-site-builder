import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-leadmsg-'));
const db = await import('../src/db.js');
const { config } = await import('../src/config.js');
const { noteOwnerMessage } = await import('../src/ownerAlert.js');
const { transcribe, readVoice, queueLeadLine, flushLead, pendingLeads, voiceFile, leadDigest } = await import('../src/leadMessages.js');
const { handleIncoming } = await import('../src/bot.js');

const OWNER = '972500000001';
before(() => {
  db.openDb(':memory:');
  config.admin.whatsapp = OWNER;
  config.requireApproval = true;
  config.gemini.apiKey = 'test-key';
});

const geminiOk = (text) => async (url, opts) => {
  geminiOk.last = { url, body: JSON.parse(opts.body) };
  return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 } }) };
};

function fakeIO() {
  const sent = [];
  return {
    sent,
    sendText: async (to, text) => { sent.push({ to, text }); },
    sendButtons: async (to, text, buttons) => { sent.push({ to, text, buttons }); },
    sendImageButtons: async (to, link, text, buttons) => { sent.push({ to, text, buttons }); },
    sendList: async (to, text) => { sent.push({ to, text }); },
    sendTemplate: async (to, name, lang, params) => { sent.push({ to, template: name, params }); },
    fetchMedia: async () => ({ buffer: Buffer.from('OggS-fake'), mime: 'audio/ogg; codecs=opus' }),
    uploadMedia: async () => 'media-123',
    sendAudio: async (to, id) => { sent.push({ to, audio: id }); },
  };
}

test('transcribe sends the recording to Gemini and returns the text (Arabic + Hebrew translation)', async () => {
  const out = await transcribe({ buffer: Buffer.from('x'), mime: 'audio/ogg; codecs=opus' }, geminiOk('مرحبا بدي موقع\nתרגום: שלום, אני רוצה אתר'));
  assert.match(out, /بدي موقع/);
  assert.match(out, /תרגום:/);
  assert.match(geminiOk.last.url, /gemini-flash-latest:generateContent/);
  assert.equal(geminiOk.last.body.contents[0].parts[0].inlineData.mimeType, 'audio/ogg');
});

test('transcribe returns empty (never throws) when Gemini fails or there is no key', async () => {
  assert.equal(await transcribe({ buffer: Buffer.from('x') }, async () => ({ ok: false, status: 404, json: async () => ({ error: { message: 'no model' } }) })), '');
  const key = config.gemini.apiKey; config.gemini.apiKey = '';
  assert.equal(await transcribe({ buffer: Buffer.from('x') }, geminiOk('x')), '');
  config.gemini.apiKey = key;
});

test('a voice message is saved on the server with a link the owner can open', async () => {
  const v = await readVoice(fakeIO(), { from: '972500000009', type: 'audio', mediaId: 'm1' }, geminiOk('שלום'));
  assert.match(v.line, /🎤 הודעה קולית:\nשלום/);
  const name = v.listen.split('/admin/voice/')[1];
  assert.ok(fs.existsSync(voiceFile(name)));
  assert.equal(voiceFile('../../etc/passwd'), null);
  assert.equal(await readVoice(fakeIO(), { from: '1', type: 'text', text: 'hi' }), null);
});

test('messages typed while building are sent to the owner as one summary, with the recording', async () => {
  const io = fakeIO();
  noteOwnerMessage(OWNER); // owner wrote to the bot today: plain messages + audio allowed
  queueLeadLine(io, { phone: '972500000010', name: 'أبو خليل', state: 'ask_name' }, '"مخبز أبو خليل"');
  queueLeadLine(io, { phone: '972500000010', state: 'ask_category' }, '🎤 הודעה קולית:\nשלום', { buffer: Buffer.from('a'), mime: 'audio/ogg' });
  assert.equal(io.sent.length, 0); // waits for the lead to go quiet
  await flushLead(io, '972500000010');
  assert.equal(io.sent.length, 2);
  assert.match(io.sent[0].text, /ליד כתב לבוט/);
  assert.match(io.sent[0].text, /\[שם העסק\]: "مخبز أبو خليل"/);
  assert.match(io.sent[0].text, /\[תחום העסק\]: 🎤 הודעה קולית/);
  assert.match(io.sent[0].text, /wa\.me\/972500000010/);
  assert.deepEqual(io.sent[1], { to: OWNER, audio: 'media-123' });
  assert.equal(pendingLeads().size, 0);
});

test('bot: a lead answering the build questions is queued for the owner; the first message and buttons are not', async () => {
  const io = fakeIO();
  const from = '972500000011';
  leadDigest.delayMs = 60_000;
  await handleIncoming({ from, name: 'سيف', type: 'text', text: 'مرحبا' }, io, { ackDelayMs: 0 }); // first message: has its own alert
  assert.equal(pendingLeads().has(from), false);
  await handleIncoming({ from, name: 'سيف', type: 'text', text: 'مخبز سيف' }, io, { ackDelayMs: 0 });
  assert.equal(pendingLeads().get(from).lines.length, 1);
  await handleIncoming({ from, type: 'button', buttonId: 'examples' }, io, { ackDelayMs: 0 });
  assert.equal(pendingLeads().get(from).lines.length, 1);
  io.sent.length = 0;
  await flushLead(io, from);
  assert.match(io.sent.find((m) => m.to === OWNER).text, /مخبز سيف/);
});
