import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.js';
import { describeProduct } from './ai.js';
import { callbackUrl, connection, getProduct, hasKeys } from './aliexpress.js';

/**
 * Trendsloop: products the owner adds from an AliExpress link, in /admin/trendsloop/products.
 * The server reads the page's own title and main photo, takes the price from the link (or from what the owner typed),
 * and Claude writes the English and Hebrew texts. The price is the cost plus 30%.
 * With the official AliExpress connection (aliexpress.js) the link is enough: all choices, prices, photos and shipping come from there.
 * Without it AliExpress shows our server only the title and main photo, so a product whose choices we didn't see waits for the owner.
 * A product that can't simply be sold (electrical safety standard, medical, a brand copy...) is kept off the site
 * until the owner says he has the approval. Everything is one JSON file in DATA_DIR; photos sit with the other store photos.
 */
export const MARKUP = 1.3;
export const CATEGORIES = ['jewelry', 'bags', 'hair', 'beauty', 'cozy', 'more', 'smart'];
const CAT_HE = { jewelry: 'תכשיטים', bags: 'תיקים ומשקפיים', hair: 'שיער', beauty: 'יופי', cozy: 'חם ונעים', more: 'לבית ועוד', smart: 'מפסקי WiFi ושקעים' };
const MAX_HTML = 4e6, MAX_IMG = 15e6;

const file = () => path.join(config.dataDir, 'trendsloop-products.json');
const origFile = (name) => path.join(config.dataDir, 'trendsloop-img', 'orig', name);
const NONE = [];
let cache = { at: -1, list: [] };
export function listAdded() {
  let at = 0;
  try { at = fs.statSync(file()).mtimeMs; } catch { return NONE; }
  if (at !== cache.at) cache = { at, list: JSON.parse(fs.readFileSync(file(), 'utf8')) };
  return cache.list;
}
function save(list) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const tmp = `${file()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list));
  fs.renameSync(tmp, file());
  cache = { at: -1, list: [] };
}
export const putAdded = (item) => save([item, ...listAdded().filter((x) => x.id !== item.id)]);
export const liveAdded = () => listAdded().filter((x) => x.status === 'live');
export const findAdded = (h) => liveAdded().find((x) => x.p.h === h);
export const isAddedPhoto = (name) => /^add-\d{6,20}-\d{1,2}\.jpg$/.test(name);

// ---------- reading what the owner pasted ----------
const under = (host, ...tails) => tails.some((t) => host === t || host.endsWith(`.${t}`));
const isAli = (u) => u.protocol === 'https:' && under(u.hostname, 'aliexpress.com', 'aliexpress.us', 'aliexpress.ru');
const isAliPhoto = (u) => u.protocol === 'https:' && under(u.hostname, 'alicdn.com', 'aliexpress-media.com');
const itemOf = (u) => u.pathname.match(/\/(?:item|i)\/(?:[^/]*\/)?(\d{6,20})\.html/)?.[1] || (/^\d{6,20}$/.test(u.searchParams.get('productId') || '') ? u.searchParams.get('productId') : null);

const CUR = [[/₪|ILS|NIS|ש["״]?ח/i, 'ILS'], [/\$|USD/i, 'USD']];
/** "₪54.87", "US $4.20", "ILS 1,234.50" -> { amount, currency }. Other currencies are not guessed. */
export function readPrice(text) {
  for (const [re, currency] of CUR) {
    const c = re.source, m = new RegExp(`(?:${c})\\s*([\\d][\\d,]*(?:\\.\\d{1,2})?)|([\\d][\\d,]*(?:\\.\\d{1,2})?)\\s*(?:${c})`, 'i').exec(String(text));
    const amount = m && Number((m[1] || m[2]).replace(/,/g, ''));
    if (amount > 0) return { amount, currency };
  }
  return null;
}
/** AliExpress links often carry the price the buyer saw: pdp_npi=6@dis!ILS!93.40!51.79!... (list price, then sale price). */
export function priceInLink(u) {
  const parts = (u.searchParams.get('pdp_npi') || '').split('!');
  if (!['ILS', 'USD'].includes(parts[1])) return null;
  const n = (s) => Number(String(s || '').replace(/[^\d.]/g, ''));
  const amount = n(parts[3]) || n(parts[2]);
  return amount > 0 ? { amount, currency: parts[1] } : null;
}
export function readPaste(text) {
  const link = String(text || '').match(/https?:\/\/[^\s"'<>]+/)?.[0];
  if (!link) return null;
  let u; try { u = new URL(link.replace(/^http:/, 'https:')); } catch { return null; }
  return isAli(u) ? { url: u, price: readPrice(String(text).replace(link, ' ')) } : null;
}

const HEAD = { 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html' };
/** Follows a short link step by step, so we never leave AliExpress. Returns the item number, title, photo and any price seen on the way. */
export async function readItem(start, get = fetch) {
  let u = start, id = itemOf(u), price = priceInLink(u), html = '';
  for (let hop = 0; hop < 8; hop++) {
    const res = await get(u.href, { redirect: 'manual', headers: HEAD, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!res) break;
    const to = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (to) {
      const next = new URL(to, u);
      if (next.protocol === 'http:') next.protocol = 'https:';
      if (!isAli(next)) break;
      u = next; id ||= itemOf(u); price ||= priceInLink(u);
      continue;
    }
    if (res.ok) html = (await res.text()).slice(0, MAX_HTML);
    break;
  }
  id ||= html.match(/og:url"[^>]+\/item\/(\d{6,20})\.html/)?.[1] || null;
  const meta = (p) => (html.match(new RegExp(`property="og:${p}"\\s+content="([^"]*)"`))?.[1] || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const title = meta('title').replace(/\s*[-|]\s*AliExpress.*$/i, '').trim();
  let photo = null;
  try { const p = new URL(meta('image').replace(/^\/\//, 'https://')); if (isAliPhoto(p)) photo = p.href; } catch {}
  return { id, title: /^aliexpress/i.test(title) ? '' : title, photo, price };
}

// ---------- price ----------
/** Cost + 30%, up to the next .99, in US cents. The shekel price comes from it (see unitPrice). */
export function sellPrice({ amount, currency }, rate) {
  const usd = (currency === 'ILS' ? amount / rate : amount) * 100 * MARKUP;
  return Math.ceil((usd - 99 - 1e-6) / 100) * 100 + 99;
}

export async function keepPhoto(name, buf) {
  if (!buf.length || buf.length > MAX_IMG) throw new Error('photo size');
  const out = await sharp(buf).rotate().resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 88 }).toBuffer();
  fs.mkdirSync(path.dirname(origFile(name)), { recursive: true });
  fs.writeFileSync(origFile(name), out);
  // A product that is added again can have new photos: drop the resized copies of the old one.
  for (const w of [160, 200, 500, 700, 1000]) fs.rmSync(path.join(config.dataDir, 'trendsloop-img', String(w), `${name}.webp`), { force: true });
  return out;
}

