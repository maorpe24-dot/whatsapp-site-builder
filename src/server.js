import { privacyPage, termsPage, dataDeletionPage } from './legal.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { config, sitesDir, siteUrl, EDITABLE, applySettings, getConfigValue } from './config.js';
import * as db from './db.js';
import { handleIncoming, onApproved } from './bot.js';
import { whatsappIO, verifySignature, parseWebhook, parseStatuses, failReason, checkWhatsApp, connectNumber } from './whatsapp.js';
import { registerDomain, checkDomains } from './domains.js';
import { writeSite, renderSite, savePhotos } from './generator.js';
import { editorPage, checkToken, sanitizeEdit } from './editor.js';
import { geminiOn, generateImage, sitePhotoPrompt, SCENES, DEFAULT_IMAGE_MODEL } from './gemini.js';
import { editSitePhoto, photoEditOn, studioOn, availableStyles } from './photoedit.js';
import { addStockPhotos, stockOn, planFor, searchStock } from './stock.js';
import { adminPage, simulatorPage, setupPage, loginPage, settingsPage } from './pages.js';

export function createApp({ io = whatsappIO } = {}) {
  const app = express();
  app.set('trust proxy', true);
  applySettings(db.settingsWithPrefix('cfg:'));

  // ---------- serve customer sites by Host header ----------
  app.use((req, res, next) => {
    const host = req.hostname?.toLowerCase().replace(/^www\./, '');
    if (!host || host === config.baseDomain || host === 'localhost') return next();
    let slug = null;
    if (host.endsWith(`.${config.baseDomain}`)) slug = host.slice(0, -config.baseDomain.length - 1);
    else slug = db.getSiteByDomain(host)?.slug;
    if (!slug || !db.getSiteBySlug(slug)) return next(); // internal host (e.g. Caddy calling /caddy/ask)
    return express.static(path.join(sitesDir(), slug), { maxAge: '1h' })(req, res, () => res.status(404).send('Not found'));
  });

  // Preview path that works without DNS: /s/<slug>/
  app.use('/s/:slug', (req, res, next) => {
    const { slug } = req.params;
    if (!/^[a-z0-9-]+$/.test(slug)) return res.status(404).end();
    if (req.originalUrl === `/s/${slug}`) return res.redirect(301, `/s/${slug}/`);
    return express.static(path.join(sitesDir(), slug))(req, res, next);
  });

  // ---------- WhatsApp webhook ----------
  app.get('/webhook', (req, res) => {
    if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === config.whatsapp.verifyToken) {
      return res.status(200).send(req.query['hub.challenge']);
    }
    return res.sendStatus(403);
  });

  app.post('/webhook', express.json({ limit: '2mb', verify: (req, _res, buf) => { req.rawBody = buf; } }), (req, res) => {
    if (!verifySignature(req.rawBody, req.get('x-hub-signature-256'))) return res.sendStatus(401);
    res.sendStatus(200); // answer Meta fast, work in the background
    for (const msg of parseWebhook(req.body)) {
      if (db.markProcessed(msg.id)) handleIncoming(msg, io);
    }
    // Remember the latest delivery report per customer, so the admin sees failed messages.
    for (const st of parseStatuses(req.body)) {
      if (!st.to) continue;
      const rec = { status: st.status, at: new Date().toISOString() };
      if (st.status === 'failed') { rec.reason = failReason(st.code, st.error); console.error('WhatsApp delivery failed', st.to, st.code, st.error); }
      db.setSetting(`delivery:${st.to}`, JSON.stringify(rec));
    }
  });

  // ---------- Caddy on-demand TLS: only issue certs for domains we host ----------
  app.get('/caddy/ask', (req, res) => {
    const d = String(req.query.domain || '').toLowerCase();
    const bare = d.replace(/^www\./, '');
    if (bare === config.baseDomain) return res.sendStatus(200);
    if (bare.endsWith(`.${config.baseDomain}`) && db.getSiteBySlug(bare.slice(0, -config.baseDomain.length - 1))) return res.sendStatus(200);
    const site = db.getSiteByDomain(bare);
    if (site && site.domain_status === 'active') return res.sendStatus(200);
    return res.sendStatus(404);
  });

  // ---------- admin ----------
  // First run: if no admin password is configured, the owner sets one at /setup (stored hashed).
  const hasAdminPassword = () => !!(config.admin.password || db.getSetting('admin_password_hash'));
  const checkPassword = (pass) => {
    if (config.admin.password) return safeEq(pass, config.admin.password);
    const stored = db.getSetting('admin_password_hash');
    if (!stored) return false;
    const [salt, hash] = stored.split(':');
    return safeEq(crypto.scryptSync(pass, salt, 32).toString('hex'), hash);
  };

  // Admin session: a signed cookie, so login works in any browser (no Basic-auth popup needed).
  const COOKIE = 'sb_admin';
  const SESSION_DAYS = 30;
  const sessionSecret = () => {
    let secret = db.getSetting('session_secret');
    if (!secret) { secret = crypto.randomBytes(32).toString('hex'); db.setSetting('session_secret', secret); }
    // Changing the password invalidates old sessions.
    return secret + (db.getSetting('admin_password_hash') || config.admin.password);
  };
  const sign = (v) => crypto.createHmac('sha256', sessionSecret()).update(v).digest('hex');
  const makeSession = () => { const exp = String(Date.now() + SESSION_DAYS * 864e5); return `${exp}.${sign(exp)}`; };
  const validSession = (req) => {
    const raw = (req.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (!raw) return false;
    const [exp, mac] = raw.split('.');
    return !!mac && Number(exp) > Date.now() && safeEq(mac, sign(exp));
  };
  const setSession = (req, res) => res.set('Set-Cookie',
    `${COOKIE}=${makeSession()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${req.secure ? '; Secure' : ''}`);

  app.get('/setup', (req, res) => {
    if (hasAdminPassword()) return res.redirect('/admin');
    res.send(setupPage());
  });
  app.post('/setup', express.urlencoded({ extended: false }), (req, res) => {
    if (hasAdminPassword()) return res.redirect('/admin');
    const pass = String(req.body.password || '');
    if (pass.length < 10 || pass !== req.body.password2) return res.send(setupPage('הסיסמה צריכה להיות לפחות 10 תווים, ושתי הסיסמאות צריכות להיות זהות.'));
    const salt = crypto.randomBytes(16).toString('hex');
    db.setSetting('admin_password_hash', `${salt}:${crypto.scryptSync(pass, salt, 32).toString('hex')}`);
    setSession(req, res);
    res.redirect('/admin');
  });

  const failedLogins = new Map(); // ip -> { count, until }
  app.get('/login', (req, res) => {
    if (!hasAdminPassword()) return res.redirect('/setup');
    res.send(loginPage());
  });
  app.post('/login', express.urlencoded({ extended: false }), (req, res) => {
    if (!hasAdminPassword()) return res.redirect('/setup');
    const f = failedLogins.get(req.ip);
    if (f && f.count >= 5 && f.until > Date.now()) return res.status(429).send(loginPage('יותר מדי ניסיונות. נסה שוב בעוד כמה דקות.'));
    if (checkPassword(String(req.body.password || ''))) {
      failedLogins.delete(req.ip);
      setSession(req, res);
      const next = String(req.body.next || '');
      return res.redirect(next.startsWith('/') && !next.startsWith('//') ? next : '/admin');
    }
    failedLogins.set(req.ip, { count: (f?.count || 0) + 1, until: Date.now() + 10 * 60e3 });
    res.status(401).send(loginPage('סיסמה שגויה'));
  });
  app.post('/logout', (req, res) => {
    res.set('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.redirect('/login');
  });

  const adminAuth = (req, res, next) => {
    if (!hasAdminPassword()) return res.redirect('/setup');
    if (validSession(req)) return next();
    // Basic auth still works (scripts, curl).
    const header = req.get('authorization') || '';
    if (header.startsWith('Basic ')) {
      const [user, ...rest] = Buffer.from(header.slice(6), 'base64').toString().split(':');
      if (user === config.admin.user && checkPassword(rest.join(':'))) return next();
    }
    if (req.method === 'GET') return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
    res.status(401).send('Login required');
  };

  // Keys (WhatsApp, Claude, Porkbun) are set here instead of editing .env on the server.
  app.get('/admin/settings', adminAuth, (req, res) => res.send(settingsPage({
    fields: EDITABLE.map((f) => ({ ...f, value: getConfigValue(f.key) })),
    msg: req.query.msg, webhookUrl: `${config.publicUrl}/webhook`, verifyToken: config.whatsapp.verifyToken,
    users: db.listUsers(),
  })));
  app.get('/admin/settings/check', adminAuth, async (req, res) => {
    const { lines } = await checkWhatsApp();
    res.redirect('/admin/settings?msg=' + encodeURIComponent(lines.join('\n')));
  });
  // Connect a newly verified production number: subscribe app to the WABA, register the number
  // (two-step PIN generated and kept on the server), then switch the bot to it.
  app.post('/admin/settings/connect', adminAuth, express.urlencoded({ extended: false }), async (req, res) => {
    const phoneNumberId = String(req.body.phoneNumberId || '').replace(/\D/g, '');
    const wabaId = String(req.body.wabaId || '').replace(/\D/g, '');
    if (!phoneNumberId) return res.redirect('/admin/settings?msg=' + encodeURIComponent('❌ חסר Phone number ID'));
    let pin = db.getSetting('whatsapp_pin');
    if (!pin) { pin = String(crypto.randomInt(0, 1e6)).padStart(6, '0'); db.setSetting('whatsapp_pin', pin); }
    const { ok, lines } = await connectNumber({ phoneNumberId, wabaId, pin });
    if (ok) {
      db.setSetting('cfg:whatsapp.phoneNumberId', phoneNumberId);
      applySettings(db.settingsWithPrefix('cfg:'));
      lines.push('✅ הבוט עובר לעבוד מהמספר החדש.');
    }
    res.redirect('/admin/settings?msg=' + encodeURIComponent(lines.join('\n')));
  });
  // Preview which stock photos the bot would pick for a business type (admin only).
  app.get('/admin/stock-preview', adminAuth, async (req, res) => {
    const q = String(req.query.q || '').slice(0, 80);
    let body = '';
    if (q) {
      try {
        const plan = await planFor(q);
        const found = await searchStock(plan, 6);
        body = `<p>חיפושים: <code dir="ltr">${plan.queries.join(' | ')}</code></p>`
          + (found.length ? found.map((p) => `<figure style="display:inline-block;width:31%;margin:1%"><img src="${p.src}" style="width:100%;border-radius:8px"><figcaption dir="ltr" style="font-size:12px;color:#666">${String(p.text || '').replace(/[<>&"]/g, '')}</figcaption></figure>`).join('') : '<p>לא נמצאו תמונות מתאימות.</p>');
      } catch (e) { body = `<p>❌ ${String(e.message).replace(/[<>&]/g, '')}</p>`; }
    }
    res.send(`<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;max-width:900px;margin:20px auto;padding:0 12px">
<h2>📸 תצוגת תמונות לפי תחום</h2><form><input name="q" value="${q.replace(/"/g, '&quot;')}" placeholder="למשל: נגר"> <button>הצג</button></form>${body}<p><a href="/admin">חזרה</a></p></body></html>`);
  });

  // Test the Gemini (Nano Banana) key: generate one small image and show it.
  app.get('/admin/settings/check-ai', adminAuth, async (req, res) => {
    if (!geminiOn()) return res.redirect('/admin/settings?msg=' + encodeURIComponent('❌ לא הוגדר Gemini API key.'));
    try {
      const t0 = Date.now();
      const { buffer, mime } = await generateImage(sitePhotoPrompt('nail salon manicure', SCENES[2]), { aspectRatio: '4:3' });
      res.send(`<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;max-width:760px;margin:20px auto;padding:0 12px">
<h2>✅ גוגל (Nano Banana) מחובר</h2><p>נוצרה תמונת בדיקה ב-${((Date.now() - t0) / 1000).toFixed(1)} שניות (${config.gemini.model || DEFAULT_IMAGE_MODEL}).</p>
<img src="data:${mime};base64,${buffer.toString('base64')}" style="width:100%;border-radius:10px"><p><a href="/admin/settings">חזרה להגדרות</a></p></body></html>`);
    } catch (e) {
      res.redirect('/admin/settings?msg=' + encodeURIComponent(`❌ יצירת תמונה נכשלה: ${e.message}`));
    }
  });
  app.post('/admin/settings', adminAuth, express.urlencoded({ extended: false }), (req, res) => {
    for (const { key, secret } of EDITABLE) {
      const value = String(req.body[key] ?? '').trim();
      if (req.body[`clear:${key}`]) db.setSetting(`cfg:${key}`, '');
      else if (value || !secret) db.setSetting(`cfg:${key}`, key === 'admin.whatsapp' ? value.replace(/\D/g, '').replace(/^0/, '972') : value);
    }
    applySettings(db.settingsWithPrefix('cfg:'));
    rewriteAllSites();
    res.redirect('/admin/settings?msg=' + encodeURIComponent('ההגדרות נשמרו'));
  });

  app.get('/admin', adminAuth, (req, res) => res.send(adminPage({ sites: db.listSites(), users: db.listUsers().map((u) => ({ ...u, delivery: JSON.parse(db.getSetting(`delivery:${u.phone}`) || 'null') })), siteUrl, msg: req.query.msg, requireApproval: config.requireApproval, webhookUrl: `${config.publicUrl}/webhook`, verifyToken: config.whatsapp.verifyToken, whatsappReady: !!config.whatsapp.token })));

  // Send a free-text WhatsApp message to a customer from the bot number
  // (works inside the 24h window after the customer's last message).
  app.post('/admin/users/message', adminAuth, express.urlencoded({ extended: false }), async (req, res) => {
    const phone = String(req.body.phone || '').replace(/\D/g, '');
    const text = String(req.body.text || '').trim();
    if (!phone || !text) return res.redirect('/admin?msg=' + encodeURIComponent('חסר מספר או טקסט'));
    try {
      await io.sendText(phone, text);
      db.setSetting(`delivery:${phone}`, JSON.stringify({ status: 'accepted', at: new Date().toISOString() }));
      res.redirect('/admin?msg=' + encodeURIComponent(`📤 ההודעה נשלחה למטא עבור +${phone}. אם היא לא תימסר, תופיע ליד הלקוח סיבה (רענן בעוד כמה שניות).`));
    } catch (e) {
      res.redirect('/admin?msg=' + encodeURIComponent(`❌ השליחה נכשלה: ${e.message}. (אפשר לשלוח הודעה חופשית רק עד 24 שעות אחרי ההודעה האחרונה של הלקוח)`));
    }
  });

  // Reset a customer's conversation: their next message starts from the greeting.
  app.post('/admin/users/reset', adminAuth, express.urlencoded({ extended: false }), (req, res) => {
    const phone = String(req.body.phone || '').replace(/\D/g, '');
    if (phone) db.resetUser(phone);
    res.redirect('/admin?msg=' + encodeURIComponent(`השיחה עם +${phone} אופסה. ההודעה הבאה שלו תתחיל מההתחלה.`));
  });

  // Approve / block a customer's number (after they paid).
  app.post('/admin/users', adminAuth, express.urlencoded({ extended: false }), async (req, res) => {
    let phone = String(req.body.phone || '').replace(/\D/g, '');
    if (phone.startsWith('0')) phone = `972${phone.slice(1)}`;
    if (phone.length < 11) return res.redirect('/admin?msg=' + encodeURIComponent('מספר לא תקין'));
    const before = db.findUser(phone);
    const approve = req.body.action !== 'block';
    db.setApproved(phone, approve, req.body.note || null);
    let msg = approve ? `+${phone} אושר` : `+${phone} נחסם`;
    if (approve && !before?.approved) {
      try {
        await onApproved(phone, io);
        msg += ' והלקוח קיבל הודעה בוואטסאפ';
      } catch (e) {
        // Free-form messages only work within 24h of the customer's last message.
        msg += '. לא הצלחתי לשלוח לו הודעה (כנראה עברו 24 שעות מההודעה האחרונה שלו). הוא יכול פשוט לכתוב לבוט ולהתחיל.';
      }
    }
    res.redirect('/admin?msg=' + encodeURIComponent(msg));
  });

  // Deleting moves the site's files to data/deleted-sites (recoverable by hand) and removes it from the DB.
  app.post('/admin/sites/delete', adminAuth, express.urlencoded({ extended: true }), (req, res) => {
    const ids = [].concat(req.body.ids ?? []).map(Number).filter(Boolean);
    const trash = path.join(config.dataDir, 'deleted-sites');
    const names = [];
    for (const id of ids) {
      const site = db.getSite(id);
      if (!site) continue;
      if (site.domain && site.domain_status === 'active' && !req.body.force) { names.push(`${site.business.name} (לא נמחק: יש דומיין פעיל)`); continue; }
      const dir = path.join(sitesDir(), site.slug);
      if (fs.existsSync(dir)) {
        fs.mkdirSync(trash, { recursive: true });
        fs.renameSync(dir, path.join(trash, `${site.slug}-${Date.now()}`));
      }
      db.deleteSite(id);
      names.push(site.business.name);
    }
    const msg = names.length ? `נמחקו: ${names.join(', ')}` : 'לא נבחרו אתרים';
    res.redirect('/admin?msg=' + encodeURIComponent(msg));
  });

  app.post('/admin/sites/:id/domain', adminAuth, express.urlencoded({ extended: false }), async (req, res) => {
    const site = db.getSite(Number(req.params.id));
    if (!site?.domain) return res.redirect('/admin?msg=' + encodeURIComponent('לאתר אין דומיין מבוקש'));
    let msg;
    try {
      if (req.body.action === 'activate') {
        db.updateSite(site.id, { domain_status: 'active' });
        msg = `${site.domain} סומן כפעיל. ודא שרשומת A מפנה לשרת.`;
      } else if (req.body.action === 'quote' || req.body.action === 'register') {
        const [q] = await checkDomains([site.domain]);
        if (!q.available) throw new Error('הדומיין כבר לא פנוי');
        if (req.body.action === 'quote') {
          const r = await registerDomain(site.domain, q.costUsd, { dryRun: true });
          msg = `בדיקה (בלי חיוב): ${site.domain} עולה ${q.costUsd}$. ${r.message || ''}`;
        } else {
          await registerDomain(site.domain, q.costUsd);
          db.updateSite(site.id, { domain_status: 'active' });
          await io.sendText(site.owner_phone, `🎉 הדומיין שלך פעיל! האתר זמין עכשיו בכתובת https://${site.domain}\n(ייתכן שייקח עד שעה עד שיעבוד בכל מקום)`).catch(() => {});
          msg = `${site.domain} נרשם והופעל`;
        }
      } else if (req.body.action === 'cancel') {
        db.updateSite(site.id, { domain: null, domain_status: null, domain_price_ils: null });
        msg = 'בקשת הדומיין בוטלה';
      }
    } catch (e) {
      msg = `שגיאה: ${e.message}`;
    }
    res.redirect('/admin?msg=' + encodeURIComponent(msg || ''));
  });

  // ---------- chat simulator (test the bot without Meta) ----------
  if (config.enableSimulator) {
    app.get('/sim', adminAuth, (req, res) => res.send(simulatorPage()));
    app.post('/sim/send', adminAuth, express.json({ limit: '15mb' }), async (req, res) => {
      const out = [];
      const simIO = {
        sendText: async (to, text) => { if (to === req.body.from) out.push({ text }); },
        sendButtons: async (to, text, buttons) => { if (to === req.body.from) out.push({ text, buttons }); },
        fetchMedia: async () => { throw new Error('no media in simulator'); },
      };
      const msg = { id: crypto.randomUUID(), from: String(req.body.from || '972500000000'), name: req.body.name, type: 'text', text: req.body.text || '' };
      if (req.body.buttonId) Object.assign(msg, { type: 'button', buttonId: req.body.buttonId });
      if (req.body.image) {
        const [, mime, b64] = /^data:([^;]+);base64,(.*)$/.exec(req.body.image) || [];
        if (b64) Object.assign(msg, { type: 'image', media: { buffer: Buffer.from(b64, 'base64'), mime } });
      }
      await handleIncoming(msg, simIO, { ackDelayMs: 0 });
      res.json(out);
    });
  }

  // ---------- online editor for customers (private link with a token) ----------
  const editSite = (req, res) => {
    const site = db.getSiteBySlug(req.params.slug);
    const token = req.query.t ?? req.body?.t;
    if (!site || !checkToken(site, token)) { res.status(403).send('הקישור לא תקין. בקש קישור חדש מהבוט: כתוב "ערוך".'); return null; }
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex');
    return site;
  };
  app.get('/edit/:slug', (req, res) => {
    const site = editSite(req, res);
    if (site) res.send(editorPage(site, req.query.t, { enhance: photoEditOn(), studio: studioOn(), stock: stockOn(), styles: availableStyles() }));
  });
  app.post('/edit/:slug/preview', express.json({ limit: '1mb' }), (req, res) => {
    const site = editSite(req, res);
    if (!site) return;
    const next = sanitizeEdit(site, req.body.data);
    res.type('html').send(renderSite(next, { baseHref: `/s/${site.slug}/` }));
  });
  app.post('/edit/:slug/photo', express.json({ limit: '15mb' }), async (req, res) => {
    const site = editSite(req, res);
    if (!site) return;
    const [, mime, b64] = /^data:(image\/[\w+.-]+);base64,(.*)$/s.exec(String(req.body.image || '')) || [];
    if (!b64) return res.status(400).json({ error: 'bad image' });
    const [name] = await savePhotos(site.slug, [{ buffer: Buffer.from(b64, 'base64'), mime }], 1000 + crypto.randomInt(1e6));
    res.json({ name });
  });
  // Adds 3 matching stock photos to the site's folder; the editor puts them in the gallery (saved on publish).
  app.post('/edit/:slug/stock', express.json({ limit: '10kb' }), async (req, res) => {
    const site = editSite(req, res);
    if (!site) return;
    if (!stockOn()) return res.status(400).json({ error: 'off' });
    const have = (site.content.stock || []).map((x) => x.id);
    if (have.length >= 30) return res.status(429).json({ error: 'limit' });
    try {
      const more = await addStockPhotos(site.slug, site.business.category, 3, { skipIds: have });
      if (more.length) db.updateSite(site.id, { content: { ...site.content, stock: [...(site.content.stock || []), ...more] } });
      res.json({ names: more.map((x) => x.file) });
    } catch (e) {
      console.error('stock failed', e.message);
      res.status(502).json({ error: 'failed' });
    }
  });
  app.post('/edit/:slug/enhance', express.json({ limit: '10kb' }), async (req, res) => {
    const site = editSite(req, res);
    if (!site) return;
    const style = ['studio', 'ai', 'white'].includes(req.body.style) ? req.body.style : 'white';
    if (!availableStyles().includes(style)) return res.status(400).json({ error: 'off' });
    const photo = String(req.body.photo || '');
    if (!/^[\w.-]+$/.test(photo) || !fs.existsSync(path.join(sitesDir(), site.slug, 'img', photo))) return res.status(400).json({ error: 'bad photo' });
    try {
      res.json({ name: await editSitePhoto(site, photo, style) });
    } catch (e) {
      console.error('photo edit failed', e.message);
      res.status(e.message === 'limit' ? 429 : 502).json({ error: e.message === 'limit' ? 'limit' : 'failed' });
    }
  });
  app.post('/edit/:slug/save', express.json({ limit: '1mb' }), async (req, res) => {
    const site = editSite(req, res);
    if (!site) return;
    const updated = db.updateSite(site.id, sanitizeEdit(site, req.body.data));
    writeSite(updated);
    res.json({ ok: true, url: siteUrl(updated) });
    io.sendText(site.owner_phone, `✅ השינויים שעשית בעורך פורסמו באתר:\n${siteUrl(updated)}`).catch(() => {});
  });

  // Re-render every site with the current code/settings (new footer, design fixes, etc.).
  function rewriteAllSites() {
    for (const site of db.listSites()) {
      try { writeSite(site); } catch (e) { console.error('rewrite failed', site.slug, e.message); }
    }
  }
  rewriteAllSites();

  app.get('/', (req, res) => res.send('<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><title>בונה אתרים בוואטסאפ</title><body style="font-family:system-ui;text-align:center;padding:60px"><h1>אתר לעסק שלך, ישר מהוואטסאפ</h1><p>שלחו לנו הודעה ונבנה לכם אתר תוך דקות.</p><p style="margin-top:40px;font-size:.9rem"><a href="/privacy">מדיניות פרטיות</a> · <a href="/terms">תנאי שימוש</a> · <a href="/data-deletion">מחיקת מידע</a></p></body></html>'));
  app.get('/healthz', (req, res) => res.send('ok'));
  app.get('/privacy', (req, res) => res.send(privacyPage()));
  app.get('/terms', (req, res) => res.send(termsPage()));
  app.get('/data-deletion', (req, res) => res.send(dataDeletionPage()));
  return app;
}

function safeEq(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  db.openDb();
  fs.mkdirSync(sitesDir(), { recursive: true });
  if (!config.admin.password && !db.getSetting('admin_password_hash')) console.warn(`⚠️  No admin password yet: open ${config.publicUrl}/setup to set one.`);
  if (!config.whatsapp.token) console.warn('ℹ️  WhatsApp is not configured. Use the simulator at /sim to test.');
  createApp().listen(config.port, () => console.log(`site-bot listening on :${config.port}`));
}
