import { funnelSummary, STATUS_LABEL, customerStatus, journeySteps, STAGES } from './funnel.js';
import { designsFor } from './templates.js';
import { buyUrl } from './domains.js';
import { LEAD_STATUS } from './leads.js';
import { costsPane, COSTS_STYLE } from './costspage.js';
import { previewEndsShort } from './preview.js';
import { waChat, welcomeText } from './welcome.js';
import { PLANS, planOf, yearlyOffered, googlePrice } from './plans.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `<style>
  body{font-family:system-ui,Arial,sans-serif;margin:0;background:#f4f5f7;color:#222}
  .wrap{max-width:1100px;margin:0 auto;padding:24px}
  h1{margin:0 0 16px} h2{margin:32px 0 12px}
  table{width:100%;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden}
  th,td{padding:10px;border-bottom:1px solid #eee;text-align:right;vertical-align:top;font-size:14px}
  th{background:#fafafa}
  .msg{background:#e7f5ec;border:1px solid #b7e2c4;padding:10px 14px;border-radius:8px;margin-bottom:16px}
  button{cursor:pointer;border:0;border-radius:6px;padding:6px 10px;margin:2px;background:#1f6feb;color:#fff;font-size:13px}
  button.grey{background:#888} button.red{background:#d33} button.green{background:#1a7f37}
  .badge{display:inline-block;padding:2px 8px;border-radius:99px;font-size:12px;background:#eee}
  .requested{background:#fff3cd} .active{background:#d1f2dc} .pending{background:#fde2e1}
  form.inline{display:inline} input{padding:7px;border:1px solid #ccc;border-radius:6px}
  nav a{margin-left:14px}
  *{box-sizing:border-box} input,textarea,select{max-width:100%} code{word-break:break-all}
  .tscroll{overflow-x:auto;-webkit-overflow-scrolling:touch;border-radius:10px}
  table.form td:first-child{width:42%} table.form input:not([type=checkbox]){width:100%}
  @media (max-width:700px){
    .wrap{padding:14px}
    h1{font-size:1.6rem}
    table.form tr, table.form td{display:block;width:100% !important} table.form td{border:0;padding:6px 10px} table.form tr{border-bottom:1px solid #eee;padding:6px 0}
    table.cards, table.cards tbody, table.cards tr, table.cards td{display:block;width:100%} table.cards tr:first-child{display:none}
    table.cards tr{border-bottom:2px solid #e5e7eb;padding:8px 0} table.cards td{border:0;padding:4px 12px}
    table.cards td:empty{display:none}
  }
</style>`;

const NAV = `<nav><a href="/admin">ניהול</a><a href="/admin/settings">הגדרות</a><a href="/admin/trendsloop">הזמנות Trendsloop</a><a href="/sim">סימולטור צ'אט</a>
  <form class="inline" method="post" action="/logout" style="float:left"><button class="grey">התנתק</button></form></nav>`;

const DOMAIN_STATUS = { active: '✅ פעיל', requested: 'הלקוח ביקש · לקנות ולחבר', dns_pending: '⏳ ממתין ל-DNS' };

// One place to buy a domain for a site, or connect one the customer already owns.
function domainActions(s, serverIp, porkbunReady = false) {
  const id = s.id;
  if (s.domain && s.domain_status === 'active') {
    return `<form class="inline" method="post" action="/admin/sites/${id}/domain"><button class="grey" name="action" value="check">🔍 בדוק DNS</button><button class="grey" name="action" value="cancel" onclick="return confirm('לנתק את ${esc(s.domain)} מהאתר? האתר יחזור לכתובת הזמנית.')">נתק דומיין</button></form>`;
  }
  if (s.domain && s.domain_status === 'dns_pending') {
    return `<details open style="max-width:340px"><summary>⏳ מחכה שה-DNS יפנה לשרת</summary>
      <small>אצל הרשם של הדומיין: רשומת A ל-<b>@</b> ול-<b>www</b> עם הערך <code dir="ltr">${esc(serverIp)}</code>. המערכת בודקת לבד כל 5 דקות ומפעילה אוטומטית (כולל HTTPS), ושולחת ללקוח הודעה.</small>
      <form method="post" action="/admin/sites/${id}/domain"><button name="action" value="check">🔍 בדוק עכשיו</button><button class="red" name="action" value="cancel">בטל</button></form></details>`;
  }
  return `<details${s.domain ? ' open' : ''} style="max-width:340px"><summary>🌐 דומיין לאתר</summary>
    <form method="post" action="/admin/sites/${id}/domain">
      <input name="domain" value="${esc(s.domain || '')}" placeholder="example.com" dir="ltr" style="width:100%" required>
      <button class="grey" name="action" value="quote">🔍 בדוק זמינות</button>
      <button type="button" class="green" onclick="const d=this.form.domain.value.trim().toLowerCase();if(!d)return;window.open(/\.il$/.test(d)?'https://domains.livedns.co.il/DomainWhois.aspx?Domain='+encodeURIComponent(d):'https://porkbun.com/checkout/search?q='+encodeURIComponent(d),'_blank','noopener')">🛒 קנה את הדומיין</button>
      ${porkbunReady ? `<button class="grey" name="action" value="register" onclick="return confirm('לקנות את הדומיין אוטומטית ב-Porkbun ולחבר לאתר? זה יחייב את היתרה שלך ב-Porkbun.')">💳 קנה אוטומטית ב-Porkbun</button>` : ''}
      <button name="action" value="connect">✅ קניתי / יש דומיין, חבר</button>
    </form>${s.domain ? `<form method="post" action="/admin/sites/${id}/domain"><button class="red" name="action" value="cancel">בטל בקשה</button></form>` : ''}</details>`;
}

const ADMIN_STYLE = `<style>
  .top{position:sticky;top:0;z-index:20;background:#fff;box-shadow:0 1px 0 #e5e7eb}
  .top .bar{max-width:1100px;margin:0 auto;display:flex;align-items:center;gap:8px;padding:10px 16px}
  .top .brand{font-weight:800;font-size:18px;margin-inline-end:auto}
  .top .bar a.lnk{color:#555;text-decoration:none;font-size:14px;padding:6px 8px;border-radius:8px}
  .top .bar a.lnk:hover{background:#f1f2f4}
  .tabs{max-width:1100px;margin:0 auto;display:flex;gap:4px;padding:0 10px;overflow-x:auto;scrollbar-width:none}
  .tabs::-webkit-scrollbar{display:none}
  .tabs button{background:none;color:#555;border-radius:0;margin:0;padding:10px 12px;font-size:15px;white-space:nowrap;border-bottom:3px solid transparent}
  .tabs button.on{color:#1f6feb;border-bottom-color:#1f6feb;font-weight:700}
  .cnt{display:inline-block;min-width:20px;padding:0 6px;border-radius:99px;background:#e5e7eb;color:#333;font-size:12px;line-height:20px;text-align:center}
  .cnt.hot{background:#d33;color:#fff}
  .pane{display:none} .pane.on{display:block}
  .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:8px 0 18px}
  .tile{background:#fff;border-radius:12px;padding:14px;text-decoration:none;color:inherit;border:1px solid #eceef1;display:block}
  .tile b{display:block;font-size:28px;line-height:1.1} .tile span{color:#666;font-size:13px}
  .tile.hot{border-color:#f3b4b0;background:#fff6f5}
  .card{background:#fff;border:1px solid #eceef1;border-radius:12px;padding:12px 14px;margin-bottom:8px}
  .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .row .main{flex:1 1 220px;min-width:0}
  .row .main .t{font-weight:700;font-size:15px}
  .row .main small{color:#666}
  .acts{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  .btn{display:inline-block;padding:6px 10px;border-radius:8px;background:#f1f2f4;color:#222;text-decoration:none;font-size:13px;white-space:nowrap;border:0}
  .btn.blue{background:#1f6feb;color:#fff} .btn.purple{background:#7b3fe4;color:#fff}
  details.more{flex:0 0 auto} details.more[open]{flex-basis:100%}
  details.more>summary{list-style:none;cursor:pointer;display:inline-block;padding:6px 10px;border-radius:8px;background:#f1f2f4;font-size:13px}
  details.more>summary::-webkit-details-marker{display:none}
  details.more[open]>summary{background:#e3ebfd;color:#1f6feb}
  details.more .box{margin-top:10px;padding-top:10px;border-top:1px dashed #e5e7eb;display:grid;gap:10px}
  .tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0 12px}
  .tools input[type=search]{flex:1 1 220px;padding:10px 12px;border-radius:10px;font-size:15px}
  .chip{background:#fff;color:#333;border:1px solid #d9dce1;border-radius:99px;padding:6px 12px;margin:0;font-size:13px}
  .chip.on{background:#1f6feb;border-color:#1f6feb;color:#fff}
  .sec{display:flex;align-items:baseline;gap:8px;margin:22px 0 10px} .sec h2{margin:0;font-size:18px}
  .empty{color:#888;padding:14px;text-align:center;background:#fff;border-radius:12px;border:1px dashed #d9dce1}
  .muted{color:#888;font-size:12px}
  .bulk{position:sticky;bottom:0;background:#fff;border-top:1px solid #e5e7eb;padding:10px;display:none;justify-content:space-between;align-items:center;margin:0 -14px}
  .bulk.on{display:flex}
  .pick{width:20px;height:20px}
  @media (max-width:700px){ .top .bar a.lnk span{display:none} .tile b{font-size:24px} }
</style>`;

// 972501234567 -> 050-1234567 (Israeli numbers), anything else as +number.
const phoneIL = (p) => { const d = String(p || ''); return /^972\d{8,9}$/.test(d) ? `0${d.slice(3, 5)}-${d.slice(5)}` : `+${d}`; };
const EDGE = { stuck: '#d33', active: '#e0a100', idle: '#bbb', waiting: '#5b5bd6', done: '#1a7f37' };
const DOMAIN_NEEDS = (s) => s.domain && s.domain_status !== 'active';

function siteCard(s, { siteUrl, serverIp, porkbunReady }) {
  const url = siteUrl(s);
  const kind = s.business.siteType === 'store' || (s.content?.products || []).length ? 'store' : 'showcase';
  const domainState = !s.domain ? 'none' : s.domain_status === 'active' ? 'active' : 'pending';
  const search = [s.business.name, s.business.category, s.owner_phone, phoneIL(s.owner_phone), phoneIL(s.owner_phone).replace('-', ''), s.domain, s.slug].join(' ').toLowerCase();
  const stock = (s.content.stock || []).length;
  return `<div class="card site" data-q="${esc(search)}" data-domain="${domainState}" data-kind="${esc(kind)}"><div class="row">
  <input type="checkbox" class="pick" form="bulkDel" name="ids" value="${s.id}" aria-label="סמן למחיקה">
  <div class="main"><div class="t">${esc(s.business.name)} ${s.business.gift ? '<span class="badge pending">🎁 אתר מתנה, עוד לא נמסר</span> ' : ''}${s.business.preview ? `<span class="badge pending">⏳ עוד לא שילם · יימחק ב-${esc(previewEndsShort(s))}</span> ` : ''}${s.domain ? `<span class="badge ${esc(s.domain_status)}" dir="ltr">${esc(s.domain)}</span>` : ''}</div>
    <small>${esc(s.business.category)}${s.business.category ? ' · ' : ''}<span dir="ltr">${esc(phoneIL(s.owner_phone))}</span> · עודכן ${esc(String(s.updated_at || '').slice(0, 10))}</small></div>
  <div class="acts">
    <a class="btn blue" href="/admin/sites/${s.id}/edit" target="_blank">✏️ ערוך</a>
    <a class="btn" href="${esc(url)}" target="_blank">🌐 פתח</a>
  </div>
  <details class="more"><summary>⋯ עוד פעולות${DOMAIN_NEEDS(s) ? ' <span class="cnt hot">!</span>' : ''}</summary><div class="box">
    <div><small>כתובת: <a href="${esc(url)}" target="_blank" dir="ltr">${esc(url)}</a> · <a href="/s/${esc(s.slug)}/" target="_blank">תצוגה מקדימה</a></small></div>
    ${stock ? `<form method="post" action="/admin/sites/${s.id}/swap-photos"><button class="grey" title="מחליף את התמונות שהמערכת בחרה (תמונות של הלקוח נשארות)">🔄 החלף תמונות (${stock})</button></form>` : ''}
    <div>${s.domain ? `<b>דומיין:</b> <span dir="ltr">${esc(s.domain)}</span> <span class="badge ${esc(s.domain_status)}">${DOMAIN_STATUS[s.domain_status] || 'ממתין'}</span> ${s.domain_price_ils ? `${s.domain_price_ils} ₪` : ''}${s.domain_status !== 'active' ? ` · <a href="${esc(buyUrl(s.domain))}" target="_blank" rel="noopener">🛒 קנה את הדומיין</a>` : ''}` : ''}
    ${domainActions(s, serverIp, porkbunReady)}</div>
    <form method="post" action="/admin/sites/delete" onsubmit="return confirm('למחוק את האתר ${esc(s.business.name).replace(/'/g, '')}? הוא יירד מהאוויר מיד.')"><input type="hidden" name="ids" value="${s.id}"><button class="red">🗑 מחק אתר</button></form>
  </div></details>
</div></div>`;
}

const shortDay = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : '');
/** "Paid until" / "late since" line on an approved customer's card (monthly subscription). */
function billingLine(b) {
  if (!b) return '';
  if (!b.due) return `<br><small style="color:#1a7f37">💳 ${esc(PLANS[b.plan].name)}, שולם עד ${esc(shortDay(b.paidUntil))}${b.plan === 'yearly' ? `.${esc(b.paidUntil.slice(0, 4))}` : ''}</small>`;
  const parts = [`💳 <b>המנוי לא שולם</b> מ-${esc(shortDay(b.paidUntil))}${b.daysLate ? ` (${b.daysLate} ימים)` : ''}`];
  if (b.claimed) parts.push('<b style="color:#1a7f37">הלקוח כתב ששילם: בדוק בביט ולחץ "✅ שולם"</b>');
  else if (b.reminders) parts.push(`נשלחו ${b.reminders} תזכורות`);
  if (b.error) parts.push(`⚠️ תזכורת לא נשלחה: ${esc(b.error.slice(0, 120))}`);
  return `<br><small style="color:#b45309">${parts.join(' · ')}</small>`;
}

/** "Confirm payment": income goes into the costs tab only after the admin presses it. */
function paymentBtn(u) {
  const p = u.payment || {};
  const form = (action, cls, label, ask) => `<form class="inline" method="post" action="/admin/users/payment"${ask ? ` onsubmit="return confirm('${ask}')"` : ''}><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="${cls}" name="action" value="${action}">${label}</button></form>`;
  if (p.monthly) return `<small style="color:#1a7f37">💰 משלם</small> ${form('stop', 'grey', '⏹ הפסיק לשלם', 'להפסיק את המנוי שלו בעלויות מהיום?')}`;
  const plus = u.google === 'wanted' && googlePrice() > 0;
  const extra = [planOf(u).id === 'yearly' ? `${planOf(u).amount()} ₪ לשנה מראש` : '', plus ? `${googlePrice()} ₪ חבילת גוגל` : ''].filter(Boolean);
  const btn = form('paid', 'blue', p.setup ? '💰 חזר לשלם' : '💰 אשר תשלום', extra.length ? `הלקוח בחר גם: ${extra.join(' + ')}. לאשר שהכל שולם? זה יירשם כהכנסה.` : 'לאשר שהלקוח שילם? דמי ההקמה והמנוי החודשי יירשמו כהכנסה.');
  return plus ? btn.replace('</form>', '<input type="hidden" name="google" value="1"></form>') : btn;
}

/** The one-time Google package: paid -> paste the review link (sent to the customer) -> done. */
function googleForm(u) {
  if (!googlePrice() && !u.google) return '';
  const open = `<form method="post" action="/admin/users/google"`;
  const phone = `<input type="hidden" name="phone" value="${esc(u.phone)}">`;
  if (!['paid', 'done'].includes(u.google)) return `${open} onsubmit="return confirm('לרשום שהלקוח שילם ${googlePrice()} ₪ על חבילת גוגל?')">${phone}<small>⭐ חבילת גוגל (${googlePrice()} ₪ חד פעמי)${u.google === 'wanted' ? ': <b>הלקוח ביקש</b>' : ''}</small> <button class="grey" name="action" value="paid">סמן ששולם</button></form>`;
  return `${open}>${phone}<small>⭐ <b>חבילת גוגל ${u.google === 'done' ? 'הושלמה' : 'שולמה, צריך להקים פרופיל'}</b>. קישור לביקורות (בפרופיל העסק: "בקשת ביקורות"):</small><br><input name="url" type="url" dir="ltr" required placeholder="https://g.page/r/..." value="${esc(u.review_url || '')}" style="width:min(100%,320px)"> <button class="green">שמור ושלח ללקוח</button></form>`;
}

/** Switch between the monthly and the yearly plan. */
function planForm(u) {
  const now = planOf(u);
  if (now.id === 'basic' && !yearlyOffered()) return '';
  const to = now.id === 'yearly' ? PLANS.basic : PLANS.yearly;
  return `<form method="post" action="/admin/users/plan" onsubmit="return confirm('להעביר ל${to.name} (${to.amount()} ₪ ${to.per}) מהתשלום הבא?')"><input type="hidden" name="phone" value="${esc(u.phone)}"><small>מסלול: <b>${now.name}</b> (${now.amount()} ₪ ${now.per})</small> <button class="grey" name="plan" value="${to.id}">העבר ל${to.name}</button></form>`;
}

/** Archive (hide, restorable) / restore / delete a customer, each with a confirm. */
function archiveBtns(u) {
  const form = (action, value, cls, label, ask, title) => `<form class="inline" method="post" action="${action}" onsubmit="return confirm('${ask}')"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="${cls}" name="action" value="${value}" title="${title}">${label}</button></form>`;
  const del = form('/admin/users/delete', 'delete', 'red', '🗑 מחק', `למחוק את +${esc(u.phone)} לגמרי? השיחה, האישור וההערות יימחקו ואי אפשר לשחזר. (האתר שלו לא נמחק.) אם רק לא רוצים לראות אותו, עדיף ארכיון.`, 'מחיקה לצמיתות');
  if (u.archived) return `${form('/admin/users/archive', 'restore', 'green', '↩️ החזר', `להחזיר את +${esc(u.phone)} לרשימת הלקוחות?`, 'החזרה מהארכיון')}${del}`;
  return `${form('/admin/users/archive', 'archive', 'grey', '🗄 לארכיון', `להעביר את +${esc(u.phone)} לארכיון? הוא ייעלם מהרשימה (אפשר להחזיר), והמנוי החודשי שלו ייעצר בעלויות.`, 'מסתיר מהרשימה, אפשר להחזיר')}${del}`;
}

/** "4 שעות" / "35 דקות" left to answer. */
const timeLeft = (h) => (h >= 2 ? `${Math.floor(h)} שעות` : h >= 1 ? 'שעה' : `${Math.max(1, Math.floor(h * 60))} דקות`);

/** Someone who wrote to the bot and hasn't paid: answer them from the bot's own number, the chat they already know. */
function leadReplyForm(u) {
  return `${leadMessageBox(u)}${u.optout ? '' : `<p style="margin:10px 0 0"><a style="display:inline-block;padding:9px 14px;border-radius:8px;background:#e7f7ec;color:#14692c;font-weight:700;text-decoration:none" href="${esc(waChat(u.phone, welcomeText({ name: u.name, siteUrl: u.siteUrl })))}" target="_blank" rel="noopener">💬 מהוואטסאפ שלי, עם הודעת ברוכים הבאים</a></p>`}${quietForm(u)}`;
}

/** Whether the bot answers this contact now, with a button to switch. */
function quietForm(u) {
  const btn = (action, label) => `<form method="post" action="/admin/users/quiet" style="margin-top:10px"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="grey" name="action" value="${action}">${label}</button></form>`;
  if (!u.quietUntil) return btn('on', '🤫 השתק את הבוט אצלו');
  const until = new Date(u.quietUntil).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `<p style="margin:10px 0 0;color:#5b5bd6;font-weight:700">🤫 הבוט שותק אצלו עד ${until}</p>${btn('off', '🤖 החזר את הבוט')}`;
}

function leadMessageBox(u) {
  if (u.optout) return '<p style="margin:0;color:#d33">🚫 ביקש הסרה, אי אפשר לשלוח לו הודעה.</p>';
  if (!u.window?.open) return `<p style="margin:0;color:#666">⏰ עברו יותר מ-24 שעות מההודעה האחרונה שלו, ולכן וואטסאפ לא מאפשר הודעה חופשית מהמספר של SiteUp. אפשר להתקשר, או ללחוץ "🤖 שלח מהבוט" ליד השם שלו ב<a href="/admin#data">לידים</a>.</p>`;
  return `<form method="post" action="/admin/users/message"><input type="hidden" name="phone" value="${esc(u.phone)}">
    <textarea name="text" rows="3" maxlength="4000" style="width:100%" placeholder="היי, כאן SiteUp 👋 ..." required></textarea><br>
    <button class="green">✉️ שלח מהמספר של SiteUp</button>
    <br><small style="color:#666">⏳ נשארו עוד ${timeLeft(u.window.hoursLeft)} לענות לו. אחרי שתשלח, הבוט ישתוק אצלו 24 שעות, ומה שהוא יכתוב יגיע אליך בהתראה.</small></form>`;
}

function customerCard({ u, c }) {
  const deliv = u.delivery ? `<br><small style="color:${u.delivery.status === 'failed' ? '#d33' : '#555'}">${u.delivery.status === 'failed' ? `⚠️ ההודעה האחרונה לא נמסרה: ${esc(u.delivery.reason || '')}` : ({ accepted: '📤 נשלחה', sent: '✓ נשלחה', delivered: '✓✓ נמסרה', read: '✓✓ נקראה' }[u.delivery.status] || '')}</small>` : '';
  const search = [u.phone, phoneIL(u.phone), phoneIL(u.phone).replace('-', ''), u.name, u.note, c.business, c.category].join(' ').toLowerCase();
  return `<div class="card cust" data-q="${esc(search)}" data-status="${c.status}" style="border-inline-start:5px solid ${EDGE[c.status]}"><div class="row">
  <div class="main"><div class="t">${esc(c.business || u.name || '')} <small dir="ltr">${esc(phoneIL(u.phone))}</small></div>
    <small>${STATUS_LABEL[c.status]} · ${esc(c.label)}${['done', 'waiting', 'idle'].includes(c.status) ? '' : ` (שלב ${c.step}/${c.total})`} · ${esc(c.ago)}</small>
    ${u.name && c.business ? `<br><small>בוואטסאפ: ${esc(u.name)}</small>` : ''}${u.note ? `<br><small>📝 ${esc(u.note)}</small>` : ''}${u.optout ? '<br><small style="color:#d33">🚫 ביקש הסרה מדיוור</small>' : ''}${billingLine(u.billing)}${u.google === 'paid' ? '<br><small style="color:#b45309">⭐ חבילת גוגל שולמה: צריך להקים פרופיל</small>' : u.google === 'wanted' && u.approved ? '<br><small style="color:#b45309">⭐ ביקש חבילת גוגל, עוד לא שולמה</small>' : ''}${deliv}</div>
  <div class="acts">
    ${u.approved || u.archived ? '' : `<form class="inline" method="post" action="/admin/users"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="green" name="action" value="approve">✅ אשר</button></form>`}
    ${u.archived ? '' : paymentBtn(u)}
    ${u.billing?.due && !u.archived ? `<form class="inline" method="post" action="/admin/users/paid" onsubmit="return confirm('לרשום ש-+${esc(u.phone)} שילם את המנוי ל-${esc(shortDay(u.billing.paidUntil))}?')"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="green">✅ שולם</button></form>` : ''}
    ${journeyBtn(u.phone)}
    ${archiveBtns(u)}
  </div>
  ${u.approved || u.archived ? '' : `<details class="more"><summary>✉️ שלח הודעה</summary><div class="box">${leadReplyForm(u)}</div></details>`}
  ${u.approved && !u.archived ? `<details class="more"><summary>⋯ עוד פעולות</summary><div class="box">
    <form method="post" action="/admin/users/message"><input type="hidden" name="phone" value="${esc(u.phone)}">
      <b>✉️ שלח הודעה</b><textarea name="text" rows="3" style="width:100%" required></textarea><br><label style="font-size:12px"><input type="checkbox" name="service" value="1"> הודעת שירות (לא פרסומת)</label><br><small style="color:#666">פרסומת: רק למי שהסכים מראש, לכתוב בהתחלה "פרסומת" ובסוף "להסרה השב הסר".</small><br><button class="green">שלח</button></form>
    ${planForm(u)}
    ${googleForm(u)}
    ${u.billing ? `<div><form class="inline" method="post" action="/admin/users/remind"><input type="hidden" name="phone" value="${esc(u.phone)}"><button title="שולח ללקוח עכשיו תזכורת לשלם את המנוי החודשי">📨 שלח תזכורת תשלום</button></form>
    ${u.billing.due ? '' : `<form class="inline" method="post" action="/admin/users/paid" onsubmit="return confirm('לרשום תשלום מראש? התשלום הבא יזוז ${planOf(u).id === 'yearly' ? 'בשנה' : 'בחודש'}.')"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="grey">💳 שילם מראש ל${planOf(u).id === 'yearly' ? 'שנה הבאה' : 'חודש הבא'}</button></form>`}</div>` : ''}
    <div><form class="inline" method="post" action="/admin/users/reset"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="grey" title="ההודעה הבאה שלו תתחיל מההתחלה">🔄 התחל מחדש</button></form>
    <form class="inline" method="post" action="/admin/users" onsubmit="return confirm('לחסום את +${esc(u.phone)}? הוא לא יוכל להשתמש בבוט.')"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="red" name="action" value="block">חסום</button></form></div>
  </div></details>` : ''}
</div></div>`;
}

// ---------- "data & leads" tab: loaded on first open from /admin/leads/data ----------
const LEADS_STYLE = `<style>
  .seg{display:inline-flex;background:#e9ebef;border-radius:10px;padding:3px;gap:2px;margin:4px 0 12px}
  .seg button{background:none;color:#444;margin:0;border-radius:8px;padding:7px 14px;font-size:14px}
  .seg button.on{background:#fff;color:#1f6feb;font-weight:700;box-shadow:0 1px 2px rgba(0,0,0,.08)}
  .lead .st{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}
  .lead .st button{background:#f1f2f4;color:#333;margin:0;padding:5px 9px;font-size:12px;border-radius:99px}
  .lead .st button.on{background:#1f6feb;color:#fff}
  .lead .st button.on[data-s=closed]{background:#1a7f37} .lead .st button.on[data-s=no],.lead .st button.on[data-s=dnc]{background:#6b7280}
  .lead .ed{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center}
  .lead .ed textarea{flex:1 1 240px;min-height:36px;padding:7px;border:1px solid #d9dce1;border-radius:8px;font:inherit;font-size:13px;resize:vertical}
  .lead .ed input[type=date]{padding:6px;border:1px solid #d9dce1;border-radius:8px;font-size:13px}
  .lead .saved{color:#1a7f37;font-size:12px;opacity:0;transition:opacity .3s} .lead .saved.on{opacity:1}
  .lead.due{border-inline-start:5px solid #e0a100}
  .lead .gift{margin-top:8px;padding:8px 10px;background:#f0fdf4;border-radius:8px;font-size:13px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .lead .gift button,.lead .gift .btn{margin:0;padding:5px 10px;font-size:12px}
  .pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;background:#eef2ff;color:#3730a3;margin-inline-start:4px}
  .pill.cu{background:#d1f2dc;color:#14532d}
  .pill.bot{background:#ede9fe;color:#5b21b6}
  .lead .botnote{color:#5b21b6}
  .lead .invite-err{margin-top:6px;padding:6px 10px;background:#fff7ed;color:#9a3412;border-radius:8px;font-size:13px}
  .tools select{padding:9px;border:1px solid #d9dce1;border-radius:10px;font-size:14px;background:#fff;max-width:200px}
  .charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:10px}
  .chart h3{margin:0 0 10px;font-size:15px} .chart .sub{color:#666;font-size:12px;margin:-6px 0 10px}
  .hb{display:grid;grid-template-columns:minmax(90px,38%) 1fr auto;gap:8px;align-items:center;font-size:13px;margin:5px 0}
  .hb .l{overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .hb .v{color:#333;font-variant-numeric:tabular-nums;min-width:28px;text-align:left}
  .hb .tr{background:#f1f2f4;border-radius:4px;height:14px;position:relative}
  .hb .b{position:absolute;inset-block:0;inset-inline-start:0;background:#1f6feb;border-start-end-radius:4px;border-end-end-radius:4px;min-width:3px}
  .hb .b2{position:absolute;inset-block:0;inset-inline-start:0;background:#93b4f5;border-start-end-radius:4px;border-end-end-radius:4px}
  .cols{display:flex;align-items:flex-end;gap:6px;height:130px;padding-top:16px}
  .cols .c{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;font-size:11px;color:#666}
  .cols .c i{display:block;width:70%;max-width:34px;background:#1f6feb;border-radius:4px 4px 0 0;min-height:2px}
  .cols .c b{font-size:12px;color:#333;font-weight:600}
  .cols.dense{gap:2px} .cols.dense .c span{font-size:9px;letter-spacing:-.3px} .cols.dense .c b{font-size:10px}
  .legend{display:flex;gap:12px;font-size:12px;color:#555;margin:-4px 0 8px} .legend span:before{content:"";display:inline-block;width:10px;height:10px;border-radius:2px;margin-inline-end:4px;vertical-align:-1px;background:var(--c)}
  .pill.who{background:#fdf2e9;color:#8a4b0f} .pill.paid{background:#d1f2dc;color:#14532d} .pill.owe{background:#fff4d6;color:#7a5200}
  .lead .cm{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px;padding:7px 9px;background:#f6f8fa;border-radius:8px;font-size:13px}
  .lead .cm button,.team button{margin:0;padding:5px 10px;font-size:12px}
  .lead .cm select,.lead .cm input,.team input{padding:5px 7px;border:1px solid #d9dce1;border-radius:8px;font-size:13px;max-width:130px}
  .team .rep{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .team table{width:100%;border-collapse:collapse;font-size:13px} .team td,.team th{padding:6px 4px;border-bottom:1px solid #eee;text-align:start}
  .script{white-space:pre-wrap;font-size:14px;line-height:1.6;max-height:60vh;overflow:auto;margin-top:8px}
</style>`;

const LEADS_PANE = `<section class="pane" id="p-data">
<div class="seg" role="tablist"><button type="button" data-view="leads" class="on">🎯 לקוחות פוטנציאליים</button><button type="button" data-view="stats">📊 ניתוח נתונים</button><button type="button" data-view="team">👩‍💼 נציגים ועמלות</button></div>
<div id="dataLoading" class="empty">טוען נתונים…</div>
<div id="v-leads" style="display:none">
  <div class="tiles" id="leadTiles"></div>
  <details class="card" id="scriptBox"><summary><b>📞 תסריט שיחה</b></summary><div class="script"></div></details>
  <div class="tools"><input type="search" id="lq" placeholder="🔍 חיפוש לפי שם, טלפון, עיר או הערה">
    <select id="ltrade" aria-label="תחום"><option value="">כל התחומים</option></select>
    <select id="lcity" aria-label="עיר"><option value="">כל הערים</option></select></div>
  <div class="tools" id="lchips"></div>
  <div id="leadList"></div>
  <div class="empty" id="leadNone" style="display:none">לא נמצאו לידים</div>
  <p style="text-align:center"><button type="button" class="grey" id="leadMore" style="display:none">הצג עוד</button></p>
</div>
<div id="v-stats" style="display:none"></div>
<div id="v-team" class="team" style="display:none"></div>
<details class="card" id="importBox" style="margin-top:16px"><summary><b>⬆️ ייבוא וייצוא לידים</b></summary>
  <p class="muted">מעלים את קובץ הלידים (CSV עם העמודות #, שם העסק, תחום, עיר, טלפון…). ייבוא חוזר מעדכן פרטים ומוסיף שורות חדשות, בלי למחוק סטטוסים והערות. אפשר להעלות גם את תסריט השיחה (קובץ טקסט או md).</p>
  <div class="row"><label>קובץ לידים (CSV) <input type="file" id="fCsv" accept=".csv,text/csv"></label>
  <label>תסריט שיחה <input type="file" id="fScript" accept=".md,.txt,text/plain,text/markdown"></label>
  <button type="button" class="green" id="doImport">ייבא</button> <span id="impMsg" class="muted"></span></div>
  <p><a class="btn" href="/admin/leads/export.csv">⬇️ הורד את כל הלידים עם הסטטוסים (Excel/CSV)</a></p>
</details>
</section>`;

// Client code for the tab. No template placeholders inside: plain string concatenation only.
const LEADS_SCRIPT = String.raw`<script>
(function(){
  const STATUS = __STATUS__;
  const SN = Object.fromEntries(STATUS);
  // The same tab serves the admin and a sales rep's page (/calls), which sets window.LEADS_CALLER.
  const REP = !!window.LEADS_CALLER;
  const DATA_URL = REP ? '/calls/data' : '/admin/leads/data', SAVE_URL = REP ? '/calls/leads/' : '/admin/leads/';
  const nis = (n) => '₪' + Math.round(Number(n) || 0).toLocaleString('he-IL');
  const dmy = (t) => t ? new Date(String(t).replace(' ', 'T') + (String(t).length > 10 ? 'Z' : '')).toLocaleDateString('he-IL') : '';
  const PAGE = 40;
  let D = null, loading = false, view = 'leads', shown = PAGE, filt = { s: 'all', t: '', c: '', q: '' };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const intl = (p) => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '972' + d.slice(1); return d; };
  const isDue = (l) => l.f && l.f <= today && !['closed', 'no', 'dnc'].includes(l.s);
  // Wrote to the bot, hasn't paid and wasn't ruled out: these come first in the list.
  const isBot = (l) => !!l.bot && !l.cu && !['closed', 'no', 'dnc'].includes(l.s);
  const pct = (a, b) => { if (!b) return '0%'; const v = (a / b) * 100; return (v > 0 && v < 10 ? v.toFixed(1) : Math.round(v)) + '%'; };

  function load(){
    if (loading) return; loading = true;
    fetch(DATA_URL, { credentials: 'same-origin' }).then((r) => { if (r.status === 401) { location.reload(); throw new Error(); } return r.json(); }).then((d) => { D = d; loading = false; $('dataLoading').style.display = 'none'; render(); })
      .catch(() => { loading = false; $('dataLoading').textContent = 'לא הצלחתי לטעון את הנתונים. נסה לרענן.'; });
  }
  function tile(n, label, hot, go){ return '<a class="tile' + (hot && n ? ' hot' : '') + '" href="#data"' + (go ? ' data-ls="' + go + '"' : '') + '><b>' + n + '</b><span>' + label + '</span></a>'; }

  function render(){
    document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    ['leads', 'stats', 'team'].forEach((v) => { if ($('v-' + v)) $('v-' + v).style.display = view === v ? '' : 'none'; });
    if ($('importBox')) $('importBox').open = !D.leads.length;
    if (view === 'leads') renderLeads(); else if (view === 'team') renderTeam(); else renderStats();
  }

  function renderLeads(){
    if (!D.leads.length) { $('leadTiles').innerHTML = ''; $('leadList').innerHTML = '<div class="empty">' + (REP ? 'עדיין אין לידים.' : 'עדיין אין לידים. מעלים את קובץ הלידים בתיבה "ייבוא וייצוא" למטה.') + '</div>'; $('scriptBox').style.display = 'none'; return; }
    const B = recount(), total = D.leads.length, called = total - B[''];
    const M = D.me;
    $('leadTiles').innerHTML = (M ? tile(M.deals, 'עסקאות שסגרת 🎉', false, 'mine') + tile(nis(M.earned), 'עמלות שהרווחת') + tile(nis(M.earned - M.paid), 'עמלות שעוד לא שולמו', M.earned > M.paid) : '')
      + tile(D.leads.filter(isBot).length, 'פנו לבוט ולא שילמו 🤖', D.leads.some(isBot), 'bot') + tile(total, 'לידים בסך הכול', false, 'all') + tile(called, 'התקשרנו (' + pct(called, total) + ')') + tile(D.leads.filter(isDue).length, 'לחזור אליהם היום', true, 'due')
      + tile(B.interested + B.sent, 'מעוניינים / נשלחה דוגמה', false, 'interested') + (M ? '' : tile(B.closed, 'נסגרו', false, 'closed') + tile(D.leads.filter((l) => l.cu).length, 'כבר לקוחות SiteUp', false, 'cu'));
    $('scriptBox').style.display = D.script ? '' : 'none';
    $('scriptBox').querySelector('.script').textContent = D.script;
    const fill = (sel, key, label) => { const cur = sel.value; const m = {}; D.leads.forEach((l) => { const k = l[key] || ''; if (k) m[k] = (m[k] || 0) + 1; });
      sel.innerHTML = '<option value="">' + label + '</option>' + Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => '<option value="' + esc(k) + '">' + esc(k) + ' (' + n + ')</option>').join(''); sel.value = cur; };
    fill($('ltrade'), 't', 'כל התחומים'); fill($('lcity'), 'c', 'כל הערים');
    const cnt = { all: D.leads.length, bot: D.leads.filter(isBot).length, due: D.leads.filter(isDue).length, gift: D.leads.filter((l) => l.g).length };
    STATUS.forEach(([k]) => { cnt['s:' + k] = D.leads.filter((l) => (l.s || '') === k).length; });
    $('lchips').innerHTML = [['all', 'הכל'], ['bot', '🤖 פנו לבוט ולא שילמו'], ['due', '⏰ לחזור היום'], ['gift', '🎁 אתרי מתנה']].concat(STATUS.map(([k, l]) => ['s:' + k, l])).filter(([k]) => k === 'all' || cnt[k])
      .map(([k, l]) => '<button type="button" class="chip' + (filt.s === k ? ' on' : '') + '" data-f="' + k + '">' + esc(l) + ' (' + cnt[k] + ')</button>').join('');
    list();
  }

  function match(l){
    if (filt.s === 'due' && !isDue(l)) return false;
    if (filt.s === 'bot' && !isBot(l)) return false;
    if (filt.s === 'cu' && !l.cu) return false;
    if (filt.s === 'gift' && !l.g) return false;
    if (filt.s === 'mine' && !(D.me && l.cb === D.me.id)) return false;
    if (filt.s.startsWith('s:') && (l.s || '') !== filt.s.slice(2)) return false;
    if (filt.t && l.t !== filt.t) return false;
    if (filt.c && l.c !== filt.c) return false;
    if (/^#\d+$/.test(filt.q)) return '#' + l.id === filt.q;
    if (filt.q) { const h = [l.n, l.p, String(l.p || '').replace(/\D/g, ''), l.c, l.a, l.t, l.cn, l.note, l.ub, '#' + l.id].join(' ').toLowerCase(); if (!h.includes(filt.q)) return false; }
    return true;
  }
  function card(l){
    const wa = intl(l.p);
    return '<div class="card lead' + (isDue(l) ? ' due' : '') + '" data-id="' + l.id + '"><div class="row"><div class="main">'
      + '<div class="t">' + esc(l.n) + (l.cu ? ' <span class="pill cu">✅ כבר לקוח SiteUp</span>' : '') + (isBot(l) ? ' <span class="pill bot">🤖 פנה לבוט, עוד לא שילם</span>' : '') + (l.s ? ' <span class="pill">' + esc(SN[l.s]) + '</span>' : '') + (l.ub && !REP ? ' <span class="pill who" title="עדכון אחרון">👩‍💼 ' + esc(l.ub) + ' · ' + esc(dmy(l.ua)) + '</span>' : '') + '</div>'
      + '<small>' + esc([l.t, l.c, l.a, '#' + l.id].filter(Boolean).join(' · ')) + (l.at ? ' · ' + l.at + ' שיחות' : '') + (l.lc ? ' · אחרונה ' + esc(new Date(l.lc.replace(' ', 'T') + 'Z').toLocaleDateString('he-IL')) : '') + '</small>'
      + (l.ws ? '<br><small class="botnote">🤖 הבוט שלח לו הודעה · ' + esc(dmy(l.ws)) + (l.wsb ? ' · ' + esc(l.wsb) : '') + '</small>' : '')
      + (l.bn ? '<br><small class="botnote">' + esc(l.bn) + '</small>' : '') + (l.note ? '<br><small class="muted">ℹ️ ' + esc(l.note) + '</small>' : '') + '</div>'
      + '<div class="acts"><a class="btn blue" href="tel:' + esc(String(l.p).replace(/[^\d+]/g, '')) + '" dir="ltr">📞 ' + esc(l.p) + '</a>'
      + (/^9725\d{8}$/.test(wa) ? '<button type="button" class="green" data-invite title="הבוט של SiteUp שולח לו הודעה מהמספר של העסק, עם כפתור להתחיל לבנות אתר. רק אחרי שהסכים בטלפון">🤖 שלח מהבוט</button>'
        + '<a class="btn" href="https://wa.me/' + wa + '" target="_blank" rel="noopener" title="פותח שיחה מהוואטסאפ שלך. רק אחרי שהסכים בטלפון לקבל הודעה">💬 מהוואטסאפ שלי</a>' : '')
      + (/^https:\/\//.test(l.src || '') ? '<a class="btn" href="' + esc(l.src) + '" target="_blank" rel="noopener noreferrer">מקור</a>' : '')
      + (l.g || REP ? '' : '<button type="button" class="grey" data-gift title="בונה לעסק אתר מוכן עם תמונות להמחשה, כדי לשלוח לו: הכנתי לך אתר">🎁 הכן אתר מתנה</button>') + '</div></div>'
      + (l.g ? '<div class="gift">🎁 <b>אתר מתנה:</b> <a href="' + esc(l.g.url) + '" target="_blank" rel="noopener" dir="ltr">' + esc(l.g.url.replace(/^https?:\/\//, '')) + '</a>'
        + ' <button type="button" class="grey" data-gcopy>📋 העתק הודעה</button>'
        + (l.g.wa ? '<a class="btn" data-gsend href="' + esc(l.g.wa) + '" target="_blank" rel="noopener">💬 שלח בוואטסאפ</a>' : '<small class="muted">(מספר לא נייד: שלחו את ההודעה בדרך אחרת)</small>') + '</div>' : '')
      + '<div class="st">' + STATUS.slice(1).map(([k, lb]) => '<button type="button" data-s="' + k + '"' + (l.s === k ? ' class="on"' : '') + '>' + esc(lb) + '</button>').join('') + '</div>'
      + '<div class="ed"><textarea rows="1" placeholder="הערות מהשיחה…" data-k="call_note">' + esc(l.cn || '') + '</textarea>'
      + '<label class="muted">מעקב <input type="date" data-k="follow_up" value="' + esc(l.f || '') + '"></label><span class="saved">✓ נשמר</span></div>' + commission(l) + '</div>';
  }
  // Commission line of a closed deal.
  // Totals of deals: deal commissions plus shares of monthly payments.
  const monthlyOf = (a) => a.reduce((t, l) => t + (l.mo || []).reduce((x, m) => x + m.a, 0), 0);
  const earnedOf = (a) => a.reduce((t, l) => t + (Number(l.cm) || 0), 0) + monthlyOf(a);
  const paidOf = (a) => a.reduce((t, l) => t + (l.cp ? Number(l.cm) || 0 : 0) + (l.mo || []).reduce((x, m) => x + (m.p ? m.a : 0), 0), 0);
  const rate = (c) => c.kind === 'fixed' ? nis(c.commission) : c.commission + '%';
  // Deal amount box: the commission is a percent of it.
  const dealBox = (l, locked) => locked ? 'סכום העסקה: <b>' + (l.da == null ? '—' : nis(l.da)) + '</b> · '
    : '<label>סכום העסקה <input type="number" min="0" step="1" data-k="deal_amount" value="' + esc(l.da == null ? '' : l.da) + '" placeholder="כמה שילם"> ₪</label> · ';
  function commission(l){
    if (REP) {
      if (!l.cb) return l.s === 'closed' ? '<div class="cm">' + dealBox(l, false) + '</div>' : '';
      if (l.cb !== D.me.id) return '<div class="cm">נסגר ע"י ' + esc(l.cbn) + '</div>';
      return '<div class="cm">' + dealBox(l, !!l.cp) + '💰 העמלה שלך: '
        + (l.cm == null ? '<b>' + esc(l.cpct) + '% מהסכום</b> <span class="muted">(רשמי את סכום העסקה)</span>' : '<b>' + nis(l.cm) + '</b>' + (l.cpct != null ? ' <span class="muted">(' + esc(l.cpct) + '%)</span>' : ''))
        + ' ' + (l.cp ? '<span class="pill paid">✅ שולמה ' + esc(dmy(l.cp)) + '</span>' : '<span class="pill owe">ממתינה לתשלום</span>')
        + (l.mo && l.mo.length ? '<br>💳 ועוד ' + nis(l.mo.reduce((t, m) => t + m.a, 0)) + ' מ-' + l.mo.length + ' תשלומים חודשיים של הלקוח' : l.cpct != null ? '<br><span class="muted">💳 וגם ' + esc(l.cpct) + '% מכל תשלום חודשי של הלקוח</span>' : '') + '</div>';
    }
    const reps = D.callers || [];
    if (!l.cb && (l.s !== 'closed' || !reps.length)) return l.s === 'closed' ? '<div class="cm">' + dealBox(l, false) + '</div>' : '';
    if (!l.cb) return '<div class="cm">' + dealBox(l, false) + '💰 לזכות נציג בעמלה: <select data-cm="caller_id"><option value="">בחר נציג</option>' + reps.map((c) => '<option value="' + c.id + '">' + esc(c.name) + ' (' + rate(c) + ')</option>').join('') + '</select></div>';
    return '<div class="cm">' + dealBox(l, !!l.cp) + '💰 עמלה ל' + esc(l.cbn) + (l.cpct != null ? ' (' + esc(l.cpct) + '%)' : '') + ': <input type="number" min="0" step="1" data-cm="amount" value="' + esc(l.cm == null ? '' : l.cm) + '" placeholder="אחרי שנרשם סכום" aria-label="סכום העמלה"> ₪'
      + (l.cp ? ' <span class="pill paid">✅ שולמה ' + esc(dmy(l.cp)) + '</span> <button type="button" class="grey" data-cm="paid" data-v="0">בטל סימון</button>'
        : ' <span class="pill owe">לא שולמה</span> <button type="button" class="green" data-cm="paid" data-v="1">✓ סמן ששולמה</button>')
      + (l.cu ? ' <span class="pill cu">✅ הפך ללקוח בבוט</span>' : ' <span class="muted">עדיין לא מופיע כלקוח בבוט</span>')
      + (l.cp ? '' : ' <button type="button" class="grey" data-cm="caller_id" data-v="">בטל עמלה</button>') + '</div>';
  }
  function saveCm(el, body){
    const c = el.closest('.lead'); const id = Number(c.dataset.id);
    fetch('/admin/leads/' + id + '/commission', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || ''); return j; }))
      .then((u) => { const l = Object.assign(D.leads.find((x) => x.id === id), u); c.outerHTML = card(l); const n = document.querySelector('.lead[data-id="' + id + '"]'); if (n) flash(n); })
      .catch((e) => alert(e.message || 'השמירה נכשלה'));
  }

  // ----- sales reps and their commissions (admin only) -----
  function renderTeam(){
    const reps = D.callers || [];
    const deals = D.leads.filter((l) => l.cb);
    const sum = (a) => earnedOf(a), sumPaid = (a) => paidOf(a);
    let h = '<div class="card"><h3 style="margin-top:0">👩‍💼 נציגי מכירות</h3><p class="muted">לכל נציג יש סיסמה משלו. הוא נכנס בכתובת <a href="' + esc(D.callsUrl) + '" target="_blank" rel="noopener" dir="ltr">' + esc(D.callsUrl) + '</a>, רואה רק את הלידים ותסריט השיחה (בלי לקוחות, עלויות והגדרות), מתקשר ומעדכן סטטוס והערות. כל עדכון שלו מופיע כאן מיד. כשהוא מסמן "נסגר 🎉" נרשמת לו העמלה (באחוזים: מסכום העסקה שנרשם בליד), ואתה מקבל הודעה בוואטסאפ.</p>';
    h += reps.map((c) => { const mine = deals.filter((l) => l.cb === c.id), owed = sum(mine) - sumPaid(mine);
      return '<div class="card" data-rep="' + c.id + '"><div class="rep"><b>' + esc(c.name) + '</b>' + (c.active ? '' : ' <span class="pill">מושבת</span>')
        + '<span class="muted">' + mine.length + ' עסקאות · הרוויח ' + nis(sum(mine)) + ' (מזה ' + nis(monthlyOf(mine)) + ' מתשלומים חודשיים) · שולם ' + nis(sumPaid(mine)) + ' · <b>נשאר לשלם ' + nis(owed) + '</b></span>'
        + (owed > 0 ? '<button type="button" class="green" data-mo="payall" data-c="' + c.id + '">✓ שילמתי לו/ה הכל</button>' : '') + '</div>'
        + '<div class="rep" style="margin-top:8px"><label class="muted">עמלה לעסקה <input type="number" min="0" step="1" data-r="commission" value="' + esc(c.commission) + '"></label>' + kindSel(c.kind)
        + '<label class="muted">סיסמה חדשה <input type="text" data-r="password" placeholder="השאר ריק" autocomplete="off"></label>'
        + '<button type="button" data-ra="update">שמור</button><button type="button" class="grey" data-ra="toggle">' + (c.active ? 'השבת כניסה' : 'הפעל כניסה') + '</button>'
        + '<button type="button" class="red" data-ra="delete">מחק</button><span class="muted" data-r="msg"></span></div></div>'; }).join('');
    h += '<div class="card" data-rep="new"><b>➕ נציג חדש</b><div class="rep" style="margin-top:8px"><input type="text" data-r="name" placeholder="שם (למשל ארין)">'
      + '<input type="text" data-r="password" placeholder="סיסמה (8 תווים לפחות)" autocomplete="off"><label class="muted">עמלה לעסקה <input type="number" min="0" step="1" data-r="commission" placeholder="80"></label>' + kindSel('pct')
      + '<button type="button" class="green" data-ra="add">הוסף</button><span class="muted" data-r="msg"></span></div></div></div>';
    if (deals.length) {
      h += '<div class="card"><h3 style="margin-top:0">💰 עסקאות ועמלות</h3><table><tr><th>עסק</th><th>נציג</th><th>נסגר</th><th>סכום עסקה</th><th>עמלה</th><th>מצב</th><th>מתשלומים חודשיים</th></tr>'
        + deals.sort((a, b) => String(b.ca).localeCompare(String(a.ca))).map((l) => '<tr><td><a href="#data" data-goto="' + l.id + '">' + esc(l.n) + '</a>' + (l.cu ? ' ✅' : '') + '</td><td>' + esc(l.cbn) + '</td><td>' + esc(dmy(l.ca)) + '</td><td>' + (l.da == null ? '—' : nis(l.da)) + '</td><td>' + (l.cm == null ? (l.cpct != null ? l.cpct + '% · חסר סכום' : '—') : nis(l.cm)) + '</td><td>' + (l.cp ? '✅ שולם ' + esc(dmy(l.cp)) : '⏳ לא שולם') + '</td><td>' + (l.mo.length ? nis(l.mo.reduce((t, m) => t + m.a, 0)) + ' (' + l.mo.length + ' חודשים)' : '—')
          + (l.cpct != null ? ' <button type="button" class="grey" data-mo="add" data-l="' + l.id + '" title="אם הלקוח שילם חודש והמספר שלו בבוט שונה מהטלפון בליד">➕ חודש</button>' : '') + '</td></tr>').join('')
        + '</table><p class="muted">✅ ליד השם = העסק כבר מופיע כלקוח בבוט. לחיצה על שם פותחת את הליד, ושם מסמנים ששולם או משנים סכום.<br>💳 כשאתה לוחץ "✅ שולם" על התשלום החודשי של לקוח שנציג סגר, הנציג מקבל אוטומטית את האחוז שלו מהתשלום. זה עובד כשמספר הוואטסאפ של הלקוח הוא הטלפון שבליד. אם לא, לוחצים "➕ חודש" בטבלה.</p></div>';
      const rows = deals.flatMap((l) => l.mo.map((m) => ({ ...m, l: l }))).sort((a, b) => b.d.localeCompare(a.d));
      if (rows.length) h += '<div class="card"><h3 style="margin-top:0">💳 עמלות מתשלומים חודשיים</h3><table><tr><th>עסק</th><th>נציג</th><th>חודש ששולם</th><th>תשלום</th><th>עמלה</th><th>מצב</th></tr>'
        + rows.map((m) => '<tr><td>' + esc(m.l.n) + '</td><td>' + esc(m.l.cbn) + '</td><td>' + esc(dmy(m.d)) + '</td><td>' + nis(m.b) + '</td><td>' + nis(m.a) + '</td><td>'
          + (m.p ? '✅ שולם ' + esc(dmy(m.p)) + ' <button type="button" class="grey" data-mo="paid" data-id="' + m.id + '" data-v="0">בטל</button>'
            : '<button type="button" class="green" data-mo="paid" data-id="' + m.id + '" data-v="1">✓ שולם</button> <button type="button" class="grey" data-mo="delete" data-id="' + m.id + '">מחק</button>') + '</td></tr>').join('') + '</table></div>';
    }
    $('v-team').innerHTML = h;
  }
  function moAction(btn){
    const a = btn.dataset.mo;
    if (a === 'payall' && !confirm('לסמן שכל העמלות שנשארו שולמו?')) return;
    const body = a === 'payall' ? { action: a, caller_id: btn.dataset.c } : a === 'add' ? { action: a, lead_id: btn.dataset.l } : a === 'paid' ? { action: a, id: btn.dataset.id, paid: btn.dataset.v === '1' } : { action: a, id: btn.dataset.id };
    fetch('/admin/rep-monthly', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || 'נכשל'); return j; }))
      .then((j) => { j.leads.forEach((u) => Object.assign(D.leads.find((x) => x.id === u.id), u)); renderTeam(); })
      .catch((e) => alert(e.message));
  }
  function kindSel(k){ return '<select data-r="kind" aria-label="סוג העמלה"><option value="pct"' + (k !== 'fixed' ? ' selected' : '') + '>% מסכום העסקה</option><option value="fixed"' + (k === 'fixed' ? ' selected' : '') + '>₪ קבוע לעסקה</option></select>'; }
  function repAction(btn){
    const box = btn.closest('[data-rep]'), id = box.dataset.rep, a = btn.dataset.ra;
    const val = (k) => { const e = box.querySelector('[data-r="' + k + '"]'); return e ? e.value.trim() : undefined; };
    const c = (D.callers || []).find((x) => String(x.id) === id);
    if (a === 'delete' && !confirm('למחוק את ' + c.name + '? העסקאות והעמלות שלו יישארו בהיסטוריה.')) return;
    const body = a === 'add' ? { action: 'add', name: val('name'), password: val('password'), commission: val('commission'), kind: val('kind') }
      : a === 'update' ? { action: 'update', id: id, commission: val('commission'), kind: val('kind'), password: val('password') || undefined }
      : a === 'toggle' ? { action: 'update', id: id, active: !c.active } : { action: 'delete', id: id };
    fetch('/admin/callers', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || 'נכשל'); return j; }))
      .then((j) => { D.callers = j.callers; renderTeam(); })
      .catch((e) => { box.querySelector('[data-r="msg"]').textContent = '⚠️ ' + e.message; });
  }
  function list(){
    const rows = D.leads.filter(match).sort((a, b) => (isBot(b) - isBot(a)) || (isBot(a) && String(b.bot).localeCompare(String(a.bot))) || (isDue(b) - isDue(a)) || a.id - b.id);
    $('leadList').innerHTML = rows.slice(0, shown).map(card).join('');
    $('leadNone').style.display = rows.length ? 'none' : '';
    $('leadMore').style.display = rows.length > shown ? '' : 'none';
    $('leadMore').textContent = 'הצג עוד (' + (rows.length - shown) + ' נוספים)';
  }

  function save(el, body){
    const id = Number(el.closest('.lead').dataset.id);
    return fetch(SAVE_URL + id, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => r.json().catch(() => ({})).then((j) => { if (r.status === 401) location.reload(); if (!r.ok) throw new Error(j.error || ''); return j; }))
      .then((u) => { const l = D.leads.find((x) => x.id === id); Object.assign(l, u); if (D.stats) D.stats.leads.byStatus = recount(); if (D.me) refreshMe(); return l; })
      .catch((e) => { alert(e.message || 'השמירה נכשלה. בדוק את החיבור ונסה שוב.'); });
  }
  // A rep's own totals, after she closes (or un-closes) a deal.
  function refreshMe(){
    const mine = D.leads.filter((l) => l.cb === D.me.id);
    D.me.deals = mine.length; D.me.earned = earnedOf(mine); D.me.paid = paidOf(mine);
    renderLeads();
  }
  function recount(){ const b = {}; STATUS.forEach(([k]) => { b[k] = 0; }); D.leads.forEach((l) => { b[l.s || '']++; }); return b; }
  function flash(card){ const s = card.querySelector('.saved'); s.classList.add('on'); setTimeout(() => s.classList.remove('on'), 1200); }

  // ----- analytics -----
  function bars(items, opt){
    opt = opt || {};
    const max = Math.max(1, ...items.map((i) => i.n));
    return items.map((i) => '<div class="hb" title="' + esc(i.label) + ': ' + i.n + (opt.tip ? opt.tip(i) : '') + '"><span class="l">' + esc(i.label) + '</span><span class="tr">'
      + '<span class="b' + (opt.two ? '2' : '') + '" style="width:' + (i.n / max * 100) + '%"></span>' + (opt.two ? '<span class="b" style="width:' + (opt.two(i) / max * 100) + '%"></span>' : '') + '</span><span class="v">' + (opt.val ? opt.val(i) : i.n) + '</span></div>').join('') || '<div class="muted">אין עדיין נתונים</div>';
  }
  function cols(items, tip){
    const max = Math.max(1, ...items.map((i) => i.n));
    return '<div class="cols' + (items.length > 10 ? ' dense' : '') + '">' + items.map((i) => '<div class="c" title="' + (tip ? tip(i) : 'שבוע שהסתיים ב-' + esc(i.label) + ': ' + i.n) + '"><b>' + (i.n || '') + '</b><i style="height:' + (i.n / max * 100) + '%"></i><span>' + esc(i.label) + '</span></div>').join('') + '</div>';
  }
  const box = (title, body, sub) => '<div class="card chart"><h3>' + title + '</h3>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + body + '</div>';
  const SRC = { direct: 'ישיר (קישור בוואטסאפ, הודעה, הקלדה)', facebook: 'פייסבוק', instagram: 'אינסטגרם', google: 'גוגל', search: 'מנוע חיפוש אחר', whatsapp: 'וואטסאפ', tiktok: 'טיקטוק', siteup: 'מאתר SiteUp' };
  function visitsHtml(V){
    if (!V) return '';
    const day = (i) => esc(i.label) + ': ' + i.n + ' מבקרים, ' + i.views + ' צפיות';
    const src = (items) => bars(items.map((i) => ({ label: SRC[i.label] || i.label, n: i.n })));
    const CK = { whatsapp: '💬 וואטסאפ', call: '📞 חיוג', order: '🛒 הזמנה בוואטסאפ', email: '✉️ מייל', map: '📍 מפה / ווייז', facebook: 'פייסבוק', instagram: 'אינסטגרם', tiktok: 'טיקטוק' };
    const clicks = (P) => P.byClick && P.byClick.length ? bars(P.byClick.map((i) => ({ label: CK[i.label] || i.label, n: i.n, clicks: i.clicks })), { tip: (i) => ' אנשים · ' + i.clicks + ' לחיצות' }) : '<div class="muted">עדיין אף אחד לא לחץ</div>';
    const part = (title, P, extra) => '<div class="sec"><h2>' + title + '</h2></div><div class="tiles">' + tile(P.today.u, 'מבקרים היום') + tile(P.d7.u, 'מבקרים ב-7 ימים') + tile(P.d30.u, 'מבקרים ב-30 יום') + tile(P.d30.v, 'צפיות בדפים ב-30 יום')
      + (P.contact ? tile(P.contact.today, 'לחצו וואטסאפ / חיוג היום', true) + tile(P.contact.d7, 'לחצו וואטסאפ / חיוג ב-7 ימים') : '') + '</div>'
      + '<div class="charts">' + box('מבקרים ביום', cols(P.perDay, day), '14 הימים האחרונים') + box('מאיפה הגיעו', src(P.bySource), '30 הימים האחרונים, לפי מבקרים')
      + box('על מה לחצו', clicks(P), 'כמה אנשים לחצו על כל כפתור, 30 יום' + (V.clicksSince ? '' : '. הספירה מתחילה מעכשיו')) + (extra || '') + '</div>';
    const top = bars(V.topSites, { val: (i) => i.n + (i.contact ? ' · 💬' + i.contact : ''), tip: (i) => ' מבקרים ב-30 יום · ' + i.d7 + ' ב-7 ימים · ' + i.views + ' צפיות · ' + (i.contact || 0) + ' לחצו וואטסאפ/חיוג' });
    return part('👀 כניסות לדף הבית של SiteUp', V.home)
      + part('👀 כניסות לאתרים של הלקוחות', V.sites, box('האתרים עם הכי הרבה מבקרים', top, '30 הימים האחרונים'))
      + '<div class="muted" style="margin:-6px 0 14px">' + (V.since ? 'סופרים מ-' + esc(V.since.split('-').reverse().join('.')) + '. ' : 'הספירה מתחילה מעכשיו. ') + 'מבקר = אדם אחד ביום (בלי עוגיות). 💬 ליד אתר = כמה אנשים לחצו בו על וואטסאפ או חיוג. הכניסות שלך כשאתה מחובר לניהול לא נספרות, וגם לא רובוטים ותצוגות קישור בוואטסאפ.</div>';
  }
  function renderStats(){
    const L = D.stats.leads, S = D.stats.site;
    const st = STATUS.map(([k, label]) => ({ label: label, n: L.byStatus[k] || 0 }));
    let h = visitsHtml(D.stats.visits) + '<div class="sec"><h2>🌐 SiteUp</h2></div><div class="tiles">' + tile(S.sites, 'אתרים באוויר') + tile(S.users, 'פנו לבוט') + tile(S.approved, 'לקוחות מאושרים (' + pct(S.approved, S.users) + ')') + tile(S.stores, 'חנויות') + tile(S.domains, 'דומיינים פעילים') + '</div>'
      + '<div class="charts">' + box('אתרים חדשים בשבוע', cols(S.sitesPerWeek), '8 השבועות האחרונים') + box('פניות חדשות לבוט בשבוע', cols(S.usersPerWeek), '8 השבועות האחרונים')
      + box('אתרים לפי תחום', bars(S.byCategory)) + box('אתרים לפי אזור', bars(S.byArea)) + '</div>';
    if (D.leads.length) {
      h += '<div class="sec"><h2>🎯 לקוחות פוטנציאליים</h2></div><div class="tiles">' + tile(L.total, 'לידים') + tile(L.called, 'התקשרנו (' + pct(L.called, L.total) + ')') + tile(L.positive, 'הגיבו בחיוב (' + pct(L.positive, L.called) + ' מהשיחות)') + tile(L.closed, 'נסגרו') + tile(L.becameCustomers, 'הפכו ללקוחות SiteUp') + '</div>'
        + '<div class="charts">' + box('מצב השיחות', bars(st)) + box('שיחות בשבוע', cols(L.callsPerWeek), 'לפי השיחה האחרונה עם כל ליד')
        + box('לידים לפי תחום', '<div class="legend"><span style="--c:#93b4f5">כל הלידים</span><span style="--c:#1f6feb">הגיבו בחיוב</span></div>' + bars(L.byTrade, { two: (i) => i.positive, val: (i) => i.n, tip: (i) => ' · התקשרנו ' + i.called + ' · בחיוב ' + i.positive }), 'איפה כדאי להתמקד')
        + box('לידים לפי עיר', bars(L.byCity), '15 הערים עם הכי הרבה לידים') + (L.byRegion.length > 1 ? box('לידים לפי אזור', bars(L.byRegion)) : '') + '</div>';
    }
    $('v-stats').innerHTML = h;
  }

  // ----- events -----
  document.addEventListener('admintab', (e) => { if (e.detail === 'data') { if (!D) load(); else render(); } });
  document.querySelectorAll('.seg button').forEach((b) => b.onclick = () => { view = b.dataset.view; if (D) render(); });
  const pane = $('p-data');
  pane.addEventListener('click', (e) => {
    const ra = e.target.closest('[data-ra]');
    if (ra) { repAction(ra); return; }
    const mo = e.target.closest('[data-mo]');
    if (mo) { moAction(mo); return; }
    const go = e.target.closest('[data-goto]');
    if (go) { e.preventDefault(); filt = { s: 'all', t: '', c: '', q: '#' + go.dataset.goto }; $('lq').value = filt.q; shown = PAGE; view = 'leads'; render(); return; }
    const cmb = e.target.closest('button[data-cm]');
    if (cmb) { saveCm(cmb, { [cmb.dataset.cm]: cmb.dataset.cm === 'paid' ? cmb.dataset.v === '1' : cmb.dataset.v }); return; }
    const chip = e.target.closest('#lchips .chip');
    if (chip) { filt.s = chip.dataset.f; shown = PAGE; renderLeads(); return; }
    const t = e.target.closest('[data-ls]');
    if (t) { e.preventDefault(); filt.s = t.dataset.ls === 'interested' ? 's:interested' : t.dataset.ls === 'closed' ? 's:closed' : t.dataset.ls; shown = PAGE; view = 'leads'; render(); return; }
    const gb = e.target.closest('[data-gift]');
    if (gb) { const c = gb.closest('.lead'); const id = Number(c.dataset.id); gb.disabled = true; gb.textContent = '⏳ בונה את האתר (עד דקה)...';
      fetch('/admin/leads/' + id + '/gift', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' })
        .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || r.status); return j; }))
        .then((g) => { const l = D.leads.find((x) => x.id === id); l.g = g; c.outerHTML = card(l); const n = document.querySelector('.lead[data-id="' + id + '"]'); if (n) flash(n); })
        .catch((err) => { gb.disabled = false; gb.textContent = '🎁 הכן אתר מתנה'; alert('לא הצלחתי לבנות: ' + err.message); });
      return; }
    const ib = e.target.closest('[data-invite]');
    if (ib) { const c = ib.closest('.lead'); const id = Number(c.dataset.id); ib.disabled = true; ib.textContent = '⏳ שולח...';
      fetch((REP ? '/calls/leads/' : '/admin/leads/') + id + '/invite', { method: 'POST', credentials: 'same-origin' })
        .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || r.status); return j; }))
        .then((j) => { const l = D.leads.find((x) => x.id === id); l.ws = j.ws; l.wsb = j.wsb; c.outerHTML = card(l); const n = document.querySelector('.lead[data-id="' + id + '"]'); if (n) { flash(n); const b = n.querySelector('[data-invite]'); if (b) b.textContent = '✓ נשלח מהבוט'; } })
        .catch((err) => { ib.disabled = false; ib.textContent = '🤖 שלח מהבוט'; let m = c.querySelector('.invite-err'); if (!m) { m = document.createElement('div'); m.className = 'invite-err'; c.querySelector('.row').after(m); } m.textContent = '⚠️ ' + err.message; });
      return; }
    const gc = e.target.closest('[data-gcopy]');
    if (gc) { const l = D.leads.find((x) => x.id === Number(gc.closest('.lead').dataset.id)); navigator.clipboard.writeText(l.g.msg).then(() => { gc.textContent = '✓ הועתק'; }); return; }
    const gs = e.target.closest('[data-gsend]');
    if (gs) { const l = D.leads.find((x) => x.id === Number(gs.closest('.lead').dataset.id)); if (!l.s || l.s === 'interested' || l.s === 'callback' || l.s === 'noans') save(gs, { status: 'sent' }); return; }
    const sb = e.target.closest('.lead .st button');
    if (sb) { const c = sb.closest('.lead'); const id = Number(c.dataset.id); const l = D.leads.find((x) => x.id === id); const s = l.s === sb.dataset.s ? '' : sb.dataset.s;
      save(sb, { status: s }).then((u) => { if (!u) return; c.outerHTML = card(u); const n = document.querySelector('.lead[data-id="' + id + '"]'); if (n) flash(n); }); }
  });
  pane.addEventListener('change', (e) => {
    const cm = e.target.dataset && e.target.matches('select[data-cm],input[data-cm]') && e.target.dataset.cm;
    if (cm) { if (e.target.value !== '') saveCm(e.target, { [cm]: e.target.value }); return; }
    const k = e.target.dataset && e.target.dataset.k;
    if (k === 'deal_amount') { const c = e.target.closest('.lead'); const id = Number(c.dataset.id); save(e.target, { deal_amount: e.target.value }).then((u) => { if (!u) return; c.outerHTML = card(u); const n = document.querySelector('.lead[data-id="' + id + '"]'); if (n) flash(n); }); return; }
    if (k) { const c = e.target.closest('.lead'); save(e.target, { [k]: e.target.value }).then((u) => { if (u) flash(c); }); }
  });
  $('lq').oninput = () => { filt.q = $('lq').value.trim().toLowerCase(); shown = PAGE; list(); };
  $('ltrade').onchange = () => { filt.t = $('ltrade').value; shown = PAGE; list(); };
  $('lcity').onchange = () => { filt.c = $('lcity').value; shown = PAGE; list(); };
  $('leadMore').onclick = () => { shown += PAGE * 2; list(); };
  if (REP || $('p-data').classList.contains('on')) load();
  if ($('doImport')) $('doImport').onclick = async () => {
    const read = (f) => f ? f.text() : Promise.resolve('');
    const csv = await read($('fCsv').files[0]), script = await read($('fScript').files[0]);
    if (!csv && !script) { $('impMsg').textContent = 'בחר קובץ קודם'; return; }
    $('impMsg').textContent = 'מייבא…';
    const r = await fetch('/admin/leads/import', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ csv: csv, script: script }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { $('impMsg').textContent = '⚠️ ' + (j.error || 'הייבוא נכשל'); return; }
    $('impMsg').textContent = '✓ ' + (csv ? 'נוספו ' + j.added + ', עודכנו ' + j.updated + (j.skipped ? ', דולגו ' + j.skipped + ' כפולים' : '') : '') + (j.script ? (csv ? ' · ' : '') + 'התסריט נשמר' : '');
    D = null; load();
  };
})();
</script>`.replace('__STATUS__', JSON.stringify(LEAD_STATUS));

export function adminPage({ missed = 0, ownerDelivery = null, costs = null, sites, users: allUsers, siteUrl, msg, requireApproval, webhookUrl, verifyToken, whatsappReady, serverIp = '', porkbunReady = false, incoming = [], now = Date.now() }) {
  // Archived customers are hidden from every list and count; they sit in their own box at the bottom of the customers tab.
  const users = allUsers.filter((u) => !u.archived);
  const archived = funnelSummary(allUsers.filter((u) => u.archived), now).rows;
  const { rows, byStatus, reached, approvedCount } = funnelSummary(users, now);
  rows.sort((a, b) => ORDER[a.c.status] - ORDER[b.c.status] || a.c.hours - b.c.hours);
  const pending = rows.filter((r) => !r.u.approved);
  const stuck = rows.filter((r) => r.c.status === 'stuck');
  const unpaid = rows.filter((r) => r.u.billing?.due);
  const domainTodo = sites.filter(DOMAIN_NEEDS);
  const failedIn = incoming.filter((e) => e.error).length;
  const tile = (n, label, tab, filter, hot) => `<a class="tile${hot && n ? ' hot' : ''}" href="#${tab}" data-go="${tab}" data-filter="${filter || ''}"><b>${n}</b><span>${label}</span></a>`;
  const max = Math.max(1, approvedCount);
  const chip = (group, val, label, on) => `<button type="button" class="chip${on ? ' on' : ''}" data-group="${group}" data-val="${val}">${label}</button>`;

  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ניהול SiteUp</title>${STYLE}${ADMIN_STYLE}${LEADS_STYLE}${COSTS_STYLE}</head>
<body>
<div class="top"><div class="bar"><span class="brand">SiteUp · ניהול</span>
  <a class="lnk" href="/admin/settings">⚙️ <span>הגדרות</span></a><a class="lnk" href="/admin/trendsloop">🛍️ <span>Trendsloop</span></a><a class="lnk" href="/sim">💬 <span>סימולטור</span></a>
  <form class="inline" method="post" action="/logout"><button class="grey">התנתק</button></form></div>
  <div class="tabs" role="tablist">
    <button data-tab="home">🏠 סקירה</button>
    <button data-tab="sites">🌐 אתרים <span class="cnt">${sites.length}</span></button>
    <button data-tab="customers">👥 לקוחות ${pending.length ? `<span class="cnt hot">${pending.length}</span>` : `<span class="cnt">${users.length}</span>`}</button>
    <button data-tab="incoming">📥 הודעות${failedIn ? ` <span class="cnt hot">${failedIn}</span>` : ''}</button>
    <button data-tab="data">📈 נתונים ולידים</button>
    <button data-tab="costs">💰 עלויות</button>
  </div></div>
<div class="wrap">
${msg ? `<div class="msg" style="white-space:pre-line">${esc(msg)}</div>` : ''}

<section class="pane" id="p-home">
${ownerDelivery?.status === 'failed' || missed ? `<div class="msg" style="background:#fde2e1;border-color:#e5a3a0">🔕 <b>${missed > 1 ? `${missed} התראות` : 'ההתראה האחרונה'} אליך לא נמסר${missed > 1 ? 'ו' : 'ה'} בוואטסאפ</b> (${esc(ownerDelivery?.reason || 'סיבה לא ידועה')}). כדי לקבל אותן ולהמשיך לקבל התראות ב-24 השעות הקרובות, שלח לבוט הודעה כלשהי (למשל "היי") מהמספר שלך.</div>` : ''}
${whatsappReady ? '' : `<div class="msg" style="background:#fff3cd;border-color:#f0d58c">
  <b>וואטסאפ עוד לא מחובר.</b> בהגדרות ה-Webhook של Meta:<br>
  Callback URL: <code dir="ltr">${esc(webhookUrl)}</code><br>
  Verify token: <code dir="ltr">${esc(verifyToken)}</code><br>
  ואת המפתחות מדביקים ב<a href="/admin/settings">הגדרות</a>.
  בינתיים אפשר לבדוק הכול ב<a href="/sim">סימולטור</a>.</div>`}
${requireApproval ? '' : '<p>⚠️ אישור לקוחות כבוי (REQUIRE_APPROVAL=false): כל מספר יכול להשתמש בבוט.</p>'}
<div class="tiles">
  ${tile(sites.length, 'אתרים באוויר', 'sites', 'all')}
  ${tile(pending.length, 'ממתינים לאישור', 'customers', 'waiting', true)}
  ${tile(stuck.length, 'לקוחות שנתקעו', 'customers', 'stuck', true)}
  ${tile(byStatus.active, 'באמצע בנייה היום', 'customers', 'active')}
  ${tile(domainTodo.length, 'דומיינים לטפל', 'sites', 'pending', true)}
  ${tile(approvedCount, 'לקוחות מאושרים', 'customers', 'all')}
</div>
<div class="sec"><h2>⏳ ממתינים לאישור</h2><span class="cnt">${pending.length}</span></div>
${pending.map(customerCard).join('') || '<div class="empty">אין ממתינים 🎉</div>'}
${unpaid.length ? `<div class="sec"><h2>💳 לא שילמו את המנוי החודשי</h2><span class="cnt hot">${unpaid.length}</span></div>${unpaid.map(customerCard).join('')}` : ''}
${stuck.length ? `<div class="sec"><h2>🔴 נתקעו באמצע</h2><span class="cnt">${stuck.length}</span></div>${stuck.slice(0, 5).map(customerCard).join('')}${stuck.length > 5 ? `<p><a href="#customers" data-go="customers" data-filter="stuck">לכל ${stuck.length} הלקוחות שנתקעו ←</a></p>` : ''}` : ''}
${domainTodo.length ? `<div class="sec"><h2>🌐 דומיינים שמחכים לטיפול</h2><span class="cnt">${domainTodo.length}</span></div>${domainTodo.map((s) => siteCard(s, { siteUrl, serverIp, porkbunReady })).join('')}` : ''}
</section>

<section class="pane" id="p-sites">
<div class="tools"><input type="search" data-search="site" placeholder="🔍 חיפוש לפי שם עסק, תחום, טלפון או דומיין"></div>
<div class="tools">${chip('site', 'all', 'הכל', true)}${chip('site', 'active', '✅ עם דומיין')}${chip('site', 'pending', '⏳ דומיין בטיפול')}${chip('site', 'none', 'בלי דומיין')}${chip('site', 'store', '🛒 חנויות')}</div>
<div id="sitesList">${sites.map((s) => siteCard(s, { siteUrl, serverIp, porkbunReady })).join('') || '<div class="empty">עדיין אין אתרים</div>'}</div>
<div class="empty nores" style="display:none">לא נמצאו אתרים</div>
<form id="bulkDel" class="bulk" method="post" action="/admin/sites/delete" onsubmit="const n=document.querySelectorAll('input[form=bulkDel]:checked').length; if(!n){alert('סמן קודם אתרים למחיקה');return false} return confirm('למחוק ' + n + ' אתרים? הם יירדו מהאוויר מיד.')">
  <span><b class="nsel">0</b> מסומנים <small class="muted">(אתרים עם דומיין פעיל לא נמחקים)</small></span><button class="red">🗑 מחק את המסומנים</button></form>
</section>

<section class="pane" id="p-customers">
<div class="tools"><input type="search" data-search="cust" placeholder="🔍 חיפוש לפי טלפון, שם או עסק"></div>
<div class="tools">${chip('cust', 'all', `הכל (${users.length})`, true)}${Object.entries(STATUS_LABEL).map(([k, l]) => chip('cust', k, `${l} (${byStatus[k]})`)).join('')}</div>
<details class="card"><summary><b>➕ הוספת לקוח ששילם</b></summary>
<form method="post" action="/admin/users" style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">
  <input name="phone" placeholder="מספר טלפון, למשל 050-1234567" required dir="ltr">
  <input name="note" placeholder="הערה (למשל: שילם 199 ₪ בביט)">
  <button class="green" name="action" value="approve">אשר</button>
</form></details>
${approvedCount ? `<details class="card"><summary><b>📊 כמה לקוחות הגיעו לכל שלב</b> <small>(מתוך ${approvedCount} מאושרים)</small></summary><table style="margin-top:8px">
${reached.map((r, i) => `<tr><td style="width:180px">${i + 1}. ${esc(r.label)}</td><td><div style="background:#1f6feb;color:#fff;border-radius:4px;padding:2px 6px;width:${Math.max(4, Math.round((r.count / max) * 100))}%;box-sizing:border-box">${r.count}</div></td></tr>`).join('')}
</table></details>` : ''}
<div id="custList">${rows.map(customerCard).join('') || '<div class="empty">עדיין אין לקוחות</div>'}</div>
<div class="empty nores" style="display:none">לא נמצאו לקוחות</div>
${archived.length ? `<details class="card" id="archive" style="margin-top:16px"><summary><b>🗄 ארכיון</b> <span class="cnt">${archived.length}</span> <small class="muted">לקוחות שהוסתרו. אפשר להחזיר או למחוק.</small></summary><div style="margin-top:8px">${archived.map(customerCard).join('')}</div></details>` : ''}
</section>

<section class="pane" id="p-incoming">
<p class="muted">📥 הודעות אחרונות שהגיעו לבוט (${incoming.length}). אם לקוח כתב ולא מופיע כאן, ההודעה לא הגיעה לשרת בכלל.</p>
<div class="tscroll"><table class="cards"><tr><th>מתי</th><th>ממי</th><th>סוג</th><th>מה כתב</th><th>למספר</th></tr>
${incoming.map((e) => `<tr${e.error ? ' style="background:#fde2e1"' : ''}><td>${esc(new Date(e.at).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</td>
  <td dir="ltr" style="text-align:right">${e.from ? `+${esc(e.from)}` : ''}${e.name ? ` <small dir="rtl">${esc(e.name)}</small>` : ''}</td><td>${esc(e.error || e.type || '')}</td><td>${esc(e.text || '')}</td><td dir="ltr" style="text-align:right">${esc(e.to || '')}</td></tr>`).join('') || '<tr><td colspan="5">עדיין לא התקבלו הודעות (מאז העדכון)</td></tr>'}
</table></div>
</section>
${LEADS_PANE}
${costsPane(costs)}
</div>
<script>
(function(){
  const tabs = ['home','sites','customers','incoming','data','costs'];
  const filt = { site: 'all', cust: 'all' }, q = { site: '', cust: '' };
  function show(t){
    if (t === 'funnel') t = 'customers';
    if (!tabs.includes(t)) t = 'home';
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t));
    try { localStorage.setItem('adminTab', t); } catch (e) {}
    history.replaceState(null, '', location.pathname + location.search + '#' + t);
    window.scrollTo(0, 0);
    document.dispatchEvent(new CustomEvent('admintab', { detail: t }));
  }
  function apply(group){
    const sel = group === 'site' ? '#sitesList .site' : '#custList .cust';
    let n = 0;
    document.querySelectorAll(sel).forEach(el => {
      const f = filt[group];
      const okF = f === 'all' || (group === 'site' ? (f === 'store' ? el.dataset.kind === 'store' : el.dataset.domain === f) : el.dataset.status === f);
      const ok = okF && (!q[group] || el.dataset.q.includes(q[group]));
      el.style.display = ok ? '' : 'none'; if (ok) n++;
    });
    const pane = document.getElementById(group === 'site' ? 'p-sites' : 'p-customers');
    const has = document.querySelectorAll(sel).length;
    pane.querySelector('.nores').style.display = has && !n ? '' : 'none';
  }
  function setFilter(group, val){
    filt[group] = val;
    document.querySelectorAll('.chip[data-group="' + group + '"]').forEach(c => c.classList.toggle('on', c.dataset.val === val));
    apply(group);
  }
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => show(b.dataset.tab));
  document.querySelectorAll('.chip').forEach(c => c.onclick = () => setFilter(c.dataset.group, c.dataset.val));
  document.querySelectorAll('[data-search]').forEach(i => i.oninput = () => { q[i.dataset.search] = i.value.trim().toLowerCase(); apply(i.dataset.search); });
  document.querySelectorAll('[data-go]').forEach(a => a.onclick = (e) => { e.preventDefault(); show(a.dataset.go); if (a.dataset.filter) setFilter(a.dataset.go === 'sites' ? 'site' : 'cust', a.dataset.filter); });
  const bulk = document.getElementById('bulkDel');
  document.addEventListener('change', (e) => { if (e.target.matches('input[form=bulkDel]')) { const n = document.querySelectorAll('input[form=bulkDel]:checked').length; bulk.querySelector('.nsel').textContent = n; bulk.classList.toggle('on', n > 0); } });
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  let start = location.hash.slice(1);
  if (!start) { try { start = localStorage.getItem('adminTab') || ''; } catch (e) {} }
  show(start || 'home');
})();
</script>
${LEADS_SCRIPT}
</body></html>`;
}

export function simulatorPage() {
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>סימולטור</title>${STYLE}
<style>
  #chat{background:#e5ddd5;height:60vh;overflow:auto;padding:16px;border-radius:10px}
  .b{max-width:75%;padding:8px 12px;border-radius:8px;margin:6px 0;white-space:pre-wrap;word-break:break-word}
  .me{background:#dcf8c6;margin-right:auto} .bot{background:#fff}
  .bot button{display:block;margin-top:6px;background:#fff;color:#1f6feb;border:1px solid #1f6feb}
  .bar{display:flex;gap:8px;margin-top:10px} .bar input[type=text]{flex:1}
  img.thumb{max-width:140px;border-radius:6px}
</style></head><body><div class="wrap">
${NAV}
<h1>סימולטור צ'אט</h1>
<p>כאן אפשר לבדוק את הבוט בלי חשבון Meta. מספר חדש יקבל הודעת "ממתין לאישור" עד שתאשר אותו בפאנל הניהול.</p>
<div class="bar"><label>מספר הלקוח: <input id="from" value="972500000001" dir="ltr"></label><label>שם: <input id="name" value="לקוח בדיקה"></label></div>
<div id="chat"></div>
<div class="bar">
  <input type="text" id="text" placeholder="כתוב הודעה..." autofocus>
  <label><button type="button" onclick="document.getElementById('file').click()">📷 תמונות</button><input type="file" id="file" accept="image/*" multiple hidden></label>
  <button id="send">שלח</button>
</div>
<script>
const chat = document.getElementById('chat');
const linkify = (t) => t.replace(/[&<>]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(/(https?:\\/\\/\\S+)/g, '<a href="$1" target="_blank">$1</a>');
function bubble(cls, html) { const d = document.createElement('div'); d.className = 'b ' + cls; d.innerHTML = html; chat.appendChild(d); chat.scrollTop = 1e9; return d; }
async function send(payload, label) {
  if (label) bubble('me', label);
  const res = await fetch('/sim/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: document.getElementById('from').value, name: document.getElementById('name').value, ...payload }) });
  for (const m of await res.json()) {
    const d = bubble('bot', linkify(m.text));
    for (const b of m.buttons || []) {
      const btn = document.createElement('button'); btn.textContent = b.title;
      btn.onclick = () => send({ buttonId: b.id, text: b.title }, b.title); d.appendChild(btn);
    }
  }
}
document.getElementById('send').onclick = () => { const t = document.getElementById('text'); if (!t.value) return; const v = t.value; t.value = ''; send({ text: v }, linkify(v)); };
document.getElementById('text').onkeydown = (e) => { if (e.key === 'Enter') document.getElementById('send').click(); };
document.getElementById('file').onchange = async (e) => {
  for (const f of e.target.files) {
    const data = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
    await send({ image: data }, '<img class="thumb" src="' + data + '">');
  }
  e.target.value = '';
};
</script></div></body></html>`;
}

export function setupPage(error) {
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>הגדרה ראשונית</title>${STYLE}</head>
<body><div class="wrap" style="max-width:480px">
<h1>ברוך הבא! 👋</h1>
<p>בחר סיסמה לפאנל הניהול. שם המשתמש הוא <b>admin</b>.</p>
${error ? `<div class="msg" style="background:#fde2e1;border-color:#f5b5b1">${esc(error)}</div>` : ''}
<form method="post" action="/setup">
  <p><input type="password" name="password" placeholder="סיסמה (לפחות 10 תווים)" required minlength="10" style="width:100%"></p>
  <p><input type="password" name="password2" placeholder="שוב את הסיסמה" required style="width:100%"></p>
  <button class="green">שמור והיכנס</button>
</form>
</div></body></html>`;
}

export function loginPage(error) {
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>כניסה</title>${STYLE}</head>
<body><div class="wrap" style="max-width:420px">
<h1>כניסה לניהול</h1>
${error ? `<div class="msg" style="background:#fde2e1;border-color:#f5b5b1">${esc(error)}</div>` : ''}
<form method="post" action="/login">
  <input type="hidden" name="next" id="next">
  <p><input type="password" name="password" placeholder="סיסמה" required autofocus style="width:100%"></p>
  <button class="green">כניסה</button>
</form>
<script>document.getElementById('next').value = new URLSearchParams(location.search).get('next') || '/admin';</script>
</div></body></html>`;
}

const journeyBtn = (phone) => `<a href="/admin/journey/${esc(phone)}" style="display:inline-block;white-space:nowrap;padding:5px 10px;border-radius:6px;background:#7b3fe4;color:#fff;text-decoration:none;font-size:13px">📍 איפה נעצר</a>`;

/** Visual path of one customer through the bot: done steps, where they stopped, what they already gave us. */
export function journeyPage({ user, site, now = Date.now(), siteUrl }) {
  let draft = {};
  try { draft = typeof user.draft === 'string' ? JSON.parse(user.draft || '{}') : (user.draft || {}); } catch {}
  const c = customerStatus(user, now);
  const siteType = site?.business?.siteType || draft.siteType || 'showcase';
  const steps = journeySteps(siteType);
  const idx = STAGES.findIndex(([s]) => s === user.state);
  const built = !!user.site_id;
  // Position on the path: built sites are at the end; unknown states (editing, domain...) count as done.
  const cur = built ? steps.length : steps.findIndex(([s]) => s === user.state);
  const pos = cur >= 0 ? cur : (idx < 0 ? steps.length : 0);
  const color = { stuck: '#d33', active: '#e0a100', idle: '#888', waiting: '#5b5bd6', done: '#1a7f37' }[c.status];
  const node = ([state, label], i) => {
    const done = i < pos;
    const here = i === pos;
    const bg = done ? '#1a7f37' : here ? color : '#e5e7eb';
    const fg = done || here ? '#fff' : '#888';
    return `<div class="st${here ? ' here' : ''}"${done || here ? ' style="--ln:#1a7f37"' : ''}>
      <div class="dot" style="background:${bg};color:${fg}${here ? `;box-shadow:0 0 0 6px ${color}33` : ''}">${done ? '✓' : here ? '📍' : i + 1}</div>
      <div class="lb"${here ? ` style="color:${color};font-weight:800"` : done ? '' : ' style="color:#999"'}>${esc(label)}${here ? `<br><small>${c.status === 'stuck' ? 'נתקע כאן' : c.status === 'active' ? 'נמצא כאן עכשיו' : 'כאן'}</small>` : ''}</div></div>`;
  };
  const b = site?.business || {};
  const design = designsFor(siteType).find((d) => d.id === Number(site?.content?.theme || draft.theme));
  const facts = [
    ['שם העסק', b.name || draft.name],
    ['סוג אתר', (site || draft.siteType) ? (siteType === 'store' ? '🛒 חנות' : '🏢 תדמית') : ''],
    ['תחום', b.category || draft.category],
    ['טלפון לאתר', b.phone || draft.phone],
    ['אזור', b.area ?? draft.area],
    ['שעות', b.hours ?? draft.hours],
    ['עיצוב', design ? `${design.id}. ${design.name}` : ''],
    ['תמונות', site ? `${site.photos.length}` : draft.autoPhotos ? 'בחר: תבחרו בשבילי' : (draft.photos?.length ? `${draft.photos.length} נשלחו` : '')],
    ['מוצרים', siteType === 'store' ? String((site?.content?.products || draft.products || []).length) : ''],
  ].filter(([, v]) => v !== undefined && v !== null && v !== '');
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>איפה נעצר | ${esc(user.name || user.phone)}</title>${STYLE}
<style>
  .path{display:flex;flex-wrap:nowrap;overflow-x:auto;background:#fff;border-radius:12px;padding:22px 10px}
  .st{flex:1 1 0;min-width:78px;text-align:center;position:relative;padding:0 4px 10px}
  .st::before{content:"";position:absolute;top:21px;right:-50%;width:100%;height:4px;background:var(--ln,#e5e7eb);z-index:0}
  .st:first-child::before{display:none}
  .dot{position:relative;z-index:1;width:44px;height:44px;border-radius:50%;margin:0 auto 8px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px}
  .lb{font-size:13px;line-height:1.3}
  .card{background:#fff;border-radius:12px;padding:16px 20px;margin-top:16px}
  .hero{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
  .big{font-size:22px;font-weight:800}
  dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:0} dt{color:#666} dd{margin:0;font-weight:600}
</style></head>
<body><div class="wrap">
${NAV}
<p><a href="/admin#funnel">→ חזרה למעקב לקוחות</a></p>
<div class="card hero" style="border-right:8px solid ${color}">
  <div><div class="big">${esc(b.name || draft.name || user.name || 'לקוח')}</div>
  <div dir="ltr" style="text-align:right">+${esc(user.phone)}${user.name ? ` · ${esc(user.name)}` : ''}</div></div>
  <div style="margin-inline-start:auto;text-align:left"><span class="badge" style="background:${color};color:#fff;font-size:15px;padding:6px 14px">${STATUS_LABEL[c.status]}</span><br>
  <small>פעילות אחרונה: ${esc(c.ago)} (${esc(c.when)})</small></div>
</div>
<h2>📍 איפה ${built ? 'הוא עומד' : 'הוא נעצר'}: ${esc(c.label)}</h2>
${user.approved ? '' : '<p style="color:#5b5bd6;font-weight:700">⏳ הלקוח עוד לא אושר, ולכן לא יכול להתחיל. אחרי תשלום: אשר אותו בניהול ולחץ "אשר תשלום".</p>'}
<div class="path">${steps.map(node).join('')}</div>
<div class="card"><h3 style="margin-top:0">מה הוא כבר מסר</h3>${facts.length ? `<dl>${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '<p>עדיין כלום.</p>'}
${site ? `<p style="margin-bottom:0"><a href="${esc(siteUrl(site))}" target="_blank">🌐 לאתר שלו</a> · <a href="/admin/sites/${site.id}/edit" target="_blank">✏️ ערוך את האתר בשבילו</a></p>` : ''}</div>
${user.approved || user.archived ? '' : `<div class="card" id="reply"><h3 style="margin-top:0">✉️ לענות לו</h3>${leadReplyForm(user)}</div>`}
${user.approved ? `<div class="card"><h3 style="margin-top:0">לעזור לו להתקדם</h3>
  <form method="post" action="/admin/users/message"><input type="hidden" name="phone" value="${esc(user.phone)}">
  <textarea name="text" rows="3" style="width:100%" required>היי${user.name ? ` ${esc(user.name.split(' ')[0])}` : ''}, ראיתי שעצרת באמצע בניית האתר 🙂 נשאר ממש מעט! אפשר להמשיך מאיפה שעצרת, פשוט כתוב לי כאן.</textarea><br>
  <label style="font-size:12px"><input type="checkbox" name="service" value="1" checked> הודעת שירות</label>
  <button class="green">✉️ שלח לו הודעה</button></form>
  <form method="post" action="/admin/users/reset" style="margin-top:8px"><input type="hidden" name="phone" value="${esc(user.phone)}"><button class="grey">🔄 התחל לו מחדש</button></form>
  <small style="color:#666">אפשר לשלוח הודעה חופשית רק עד 24 שעות אחרי ההודעה האחרונה שלו.</small></div>` : ''}
</div></body></html>`;
}

const ORDER = { stuck: 0, active: 1, idle: 2, waiting: 3, done: 4 };
const COLOR = { stuck: '#fde2e1', active: '#fff3cd', idle: '#eee', waiting: '#e8e8ff', done: '#d1f2dc' };

// "Where is each customer?" panel: counts per status, how many reached each step, and a row per customer.
export function funnelSection(users, now = Date.now()) {
  if (!users.length) return '<h2>מעקב לקוחות</h2><p>עדיין אין לקוחות.</p>';
  const { rows, byStatus, reached, approvedCount } = funnelSummary(users, now);
  rows.sort((a, b) => ORDER[a.c.status] - ORDER[b.c.status] || a.c.hours - b.c.hours);
  const max = Math.max(1, approvedCount);
  return `<h2 id="funnel">מעקב לקוחות: איפה כל אחד עומד</h2>
<p>${Object.entries(STATUS_LABEL).map(([k, l]) => `<span class="badge" style="background:${COLOR[k]};font-size:14px;padding:4px 10px">${l}: <b>${byStatus[k]}</b></span>`).join(' ')}</p>
${approvedCount ? `<details><summary>כמה לקוחות מאושרים הגיעו לכל שלב (מתוך ${approvedCount})</summary><table>
${reached.map((r, i) => `<tr><td style="width:180px">${i + 1}. ${esc(r.label)}</td><td><div style="background:#1f6feb;color:#fff;border-radius:4px;padding:2px 6px;width:${Math.max(4, Math.round((r.count / max) * 100))}%;box-sizing:border-box">${r.count}</div></td></tr>`).join('')}
</table></details>` : ''}
<div class="tscroll"><table class="cards"><tr><th>סטטוס</th><th>לקוח</th><th>עסק</th><th>שלב נוכחי</th><th>פעילות אחרונה</th><th></th></tr>
${rows.map(({ u, c }) => `<tr style="background:${COLOR[c.status]}">
  <td>${STATUS_LABEL[c.status]}</td>
  <td dir="ltr" style="text-align:right">+${esc(u.phone)}${u.name ? `<br><small dir="rtl">${esc(u.name)}</small>` : ''}</td>
  <td>${esc(c.business) || '—'}${c.category ? `<br><small>${esc(c.category.slice(0, 40))}</small>` : ''}</td>
  <td>${esc(c.label)}${['done', 'waiting', 'idle'].includes(c.status) ? '' : ` <small>(שלב ${c.step}/${c.total})</small>`}</td>
  <td>${esc(c.ago)}<br><small>${esc(c.when)}</small></td>
  <td>${journeyBtn(u.phone)}</td></tr>`).join('')}
</table></div>`;
}

export function settingsPage({ fields, msg, webhookUrl, verifyToken, users = [], billing = {} }) {
  const row = (f) => `<tr><td><label for="${esc(f.key)}">${esc(f.label)}</label></td><td>
    ${f.secret
      ? `<input type="password" id="${esc(f.key)}" name="${esc(f.key)}" autocomplete="off" dir="ltr" style="width:100%" placeholder="${f.value ? 'מוגדר ✓ (השאר ריק כדי לא לשנות)' : 'לא מוגדר'}">
         ${f.value ? `<label><input type="checkbox" name="clear:${esc(f.key)}"> מחק</label>` : ''}`
      : `<input id="${esc(f.key)}" name="${esc(f.key)}" value="${esc(f.value)}" dir="ltr" style="width:100%">`}
  </td></tr>`;
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>הגדרות</title>${STYLE}</head>
<body><div class="wrap" style="max-width:1000px">
${NAV}
<h1>הגדרות</h1>
${msg ? `<div class="msg" style="white-space:pre-line">${esc(msg)}</div>` : ''}
<p><a href="/admin/settings/check" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#1f6feb;color:#fff;text-decoration:none;font-weight:700">🔍 בדוק חיבור לוואטסאפ</a>
<a href="/admin/settings/check-ai" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#7b3fe4;color:#fff;text-decoration:none;font-weight:700">🎨 בדוק תמונות AI</a>
<a href="/admin/settings/check-claude" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#c2410c;color:#fff;text-decoration:none;font-weight:700">🤖 בדוק Claude</a>
<a href="/admin/settings/check-studio" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#0f766e;color:#fff;text-decoration:none;font-weight:700">📦 בדוק תמונות סטודיו</a></p>
<div class="card" style="background:#fff;border:2px solid #1a7f37;border-radius:12px;padding:12px 14px;margin-bottom:12px"><b>🔔 התראה על לקוח חדש</b>
<p><small>ברגע שמספר חדש כותב לבוט (למשל "היי"), עוד לפני תשלום, תקבל הודעת וואטסאפ עם השם, המספר וההודעה הראשונה שלו. תקבל הודעה גם כשלקוח שולח צילום של התשלום בביט או כותב "שילמתי", כשלקוח צריך עזרה ועוד. כדי שההתראה תגיע תמיד (גם אם לא כתבת לבוט יותר מ-24 שעות), לחץ פעם אחת על "הפעל התראות": זה יוצר תבניות הודעה ש-Meta מאשרים, בדרך כלל תוך כמה דקות. אפשר ללחוץ שוב כדי לראות אם אושרה. אם מופיעה שגיאה שלא נמצא מזהה WABA, הדבק בתיבה את המספר שמופיע אחרי <code>asset_id=</code> בכתובת של WhatsApp Manager.</small></p>
<form method="post" action="/admin/settings/alert-template" style="display:inline"><input name="wabaId" dir="ltr" inputmode="numeric" pattern="[1-9][0-9]{12,}" placeholder="WABA ID (אם צריך)" title="מזהה חשבון הוואטסאפ העסקי: המספר שאחרי asset_id= בכתובת של WhatsApp Manager" style="width:190px"> <button class="green">🔔 הפעל התראות</button></form>
<form method="post" action="/admin/settings/test-alert" style="display:inline"><button>📨 שלח לי התראת בדיקה</button></form>
</div>
<div class="card" style="background:#fff;border:2px solid #b45309;border-radius:12px;padding:12px 14px;margin-bottom:12px"><b>💳 תזכורת תשלום חודשית ללקוחות</b> ${billing.on ? '<span style="color:#1a7f37;font-weight:700">פועלת</span>' : '<span style="color:#666">כבויה</span>'}${billing.template ? ` <small>(תבנית: ${esc({ APPROVED: 'מאושרת ✅', PENDING: 'ממתינה לאישור של Meta ⏳', REJECTED: 'נדחתה ❌' }[billing.template] || billing.template)})</small>` : ''}
<p><small>בכל חודש, באותו יום שבו לחצת "💰 אשר תשלום" אצל הלקוח, הבוט שולח לו בוואטסאפ תזכורת לשלם ${esc(String(billing.price ?? 39))} ₪ בביט${billing.bit ? ` (<span dir="ltr">${esc(billing.bit)}</span>)` : ' (<b>צריך למלא קישור או מספר ביט בטבלה למטה</b>)'}, עם כפתור "שילמתי". אם לא שילם, תזכורת נוספת אחרי 3 ימים, ואז אתה מקבל הודעה. כשהלקוח לוחץ "שילמתי" אתה מקבל הודעה, ובלשונית "לקוחות" לוחצים "✅ שולם" כדי לרשום את התשלום. נשלח רק בימים א'-ה' 10:00-19:00 (ושישי עד 13:00). הלחיצה על "הפעל" יוצרת תבנית הודעה ש-Meta מאשרים, כדי שהתזכורת תגיע גם ללקוח שלא כתב לבוט זמן רב.</small></p>
<form method="post" action="/admin/settings/pay-reminders" style="display:inline"><button class="green">💳 ${billing.on ? 'בדוק סטטוס תבנית' : 'הפעל תזכורות תשלום'}</button></form>
${billing.on ? '<form method="post" action="/admin/settings/pay-reminders" style="display:inline"><button class="grey" name="action" value="off">⏸️ כבה</button></form>' : ''}
</div>
<div class="card" style="background:#fff;border:2px solid #25D366;border-radius:12px;padding:12px 14px;margin-bottom:12px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><img src="/admin/settings/profile-picture.jpg" alt="לוגו SiteUp" width="64" height="64" style="border-radius:50%">
<div style="flex:1;min-width:200px"><b>🖼️ פרופיל הבוט בוואטסאפ</b><br><small>מגדיר את הלוגו של SiteUp כתמונה העגולה שלקוחות רואים בצ'אט עם הבוט, ואת כתובת האתר שלנו בפרטי העסק (כתובת האתר מתעדכנת גם לבד כשהשרת עולה).</small></div>
<form method="post" action="/admin/settings/profile-picture" style="display:inline"><button class="green">🖼️ הגדר לוגו ואתר בוואטסאפ</button></form></div>
<p><a href="/admin#customers">👥 מעקב לקוחות עבר ללשונית "לקוחות" בניהול</a></p>
<div class="msg" style="background:#eef4ff;border-color:#c5d7fb">
  <b>להגדרת ה-Webhook ב-Meta:</b><br>
  Callback URL: <code dir="ltr">${esc(webhookUrl)}</code><br>
  Verify token: <code dir="ltr">${esc(verifyToken)}</code></div>
<form method="post" action="/admin/settings">
<table class="form">${fields.map(row).join('')}</table>
<p><button class="green">שמור</button></p>
</form>
<p><small>מפתחות סודיים לא מוצגים אחרי השמירה. אפשר רק להחליף או למחוק אותם.</small></p>
<details class="card" style="background:#fff;border-radius:12px;padding:12px 14px"><summary><b>📱 חיבור מספר וואטסאפ חדש</b> <small>(רק כשמחליפים את מספר הבוט)</small></summary>
<p><small>⚠️ לא צריך את זה להתראות. אחרי שהמספר אומת ב-Meta: מחבר את האפליקציה לחשבון, רושם את המספר (קוד PIN נשמר בשרת) ומעביר את הבוט אליו.</small></p>
<form method="post" action="/admin/settings/connect">
<table>
<tr><td><label for="c_pn">Phone number ID</label></td><td><input id="c_pn" name="phoneNumberId" dir="ltr" style="width:100%" inputmode="numeric" pattern="[1-9][0-9]{12,}" title="מזהה של Meta (15-16 ספרות), לא מספר טלפון" placeholder="למשל 1494126247121933"></td></tr>
<tr><td><label for="c_waba">WhatsApp Business Account ID</label></td><td><input id="c_waba" name="wabaId" dir="ltr" style="width:100%" inputmode="numeric" pattern="[1-9][0-9]{12,}" title="מזהה של Meta (15-16 ספרות), לא מספר טלפון"></td></tr>
</table>
<p><button class="green">חבר מספר</button></p>
</form></details>
</div></body></html>`;
}

// ---------- sales rep's page (/calls): only the leads, the call script and her own commissions ----------
export function callerLoginPage(error) {
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>כניסה ללידים · SiteUp</title>${STYLE}</head>
<body><div class="wrap" style="max-width:420px">
<h1>📞 כניסה ללידים</h1>
<p class="muted">לנציגי המכירות של SiteUp. את הסיסמה מקבלים ממאור.</p>
${error ? `<div class="msg" style="background:#fde2e1;border-color:#f5b5b1">${esc(error)}</div>` : ''}
<form method="post" action="/calls/login">
  <p><input type="password" name="password" placeholder="סיסמה" required autofocus autocomplete="current-password" style="width:100%"></p>
  <button class="green">כניסה</button>
</form>
</div></body></html>`;
}

export function callerPage({ name }) {
  const pane = LEADS_PANE
    .replace(/<div class="seg"[\s\S]*?<\/div>\n/, '')
    .replace(/<div id="v-stats"[\s\S]*?<\/section>/, '</section>');
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>הלידים שלי · SiteUp</title>${STYLE}${ADMIN_STYLE}${LEADS_STYLE}</head>
<body>
<div class="top"><div class="bar"><span class="brand">📞 SiteUp · שלום ${esc(name)}</span>
<form method="post" action="/calls/logout" style="margin:0"><button class="grey" style="margin:0">יציאה</button></form></div></div>
<div class="wrap" style="max-width:1100px">
<p class="muted">מתקשרים, מסמנים מה היה בשיחה ומתי לחזור. כשעסק סוגר, לוחצים "נסגר 🎉" והעמלה נרשמת לך. כל עדכון נשמר מיד ומאור רואה אותו.</p>
${pane.replace('<section class="pane" id="p-data">', '<section id="p-data">')}
</div>
<script>window.LEADS_CALLER = true;</script>
${LEADS_SCRIPT}
</body></html>`;
}
