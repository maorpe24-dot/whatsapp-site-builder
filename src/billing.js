/**
 * Monthly payment reminders for the SiteUp subscription (pricing.monthly ₪, paid in Bit).
 *
 * Every paying customer (the admin pressed "💰 אשר תשלום", see costs.recordCustomerIncome) has a
 * "paid until" date (users.paid_until). That first payment covers a month. On the due day the bot sends the customer a WhatsApp reminder with the amount and the Bit
 * details. It uses the approved utility template (works outside the 24-hour window), else a plain
 * message (only reaches customers who wrote in the last 24 hours). If still unpaid, one more
 * reminder goes out REMIND_AGAIN_DAYS later, and the owner is told.
 *
 * The customer can press "שילמתי" (or write it): the owner is told and reminders stop for that month.
 * The admin presses "✅ שולם" on the customer: "paid until" moves one month ahead.
 *
 * Reminders run only after the admin turns them on in the settings (billing_on = 1), on weekdays
 * between 10:00 and 19:00 Israel time (not on Friday afternoon or Shabbat).
 */
import { config, siteUrl } from './config.js';
import * as db from './db.js';
import { PAY_TEMPLATE, templateParam } from './whatsapp.js';
import { alertOwner, who } from './ownerAlert.js';
import { customerPayment, changeIncomePlan } from './costs.js';
import { PLANS, planOf } from './plans.js';

export const REMIND_AGAIN_DAYS = 3;
export const MAX_REMINDERS = 2;

const dayOf = (d) => d.toISOString().slice(0, 10);
const todayIL = (now = new Date()) => new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
export const shortDate = (day) => (day ? `${day.slice(8, 10)}.${day.slice(5, 7)}` : '');

/** The same day next month (Jan 31 -> Feb 28). */
export function addMonth(day, n = 1) {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return dayOf(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
}
const addDays = (day, n) => dayOf(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000));

export const monthlyPrice = () => Number(config.pricing.monthly ?? 39) || 0;
export const remindersOn = () => db.getSetting('billing_on') === '1';

/**
 * A customer approved before this feature has no "paid until" yet: take the next monthly date
 * after today, counted from the day they were approved (the day their monthly income starts).
 */
export function paidUntil(u, today = todayIL()) {
  if (u.paid_until) return u.paid_until;
  const start = db.findExpenseByRef(`income-monthly:${u.phone}`)?.start || today;
  let next = addMonth(start);
  for (let i = 1; next <= today && i < 240; i++) next = addMonth(start, i + 1);
  db.setBilling(u.phone, { paid_until: next });
  return next;
}

/** The admin confirmed the first payment (or the customer came back): it covers a month, or a year on the yearly plan. */
export function onApprove(phone, today = todayIL()) {
  const u = db.findUser(phone);
  if (u?.paid_until && u.paid_until > today) return;
  db.setBilling(phone, { paid_until: addMonth(today, planOf(u).months), reminders: 0, reminded_at: null, remind_error: null, pay_claimed: null });
}

/** Switches a customer's plan. The new price applies from the next payment; what was already paid stays. */
export function setPlan(phone, id, today = todayIL()) {
  const u = db.findUser(phone);
  if (!u || !PLANS[id]) return null;
  if (planOf(u).id === id) return u;
  const from = customerPayment(phone).monthly ? paidUntil(u, today) : null;
  db.setBilling(phone, { plan: id === 'basic' ? null : id });
  if (from) changeIncomePlan(phone, PLANS[id], from > today ? from : today);
  return db.findUser(phone);
}

/** The admin confirmed a payment: one more month, or one more year on the yearly plan. */
export function markPaid(phone, today = todayIL()) {
  const u = db.findUser(phone);
  if (!u) return null;
  const next = addMonth(paidUntil(u, today), planOf(u).months);
  db.setBilling(phone, { paid_until: next, reminders: 0, reminded_at: null, remind_error: null, pay_claimed: null });
  return next;
}

/** What the admin sees on a customer card. */
export function status(u, today = todayIL()) {
  // only customers whose monthly fee is running ("💰 אשר תשלום" pressed, not "⏹ הפסיק לשלם")
  if (!u.approved || !monthlyPrice() || !customerPayment(u.phone).monthly) return null;
  const until = paidUntil(u, today);
  const due = until <= today;
  return {
    paidUntil: until,
    plan: planOf(u).id,
    due,
    daysLate: due ? Math.round((Date.parse(today) - Date.parse(until)) / 86400000) : 0,
    reminders: u.reminders || 0,
    remindedAt: u.reminded_at || '',
    claimed: u.pay_claimed === until,
    error: u.remind_error || '',
  };
}

/** Who should get a reminder now. */
export function dueCustomers(today = todayIL()) {
  return db.listUsers().filter((u) => {
    if (u.archived) return false; // archived customers get no reminders
    const s = status(u, today);
    if (!s?.due || s.claimed) return false;
    if (u.reminded_for !== s.paidUntil) return true; // first reminder for this month
    if (u.reminders >= MAX_REMINDERS) return false;
    const last = (u.reminded_at || '').slice(0, 10);
    // after a failed send, try again the next day; after a sent one, REMIND_AGAIN_DAYS later
    return !last || last <= addDays(today, u.remind_error ? -1 : -REMIND_AGAIN_DAYS);
  });
}

/** Weekdays 10:00-19:00 in Israel (Friday until 13:00, no Shabbat). */
export function goodTime(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(now).map((p) => [p.type, p.value]));
  const h = Number(parts.hour);
  if (parts.weekday === 'Sat') return false;
  if (parts.weekday === 'Fri') return h >= 10 && h < 13;
  return h >= 10 && h < 19;
}

