// Where each customer is in the bot flow: stage label, step N/total, and whether they are stuck.
export const STAGES = [
  ['new', 'עוד לא התחיל'],
  ['ask_name', 'שם העסק'],
  ['ask_type', 'סוג אתר (תדמית/חנות)'],
  ['ask_category', 'תחום העסק'],
  ['ask_phone', 'טלפון לאתר'],
  ['ask_area', 'אזור שירות'],
  ['ask_hours', 'שעות פעילות'],
  ['choose_sketch', 'בחירת סקיצה'],
  ['ask_photo_source', 'תמונות שלי / אוטומטיות'],
  ['ask_photos', 'שליחת תמונות'],
  ['ask_products', 'הוספת מוצרים'],
  ['ask_social', 'פייסבוק/אינסטגרם'],
  ['ask_social_links', 'קישורי רשתות'],
  ['site_ready', 'האתר מוכן'],
];
const EXTRA = {
  editing: 'עורך את האתר', ask_address: 'משנה את כתובת האתר', choose_design: 'בוחר עיצוב (אחרי בנייה)', social_guide: 'מדריך פתיחת עמוד', ask_domain: 'בוחר דומיין',
  choose_domain: 'בוחר דומיין', pending: 'ממתין לאישור', await_payment: 'ראה את האתר, מחכה לתשלום או לשיחה', social_confirm: 'מאשר דפי פייסבוק/אינסטגרם', social_link: 'שולח קישור לפייסבוק/אינסטגרם',
};
const BUILD_STEPS = STAGES.length - 1; // 'new' is step 0

export function stageOf(state) {
  const i = STAGES.findIndex(([s]) => s === state);
  if (i >= 0) return { label: STAGES[i][1], step: i, total: BUILD_STEPS };
  return { label: EXTRA[state] || state || 'לא ידוע', step: BUILD_STEPS, total: BUILD_STEPS };
}

const hoursSince = (sqlUtc, now) => (now - Date.parse(String(sqlUtc).replace(' ', 'T') + 'Z')) / 36e5;

export function ilTime(sqlUtc) {
  const d = new Date(String(sqlUtc).replace(' ', 'T') + 'Z');
  if (isNaN(d)) return '';
  return d.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function agoText(h) {
  if (h < 1) return `לפני ${Math.max(1, Math.round(h * 60))} דק'`;
  if (h < 48) return `לפני ${Math.round(h)} שעות`;
  return `לפני ${Math.round(h / 24)} ימים`;
}

// status: done | active | stuck | idle | waiting
export function customerStatus(u, now = Date.now()) {
  const h = hoursSince(u.updated_at, now);
  const st = stageOf(u.state);
  let status;
  if (!u.approved) status = 'waiting';
  else if (u.site_id) status = 'done';
  else if (u.state === 'new') status = 'idle';
  else if (h <= 24) status = 'active';
  else status = 'stuck';
  let draft = {};
  try { draft = typeof u.draft === 'string' ? JSON.parse(u.draft || '{}') : (u.draft || {}); } catch {}
  return { ...st, status, hours: h, ago: agoText(h), when: ilTime(u.updated_at), business: draft.name || '', category: draft.category || '' };
}

export const STATUS_LABEL = {
  done: '✅ יש אתר', active: '🟡 באמצע (פעיל היום)', stuck: '🔴 נתקע (יותר מיום)', idle: '⚪ אושר, לא התחיל', waiting: '⏳ ממתין לאישור',
};

export function funnelSummary(users, now = Date.now()) {
  const rows = users.map((u) => ({ u, c: customerStatus(u, now) }));
  const byStatus = Object.fromEntries(Object.keys(STATUS_LABEL).map((k) => [k, 0]));
  for (const { c } of rows) byStatus[c.status]++;
  // how many approved customers reached at least each build step
  const approved = rows.filter((r) => r.u.approved);
  const reached = STAGES.map(([s, label], i) => ({ state: s, label, step: i }))
    .filter((x) => x.step > 0 && !['ask_products', 'ask_social_links'].includes(x.state)) // optional steps
    .map((x) => ({ ...x, count: approved.filter((r) => r.c.step >= x.step).length }));
  return { rows, byStatus, reached, approvedCount: approved.length };
}

/** Steps this customer actually goes through (products only in a store). */
export function journeySteps(siteType) {
  return STAGES.filter(([s]) => s !== 'new' && !(s === 'ask_products' && siteType !== 'store') && s !== 'ask_social_links');
}
