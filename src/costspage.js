// The "costs" tab of the admin: what running SiteUp has cost so far (see costs.js).
import { CATEGORIES, PERIODS, SUGGESTIONS, PRICES, CLAUDE_PRICES } from './costs.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** ₪ with agorot only for small sums. */
export const shekel = (n) => {
  const v = Math.abs(n) < 100 ? Math.round(n * 100) / 100 : Math.round(n);
  return `₪${v.toLocaleString('he-IL', { minimumFractionDigits: Math.abs(n) < 100 && v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
const dmy = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('.') : '');
const KIND_NAMES = { claude: 'קריאות Claude', gemini: 'תמונות AI', photoroom: 'עריכות תמונה', whatsapp: 'הודעות תבנית', domain: 'דומיינים' };

export const COSTS_STYLE = `<style>
  .cbars td{padding:8px 10px;vertical-align:middle} .cbar{height:10px;border-radius:6px;background:#1f6feb;min-width:3px}
  .money{font-variant-numeric:tabular-nums;white-space:nowrap}
  .tile.good b{color:#137333} .tile.bad b{color:#c5221f}
  .xform{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;align-items:end;margin-top:10px}
  .xform label{display:grid;gap:3px;font-size:12px;color:#555} .xform input,.xform select{width:100%;box-sizing:border-box;padding:8px;font-size:15px}
  .xform .wide{grid-column:1/-1}
  .sugg{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
</style>`;

function expenseForm(e = {}, action = 'add') {
  const opt = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(v)}</option>`).join('');
  return `<form method="post" action="/admin/costs" class="xform">
    ${e.id ? `<input type="hidden" name="id" value="${e.id}">` : ''}
    <label>סוג<select name="kind">${opt({ cost: 'הוצאה', income: 'הכנסה' }, e.kind || 'cost')}</select></label>
    <label>קטגוריה<select name="category">${opt(CATEGORIES, e.category || 'other')}</select></label>
    <label class="wide">תיאור<input name="label" value="${esc(e.label || '')}" placeholder="למשל: דומיין siteup.co.il" required></label>
    <label>סכום<input name="amount" inputmode="decimal" value="${e.amount ?? ''}" placeholder="0" required></label>
    <label>מטבע<select name="currency">${opt({ ILS: '₪ שקל', USD: '$ דולר' }, e.currency || 'ILS')}</select></label>
    <label>כל כמה זמן<select name="period">${opt(PERIODS, e.period || 'once')}</select></label>
    <label>מתאריך<input type="date" name="start" value="${esc(e.start || new Date().toISOString().slice(0, 10))}" required></label>
    <label>עד תאריך (ריק = עדיין משלם)<input type="date" name="end" value="${esc(e.end || '')}"></label>
    <button class="${action === 'add' ? 'green' : ''}" name="action" value="${action}">${action === 'add' ? '➕ הוסף' : '💾 שמור'}</button>
  </form>`;
}

const SOURCES = {
  anthropic: { name: 'Claude API (החיוב האמיתי מ-Anthropic)', key: 'Anthropic Admin API key' },
  whatsapp: { name: 'הודעות וואטסאפ בתשלום (החיוב האמיתי מ-Meta)', key: 'WhatsApp access token' },
  meta: { name: 'פרסום בפייסבוק ובאינסטגרם', key: 'מספר חשבון המודעות + טוקן ads_read' },
  hetzner: { name: 'שרתי Hetzner', key: 'Hetzner Cloud API token' },
};
function syncBox(sync = {}) {
  const row = (k) => {
    const st = sync[k];
    const when = st ? new Date(st.at).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const state = !st ? `<span class="muted">לא מחובר · צריך ${esc(SOURCES[k].key)} ב<a href="/admin/settings">הגדרות</a></span>`
      : st.ok ? `✅ עודכן ${when}` : `⚠️ נכשל ${when}: <small>${esc(st.msg)}</small>`;
    return `<tr><td>${esc(SOURCES[k].name)}</td><td>${state}</td></tr>`;
  };
  return `<details class="card"${Object.values(sync).some(Boolean) ? '' : ' open'}><summary><b>🔄 עדכון אוטומטי מהספקים</b> <small class="muted">(כל 6 שעות)</small></summary>
  <table style="margin-top:8px">${Object.keys(SOURCES).map(row).join('')}
  <tr><td>הכנסות מלקוחות</td><td>✅ כשלוחצים "💰 אשר תשלום" ליד לקוח נרשמים דמי ההקמה והמנוי החודשי (המחירים ב<a href="/admin/settings">הגדרות</a>). "הפסיק לשלם" או חסימה עוצרים את המנוי.</td></tr></table>
  <form method="post" action="/admin/costs/sync" style="margin-top:8px"><button class="grey">🔄 עדכן עכשיו</button></form>
  <p class="muted">לא ניתן לעדכן אוטומטית: מנוי Claude Max, דומיינים ב-LiveDNS ותשלומים חד פעמיים. אותם מוסיפים פעם אחת למטה, ומנוי חודשי ממשיך להיספר לבד.</p></details>`;
}

export function costsPane(s) {
  if (!s) return '<section class="pane" id="p-costs"><div class="empty">אין נתונים</div></section>';
  const max = Math.max(1, ...s.categories.map((c) => c.total));
  const costRows = s.expenses.filter((e) => e.kind !== 'income');
  const incomeRows = s.expenses.filter((e) => e.kind === 'income');
  const expRow = (e) => `<div class="card"><div class="row">
      <div class="main"><div class="t">${esc(e.label)}</div>
        <small>${esc(CATEGORIES[e.category] || '')} · ${e.currency === 'USD' ? '$' : '₪'}${e.amount} ${esc(PERIODS[e.period] || '')} · מ-${dmy(e.start)}${e.end ? ` עד ${dmy(e.end)}` : ''}</small></div>
      <div class="money"><b>${shekel(e.total)}</b> <small class="muted">עד היום</small></div>
      <details class="more"><summary>✏️ ערוך</summary><div class="box">${expenseForm(e, 'update')}
        <form method="post" action="/admin/costs" onsubmit="return confirm('למחוק את השורה?')"><input type="hidden" name="id" value="${e.id}"><button class="red" name="action" value="delete">🗑 מחק</button></form></div></details>
    </div></div>`;
  const profitTile = s.income > 0
    ? `<div class="tile ${s.profit >= 0 ? 'good' : 'bad'}"><b>${shekel(s.profit)}</b><span>${s.profit >= 0 ? 'רווח' : 'הפסד'} עד היום (הכנסות ${shekel(s.income)})</span></div>`
    : '<div class="tile"><b>–</b><span>הכנסות: עוד לא הוזנו (אפשר להוסיף למטה)</span></div>';

  return `<section class="pane" id="p-costs">
<div class="sec"><h2>💰 כמה עלה להחזיק את SiteUp עד עכשיו</h2></div>
<div class="tiles">
  <div class="tile"><b>${shekel(s.total)}</b><span>סה"כ עד היום</span></div>
  <div class="tile"><b>${shekel(s.month)}</b><span>מתחילת החודש</span></div>
  <div class="tile"><b>${shekel(s.monthForecast)}</b><span>צפי לחודש מלא (קבועות + קצב השימוש)</span></div>
  ${profitTile}
</div>

<div class="sec"><h2>לפי קטגוריה</h2></div>
${s.categories.length ? `<div class="tscroll"><table class="cbars"><tr><th>קטגוריה</th><th>עד היום</th><th>החודש</th><th style="width:35%"></th></tr>
${s.categories.map((c) => `<tr><td>${esc(c.label)}${c.units ? `<br><small class="muted">🔄 ${c.units.toLocaleString('he-IL')} ${esc(KIND_NAMES[c.key] || 'פעולות')}</small>` : ''}</td>
  <td class="money"><b>${shekel(c.total)}</b></td><td class="money">${shekel(c.month)}</td>
  <td><div class="cbar" style="width:${Math.round((c.total / max) * 100)}%"></div></td></tr>`).join('')}
</table></div>` : '<div class="empty">עדיין אין עלויות</div>'}
<p class="muted">🔄 שימוש ב-Claude, תמונות AI (Gemini), Photoroom, הודעות תבנית בוואטסאפ וקניית דומיינים ב-Porkbun נספרים לבד מכל פעולה${s.trackingSince ? ` (מאז ${dmy(s.trackingSince)})` : ' (מרגע העדכון הזה)'}, לפי המחירון הרשמי. זו הערכה: החיוב המדויק נמצא אצל כל ספק. הודעות רגילות בוואטסאפ (תשובות תוך 24 שעות) חינם. דולר = ₪${s.rate}.</p>

${syncBox(s.sync)}

<div class="sec"><h2>🧾 הוצאות קבועות וחד פעמיות</h2><span class="cnt">${costRows.length}</span></div>
<p class="muted">מה שהמערכת לא יכולה לספור לבד: שרת, דומיין ראשי, פרסום, ומה שהוצאת לפני שהמעקב התחיל. חודשי מחושב לפי ימים, שנתי נספר מראש בתחילת כל שנה.</p>
${costRows.map(expRow).join('') || '<div class="empty">עדיין אין</div>'}
<details class="card" id="addCost"><summary><b>➕ הוספת הוצאה או הכנסה</b></summary>
  <div class="sugg">${SUGGESTIONS.map((x) => `<button type="button" class="chip" data-sugg='${esc(JSON.stringify(x))}'>${esc(x.label)}</button>`).join('')}</div>
  ${expenseForm()}
</details>

<div class="sec"><h2>💵 הכנסות</h2><span class="cnt">${incomeRows.length}</span></div>
<p class="muted">דמי הקמה ותשלומים חודשיים שקיבלת מלקוחות (בחר "הכנסה" בטופס למעלה), כדי לראות רווח או הפסד.</p>
${incomeRows.map(expRow).join('') || '<div class="empty">עדיין לא הוזנו הכנסות</div>'}

${s.perCustomer.length ? `<div class="sec"><h2>👥 עלות לפי לקוח</h2><span class="cnt">${s.perCustomer.length}</span></div>
<p class="muted">רק עלויות שימוש (AI, תמונות, דומיין) שנעשו בשביל הלקוח. השרת משותף לכולם.</p>
<div class="tscroll"><table class="cards"><tr><th>לקוח</th><th>עד היום</th><th>החודש</th><th>על מה</th></tr>
${s.perCustomer.map((p) => `<tr><td>${esc(p.name || '')} <small dir="ltr">+${esc(p.who)}</small></td><td class="money"><b>${shekel(p.total)}</b></td><td class="money">${shekel(p.month)}</td>
  <td><small>${Object.entries(p.kinds).map(([k, v]) => `${esc((CATEGORIES[k] || k).replace(/ \(.*\)/, ''))} ${shekel(v)}`).join(' · ')}</small></td></tr>`).join('')}
</table></div>` : ''}

<details class="card"><summary><b>💲 המחירון שהמערכת משתמשת בו</b></summary><table style="margin-top:8px">
<tr><td>Claude Opus 5.5 (כתיבת תוכן ועריכה)</td><td dir="ltr">$${CLAUDE_PRICES['claude-opus-5-5'][0]} / $${CLAUDE_PRICES['claude-opus-5-5'][1]} per 1M tokens</td></tr>
<tr><td>Claude Haiku 5.5 (חיפוש עמודי פייסבוק/אינסטגרם)</td><td dir="ltr">$${CLAUDE_PRICES['claude-haiku-5-5'][0]} / $${CLAUDE_PRICES['claude-haiku-5-5'][1]} per 1M tokens</td></tr>
<tr><td>חיפוש ברשת של Claude</td><td dir="ltr">$${PRICES.webSearch} לחיפוש</td></tr>
<tr><td>תמונת AI / עריכה ב-Gemini</td><td dir="ltr">$${PRICES.geminiImage}</td></tr>
<tr><td>Photoroom רקע לבן / סטודיו</td><td dir="ltr">$${PRICES.photoroomWhite} / $${PRICES.photoroomStudio}</td></tr>
<tr><td>הודעת תבנית בוואטסאפ (התראות אליך)</td><td dir="ltr">$${PRICES.whatsappTemplate}</td></tr>
<tr><td>הסרת רקע בשרת שלנו (rembg), תמונות Pixabay, סרטון פרימיום</td><td>חינם</td></tr>
</table></details>
<script>
document.querySelectorAll('[data-sugg]').forEach((b) => b.onclick = () => {
  const x = JSON.parse(b.dataset.sugg), f = document.querySelector('#addCost form');
  f.kind.value = 'cost'; f.category.value = x.category; f.label.value = x.label; f.period.value = x.period; f.currency.value = x.currency; f.amount.focus();
});
</script>
</section>`;
}
