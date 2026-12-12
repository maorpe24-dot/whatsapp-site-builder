import { funnelSummary, STATUS_LABEL, customerStatus, journeySteps, STAGES } from './funnel.js';
import { designsFor } from './templates.js';
import { buyUrl } from './domains.js';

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

const NAV = `<nav><a href="/admin">ניהול</a><a href="/admin/settings">הגדרות</a><a href="/sim">סימולטור צ'אט</a>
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
  <div class="main"><div class="t">${esc(s.business.name)} ${s.domain ? `<span class="badge ${esc(s.domain_status)}" dir="ltr">${esc(s.domain)}</span>` : ''}</div>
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

function customerCard({ u, c }) {
  const deliv = u.delivery ? `<br><small style="color:${u.delivery.status === 'failed' ? '#d33' : '#555'}">${u.delivery.status === 'failed' ? `⚠️ ההודעה האחרונה לא נמסרה: ${esc(u.delivery.reason || '')}` : ({ accepted: '📤 נשלחה', sent: '✓ נשלחה', delivered: '✓✓ נמסרה', read: '✓✓ נקראה' }[u.delivery.status] || '')}</small>` : '';
  const search = [u.phone, phoneIL(u.phone), phoneIL(u.phone).replace('-', ''), u.name, u.note, c.business, c.category].join(' ').toLowerCase();
  return `<div class="card cust" data-q="${esc(search)}" data-status="${c.status}" style="border-inline-start:5px solid ${EDGE[c.status]}"><div class="row">
  <div class="main"><div class="t">${esc(c.business || u.name || '')} <small dir="ltr">${esc(phoneIL(u.phone))}</small></div>
    <small>${STATUS_LABEL[c.status]} · ${esc(c.label)}${['done', 'waiting', 'idle'].includes(c.status) ? '' : ` (שלב ${c.step}/${c.total})`} · ${esc(c.ago)}</small>
    ${u.name && c.business ? `<br><small>בוואטסאפ: ${esc(u.name)}</small>` : ''}${u.note ? `<br><small>📝 ${esc(u.note)}</small>` : ''}${u.optout ? '<br><small style="color:#d33">🚫 ביקש הסרה מדיוור</small>' : ''}${deliv}</div>
  <div class="acts">
    ${u.approved ? '' : `<form class="inline" method="post" action="/admin/users"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="green" name="action" value="approve">✅ שילם, אשר</button></form>`}
    ${journeyBtn(u.phone)}
  </div>
  ${u.approved ? `<details class="more"><summary>⋯ עוד פעולות</summary><div class="box">
    <form method="post" action="/admin/users/message"><input type="hidden" name="phone" value="${esc(u.phone)}">
      <b>✉️ שלח הודעה</b><textarea name="text" rows="3" style="width:100%" required></textarea><br><label style="font-size:12px"><input type="checkbox" name="service" value="1"> הודעת שירות (לא פרסומת)</label><br><small style="color:#666">פרסומת: רק למי שהסכים מראש, לכתוב בהתחלה "פרסומת" ובסוף "להסרה השב הסר".</small><br><button class="green">שלח</button></form>
    <div><form class="inline" method="post" action="/admin/users/reset"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="grey" title="ההודעה הבאה שלו תתחיל מההתחלה">🔄 התחל מחדש</button></form>
    <form class="inline" method="post" action="/admin/users" onsubmit="return confirm('לחסום את +${esc(u.phone)}? הוא לא יוכל להשתמש בבוט.')"><input type="hidden" name="phone" value="${esc(u.phone)}"><button class="red" name="action" value="block">חסום</button></form></div>
  </div></details>` : ''}