const payWay = () => {
  const bit = String(config.brand.bitUrl || '').trim();
  return bit ? (/^https?:\/\//i.test(bit) ? bit : `למספר ${bit}`) : '';
};

export const reminderText = ({ name, site, amount, due, pay, yearly }) =>
  `שלום${name ? ` ${name}` : ''}, תזכורת ידידותית מ-SiteUp 😊\nהגיע מועד התשלום ${yearly ? 'השנתי' : 'החודשי'} על האתר שלך${site ? ` (${site})` : ''}: ${amount} ₪, לתאריך ${due}.\n${pay ? `אפשר לשלם בביט: ${pay}\n` : ''}אחרי התשלום לחצו על "שילמתי" ונעדכן. תודה!`;

/** Sends one reminder. Returns '' when sent, else the error. */
export async function sendReminder(io, u, today = todayIL()) {
  const s = status(u, today);
  if (!s) return 'הלקוח לא מאושר או שאין מנוי חודשי';
  const site = u.site_id ? db.getSite(u.site_id) : null;
  const vars = {
    name: (u.name || '').split(/\s+/)[0] || '',
    site: site ? siteUrl(site).replace(/^https?:\/\//, '').replace(/\/$/, '') : '',
    amount: String(planOf(u).amount()),
    yearly: planOf(u).id === 'yearly',
    due: shortDate(s.paidUntil),
    pay: payWay(),
  };
  let err = '';
  const tmpl = db.getSetting('pay_template_status');
  let sent = false;
  if (io.sendTemplate && tmpl === 'APPROVED') {
    try {
      await io.sendTemplate(u.phone, PAY_TEMPLATE.name, PAY_TEMPLATE.lang,
        [templateParam(vars.name || 'לקוח יקר', 40), templateParam(`${vars.site || 'SiteUp'}${vars.yearly ? ', מנוי שנתי' : ''}`, 80), vars.amount, vars.due, templateParam(vars.pay || 'השיבו להודעה ונשלח פרטים', 200)], ['pay_claimed']);
      sent = true;
    } catch (e) { err = e.message; console.error('pay reminder template failed', u.phone, e.message); }
  }
  if (!sent) {
    try {
      await io.sendButtons(u.phone, reminderText(vars), [{ id: 'pay_claimed', title: 'שילמתי ✅' }]);
      sent = true; err = '';
    } catch (e) {
      err = e.message;
    }
  }
  const count = u.reminded_for === s.paidUntil ? (u.reminders || 0) : 0;
  db.setBilling(u.phone, {
    reminded_for: s.paidUntil,
    reminders: sent ? count + 1 : count,
    reminded_at: today, // Israel date of the last try
    remind_error: sent ? null : String(err).slice(0, 200),
  });
  if (sent) db.setSetting(`delivery:${u.phone}`, JSON.stringify({ status: 'accepted', at: new Date().toISOString() }));
  return sent ? '' : err;
}

/** The hourly job: reminds everyone who is due; tells the owner about the ones still unpaid after the last reminder. */
export async function runReminders(io, now = new Date()) {
  if (!remindersOn() || !monthlyPrice() || !goodTime(now)) return 0;
  const today = todayIL(now);
  let n = 0;
  for (const u of dueCustomers(today)) {
    const err = await sendReminder(io, u, today);
    if (err) continue;
    n++;
    const after = db.findUser(u.phone);
    if (after.reminders >= MAX_REMINDERS) {
      await alertOwner(io, { title: 'לקוח עוד לא שילם את המנוי', customer: who(u.name, u.phone), detail: `${planOf(u).amount()} ₪ מ-${shortDate(after.reminded_for)}. נשלחו לו ${after.reminders} תזכורות.`,
        text: `💳 ${u.name || 'לקוח'} (+${u.phone}) עוד לא שילם את המנוי (${planOf(u).amount()} ₪, מ-${shortDate(after.reminded_for)}). נשלחו לו ${after.reminders} תזכורות.\n💬 https://wa.me/${u.phone}\nכששילם: ${config.publicUrl}/admin#customers` });
    }
  }
  return n;
}

export const PAID_CLAIM = /^(שילמתי|שולם|העברתי|הכסף הועבר)[\s!.✅🙏]*$/;

/** The customer says they paid: thank them, tell the owner, stop reminders for this month. */
export async function claimPaid(io, u) {
  const until = paidUntil(u);
  db.setBilling(u.phone, { pay_claimed: until });
  await io.sendText(u.phone, 'תודה רבה! 🙏 קיבלנו. נבדוק ונעדכן אם משהו חסר.');
  if (config.admin.whatsapp !== u.phone) {
    await alertOwner(io, { title: '💳 לקוח כתב ששילם את המנוי', customer: who(u.name, u.phone), detail: `${planOf(u).amount()} ₪ ל-${shortDate(until)}. בדוק בביט ולחץ "שולם" אצלו בלשונית לקוחות.`,
      text: `💳 ${u.name || 'לקוח'} (+${u.phone}) כתב ששילם את המנוי (${planOf(u).amount()} ₪, ל-${shortDate(until)}).\nבדוק בביט ולחץ "✅ שולם" אצלו: ${config.publicUrl}/admin#customers` });
  }
}

/** Should this message be treated as "I paid"? Only from an approved customer whose month is due. */
export function isPayClaim(u, msg) {
  if (msg.buttonId === 'pay_claimed') return true;
  if (!PAID_CLAIM.test((msg.text || '').trim())) return false;
  return !!status(u)?.due;
}