// Wired or plugged into the mains: held even if Claude let it pass.
const MAINS = /\b(wall|light|touch|smart|dimmer|curtain|boiler|wi-?fi)\b.*\bswitch(es)?\b|\b(socket|outlet|power strip|extension cord|circuit breaker|adapter plug|wall charger)s?\b|מפסק|שקע חשמל|מתג (תאורה|קיר|מגע|חכם)/i;
const MAX_COMBOS = 200;
/** All combinations of the groups, each at its own cost. One whose price wasn't in a screenshot gets the highest known cost, so it never sells at a loss. */
export function variants(groups, prices, cost, rate) {
  const ils = (c) => (c.currency === 'ILS' ? c.amount : c.amount * rate);
  const seen = new Map(prices.filter((p) => p.amount > 0).map((p) => [p.picks.join('/'), { amount: p.amount, currency: p.currency }]));
  const known = [...seen.values(), ...(cost ? [cost] : [])];
  if (!known.length) return null;
  const top = known.reduce((a, b) => (ils(b) > ils(a) ? b : a));
  const combos = groups.reduce((all, g) => all.flatMap((c) => g.values.map((v) => [...c, v.en])), [[]]);
  if (combos.length > MAX_COMBOS) return null;
  const v = combos.map((c) => [c, sellPrice(groups.length ? seen.get(c.join('/')) || top : cost || top, rate) / 100, 0, 1]);
  return { v, top: groups.length ? top : cost || top, guessed: groups.length ? combos.filter((c) => !seen.has(c.join('/'))).length : 0 };
}