</div></div>`;
}

export function adminPage({ sites, users, siteUrl, msg, requireApproval, webhookUrl, verifyToken, whatsappReady, serverIp = '', porkbunReady = false, incoming = [], now = Date.now() }) {
  const { rows, byStatus, reached, approvedCount } = funnelSummary(users, now);
  rows.sort((a, b) => ORDER[a.c.status] - ORDER[b.c.status] || a.c.hours - b.c.hours);
  const pending = rows.filter((r) => !r.u.approved);
  const stuck = rows.filter((r) => r.c.status === 'stuck');
  const domainTodo = sites.filter(DOMAIN_NEEDS);
  const failedIn = incoming.filter((e) => e.error).length;
  const tile = (n, label, tab, filter, hot) => `<a class="tile${hot && n ? ' hot' : ''}" href="#${tab}" data-go="${tab}" data-filter="${filter || ''}"><b>${n}</b><span>${label}</span></a>`;
  const max = Math.max(1, approvedCount);
  const chip = (group, val, label, on) => `<button type="button" class="chip${on ? ' on' : ''}" data-group="${group}" data-val="${val}">${label}</button>`;

  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ניהול SiteUp</title>${STYLE}${ADMIN_STYLE}</head>
<body>
<div class="top"><div class="bar"><span class="brand">SiteUp · ניהול</span>
  <a class="lnk" href="/admin/settings">⚙️ <span>הגדרות</span></a><a class="lnk" href="/sim">💬 <span>סימולטור</span></a>
  <form class="inline" method="post" action="/logout"><button class="grey">התנתק</button></form></div>
  <div class="tabs" role="tablist">
    <button data-tab="home">🏠 סקירה</button>
    <button data-tab="sites">🌐 אתרים <span class="cnt">${sites.length}</span></button>
    <button data-tab="customers">👥 לקוחות ${pending.length ? `<span class="cnt hot">${pending.length}</span>` : `<span class="cnt">${users.length}</span>`}</button>
    <button data-tab="incoming">📥 הודעות${failedIn ? ` <span class="cnt hot">${failedIn}</span>` : ''}</button>
  </div></div>
<div class="wrap">
${msg ? `<div class="msg" style="white-space:pre-line">${esc(msg)}</div>` : ''}

<section class="pane" id="p-home">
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
</section>

<section class="pane" id="p-incoming">
<p class="muted">📥 הודעות אחרונות שהגיעו לבוט (${incoming.length}). אם לקוח כתב ולא מופיע כאן, ההודעה לא הגיעה לשרת בכלל.</p>
<div class="tscroll"><table class="cards"><tr><th>מתי</th><th>ממי</th><th>סוג</th><th>למספר</th></tr>
${incoming.map((e) => `<tr${e.error ? ' style="background:#fde2e1"' : ''}><td>${esc(new Date(e.at).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</td>
  <td dir="ltr" style="text-align:right">${e.from ? `+${esc(e.from)}` : ''}${e.name ? ` <small dir="rtl">${esc(e.name)}</small>` : ''}</td><td>${esc(e.error || e.type || '')}</td><td dir="ltr" style="text-align:right">${esc(e.to || '')}</td></tr>`).join('') || '<tr><td colspan="4">עדיין לא התקבלו הודעות (מאז העדכון)</td></tr>'}
</table></div>
</section>
</div>
<script>
(function(){
  const tabs = ['home','sites','customers','incoming'];
  const filt = { site: 'all', cust: 'all' }, q = { site: '', cust: '' };
  function show(t){
    if (t === 'funnel') t = 'customers';
    if (!tabs.includes(t)) t = 'home';
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t));
    try { localStorage.setItem('adminTab', t); } catch (e) {}
    history.replaceState(null, '', location.pathname + location.search + '#' + t);
    window.scrollTo(0, 0);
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
${user.approved ? '' : '<p style="color:#5b5bd6;font-weight:700">⏳ הלקוח עוד לא אושר, ולכן לא יכול להתחיל. אחרי תשלום: אשר אותו בניהול.</p>'}
<div class="path">${steps.map(node).join('')}</div>
<div class="card"><h3 style="margin-top:0">מה הוא כבר מסר</h3>${facts.length ? `<dl>${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '<p>עדיין כלום.</p>'}
${site ? `<p style="margin-bottom:0"><a href="${esc(siteUrl(site))}" target="_blank">🌐 לאתר שלו</a> · <a href="/admin/sites/${site.id}/edit" target="_blank">✏️ ערוך את האתר בשבילו</a></p>` : ''}</div>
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

export function settingsPage({ fields, msg, webhookUrl, verifyToken, users = [] }) {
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
<details class="card" style="background:#fff;border-radius:12px;padding:12px 14px"><summary><b>📱 חיבור מספר וואטסאפ חדש</b></summary>
<p><small>אחרי שהמספר אומת ב-Meta: מחבר את האפליקציה לחשבון, רושם את המספר (קוד PIN נשמר בשרת) ומעביר את הבוט אליו.</small></p>
<form method="post" action="/admin/settings/connect">
<table>
<tr><td><label for="c_pn">Phone number ID</label></td><td><input id="c_pn" name="phoneNumberId" dir="ltr" style="width:100%"></td></tr>
<tr><td><label for="c_waba">WhatsApp Business Account ID</label></td><td><input id="c_waba" name="wabaId" dir="ltr" style="width:100%"></td></tr>
</table>
<p><button class="green">חבר מספר</button></p>
</form></details>
</div></body></html>`;
}
