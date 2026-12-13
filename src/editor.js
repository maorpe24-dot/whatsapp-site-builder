// Online editor: the customer gets a private link, edits the site visually, and presses "approve" to publish.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, sitesDir } from './config.js';
import * as db from './db.js';
import { DESIGNS, SHOWCASE_DESIGNS, STORE_DESIGNS, SECTION_KEYS, SECTION_NAMES, sectionOrder, socialUrl } from './generator.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function editToken(site) {
  const key = `edit_token:${site.id}`;
  let t = db.getSetting(key);
  if (!t) { t = crypto.randomBytes(18).toString('base64url'); db.setSetting(key, t); }
  return t;
}

export const editorUrl = (site) => `${config.publicUrl}/edit/${site.slug}?t=${editToken(site)}`;

export function checkToken(site, token) {
  const t = db.getSetting(`edit_token:${site.id}`);
  if (!t || typeof token !== 'string') return false;
  const a = Buffer.from(t), b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const str = (v, max) => String(v ?? '').trim().slice(0, max);

/** Turns what the editor sent into safe site fields. Photos must be files that exist in the site's folder. */
export function sanitizeEdit(site, data) {
  const b = data?.business || {};
  const c = data?.content || {};
  const imgDir = path.join(sitesDir(), site.slug, 'img');
  const photos = [...new Set((Array.isArray(data?.photos) ? data.photos : []).map(String))]
    .filter((p) => /^[\w.-]+$/.test(p) && fs.existsSync(path.join(imgDir, p))).slice(0, 20);
  const theme = Number(c.theme);
  return {
    business: {
      ...site.business,
      name: str(b.name, 80) || site.business.name,
      phone: str(b.phone, 30) || site.business.phone,
      area: str(b.area, 150),
      hours: str(b.hours, 200),
      siteType: b.siteType === 'store' ? 'store' : 'showcase',
      paymentLink: /^https:\/\/[^\s"'<>]{4,300}$/.test(String(b.paymentLink || '').trim()) ? String(b.paymentLink).trim() : '',
      legalName: str(b.legalName, 100),
      taxId: str(b.taxId, 20),
      address: str(b.address, 200),
      email: /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(String(b.email || '').trim()) ? String(b.email).trim().slice(0, 120) : '',
      a11yName: str(b.a11yName, 80),
      a11yPhysical: str(b.a11yPhysical, 600),
      shipping: str(b.shipping, 600),
      returns: str(b.returns, 600),
      facebook: socialUrl('facebook', b.facebook),
      instagram: socialUrl('instagram', b.instagram),
    },
    content: {
      ...site.content,
      headline: str(c.headline, 120) || site.content.headline,
      tagline: str(c.tagline, 250),
      about: str(c.about, 2000),
      cta: str(c.cta, 40) || site.content.cta,
      primaryColor: HEX.test(c.primaryColor) ? c.primaryColor : site.content.primaryColor,
      accentColor: HEX.test(c.accentColor) ? c.accentColor : site.content.accentColor,
      theme: [...SHOWCASE_DESIGNS, ...STORE_DESIGNS].some((d) => d.id === theme) ? theme : site.content.theme || 1,
      sections: sectionOrder({ sections: Array.isArray(c.sections) ? c.sections : [] }),
      titles: Object.fromEntries(SECTION_KEYS.map((k) => [k, str(c.titles?.[k], 60)]).filter(([, v]) => v)),
      sectionPhotos: Object.fromEntries(SECTION_KEYS.filter((k) => k !== 'gallery').map((k) => [k,
        [...new Set((Array.isArray(c.sectionPhotos?.[k]) ? c.sectionPhotos[k] : []).map(String))]
          .filter((p) => /^[\w.-]+$/.test(p) && fs.existsSync(path.join(imgDir, p))).slice(0, 6)]).filter(([, v]) => v.length)),
      products: (Array.isArray(c.products) ? c.products : []).slice(0, 100).map((p) => {
        const price = p?.price === '' || p?.price == null ? null : Number(String(p.price).replace(',', '.'));
        const photo = /^[\w.-]+$/.test(String(p?.photo || '')) && fs.existsSync(path.join(imgDir, p.photo)) ? p.photo : undefined;
        return { name: str(p?.name, 80), price: Number.isFinite(price) && price >= 0 ? price : null, desc: str(p?.desc, 300), ...(photo && { photo }) };
      }).filter((p) => p.name),
      services: (Array.isArray(c.services) ? c.services : []).slice(0, 12)
        .map((s) => ({ title: str(s?.title, 80), text: str(s?.text, 400) })).filter((s) => s.title || s.text),
    },
    photos,
  };
}

export function editorPage(site, token, { enhance = false, studio = false, stock = false, styles = [], admin = false } = {}) {
  const data = {
    business: site.business,
    content: { ...site.content, products: site.content.products || [], theme: site.content.theme || 1, sections: sectionOrder(site.content), titles: site.content.titles || {}, sectionPhotos: site.content.sectionPhotos || {} },
    photos: site.photos,
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>עריכת האתר: ${esc(site.business.name)}</title>
<meta name="robots" content="noindex">
<style>
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,Arial,sans-serif;background:#f1f3f6;color:#222}
  .layout{display:grid;grid-template-columns:1fr;gap:0;min-height:100vh}
  @media(min-width:980px){.layout{grid-template-columns:420px 1fr}.panel{height:100vh;overflow:auto}.preview{position:sticky;top:0;height:100vh}}
  .panel{background:#fff;padding:16px 16px 110px;border-left:1px solid #e3e6ea}
  h1{font-size:1.25rem;margin:4px 0 14px} h2{font-size:1rem;margin:22px 0 8px;color:#1f6feb}
  label{display:block;font-size:.85rem;color:#555;margin:8px 0 3px}
  input[type=text],textarea{width:100%;padding:9px;border:1px solid #cfd5dc;border-radius:8px;font:inherit}
  textarea{min-height:90px;resize:vertical}
  .row{display:flex;gap:8px;align-items:center}
  .list-item{border:1px solid #e3e6ea;border-radius:10px;padding:8px;margin:8px 0;background:#fafbfc}
  .tools{display:flex;gap:4px;justify-content:flex-end}
  button{cursor:pointer;border:0;border-radius:8px;padding:7px 11px;font:inherit;font-size:.85rem;background:#e9edf2}
  button.primary{background:#1a7f37;color:#fff;font-size:1.05rem;padding:12px 18px;font-weight:700}
  button.add{background:#1f6feb;color:#fff}
  .designs{display:flex;gap:8px} .designs label{flex:1;border:2px solid #e3e6ea;border-radius:10px;padding:10px;text-align:center;cursor:pointer;margin:0;color:#222}
  .designs input{display:none} .designs input:checked+span{color:#1f6feb;font-weight:700}
  .designs label:has(input:checked){border-color:#1f6feb;background:#eef4ff}
  .photos{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .photo{position:relative;border-radius:8px;overflow:hidden;background:#ddd}
  .photo img{width:100%;aspect-ratio:1;object-fit:cover;display:block}
  .photo .badge{position:absolute;top:4px;right:4px;background:#1f6feb;color:#fff;font-size:.7rem;padding:2px 6px;border-radius:99px}
  .photo .num{position:absolute;top:4px;right:4px;min-width:30px;height:30px;padding:0 8px;border-radius:99px;background:rgba(0,0,0,.72);color:#fff;font-weight:800;font-size:1rem;display:flex;align-items:center;justify-content:center;gap:4px;pointer-events:none}
  .photo .num small{font-size:.7rem;font-weight:600}
  .photo.first .num{background:#1f6feb}
  .photo .drag{position:absolute;top:40px;right:4px;width:30px;height:30px;padding:0;border-radius:99px;background:rgba(255,255,255,.92);font-size:1rem;cursor:grab;touch-action:none;user-select:none}
  .photo.dragging{opacity:.35}
  .photo.drop-target{outline:3px dashed #1f6feb;outline-offset:2px}
  .photo-ghost{position:fixed;z-index:50;width:90px;height:90px;border-radius:10px;overflow:hidden;box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:none;transform:translate(-50%,-50%) rotate(-3deg)}
  .photo-ghost img{width:100%;height:100%;object-fit:cover}
  .photo .tools{position:absolute;bottom:4px;left:4px;right:4px;justify-content:space-between}
  .photo .tools button{padding:3px 7px;background:rgba(255,255,255,.9)}
  .photo .enh{position:absolute;top:4px;left:4px;display:flex;flex-direction:column;gap:3px}
  .photo .enh button{padding:3px 6px;font-size:.72rem;background:rgba(255,255,255,.92)}
  .bar{position:fixed;bottom:0;right:0;width:100%;background:#fff;border-top:1px solid #e3e6ea;padding:10px 16px;display:flex;gap:12px;align-items:center;z-index:5}
  @media(min-width:980px){.bar{width:420px}}
  #status{font-size:.9rem;color:#555}
  .preview iframe{width:100%;height:100%;border:0;background:#fff;min-height:80vh}
  .toggle{display:none} @media(max-width:979px){.toggle{display:inline-block}.preview{display:none}.show-preview .preview{display:block;position:fixed;inset:0 0 64px 0;z-index:4}}
</style></head>
<body><div class="layout" id="layout">
<div class="panel">
  ${admin ? `<div style="background:#fff4d6;border:1px solid #f0c36d;border-radius:10px;padding:10px 12px;margin-bottom:10px;font-size:.92rem">🛠 <b>עריכה מהניהול</b>: אתה עורך את האתר של ${esc(site.business.name)}. <label style="display:block;margin-top:6px"><input type="checkbox" id="notifyOwner" checked> לשלוח ללקוח הודעה שעדכנו לו את האתר</label> <a href="/admin">חזרה לניהול</a></div>` : ''}
  <h1>✏️ עריכת האתר</h1>
  <p style="margin:0;color:#666;font-size:.9rem">שנה מה שתרצה. התצוגה מתעדכנת מיד, והאתר עצמו משתנה רק אחרי "אישור ופרסום".</p>

  <h2>עיצוב</h2>
  <div class="designs">${DESIGNS.map((d) => `<label title="${esc(d.desc)}"><input type="radio" name="theme" value="${d.id}"><span>${esc(d.name)}</span></label>`).join('')}</div>
  <p style="margin:6px 0 0;color:#666;font-size:.85rem" id="designDesc"></p>
  <div class="row" style="margin-top:8px"><label style="margin:0">צבע ראשי</label><input type="color" data-k="content.primaryColor">
    <label style="margin:0">צבע משני</label><input type="color" data-k="content.accentColor"></div>

  <h2>טקסטים</h2>
  <label>כותרת ראשית</label><input type="text" data-k="content.headline">
  <label>משפט מתחת לכותרת</label><input type="text" data-k="content.tagline">
  <label>טקסט הכפתור</label><input type="text" data-k="content.cta">
  <label>מי אנחנו</label><textarea data-k="content.about"></textarea>

  <h2>פרטי העסק</h2>
  <label>שם העסק</label><input type="text" data-k="business.name">
  <label>טלפון</label><input type="text" data-k="business.phone" dir="ltr">
  <label>כתובת / אזור</label><input type="text" data-k="business.area">
  <label>שעות פעילות</label><input type="text" data-k="business.hours">
  <label>דף פייסבוק (קישור)</label><input type="text" data-k="business.facebook" dir="ltr" placeholder="https://facebook.com/...">
  <label>אינסטגרם (קישור או @שם)</label><input type="text" data-k="business.instagram" dir="ltr" placeholder="@...">

  <h2>פרטים משפטיים (מופיעים בתקנון, בפרטיות ובהצהרת הנגישות)</h2>
  <p style="margin:0 0 6px;color:#666;font-size:.85rem">החוק בישראל מחייב הצהרת נגישות ומדיניות פרטיות, ובחנות גם פרטי העסק ומדיניות ביטולים. הדפים נוצרים אוטומטית, רק צריך את הפרטים.</p>
  <label>שם בעל העסק / שם החברה</label><input type="text" data-k="business.legalName">
  <label>מספר עוסק / ח.פ.</label><input type="text" data-k="business.taxId" dir="ltr">
  <label>כתובת העסק</label><input type="text" data-k="business.address">
  <label>אימייל לפניות</label><input type="text" data-k="business.email" dir="ltr" placeholder="name@example.com">
  <label>רכז/ת נגישות (שם; ריק = בעל העסק)</label><input type="text" data-k="business.a11yName">
  <label>נגישות במקום העסק (למשל: יש חניית נכים וכניסה ללא מדרגות; ריק אם אין קבלת קהל)</label><textarea data-k="business.a11yPhysical"></textarea>
  <label>משלוחים (בחנות: אזורים, מחיר וזמן אספקה)</label><textarea data-k="business.shipping"></textarea>
  <label>תוספת למדיניות החזרות (לא חובה)</label><textarea data-k="business.returns"></textarea>

  <h2>סוג האתר</h2>
  <div class="designs"><label><input type="radio" name="siteType" value="showcase"><span>🏢 אתר תדמית</span></label><label><input type="radio" name="siteType" value="store"><span>🛒 חנות אונליין</span></label></div>

  <h2>מוצרים</h2>
  <p style="margin:0 0 6px;color:#666;font-size:.85rem">בחנות אונליין הלקוחות מוסיפים מוצרים לסל ושולחים הזמנה לוואטסאפ שלך.</p>
  <div id="products"></div>
  <button class="add" type="button" id="addProduct">+ הוסף מוצר</button>
  <label>קישור לתשלום (ביט / PayBox / סליקה), יופיע בסל הקניות</label><input type="text" data-k="business.paymentLink" dir="ltr" placeholder="https://...">

  <h2>שירותים</h2>
  <div id="services"></div>
  <button class="add" type="button" id="addService">+ הוסף שירות</button>

  <h2>תמונות</h2>
  <p style="margin:0 0 8px;color:#666;font-size:.85rem">המספר על כל תמונה הוא המקום שלה באתר. תמונה <b>1</b> היא התמונה הגדולה בראש האתר.<br>כדי לשנות סדר: גרור את התמונה בעזרת ✥ למקום החדש, או השתמש בחיצים.</p>
  <div class="photos" id="photos"></div>
  <p><label class="add" style="display:inline-block;background:#1f6feb;color:#fff;padding:8px 12px;border-radius:8px;cursor:pointer">📷 הוסף תמונה<input type="file" accept="image/*" multiple id="upload" hidden></label>
  ${stock ? '<button class="add" type="button" id="addStock" style="margin-right:6px">📸 הוסף 3 תמונות מקצועיות</button>' : ''}</p>

  <h2>חלקי האתר: כותרות, תמונות וסדר</h2>
  <div id="sections"></div>
</div>
<div class="preview"><iframe id="frame" title="תצוגה מקדימה"></iframe></div>
</div>
<div class="bar">
  <button class="primary" id="save" type="button">✅ אישור ופרסום</button>
  <button class="toggle" id="toggle" type="button">👁️ תצוגה</button>
  <span id="status"></span>
</div>
<script>
const SLUG = ${JSON.stringify(site.slug)}, TOKEN = ${JSON.stringify(token)};
const NAMES = ${JSON.stringify(SECTION_NAMES)};
const ENHANCE = ${JSON.stringify({ on: enhance, studio, styles })};
const data = ${json};
let dirty = false;
const $ = (s) => document.querySelector(s);
const get = (k) => k.split('.').reduce((o, p) => o?.[p], data);
const set = (k, v) => { const ps = k.split('.'); ps.slice(0, -1).reduce((o, p) => o[p] ??= {}, data)[ps.at(-1)] = v; };
const escH = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };

document.querySelectorAll('[data-k]').forEach((el) => {
  el.value = get(el.dataset.k) || (el.type === 'color' ? '#1f6feb' : '');
  el.addEventListener('input', () => { set(el.dataset.k, el.value); changed(); });
});
const DESIGN_SETS = ${JSON.stringify({ showcase: SHOWCASE_DESIGNS, store: STORE_DESIGNS }).replace(/</g, '\\u003c')};
function labelDesigns() {
  const set = DESIGN_SETS[data.business.siteType === 'store' ? 'store' : 'showcase'];
  document.querySelectorAll('input[name=theme]').forEach((r) => {
    const d = set.find((x) => x.id === Number(r.value));
    r.nextElementSibling.textContent = d.name;
    if (r.checked) $('#designDesc').textContent = d.desc;
  });
}
document.querySelectorAll('input[name=theme]').forEach((r) => {
  r.checked = Number(r.value) === Number(data.content.theme);
  r.addEventListener('change', () => { data.content.theme = Number(r.value); labelDesigns(); changed(); });
});

document.querySelectorAll('input[name=siteType]').forEach((r) => {
  r.checked = r.value === (data.business.siteType || 'showcase');
  labelDesigns();
  r.addEventListener('change', () => { data.business.siteType = r.value; labelDesigns(); changed(); });
});
function renderProducts() {
  $('#products').innerHTML = data.content.products.map((p, i) => \`<div class="list-item">
    <div class="row" style="align-items:flex-start">
      <label class="pimg" style="margin:0;cursor:pointer;flex:0 0 72px">\${p.photo ? \`<img src="/s/\${SLUG}/img/\${encodeURIComponent(p.photo)}" style="width:72px;height:72px;object-fit:cover;border-radius:8px">\` : '<span style="display:flex;width:72px;height:72px;border-radius:8px;background:#e9edf2;align-items:center;justify-content:center;font-size:1.4rem">📷</span>'}<input type="file" accept="image/*" hidden data-pphoto="\${i}"></label>
      <div style="flex:1">
        <input type="text" placeholder="שם המוצר" value="\${escH(p.name)}" data-pi="\${i}" data-f="name">
        <div class="row" style="margin-top:6px"><input type="text" inputmode="decimal" placeholder="מחיר ₪" value="\${p.price ?? ''}" data-pi="\${i}" data-f="price" style="width:110px"><input type="text" placeholder="תיאור קצר" value="\${escH(p.desc)}" data-pi="\${i}" data-f="desc"></div>
      </div></div>
    <div class="tools"><button type="button" data-a="up" data-i="\${i}">⬆️</button><button type="button" data-a="down" data-i="\${i}">⬇️</button><button type="button" data-a="del" data-i="\${i}">🗑️</button></div></div>\`).join('');
}
$('#products').addEventListener('input', (e) => { const i = e.target.dataset.pi; if (i == null) return; data.content.products[i][e.target.dataset.f] = e.target.value; changed(); });
$('#products').addEventListener('click', (e) => {
  const a = e.target.dataset.a, i = Number(e.target.dataset.i); if (!a) return;
  if (a === 'del') { if (!confirm('למחוק את המוצר?')) return; data.content.products.splice(i, 1); } else move(data.content.products, i, a === 'up' ? -1 : 1);
  renderProducts(); changed();
});
$('#products').addEventListener('change', async (e) => {
  const i = e.target.dataset.pphoto; if (i == null || !e.target.files[0]) return;
  const name = await uploadPhoto(e.target.files[0], 'product');
  if (name) { data.content.products[i].photo = name; renderProducts(); changed(); status(''); }
});
$('#addProduct').onclick = () => { data.content.products.push({ name: '', price: '', desc: '' }); renderProducts(); changed(); };

function renderServices() {
  data.content.services ||= [];
  $('#services').innerHTML = data.content.services.map((s, i) => \`<div class="list-item">
    <input type="text" placeholder="שם השירות" value="\${escH(s.title)}" data-i="\${i}" data-f="title">
    <textarea placeholder="תיאור קצר" data-i="\${i}" data-f="text" style="min-height:60px;margin-top:6px">\${escH(s.text)}</textarea>
    <div class="tools"><button type="button" data-a="up" data-i="\${i}">⬆️</button><button type="button" data-a="down" data-i="\${i}">⬇️</button><button type="button" data-a="del" data-i="\${i}">🗑️</button></div></div>\`).join('');
}
$('#services').addEventListener('input', (e) => { const i = e.target.dataset.i; if (i == null) return; data.content.services[i][e.target.dataset.f] = e.target.value; changed(); });
$('#services').addEventListener('click', (e) => {
  const a = e.target.dataset.a, i = Number(e.target.dataset.i); if (!a) return;
  if (a === 'del') data.content.services.splice(i, 1); else move(data.content.services, i, a === 'up' ? -1 : 1);
  renderServices(); changed();
});
$('#addService').onclick = () => { data.content.services.push({ title: '', text: '' }); renderServices(); changed(); };

function renderPhotos() {
  $('#photos').innerHTML = data.photos.map((p, i) => \`<div class="photo\${i === 0 ? ' first' : ''}" data-pi="\${i}"><img src="/s/\${SLUG}/img/\${encodeURIComponent(p)}" alt="תמונה \${i + 1}">
    <span class="num">\${i + 1}\${i === 0 ? '<small>ראשית</small>' : ''}</span>
    \${data.photos.length > 1 ? \`<button type="button" class="drag" data-drag="\${i}" title="גרור כדי לשנות סדר" aria-label="גרור את תמונה \${i + 1}">✥</button>\` : ''}
    <div class="tools"><button type="button" data-a="up" data-i="\${i}" title="הזז קדימה">➡️</button><button type="button" data-a="del" data-i="\${i}" title="מחק">🗑️</button><button type="button" data-a="down" data-i="\${i}" title="הזז אחורה">⬅️</button></div>
    \${ENHANCE.on ? \`<div class="enh">\${ENHANCE.styles.map((k) => \`<button type="button" data-a="\${k}" data-i="\${i}">✨ \${{ ai: 'שיפור AI', white: 'רקע לבן', scene: 'רקע מתאים', studio: 'סטודיו' }[k]}</button>\`).join('')}</div>\` : ''}</div>\`).join('');
}
// Drag & drop reordering with pointer events (mouse + touch). Drag by the ✥ handle so the page still scrolls normally.
let drag = null;
$('#photos').addEventListener('pointerdown', (e) => {
  const h = e.target.closest('[data-drag]'); if (!h) return;
  e.preventDefault();
  const from = Number(h.dataset.drag), card = h.closest('.photo');
  const ghost = document.createElement('div'); ghost.className = 'photo-ghost';
  ghost.innerHTML = card.querySelector('img').outerHTML; document.body.appendChild(ghost);
  ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
  card.classList.add('dragging');
  drag = { from, to: from, ghost, pointerId: e.pointerId };
  h.setPointerCapture?.(e.pointerId);
});
$('#photos').addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('#photos .photo');
  document.querySelectorAll('#photos .drop-target').forEach((x) => x.classList.remove('drop-target'));
  if (over) { drag.to = Number(over.dataset.pi); if (drag.to !== drag.from) over.classList.add('drop-target'); }
});
const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const { from, to, ghost } = drag; drag = null; ghost.remove();
  if (to !== from) { data.photos.splice(to, 0, ...data.photos.splice(from, 1)); changed(); status(\`התמונה הועברה למקום \${to + 1}\${to === 0 ? ' (ראשית)' : ''}\`); }
  renderPhotos();
};
$('#photos').addEventListener('pointerup', endDrag);
$('#photos').addEventListener('pointercancel', endDrag);
$('#photos').addEventListener('click', (e) => {
  const a = e.target.dataset.a, i = Number(e.target.dataset.i); if (!a) return;
  if (ENHANCE.styles.includes(a)) return enhance(i, a, e.target);
  if (a === 'del') { if (!confirm('למחוק את התמונה?')) return; data.photos.splice(i, 1); } else move(data.photos, i, a === 'up' ? -1 : 1);
  renderPhotos(); changed();
});
async function enhance(i, style, btn) {
  btn.disabled = true; btn.textContent = '⏳'; status('משפר את התמונה...');
  const res = await fetch(\`/edit/\${SLUG}/enhance\`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: TOKEN, photo: data.photos[i], style }) });
  if (!res.ok) { status(res.status === 429 ? 'הגעת למספר השיפורים המקסימלי' : 'השיפור נכשל, נסה תמונה אחרת'); renderPhotos(); return; }
  const before = data.photos[i];
  data.photos[i] = (await res.json()).name;
  renderPhotos(); changed();
  status('✨ התמונה שופרה. לא אהבת? ');
  const u = document.createElement('button'); u.type = 'button'; u.textContent = '↩️ החזר מקור';
  u.onclick = () => { data.photos[i] = before; renderPhotos(); changed(); };
  $('#status').append(u);
}
if ($('#addStock')) $('#addStock').onclick = async () => {
  const b = $('#addStock'); b.disabled = true; status('מחפש תמונות שמתאימות לעסק...');
  try {
    const res = await fetch(\`/edit/\${SLUG}/stock\`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: TOKEN }) });
    const { names = [] } = await res.json();
    data.photos.push(...names); renderPhotos(); changed();
    status(names.length ? \`נוספו \${names.length} תמונות לסוף הרשימה. תמונה שלא מתאימה אפשר למחוק עם 🗑\` : 'לא נמצאו עוד תמונות מתאימות');
  } catch { status('לא הצלחתי להביא תמונות כרגע'); }
  b.disabled = false;
};
$('#upload').onchange = async (e) => {
  for (const f of e.target.files) {
    const name = await uploadPhoto(f);
    if (name) data.photos.push(name);
  }
  e.target.value = ''; renderPhotos(); changed(); status('');
};

function renderSections() {
  $('#sections').innerHTML = data.content.sections.map((k, i) => \`<div class="list-item">
    <div class="row" style="justify-content:space-between"><small style="color:#888">\${NAMES[k]}</small>
      <span class="tools"><button type="button" data-a="up" data-i="\${i}">⬆️</button><button type="button" data-a="down" data-i="\${i}">⬇️</button></span></div>
    <label>כותרת החלק</label><input type="text" data-title="\${k}" value="\${escH(data.content.titles[k] || NAMES[k])}">
    \${k === 'gallery' ? '<p style="margin:6px 0 0;color:#888;font-size:.8rem">את תמונות הגלריה מוסיפים ומסדרים בחלק "תמונות" למעלה.</p>' : \`
    <div class="photos" style="margin-top:8px">\${(data.content.sectionPhotos[k] || []).map((p, j) => \`<div class="photo"><img src="/s/\${SLUG}/img/\${encodeURIComponent(p)}" alt="">
      <div class="tools"><button type="button" data-a="sdel" data-k="\${k}" data-j="\${j}">🗑️</button></div></div>\`).join('')}</div>
    <label class="add" style="display:inline-block;background:#1f6feb;color:#fff;padding:6px 10px;border-radius:8px;cursor:pointer;margin-top:8px">📷 הוסף תמונה לחלק הזה<input type="file" accept="image/*" multiple hidden data-upload="\${k}"></label>\`}
  </div>\`).join('');
}
$('#sections').addEventListener('input', (e) => { const k = e.target.dataset.title; if (!k) return; data.content.titles[k] = e.target.value; changed(); });
$('#sections').addEventListener('click', (e) => {
  const a = e.target.dataset.a; if (!a) return;
  if (a === 'sdel') { const k = e.target.dataset.k; data.content.sectionPhotos[k].splice(Number(e.target.dataset.j), 1); renderSections(); changed(); return; }
  const i = Number(e.target.dataset.i);
  move(data.content.sections, i, a === 'up' ? -1 : 1); renderSections(); changed();
});
$('#sections').addEventListener('change', async (e) => {
  const k = e.target.dataset.upload; if (!k) return;
  for (const f of e.target.files) {
    const name = await uploadPhoto(f);
    if (name) (data.content.sectionPhotos[k] ||= []).push(name);
  }
  renderSections(); changed(); status('');
});
async function uploadPhoto(f, kind = '') {
  status(kind === 'product' ? 'מעלה ומעצב כתמונת סטודיו...' : 'מעלה תמונה...');
  const image = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
  const res = await fetch(\`/edit/\${SLUG}/photo\`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: TOKEN, image, kind }) });
  if (!res.ok) { status('העלאת התמונה נכשלה'); return null; }
  return (await res.json()).name;
}

const status = (t) => { $('#status').textContent = t; };
let timer;
function changed() { dirty = true; status('יש שינויים שלא פורסמו'); clearTimeout(timer); timer = setTimeout(refresh, 350); }
async function refresh() {
  const res = await fetch(\`/edit/\${SLUG}/preview\`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: TOKEN, data }) });
  if (res.ok) { const y = $('#frame').contentWindow?.scrollY || 0; $('#frame').srcdoc = await res.text(); $('#frame').onload = () => $('#frame').contentWindow.scrollTo(0, y); }
}
$('#save').onclick = async () => {
  status('מפרסם...');
  const res = await fetch(\`/edit/\${SLUG}/save\`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: TOKEN, data, notify: document.getElementById('notifyOwner') ? document.getElementById('notifyOwner').checked : true }) });
  if (res.ok) { dirty = false; const r = await res.json(); status('✅ פורסם! '); const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.textContent = 'לצפייה באתר'; $('#status').append(a); }
  else status('השמירה נכשלה, נסה שוב');
};
$('#toggle').onclick = () => { $('#layout').classList.toggle('show-preview'); $('#toggle').textContent = $('#layout').classList.contains('show-preview') ? '✏️ עריכה' : '👁️ תצוגה'; };
window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
renderProducts(); renderServices(); renderPhotos(); renderSections(); refresh();
</script></body></html>`;
}