const busy = new Set();
/**
 * text: the link, or the whole message AliExpress shares. price: what the owner typed, if anything ("55", "$12").
 * options: "black, white". photos: extra pictures from the owner's phone (Buffers).
 * shots: screenshots of the choice window in AliExpress. AliExpress doesn't show the choices to our server, so Claude reads them from there.
 * Returns { need: [...] } when something is missing, or { item }.
 */
export async function addFromLink({ text, price = '', options = '', photos = [], shots = [] }, { rate, get = fetch, describe = describeProduct, api = connection() ? getProduct : null } = {}) {
  const paste = readPaste(text);
  if (!paste) return { error: 'זה לא קישור של אלי אקספרס.' };
  const found = await readItem(paste.url, get);
  if (!found.id) return { error: 'לא הצלחתי לזהות מוצר בקישור. לפתוח את המוצר באלי אקספרס ולהעתיק משם את הקישור.' };
  let ae = null;
  if (api) {
    try { ae = await api(found.id); } catch (e) {
      console.error('trendsloop aliexpress', e.message);
      return { error: e.code === 'login' || e.code === 'IllegalAccessToken' ? 'החיבור לאלי אקספרס פג. ללחוץ למעלה על "לחבר מחדש" ולנסות שוב.' : `אלי אקספרס החזירה שגיאה (${String(e.code || 'תקשורת').slice(0, 40)}). לנסות שוב בעוד דקה.` };
    }
    if (!ae) return { error: 'אלי אקספרס לא מצאה את המוצר הזה. אולי הוא הוסר, או שהוא לא נשלח לישראל ולארה״ב.' };
    if (ae.soldOut) return { error: 'המוצר אזל אצל הספק.' };
    if (ae.rows.length > 1000) return { error: 'למוצר הזה יש יותר מדי אפשרויות (מעל 1,000).' };
    found.title = ae.title || found.title;
  }
  const typed = String(price).trim();
  const cost = ae ? { amount: Math.max(...ae.rows.map((r) => r.cost)), currency: 'USD' } : typed ? readPrice(typed) || readPrice(`₪${typed}`) : paste.price || found.price;
  // Words in the shared message, without the link and the price: a title when the page itself didn't open.
  const said = String(text).replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
  const title = found.title || (said.length > 12 ? said.slice(0, 300) : '');
  const need = [];
  if (!cost && !shots.length) need.push('price');
  if (!title && !photos.length) need.push('page');
  else if (!found.photo && !photos.length && !ae?.photos.length) need.push('photo');
  if (need.length) return { need, title };
  if (busy.has(found.id)) return { error: 'המוצר הזה כבר בעבודה. לחכות רגע.' };
  busy.add(found.id);
  try {
    const bufs = [];
    for (const src of (ae?.photos.length ? ae.photos.slice(0, 8) : [found.photo]).filter(Boolean)) {
      let u; try { u = new URL(src); } catch { continue; }
      if (!isAliPhoto(u)) continue;
      const r = await get(u.href, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
      if (r?.ok) bufs.push(Buffer.from(await r.arrayBuffer()));
    }
    bufs.push(...photos.slice(0, 8));
    if (!bufs.length) return { need: ['photo'], title };
    const jpgs = [], names = [];
    for (const [i, b] of bufs.entries()) { const name = `add-${found.id}-${i + 1}.jpg`; jpgs.push(await keepPhoto(name, b).catch(() => null)); if (jpgs.at(-1)) names.push(name); }
    const good = jpgs.filter(Boolean);
    if (!good.length) return { need: ['photo'], title };
    const wanted = ae ? [] : String(options).split(/[,،\n]/).map((x) => x.trim().slice(0, 40)).filter(Boolean).slice(0, 20);
    const screens = (await Promise.all((ae ? [] : shots).slice(0, 8).map((b) => sharp(b).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 85 }).toBuffer().catch(() => null)))).filter(Boolean);
    const d = await describe({ title, options: wanted, photos: good.slice(0, 2), shots: screens, ...(ae && { groups: ae.groups, facts: ae.facts }) });
    if (!d) return { error: 'הרובוט לא הצליח לכתוב את המוצר. לנסות שוב בעוד דקה, ולבדוק שמפתח Claude תקין בהגדרות.' };
    // "/" joins a buyer's choices in the page, so it can't be part of a name.
    const name = (s) => String(s || '').replace(/\//g, '-').replace(/\s+/g, ' ').trim().slice(0, 60);
    const groups = ae ? ae.groups.map((g, i) => {
      // Claude's names if it kept the list whole, otherwise the supplier's own.
      const t = d.groups?.[i], en = g.values.map((v, j) => name(t?.values?.[j]?.en)), ok = t?.values?.length === g.values.length && en.every(Boolean) && new Set(en).size === en.length;
      return { nameEn: (ok && name(t.nameEn)) || name(g.name), nameHe: (ok && name(t.nameHe)) || 'אפשרות', values: g.values.map((v, j) => (ok ? { en: en[j], he: name(t.values[j].he) || en[j] } : { en: name(v), he: name(v) })) };
    }) : wanted.length || screens.length ? (d.groups || []).slice(0, 4).map((g, i) => ({ nameEn: name(g.nameEn) || `Option ${i + 1}`, nameHe: name(g.nameHe) || 'אפשרות', values: g.values.map((v) => ({ en: name(v.en), he: name(v.he) || name(v.en) })).filter((v, j, a) => v.en && a.findIndex((w) => w.en === v.en) === j) })).filter((g) => g.values.length) : [];
    if (!screens.length && wanted.length && groups[0]?.values.length !== wanted.length) return { error: 'הרובוט לא הצליח לתרגם את האפשרויות. לנסות לכתוב אותן אחרת.' };
    if (screens.length && !groups.length) return { error: 'לא הצלחתי לקרוא אפשרויות בצילומי המסך. לצלם את החלון שבו בוחרים צבע ומידה, כשהכול רואים ברור.' };
    if (!ae && groups.reduce((n, g) => n * g.values.length, 1) > MAX_COMBOS) return { error: 'יש יותר מ-200 שילובים. לצרף רק את הצבעים או המידות שרוצים למכור.' };
    const made = ae ? { v: ae.rows.map((r) => [r.picks.map((x, i) => groups[i].values[ae.groups[i].values.indexOf(x)].en), sellPrice({ amount: r.cost, currency: 'USD' }, rate) / 100, 0, 1]), top: cost, guessed: 0 } : variants(groups, (d.prices || []).map((p) => ({ ...p, picks: p.picks.map(name) })), cost, rate);
    if (!made) return { need: ['price'], title };
    const old = listAdded().find((x) => x.id === found.id);
    const mains = MAINS.test(`${title} ${d.titleEn} ${d.titleHe}`), risky = (d.hold || mains) && !old?.approvedAt;
    const PLACE = { IL: 'לישראל', US: 'לארה״ב' };
    const [kind, why] = risky ? ['approval', d.holdReason || 'מוצר שמתחבר לרשת החשמל. לפני מכירה בארץ צריך לוודא שיש לו אישור תקן ישראלי.']
      : ae?.noShip.length ? ['shipping', `לא מצאתי משלוח ${ae.noShip.map((c) => PLACE[c]).join(' ו')}, והאתר מוכר לשתי המדינות.`]
        : !ae && !groups.length ? ['options', 'אלי אקספרס לא הראתה לי אם יש למוצר צבעים או מידות. אם אין מה לבחור, אפשר לפרסם.'] : ['', ''];
    const item = {
      id: found.id, url: `https://www.aliexpress.com/item/${found.id}.html`, cost: made.top, guessed: made.guessed, at: new Date().toISOString(), status: kind ? 'held' : 'live', kind, why, ...(old?.approvedAt && { approvedAt: old.approvedAt }),
      p: { h: `ali-${found.id}`, t: d.titleEn, c: CATEGORIES.includes(d.category) ? d.category : 'more', i: names, d: d.linesEn, o: groups.map((g) => [g.nameEn, g.values.map((v) => v.en)]), v: made.v },
      he: { t: d.titleHe, d: Object.fromEntries(d.linesEn.map((l, i) => [l, d.linesHe[i] || l])), v: Object.fromEntries(groups.flatMap((g) => [[g.nameEn, g.nameHe], ...g.values.map((v) => [v.en, v.he])])) },
    };
    save([item, ...listAdded().filter((x) => x.id !== item.id)]);
    return { item, again: !!old };
  } finally { busy.delete(found.id); }
}

