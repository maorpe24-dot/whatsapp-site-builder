import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-welcome-'));
process.env.ADMIN_PASSWORD = 'pw';

const db = await import('../src/db.js');
const { config } = await import('../src/config.js');
const { alertNewContact } = await import('../src/bot.js');
const { createApp } = await import('../src/server.js');
const { firstName, welcomeText, welcomeLink, welcomeOnTap } = await import('../src/welcome.js');

const LEAD = '972501110001';
before(() => { db.openDb(':memory:'); });

test('the welcome uses a real first name only, and the site when there is one', () => {
  assert.equal(firstName('דנה כהן'), 'דנה');
  for (const n of ['🌸', '.', '0501234567', '', null]) assert.equal(firstName(n), '');
  assert.match(welcomeText({ name: 'דנה כהן' }), /^היי דנה 👋 ברוכים הבאים ל-SiteUp![\s\S]*איזה עסק יש לך\?$/);
  assert.match(welcomeText({ siteUrl: 'https://x.siteup.co.il' }), /^היי 👋[\s\S]*https:\/\/x\.siteup\.co\.il\n/);
});

test('the alert link opens the owner\'s WhatsApp with the welcome ready, once per contact', async () => {
  const texts = [];
  const io = { sendText: async (_to, t) => { texts.push(t); } };
  const server = createApp({ io }).listen(0);
  config.admin.whatsapp = '972500000001'; // createApp loads saved settings over it
  try {
    db.getUser(LEAD);
    db.setUserName(LEAD, 'דנה כהן');
    await alertNewContact(io, { from: LEAD, name: 'דנה כהן', type: 'text', text: 'היי' });
    assert.ok(texts[0].includes(welcomeLink(LEAD)));

    const base = `http://localhost:${server.address().port}`;
    const open = (p, ua = 'Mozilla/5.0') => fetch(base + p, { redirect: 'manual', headers: { 'user-agent': ua } });
    const link = new URL(welcomeLink(LEAD)).pathname;
    assert.equal((await open(`/w/${LEAD}/000000000000`)).status, 404); // can't be guessed from the number
    assert.equal((await open(link, 'WhatsApp/2.23')).status, 204); // the preview doesn't use up the welcome
    const to = new URL((await open(link)).headers.get('location'));
    assert.equal(to.origin + to.pathname, `https://wa.me/${LEAD}`);
    assert.equal(to.searchParams.get('text'), welcomeText({ name: 'דנה' }));
    // later, in the middle of the conversation: just the chat
    db.setSetting(`welcomed:${LEAD}`, new Date(Date.now() - 2 * 3600e3).toISOString());
    assert.equal((await open(link)).headers.get('location'), `https://wa.me/${LEAD}`);

    // the admin has the same button on the contact's page
    const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
    const page = await (await fetch(`${base}/admin/journey/${LEAD}`, { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })).text();
    assert.ok(page.includes(`https://wa.me/${LEAD}?text=${encodeURIComponent(welcomeText({ name: 'דנה' })).slice(0, 60)}`));
  } finally { server.closeAllConnections(); server.close(); }
});

test('someone who asked to be removed gets no ready message', () => {
  db.setSetting('optout:972501110002', 'x');
  assert.equal(welcomeOnTap('972501110002'), false);
});
