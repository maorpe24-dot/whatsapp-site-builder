import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { config, sitesDir, siteUrl } from './config.js';
import * as db from './db.js';
import { handleIncoming, onApproved } from './bot.js';
import { whatsappIO, verifySignature, parseWebhook } from './whatsapp.js';
import { registerDomain, checkDomains } from './domains.js';
import { adminPage, simulatorPage, setupPage } from './pages.js';

export function createApp({ io = whatsappIO } = {}) {
  const app = express();
  app.set('trust proxy', true);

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
    res.redirect('/admin');
  });

  const adminAuth = (req, res, next) => {
    if (!hasAdminPassword()) return res.redirect('/setup');
    const [user, ...rest] = Buffer.from((req.get('authorization') || '').replace(/^Basic /, ''), 'base64').toString().split(':');
    const ok = user === config.admin.user && checkPassword(rest.join(':'));
    if (ok) return next();
    res.set('WWW-Authenticate', 'Basic realm="admin"').status(401).send('Login required');
  };

  app.get('/admin', adminAuth, (req, res) => res.send(adminPage({ sites: db.listSites(), users: db.listUsers(), siteUrl, msg: req.query.msg, requireApproval: config.requireApproval, webhookUrl: `${config.publicUrl}/webhook`, verifyToken: config.whatsapp.verifyToken, whatsappReady: !!config.whatsapp.token })));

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

  app.get('/', (req, res) => res.send('<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><title>בונה אתרים בוואטסאפ</title><body style="font-family:system-ui;text-align:center;padding:60px"><h1>אתר לעסק שלך, ישר מהוואטסאפ</h1><p>שלחו לנו הודעה ונבנה לכם אתר תוך דקות.</p></body></html>'));
  app.get('/healthz', (req, res) => res.send('ok'));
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