export function changeAdded(id, { action, price } = {}, rate) {
  const list = listAdded().map((x) => structuredClone(x)), x = list.find((y) => y.id === id);
  if (!x) return null;
  if (action === 'delete') { save(list.filter((y) => y !== x)); return x; }
  if (action === 'hide' && x.status === 'live') x.status = 'hidden';
  if (action === 'show' && x.status === 'hidden') x.status = 'live';
  if (action === 'approve' && x.status === 'held') { x.status = 'live'; if (!x.kind || x.kind === 'approval') x.approvedAt = new Date().toISOString(); }
  if (action === 'price') { const c = readPrice(price) || readPrice(`₪${price}`); if (!c) return null; x.cost = c; x.guessed = 0; const usd = sellPrice(c, rate) / 100; x.p.v = x.p.v.map((v) => [v[0], usd, 0, v[3]]); }
  save(list);
  return x;
}

/** Products the owner asked to take off the site (30 Dec 2026: a wall switch with no Israeli standard approval). Done once; he can still publish it again. */
const TAKE_DOWN = ['4000115792776'];
export function takeDown(ids = TAKE_DOWN) {
  const list = listAdded().map((x) => structuredClone(x)), hit = list.filter((x) => ids.includes(x.id) && !x.takenDown);
  if (!hit.length) return 0;
  for (const x of hit) {
    Object.assign(x, { takenDown: new Date().toISOString(), status: 'held', kind: 'approval', why: 'הורדת אותו מהאתר. מפסק קיר צריך אישור תקן ישראלי לפני מכירה.' });
    delete x.approvedAt;
  }
  save(list);
  return hit.length;
}

// ---------- into the page ----------
/** The store page with the added products first (they are the newest). */
export function withAdded(html, added = liveAdded()) {
  if (!added.length) return html;
  const put = (id, fn) => { html = html.replace(new RegExp(`(id="${id}">)(.*?)(</script>)`, 's'), (_, a, json, z) => a + JSON.stringify(fn(JSON.parse(json))).replace(/</g, '\\u003c') + z); };
  put('data', (d) => [...added.map((x) => x.p), ...d]);
  put('he', (h) => ({ ...h, t: { ...Object.fromEntries(added.map((x) => [x.p.h, x.he.t])), ...h.t }, d: { ...Object.assign({}, ...added.map((x) => x.he.d)), ...h.d }, v: { ...Object.assign({}, ...added.map((x) => x.he.v)), ...h.v } }));
  return html;
}

// ---------- the owner's page ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sign = (c) => (c === 'ILS' ? '₪' : '$');
export function productsPage({ rate, unitPrice, shopUrl, msg = '' }) {
  const on = connection();
  const card = (x) => {
    const all = x.p.v.map((v) => Math.round(v[1] * 100)), cents = Math.max(...all), low = Math.min(...all), il = (c) => (unitPrice(c, { rate }) / 100).toFixed(2), ils = unitPrice(cents, { rate }) / 100, cost = x.cost.currency === 'ILS' ? x.cost.amount : x.cost.amount * rate;
    const btn = (a, t) => `<button name="action" value="${a}">${t}</button>`;
    return `<article id="p${x.id}"><img src="/trendsloop/img/${esc(x.p.i[0])}?width=200" alt=""><div><b>${esc(x.he.t)}</b><br><span dir="ltr">${esc(x.p.t)}</span>
<p>${x.status === 'live' ? `✅ באתר. <a href="${shopUrl}#p-${x.p.h}" target="_blank" rel="noopener">לראות</a>` : x.status === 'held' ? `⛔ לא עלה לאתר: ${esc(x.why)}` : '🙈 מוסתר'}<br>${CAT_HE[x.p.c]} · עלות ${sign(x.cost.currency)}${x.cost.amount.toFixed(2)} · מחיר ${low < cents ? `₪${il(low)} עד ` : ''}₪${il(cents)} / $${(cents / 100).toFixed(2)} · נשאר בערך ₪${(ils - cost).toFixed(2)} לפני עמלת PayPal</p>${x.p.o.length ? `<details><summary>${x.p.v.length} אפשרויות</summary>${x.p.o.map(([n, vs]) => `<p><b>${esc(x.he.v[n] || n)}:</b> ${vs.map((v) => esc(x.he.v[v] || v)).join(', ')}</p>`).join('')}<ul>${x.p.v.map((v) => `<li>${v[0].map((o) => esc(x.he.v[o] || o)).join(', ')}: ₪${il(Math.round(v[1] * 100))}</li>`).join('')}</ul></details>${x.guessed ? `<p>⚠️ ל-${x.guessed} אפשרויות לא היה מחיר בצילומים. נתתי להן את המחיר הגבוה ביותר.</p>` : ''}` : '<p>בלי אפשרויות בחירה.</p>'}<p><button type="button" ${on || x.supplier ? 'hidden' : ''} data-fill="${esc(x.url)}" data-cost="${sign(x.cost.currency)}${x.cost.amount}">להוסיף צבעים ומידות מצילום מסך</button></p><p><a href="${esc(x.url)}" target="_blank" rel="noopener">המוצר אצל ${x.supplier ? esc(x.supplier) : 'אלי אקספרס'}</a></p>
<form method="post" action="/admin/trendsloop/products/${x.id}">${x.status === 'live' ? btn('hide', 'להסתיר') : x.status === 'hidden' ? btn('show', 'להחזיר לאתר') : btn('approve', x.kind === 'options' ? 'אין בו מה לבחור, לפרסם' : x.kind === 'shipping' ? 'בדקתי את המשלוח, לפרסם' : 'יש לי אישור מתאים, לפרסם')} ${btn('delete', 'למחוק')}</form>
<form method="post" action="/admin/trendsloop/products/${x.id}"><label>עלות חדשה כולל משלוח <input name="price" size="8" dir="ltr" placeholder="₪55"></label> ${btn('price', 'לעדכן מחיר')}</form></div></article>`;
  };
  return `<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>מוצרים Trendsloop</title>
<style>body{font:16px/1.5 system-ui;margin:0;background:#fff4fa;color:#3a0524}main{max-width:760px;margin:auto;padding:20px}article,#add{background:#fff;border:1px solid #f3c6de;border-radius:14px;padding:16px;margin:14px 0}article{display:grid;grid-template-columns:88px minmax(0,1fr);gap:14px}article img{width:88px;height:88px;border-radius:50%;object-fit:cover}input,textarea{font:inherit;padding:10px;border:1px solid #c98aac;border-radius:10px;max-width:100%}#add textarea,#add input{display:block;width:100%;box-sizing:border-box;margin:4px 0 14px}button{font:inherit;padding:10px 18px;border:0;border-radius:10px;background:#3a0524;color:#fff;margin:3px 0}button[disabled]{opacity:.5}.msg{background:#ffe08a;border-radius:14px;padding:12px 16px}.go{display:inline-block;background:#3a0524;color:#fff;padding:8px 16px;border-radius:10px}code{word-break:break-all}#add small{display:block;opacity:.8}#say{font-weight:600}#say:empty{display:none}label.hot input{border:2px solid #d1123f}</style>
<main><p><a href="/admin">ניהול</a> · <a href="/admin/trendsloop">הזמנות</a></p><h1>הוספת מוצר מאלי אקספרס</h1>
${msg ? `<p class="msg" role="status">${esc(msg)}</p>` : ''}
${on ? `<p>✅ מחובר לאלי אקספרס עד ${esc(new Date(on.until).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' }))}. מדביקים קישור והסוכן עושה את השאר. <a href="/admin/trendsloop/aliexpress">לחבר מחדש</a></p>`
    : hasKeys() ? '<p class="msg">המפתחות נשמרו. נשאר להיכנס פעם אחת לחשבון אלי אקספרס ולאשר: <a class="go" href="/admin/trendsloop/aliexpress">לחבר את אלי אקספרס</a></p>'
      : `<details class="msg"><summary>⚠️ אלי אקספרס עוד לא מחובר, ולכן הסוכן לא רואה צבעים, מידות ומשלוח. איך מחברים?</summary><ol>
<li>נכנסים ל-<a href="https://ds.aliexpress.com" target="_blank" rel="noopener" dir="ltr">ds.aliexpress.com</a> עם חשבון הקונה הרגיל, ומצטרפים לתוכנית הדרופשיפינג.</li>
<li>נרשמים ב-<a href="https://openservice.aliexpress.com" target="_blank" rel="noopener" dir="ltr">openservice.aliexpress.com</a> ובוחרים <b dir="ltr">Dropshipping (individual)</b>. מחכים לאישור שלהם.</li>
<li>ב-<b dir="ltr">App Console</b> יוצרים אפליקציה מסוג <b dir="ltr">Dropshipping</b>. בשדה <b dir="ltr">Callback URL</b> מדביקים:<br><code dir="ltr">${esc(callbackUrl())}</code></li>
<li>מעתיקים משם <b dir="ltr">App Key</b> ו-<b dir="ltr">App Secret</b> אל <a href="/admin/settings">ההגדרות</a>, וחוזרים לכאן.</li></ol></details>`}
<form id="add"><label>הקישור למוצר, או כל ההודעה מכפתור השיתוף<textarea name="text" rows="3" dir="auto" required placeholder="https://a.aliexpress.com/..."></textarea></label>
<button>להעלות לאתר</button><p id="say" role="status"></p>
<details ${on ? 'hidden' : ''}><summary>פרטים נוספים, לא חובה</summary><label>צילומי מסך של הצבעים והמידות<small>באלי אקספרס לוחצים על הצבע או המידה, ומצלמים את החלון שנפתח. אם המחיר משתנה, לצלם כל בחירה. בלי זה המוצר יעלה בלי אפשרויות.</small><input name="shots" type="file" accept="image/*" multiple></label><label>עלות כולל משלוח (אם ריק, הרובוט לוקח מהקישור)<input name="price" dir="ltr" placeholder="₪55"></label><label>במקום צילום מסך: צבעים או מידות, עם פסיק ביניהם<input name="options" placeholder="שחור, לבן, ורוד"></label><label>תמונות נוספות<input name="photos" type="file" accept="image/*" multiple></label></details></form>
<h2>מוצרים שהוספת (${listAdded().length})</h2>${listAdded().map(card).join('') || '<p>עוד אין. המוצרים הקודמים של האתר לא מופיעים כאן.</p>'}</main>
<script>
const f=document.getElementById('add'),say=document.getElementById('say'),b=f.querySelector('button');
const shrink=async(x,m=1400)=>{const i=await createImageBitmap(x),k=Math.min(1,m/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=i.width*k;c.height=i.height*k;c.getContext('2d').drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.88).split(',')[1]};
for(const q of document.querySelectorAll('[data-fill]'))q.onclick=()=>{f.text.value=q.dataset.fill;f.price.value=q.dataset.cost;f.scrollIntoView();f.querySelector('details').open=true;say.textContent='לצרף צילומי מסך של הצבעים והמידות, וללחוץ להעלות לאתר. המוצר הקיים יתעדכן.';f.shots.focus()};
f.onsubmit=async e=>{e.preventDefault();b.disabled=true;say.textContent='הרובוט קורא את המוצר, מתרגם ומעלה. זה לוקח עד שתי דקות.';for(const l of f.querySelectorAll('.hot'))l.classList.remove('hot');
 try{const photos=[];for(const x of [...f.photos.files].slice(0,8))photos.push(await shrink(x));
  const shots=[];for(const x of [...f.shots.files].slice(0,8))shots.push(await shrink(x,2000));
  const r=await fetch('/admin/trendsloop/products',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:f.text.value,price:f.price.value,options:f.options.value,photos,shots})});
  const d=await r.json();
  if(d.item){location.href='/admin/trendsloop/products?t='+Date.now()+'#p'+d.item.id;return}
  if(d.need){f.querySelector('details').open=true;const T={price:'לא מצאתי מחיר בקישור. לכתוב כמה המוצר עולה כולל משלוח.',photo:'לא הצלחתי להוריד את התמונה. לצרף תמונה של המוצר.',page:'אלי אקספרס לא נתן לשרת לקרוא את הדף. להדביק את כל ההודעה מכפתור השיתוף, ולצרף תמונה.'};
   say.textContent=d.need.map(n=>T[n]).join(' ')+' ואז ללחוץ שוב.';for(const n of d.need){const l=f[n==='price'?'price':'photos'].closest('label');l.classList.add('hot')}}
  else say.textContent=d.error||'משהו השתבש. לנסות שוב.'}
 catch{say.textContent='לא הצלחתי להתחבר לשרת. לנסות שוב.'}b.disabled=false};
</script></html>`;
}
