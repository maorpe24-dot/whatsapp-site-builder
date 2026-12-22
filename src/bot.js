import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { config, siteUrl } from './config.js';
import * as db from './db.js';
import { generateContent, findSocialPages } from './ai.js';
import { claimGift } from './gifts.js';
import { addStockPhotos, stockOn } from './stock.js';
import { makeSocialImages, socialTexts, guideSteps, GUIDE_BUTTONS, PLATFORM_NAME } from './social.js';
import { savePhotos, writeSite, designsFor, offeredDesigns, parseProduct, formatPrice } from './generator.js';
import { isPremium } from './templates.js';
import { candidates, checkDomains, isIlDomain, buyUrl } from './domains.js';
import { slugify, uniqueSlug } from './slug.js';
import { applyEdit, EDIT_HELP } from './edit.js';
import { checkAddress, changeAddress, addressChangedText } from './rename.js';
import { editorUrl } from './editor.js';
import { photoEditOn, studioOn, editSitePhoto, STYLES, availableStyles, saveProductPhoto } from './photoedit.js';
import { socialUrl } from './generator.js';
import { missingLegal } from './sitelegal.js';
import { ALERT_TEMPLATE, LEAD_START_BTN, templateParam } from './whatsapp.js';
import { alertOwner, replyLinks, who, sendToOwner } from './ownerAlert.js';
import { PAID_CLAIM } from './billing.js';
import * as billing from './billing.js';
import { PLANS, planOf, yearlyOffered, freeText, googlePrice } from './plans.js';
import { isPreview, keepSite, previewEndsShort, previewDays } from './preview.js';
import { isGift } from './gifts.js';
import { DEMOS } from './demos.js';
import { quietUntil, setQuiet } from './replyWindow.js';
import { readVoice, sendVoiceToOwner, queueLeadLine } from './leadMessages.js';

const MAX_PHOTOS = 12;
const SKIP = /^(דלג|לדלג|אין|skip|-)$/i;
// Free-text photo requests after the site is built (plural "תמונות", so "מחק תמונה 3" still goes to the editor).
const REPLACE_PHOTOS = /(תחליף|תחליפי|תחליפו|להחליף|החלף|החליפו|תשנה|תשני|שנה|לשנות|תביא|תביאי|תן|תני|רוצה|אפשר)\s.*תמונות|תמונות\s*(אחרות|חדשות|שונות)|לא\s*(רוצה|אוהב|אוהבת|אהבתי|מתאימות|טובות|קשורות|רלוונטיות|יפות).*תמונות|תמונות.*לא\s*(מתאימות|טובות|קשורות|רלוונטיות|יפות|מוצאות חן)|^החלף תמונות$/;
const DELETE_ALL_PHOTOS = /(מחק|תמחק|תמחקי|למחוק|תוריד|תורידי|להוריד|הסר|תסיר|להסיר|תעיף|בלי)\s+(את\s+)?(כל\s+)?ה?תמונות/;
export const PHOTO_INTENTS = () => ({ REPLACE_PHOTOS, DELETE_ALL_PHOTOS, OWN_PHOTOS });
const OWN_PHOTOS = /(אשלח|אעלה|אביא|אצלם)\s.*תמונות\s*(משלי|שלי|בעצמי)?|תמונות\s*(משלי|שלי)\b/;
const OPT_OUT = /^(הסר|הסרה|הסירו אותי|להסרה|stop|unsubscribe)[\s.!]*$/i;
const DONE = /^(סיום|סיימתי|זהו|done|בנה|תבנה)/i;
const GREETING = /^(היי|הי|שלום|הלו|אהלן|hi|hello|hey)[\s!.?]*$/i;
const RESTART = /^(התחל מחדש|להתחיל מחדש|מההתחלה|התחלה|חזור להתחלה|חזרה להתחלה|אתר חדש|restart|start over)$/i;
// "הצג תמונות" -> send every site photo with its number, so the customer knows which number is which.
const SHOW_PHOTOS = /^(?:הצג|הראה|תראה|תראי|תציג|תציגי|רשימת|מספרי|מספור|לסדר|סדר)(?: לי)?(?: את)? ?ה?תמונות(?: באתר| שלי| ממוספרות| עם מספרים)?[\s?!.]*$/;
// "כתובת האתר", "תשנה את הכתובת של האתר ל-pizza", "קישור לאתר: pizza-moshe" (the site's own address, not the business's street address).
const ADDRESS = /^(?:(?:אני\s+)?(?:רוצה\s+)?(?:לשנות|שנה|תשנה|תשני|שינוי|החלף|תחליף|להחליף|איך\s+משנים)\s+(?:את\s+)?)?ה?(?:כתובת|קישור|לינק)\s+(?:חדשה?\s+)?(?:של\s+ה|ל|ה)?אתר(?:\s+שלי)?(?:\s*[:\-–]\s*|\s+ל-?\s*(?=[a-z0-9])|\s+)?(.*?)[\s?!.]*$/i;
const ADDR_BTNS = [{ id: 'addr_yes', title: '✅ כן, לשנות' }, { id: 'addr_no', title: 'ביטול' }];
const EDIT = /^(ערוך|עריכה|ערוך אתר|לערוך|שינוי|שינויים|לשנות|תיקון)$/i;
const ENHANCE = /^(?:שפר|תשפר|לשפר|שיפור)\s*(?:את\s*)?(?:ה)?תמונה(?:\s*מספר)?\s*(\d+)$/;
const DESIGN = /^(עיצוב|עיצובים|החלף עיצוב|שנה עיצוב)$/i;
// "יש דוגמאות?" / "אפשר לראות דוגמה" -> example sites.
const EXAMPLES = /^(?:(?:יש|אפשר|תן|תני|תשלח|תשלחי|שלח|רוצה|אפשר לקבל|אפשר לראות)\s+(?:לי\s+)?(?:לראות\s+)?)?(?:כמה\s+)?(?:עוד\s+)?דוגמ(?:א|ה|אות|אות של אתרים|אות לאתרים)[\s?!.]*$/;
const MENU = /^(תפריט|menu|עזרה|help)$/i;
// A not-yet-approved customer who wants to buy / asks how to pay.
// A customer who hasn't paid asks us to call them.
const CALL_ME = /(תחזרו|תחזור|תתקשרו|תתקשר|תצלצלו|שיחה|שיתקשרו|שיחזרו|נציג|לדבר עם)/;
const WANTS_TO_BUY = /(לרכוש|לקנות|רוכש|קונה|מעוניי?ן|מעוניינת|רוצה\s*(להתחיל|אתר|לסגור|להירשם)|איך\s*(משלמים|לשלם|נרשמים|להירשם)|לשלם|תשלום|ביט|סגור|סגורים|יאללה|מתחילים)/;

const T = {
  welcome: (name, links) => `היי${name ? ` ${name}` : ''}! 👋 כאן SiteUp.\nהנה כמה דוגמאות לאתרים שהבוט בונה, אפשר ללחוץ ולהיכנס 👇\n\n${links}\n\nגם האתר שלך יכול להיות מוכן תוך כמה דקות, ישר מהוואטסאפ. רואים אותו לפני שמשלמים.`,
  askName: 'בוא נבנה את האתר שלך 🚀\n*מה שם העסק?*\n(בכל שלב אפשר לכתוב *התחל מחדש* כדי לחזור להתחלה)',
  askCategory: 'מעולה! *במה העסק עוסק?* (למשל: "מספרה לגברים", "שיפוצים כלליים", "קונדיטוריה ביתית")\nכמה מילים על מה שאתם עושים יעזרו לי לכתוב אתר טוב יותר.',
  askPhone: (p) => `איזה *מספר טלפון* להציג באתר?\nאפשר ללחוץ על הכפתור כדי להשתמש במספר הזה (${p}), או לכתוב מספר אחר.`,
  askArea: '*איפה העסק נמצא?* (עיר, כתובת או אזור שירות)\nאפשר לכתוב "דלג".',
  askHours: '*מה שעות הפעילות?* (למשל: "א-ה 9:00-19:00, ו 9:00-13:00")\nאפשר לכתוב "דלג".',
  askType: 'איזה אתר תרצה?\n🏢 *אתר תדמית*: מציג את העסק, השירותים ודרכי יצירת קשר.\n🛒 *חנות אונליין*: קטלוג מוצרים עם מחירים, סל קניות והזמנה ישר לוואטסאפ שלך.',
  askProducts: '🛒 עכשיו נוסיף *מוצרים* לחנות.\nשלח תמונה של מוצר, ובכיתוב של התמונה כתוב *שם - מחיר*, למשל:\n"עוגת שוקולד - 120"\nאפשר גם להוסיף תיאור: "עוגת שוקולד - 120 - ללא גלוטן".\nמוצר בלי תמונה? פשוט כתוב שם ומחיר.\nכשתסיים, לחץ "בנה את החנות".',
  needProductName: '📸 קיבלתי תמונה. מה *השם והמחיר* של המוצר? (למשל: "עוגת שוקולד - 120")',
  noProducts: 'עוד לא הוספת מוצרים. שלח תמונה של מוצר עם הכיתוב "שם - מחיר".',
  tooManyProducts: 'הגעת למספר המוצרים המקסימלי בשלב הזה. אפשר להוסיף עוד אחרי שהחנות תיבנה, בעורך האונליין.',
  askPhotos: '📸 עכשיו שלח *תמונות* של העסק: העבודות, המקום, המוצרים. עד 12 תמונות.\nהתמונה הראשונה תהיה התמונה הגדולה בראש האתר.\nכשתסיים, לחץ על "בנה את האתר".',
  gotPhotos: (n) => `${n === 1 ? 'קיבלתי תמונה אחת' : `קיבלתי ${n} תמונות`} ✅ אפשר לשלוח עוד, או לבנות את האתר עכשיו.`,
  building: '⏳ בונה לך את האתר... זה לוקח בערך דקה.',
  nicheNoPhotos: '📸 לתחום שלך כמעט אין תמונות מוכנות טובות במאגרים, אז לא שמתי תמונות שלא קשורות. הכי טוב: צלם 3-6 תמונות של העבודות או המוצרים שלך ושלח לי אותן כאן, וכל תמונה תעלה לאתר מיד.',
  stockAdded: (n, own) => `📸 הוספתי לאתר ${n} תמונות מקצועיות שמתאימות לתחום שלך${own ? ', אחרי התמונות ששלחת' : ''}. לא אוהב אותן? כתוב *תמונות אחרות* ואחליף את כולן, או פשוט שלח תמונות משלך. רוצה עוד? כתוב *עוד תמונות*. תמונה אחת שלא מתאימה: *מחק תמונה 5*.`,
  optedOut: '✅ הוסרת מרשימת הדיוור. לא נשלח לך יותר הודעות פרסומת. הודעות שירות על האתר שלך (אם יש לך) ימשיכו להגיע.',
  built: (url) => `🎉 האתר שלך מוכן!\n${url}\n\nרוצה כתובת משלך, כמו www.העסק-שלך.com? לחץ על "דומיין משלי".\nשליחת תמונות נוספות תעדכן את האתר אוטומטית.`,
  chooseDesign: (links) => `✨ הכנתי לך 3 עיצובים. כנס לכל קישור ותבחר את מה שהכי מתאים לך:\n\n${links}\n\nכל עיצוב בנוי אחרת. את הצבעים אפשר לשנות אחר כך בעורך. התמונות שלך שופרו אוטומטית (תאורה, צבעים וחדות).`,
  pickDesign: 'איזה עיצוב לבחור?',
  sketchIntro: (type) => `🎨 לפני שנבנה, בחר איך האתר ${type === 'store' ? 'של החנות ' : ''}שלך ייראה. הנה ${offeredDesigns(type).length} סקיצות (התמונות והטקסטים שלך יחליפו את הדוגמה):`,
  sketchCaption: (d, url) => `*${d.n || d.id}. ${d.name}*\n${d.desc}\nלצפייה מלאה: ${url}`,
  pickSketch: 'איזו סקיצה בחרת? לחץ על הכפתור שמתחת לסקיצה, או כתוב את המספר.',
  askPhotoSource: (name) => `מעולה, בחרת *${name}* 👌\n\nועכשיו התמונות. מה מתאים לך?\n📸 *אשלח תמונות*: תמונות שלך מהעסק (הכי מומלץ, אמיתי ואישי)\n✨ *תבחרו בשבילי*: אבחר תמונות מקצועיות שמתאימות לתחום שלך`,
  askSocial: '📣 יש לעסק דף *פייסבוק* או *אינסטגרם*? אחבר אותם לאתר עם כפתורים, כדי שלקוחות יוכלו לעקוב אחריך.',
  sendSocial: 'שלח לי את הקישורים (אחד או שניים), למשל:\nfacebook.com/pizzamoshe\n@pizzamoshe',
  guideWhich: 'בשמחה! 🙌 אני אלווה אותך צעד אחרי צעד, הודעה אחת בכל פעם. זה לוקח בערך 5 דקות לכל דף, ואני מכין לך מראש את התמונות והטקסטים.\n\nאיזה דף לפתוח?',
  guideIntro: (name) => `מתחילים עם *${name}*. בכל שלב עשה רק מה שכתוב, ולחץ "✅ עשיתי". אם משהו לא ברור, לחץ "😕 נתקעתי" ואנחנו נעזור לך.`,
  guideStuck: '😊 אין בעיה, זה קורה לכולם! שלחתי הודעה לצוות שלנו, ומישהו יחזור אליך בטלפון בהקדם ויעבור איתך על זה.\n\nבינתיים אפשר לקבל שוב את ההסבר, או להמשיך אחר כך.',
  guideLater: 'בסדר גמור! כשתרצה להמשיך, פשוט כתוב לי *פייסבוק* או *אינסטגרם* ונמשיך מאיפה שעצרנו.',
  guideNext: (name) => `מעולה! 🎉 עכשיו נעבור ל*${name}*.`,
  socialSaved: (names, url) => `✅ חיברתי את ${names} לאתר:\n${url}`,
  whichSocial: 'מעולה! מה יש לעסק?',
  socialBad: 'לא זיהיתי קישור לפייסבוק או לאינסטגרם. שלח קישור מלא (facebook.com/...) או שם משתמש באינסטגרם (@...).',
  updated: (url) => `✅ האתר עודכן עם התמונות החדשות:\n${url}`,
  askDomain: 'איזה דומיין היית רוצה? כתוב שם באנגלית (למשל *pizzamoshe*) או דומיין מלא (למשל *pizzamoshe.com*).',
  checking: '🔎 בודק זמינות...',
  noneAvailable: 'לצערי אף אחד מהם לא פנוי. נסה שם אחר באנגלית:',
  offer: (list) => `אלה הדומיינים הפנויים (הדומיין כלול בדמי ההקמה, בלי תוספת תשלום, כולל חיבור לאתר ו-SSL):\n${list}\n\nבחר אחד מהכפתורים:`,
  requested: (d) => `מעולה! שמרתי לך את *${d}* ✅\nהדומיין כלול בדמי ההקמה, בלי תוספת תשלום. נציג יחזור אליך בקרוב, ואחרי הרישום האתר יעבור לכתובת החדשה אוטומטית.`,
  menu: 'מה תרצה לעשות?',
  previewReady: (url, ends) => `🎉 *האתר שלך מוכן!* תסתכל:\n${url}\n\nאהבת? 😍 כדי להמשיך מכאן (לערוך כל מה שתרצה, לחבר דומיין משלך ולהשאיר את האתר באוויר) יש שתי דרכים:\n${OFFER_LINES()}${ends ? `\n\n⏳ האתר שמור בשבילך עד ${ends}. בלי תשלום הוא יימחק אחר כך.` : ''}`,
  giftReady: (url) => `היי! 👋 תודה שפנית ל-SiteUp.\n🎁 כבר הכנו לעסק שלך אתר, תסתכל:\n${url}\n\nכדי שהאתר יהיה שלך (לערוך כל מה שתרצה, לחבר דומיין משלך ולהשאיר אותו באוויר) יש שתי דרכים:\n${OFFER_LINES()}`,
  forwarded: '✉️ ההודעה שלך הועברה אלינו, נחזור אליך בהקדם.',
  locked: (url) => `✋ כדי להמשיך לערוך ולסיים את האתר, בחר אחת מהדרכים:\n${OFFER_LINES()}${url ? `\n\nהאתר שלך: ${url}` : ''}`,
  callBack: (url) => `מעולה! 🙌 העברתי לצוות, ונציג יתקשר אליך בהקדם למספר הזה.${url ? `\nבינתיים אפשר להסתכל שוב על האתר:\n${url}` : ''}`,
  previewDeleted: (name, days) => `היי! 👋 האתר ש${name ? `בנינו ל*${name}*` : 'בנינו לך'} נמחק, כי עברו ${days} ימים בלי תשלום. אין בעיה, נבנה אותו שוב תוך כמה דקות 🙂`,
  paymentReceived: 'תודה! 🙏 קיבלנו. נבדוק את התשלום ונאשר אותך בהקדם, ואז תוכל להמשיך לערוך ולסיים את האתר כאן.',
  payBit: (bit, plan, google) => {
    const { sum, parts } = firstPayment(plan, google);
    return `💳 ${parts.length > 1 ? `סה"כ לתשלום: *${sum} ₪*\n${parts.join('\n')}` : `משלמים את דמי ההקמה (${sum} ₪ במבצע ההיכרות, כולל דומיין על שמך)`}\n${/^https?:\/\//i.test(bit) ? `בביט: ${bit}` : `בביט למספר ${bit}`}\n\nאחרי התשלום שלחו כאן צילום מסך, ונאשר אתכם בהקדם ✅ ואז ממשיכים לערוך ולסיים את האתר כאן.${plan.id === 'yearly' ? '' : `\nהמנוי (${plan.amount()} ₪ לחודש) מתחיל מהיום שהאתר עולה.`}`;
  },
  googleInfo: () => `⭐ *חבילת גוגל, ${googlePrice()} ₪ חד פעמי*\nפותחים לעסק פרופיל בגוגל ובמפות, על שמך, ונותנים לך קישור מוכן לבקש ביקורות מלקוחות. את האימות מול גוגל עושים יחד (בדרך כלל סרטון קצר מהטלפון).`,
  approved: 'החשבון שלך אושר ✅ אפשר להתחיל!',
  error: 'אופס, משהו השתבש אצלי 😅 נסה שוב עוד רגע.',
  needText: 'כרגע אני מחכה לתשובה בטקסט 🙂',
};

const setupPrice = () => Number(config.pricing.setup || 300) || 300;
/** What a new customer pays now: setup, plus a year in advance and the Google package if they picked them. */
function firstPayment(plan, google) {
  const parts = [`${setupPrice()} ₪ הקמה במבצע ההיכרות (כולל דומיין על שמך)`];
  let sum = setupPrice();
  if (plan.id === 'yearly') { parts.push(`${plan.amount()} ₪ מנוי לשנה שלמה`); sum += plan.amount(); }
  if (google) { parts.push(`${googlePrice()} ₪ חבילת גוגל, חד פעמי`); sum += googlePrice(); }
  return { sum, parts };
}
const wantsGoogle = (u) => u?.google === 'wanted' && googlePrice() > 0;
const OFFER_LINES = () => `📞 *תחזרו אליי*: נציג יתקשר אליך, יענה על השאלות וישלים איתך הכל.\n💳 *לתשלום*: הקמה ${setupPrice()} ₪ במבצע ההיכרות (במקום 500 ₪), כולל דומיין על שמך, ואחר כך ${billing.monthlyPrice()} ₪ לחודש${yearlyOffered() ? ` (או ${PLANS.yearly.amount()} ₪ לשנה)` : ''}. בלי התחייבות, אפשר לבטל בכל חודש.`;
const OFFER_BTNS = [{ id: 'call_me', title: '📞 תחזרו אליי' }, { id: 'pay_now', title: '💳 לתשלום' }];
const TYPE_BTNS = [{ id: 'type_showcase', title: '🏢 אתר תדמית' }, { id: 'type_store', title: '🛒 חנות אונליין' }];
const STORE_BTNS = [{ id: 'build', title: 'בנה את החנות' }, { id: 'restart', title: '🔄 התחל מחדש' }];
const MAX_PRODUCTS = 40;
const DONE_EDIT_BTN = { id: 'done_edit', title: 'סיימתי' };
const RESTART_BTN = { id: 'restart', title: '🔄 התחל מחדש' };
const menuButtons = (hasSite) => hasSite
  ? [{ id: 'edit', title: '✏️ ערוך אתר' }, { id: 'design', title: 'החלף עיצוב' }, { id: 'domain', title: 'דומיין משלי' }]
  : [{ id: 'restart', title: 'בניית אתר' }];

// One message at a time per user (photos often arrive as a burst of parallel webhooks).
const queues = new Map();
export function handleIncoming(msg, io, opts = {}) {
  const prev = queues.get(msg.from) || Promise.resolve();
  const next = prev.then(() => step(msg, io, opts)).catch(async (err) => {
    console.error('bot error', err);
    await io.sendText(msg.from, T.error).catch(() => {});
  });
  queues.set(msg.from, next);
  next.finally(() => { if (queues.get(msg.from) === next) queues.delete(msg.from); });
  return next;
}

// Debounced "got N photos" acknowledgement, so a burst of 8 photos gets one reply.
const ackTimers = new Map();
function scheduleAck(phone, io, text, buttons, delayMs) {
  clearTimeout(ackTimers.get(phone));
  const send = () => { ackTimers.delete(phone); return io.sendButtons(phone, text, buttons).catch((e) => console.error(e)); };
  if (!delayMs) return send();
  ackTimers.set(phone, setTimeout(send, delayMs));
}

const uploadsDir = (phone) => path.join(config.dataDir, 'uploads', phone);

async function readPhoto(msg, io) {
  if (msg.media) return msg.media;
  return io.fetchMedia(msg.mediaId);
}

/**
 * Tells the owner right away that a new number wrote to the bot (e.g. "היי"), before payment.
 * Uses the approved alert template when there is one, because a plain message only reaches the
 * owner if they wrote to the bot in the last 24 hours. Falls back to a plain message.
 */
export async function alertNewContact(io, msg) {
  const to = config.admin.whatsapp;
  if (!to || msg.from === to) return;
  const first = msg.text || (msg.type === 'image' ? '[תמונה]' : `[${msg.type || 'הודעה'}]`);
  return sendToOwner(io, `🔔 לקוח חדש פנה לבוט!\n${msg.name ? `שם: ${msg.name}\n` : ''}מספר: +${msg.from}\nהודעה ראשונה: ${first.slice(0, 200)}\n${replyLinks(msg.from)}\n${config.requireApproval ? 'אחרי שישלם, אשר אותו בפאנל: ' : 'בפאנל: '}${config.publicUrl}/admin#customers`,
    db.getSetting('alert_template_status'), ALERT_TEMPLATE, [templateParam(msg.name || 'לא ידוע', 60), templateParam(`+${msg.from}`, 20), templateParam(first, 120)]);
}

const PAID_WORDS = /(שילמתי|העברתי|שלחתי\s*(את\s*)?(ה)?(תשלום|כסף|ביט)|ביצעתי\s*(את\s*)?(ה)?תשלום|התשלום\s*(בוצע|עבר|הועבר)|שולם)/;

/** A customer who isn't approved yet says they paid (Bit screenshot or "שילמתי"). Once per 10 minutes per number. */
async function alertNewPayment(io, msg, user) {
  const key = `paid_alert:${msg.from}`;
  const last = Date.parse(db.getSetting(key) || '') || 0;
  if (Date.now() - last < 10 * 60 * 1000) return;
  db.setSetting(key, new Date().toISOString());
  const name = msg.name || user.name;
  const u = db.findUser(msg.from);
  const { sum, parts } = firstPayment(planOf(u), wantsGoogle(u));
  const what = `${msg.type === 'image' ? 'שלח צילום מסך (כנראה אישור התשלום בביט)' : `כתב: "${(msg.text || '').slice(0, 120)}"`}. צריך להיות ${sum} ₪: ${parts.join(' + ')}`;
  await alertOwner(io, {
    title: '💰 לקוח חדש שילם ומחכה לאישור',
    customer: who(name, msg.from),
    detail: `${what}. בדוק בביט ואשר אותו בלשונית לקוחות.`,
    text: `💰 לקוח חדש שילם ומחכה לאישור!\n${name ? `שם: ${name}\n` : ''}מספר: +${msg.from}\n${what}\nבדוק בביט ואשר אותו: ${config.publicUrl}/admin#customers\n💬 https://wa.me/${msg.from}`,
  });
}

// The first message shows example sites (picture + links); the first question comes after it, on its own.
// The picture is made by scripts/make-welcome.mjs.
const WELCOME_IMAGE = () => `${config.publicUrl}/sketches/welcome.jpg`;
const DEMO_ICONS = { 'demo-bakery': '🥐 מאפייה (עם חנות והזמנה בוואטסאפ)', 'demo-barber': '💈 מספרה לגברים', 'demo-cosmetics': '💅 קוסמטיקה', 'demo-carpenter': '🪵 נגרות', 'demo-nails': '💅 ציפורניים', 'demo-plumber': '🔧 אינסטלציה' };
const DEMO_ORDER = ['demo-bakery', 'demo-barber', 'demo-cosmetics', 'demo-carpenter'];

async function sendWelcome(io, phone, name) {
  const text = T.welcome(name, exampleLinks());
  if (io.sendImage) await io.sendImage(phone, WELCOME_IMAGE(), text).catch((e) => { console.error('welcome image failed', e.message); return io.sendText(phone, text); });
  else await io.sendText(phone, text);
  // A picture takes WhatsApp longer to deliver than text: wait a little so the question arrives last.
  if (io.afterImageMs) await new Promise((resolve) => { setTimeout(resolve, io.afterImageMs); });
  return io.sendText(phone, T.askName);
}

/** Links to the example sites (the demos built on the server; all of them listed if none is built yet). */
function exampleLinks() {
  const built = DEMO_ORDER.filter((slug) => db.getSiteBySlug(slug)?.photos?.length);
  const slugs = (built.length ? built : DEMO_ORDER).filter((slug) => DEMOS.some((d) => d.slug === slug));
  return slugs.map((slug) => `${DEMO_ICONS[slug]}:\n${siteUrl({ slug })}`).join('\n');
}

export function examplesText() {
  return `הנה כמה אתרים לדוגמה שבנינו דרך הוואטסאפ 👇\n\n${exampleLinks()}\n\nככה ייראה גם האתר שלך, עם השם, התמונות והטלפון של העסק שלך. הבנייה בחינם ולוקחת כמה דקות, ורק אם תאהב את התוצאה ממשיכים.`;
}

/** A customer who hasn't paid yet (the owner's own number never is). */
const unpaid = (user, from) => config.requireApproval && !user.approved && from !== config.admin.whatsapp;

/** A gift site we built for this number before they wrote to us (not theirs until they pay). */
const giftOf = (phone) => db.listSites().find((s) => s.owner_phone === phone && isGift(s)) || null;

/** Once per 10 minutes per number and kind, so a few taps don't flood the owner. */
function onceIn10Min(key) {
  const last = Date.parse(db.getSetting(key) || '') || 0;
  if (Date.now() - last < 10 * 60 * 1000) return false;
  db.setSetting(key, new Date().toISOString());
  return true;
}

/**
 * An unpaid customer: the bot flow runs as usual until the site is built. After that (or right away for
 * a gift site), every message gets the two ways forward: a call back from us, or paying in Bit.
 * Returns true when it answered the message.
 */
async function unpaidStep(user, msg, io) {
  const text = (msg.text || '').trim();
  const btn = msg.buttonId;
  let site = user.site_id ? db.getSite(user.site_id) : null;
  const say = (t) => io.sendText(user.phone, t);
  // "שילמתי" at any point (e.g. paid from the gift message before writing to the bot).
  const paidClaim = PAID_CLAIM.test(text) || PAID_WORDS.test(text);
  if (!site && !paidClaim && user.state !== 'await_payment') {
    // A gift site waiting for this number: show it first instead of building another one.
    const gift = ['new', 'ask_name'].includes(user.state) && !user.draft.name ? giftOf(user.phone) : null;
    if (!gift) return false; // still building: the normal flow
    user.state = 'await_payment';
    user.draft = { giftSite: gift.id };
    db.saveUser(user);
    return io.sendButtons(user.phone, T.giftReady(siteUrl(gift)), OFFER_BTNS).then(() => true);
  }
  // A site built in a different design than the sketch still lets them pick the design first.
  if (site && user.state === 'choose_design' && !paidClaim && msg.type !== 'image') return false;
  if (!site && user.draft.giftSite) site = db.getSite(user.draft.giftSite);
  const url = site ? siteUrl(site) : '';
  if (user.state !== 'await_payment') { user.state = 'await_payment'; db.saveUser(user); }

  if (btn === 'view') { await say(url || T.locked('')); return true; }
  if (msg.type === 'image' || paidClaim) {
    await alertNewPayment(io, msg, user);
    await say(T.paymentReceived);
    return true;
  }
  const bit = (config.brand.bitUrl || '').trim();
  const picked = { plan_yearly: 'yearly', plan_basic: 'basic' }[btn];
  if (picked && (picked !== 'yearly' || yearlyOffered())) billing.setPlan(user.phone, picked);
  const googleBtn = ['google_add', 'google_no'].includes(btn);
  if (googleBtn) db.setBilling(user.phone, { google: btn === 'google_add' && googlePrice() > 0 ? 'wanted' : null });
  const wantsToPay = btn === 'pay_now' || !!picked || googleBtn || WANTS_TO_BUY.test(text);
  const callMe = btn === 'call_me' || (!btn && CALL_ME.test(text));
  if (callMe || (wantsToPay && !bit)) {
    if (!onceIn10Min(`call_alert:${user.phone}`)) await forwardToOwner(io, msg, user, site, url); // asked again: still show the owner what they wrote
    else {
      const name = site?.business?.name || msg.name || user.name;
      await alertOwner(io, { title: '📞 לקוח מבקש שתחזרו אליו', customer: who(name, user.phone), detail: `${!btn && text ? `כתב: "${text.slice(0, 200)}". ` : ''}${url ? `האתר שבנה: ${url}` : 'עוד לא בנה אתר'}`,
        text: `📞 לקוח מבקש שתחזרו אליו!\n${name ? `${name}\n` : ''}מספר: +${user.phone}\n${url ? `האתר שבנה: ${url}\n` : ''}להתקשר: tel:+${user.phone}\n${replyLinks(user.phone)}\nאחרי שישלם, אשר אותו: ${config.publicUrl}/admin#customers` });
    }
    await say(T.callBack(url));
    return true;
  }
  // Anything else the customer writes (a question, a request, a voice note) goes to the owner, word for word.
  const forwarded = await forwardToOwner(io, msg, user, site, url);
  if (wantsToPay) {
    const u = db.findUser(user.phone);
    const plan = planOf(u), google = wantsGoogle(u);
    const extras = [], btns = [];
    if (plan.id === 'yearly') btns.push({ id: 'plan_basic', title: 'לתשלום חודשי' });
    else if (yearlyOffered()) {
      extras.push(`📅 אפשר גם לשלם מראש לשנה: ${PLANS.yearly.amount()} ₪${freeText() ? ` (${freeText()})` : ''}.`);
      btns.push({ id: 'plan_yearly', title: `שנתי ב-${PLANS.yearly.amount()} ₪` });
    }
    if (google) btns.push({ id: 'google_no', title: 'בלי חבילת גוגל' });
    else if (googlePrice() > 0) { extras.push(T.googleInfo()); btns.push({ id: 'google_add', title: `⭐ גוגל ב-${googlePrice()} ₪` }); }
    const text2 = [T.payBit(bit, plan, google), ...extras].join('\n\n');
    if (btns.length) await io.sendButtons(user.phone, text2, btns); else await say(text2);
    return true;
  }
  await io.sendButtons(user.phone, `${forwarded ? `${T.forwarded}\n\n` : ''}${T.locked(url)}`, OFFER_BTNS);
  return true;
}

const MEDIA_LABEL = { image: '[תמונה]', audio: '[הודעה קולית]', voice: '[הודעה קולית]', video: '[סרטון]', document: '[קובץ]', sticker: '[מדבקה]', location: '[מיקום]', contacts: '[איש קשר]' };

/** A message from an unpaid customer that the bot can't act on: forward it (number + text) to the owner. */
async function forwardToOwner(io, msg, user, site, url) {
  if (msg.buttonId) return false;
  const voice = await readVoice(io, msg); // a voice message: transcript + link to listen
  const said = voice?.line || (msg.text || '').trim() || MEDIA_LABEL[msg.type] || '';
  if (!said) return false;
  const name = site?.business?.name || msg.name || user.name;
  const quoted = voice ? said : `"${said}"`;
  await alertOwner(io, {
    title: '💬 לקוח שעוד לא שילם כתב לבוט',
    customer: who(name, user.phone),
    detail: `${quoted.slice(0, 300)}${url ? `. האתר שבנה: ${url}` : ''}`,
    text: `💬 לקוח שעוד לא שילם כתב לבוט:\n${quoted.slice(0, 2000)}\n${name ? `${name}\n` : ''}מספר: +${user.phone}\n${url ? `האתר שבנה: ${url}\n` : ''}${replyLinks(user.phone)}`,
  });
  if (voice) await sendVoiceToOwner(io, voice.media);
  return true;
}

/** A lead's text or voice message while they build their site, for the owner's summary. Buttons and photos are left out. */
async function queueBuildingMessage(io, user, msg, state) {
  if (msg.buttonId || msg.type === 'image') return;
  const voice = await readVoice(io, msg);
  const line = voice?.line || (msg.text || '').trim() || MEDIA_LABEL[msg.type] || '';
  if (line) queueLeadLine(io, { phone: user.phone, name: msg.name || user.name, state }, voice ? line : `"${line.slice(0, 500)}"`, voice?.media);
}

/**
 * The owner is writing to this contact from the bot's number: the bot doesn't answer, it only passes the
 * message on. A tap on one of the bot's buttons (or "התחל מחדש") means they want the bot, so it is back;
 * a payment claim and photos the bot asked for are handled as usual.
 */
async function ownerIsTalking(user, msg, io) {
  if (!quietUntil(user.phone)) return false;
  const text = (msg.text || '').trim();
  if (msg.buttonId || RESTART.test(text)) { setQuiet(user.phone, false); return false; }
  if (PAID_CLAIM.test(text) || PAID_WORDS.test(text)) return false;
  if (msg.type === 'image' && ['ask_photos', 'ask_products', 'await_payment'].includes(user.state)) return false;
  const site = user.site_id ? db.getSite(user.site_id) : null;
  await forwardToOwner(io, msg, user, site, site ? siteUrl(site) : '');
  return true;
}

async function step(msg, io, { ackDelayMs = 2500 } = {}) {
  const isNew = !db.findUser(msg.from);
  const user = db.getUser(msg.from);
  db.setUserName(msg.from, msg.name);
  if (user.archived) db.setArchived(msg.from, false); // an archived customer who writes again is back in the list

  // ----- spam law (חוק התקשורת, סעיף 30א): "הסר" stops marketing messages, for anyone -----
  if (OPT_OUT.test((msg.text || '').trim())) {
    db.setSetting(`optout:${msg.from}`, new Date().toISOString());
    return io.sendText(msg.from, T.optedOut);
  }

  // ----- not paid yet: build the whole site first and see it; editing / keeping it needs payment or a call -----
  if (user.state === 'pending') user.state = 'new'; // waiting list from before "build first, pay after"
  if (isNew) await alertNewContact(io, msg);
  if (unpaid(user, msg.from)) {
    if (await ownerIsTalking(user, msg, io)) return;
    const state = user.state;
    if (await unpaidStep(user, msg, io)) return;
    // Still building the site: the owner gets what the lead types / says (one summary per burst).
    if (!isNew || ['audio', 'voice'].includes(msg.type)) await queueBuildingMessage(io, user, msg, state);
  }

  // ----- monthly payment: the customer answered a reminder with "שילמתי" -----
  if (user.approved && billing.isPayClaim(user, msg)) return billing.claimPaid(io, user);

  const text = (msg.text || '').trim();
  const btn = msg.buttonId;
  const say = (t) => io.sendText(user.phone, t);
  const ask = (t, b) => io.sendButtons(user.phone, t, b);
  const site = user.site_id ? db.getSite(user.site_id) : null;
  const go = (state, draft = user.draft) => { user.state = state; user.draft = draft; db.saveUser(user); };
  // Shows the address the customer asked for (Hebrew is transliterated) and asks to confirm before changing it.
  const proposeAddress = (input) => {
    const c = checkAddress(site, input);
    if (c.error) { go('ask_address', { ...user.draft, newSlug: undefined }); return ask(`${c.error}\nכתוב כתובת אחרת:`, [{ id: 'addr_no', title: 'ביטול' }]); }
    if (c.same) { go('editing', { ...user.draft, newSlug: undefined }); return ask(`זו כבר הכתובת של האתר שלך 🙂\n${c.url}`, [DONE_EDIT_BTN]); }
    go('ask_address', { ...user.draft, newSlug: c.slug });
    return ask(`הכתובת החדשה תהיה:\n${c.url}\n\nלשנות? הכתובת הישנה תמשיך לעבוד ותעביר לחדשה.`, ADDR_BTNS);
  };

  // ----- the Google package, for a paying customer: explain it, then the owner calls to arrange it -----
  if (user.approved && googlePrice() > 0 && !['paid', 'done'].includes(db.findUser(user.phone).google)) {
    if (/^(חבילת\s+)?גוגל$/.test(text) && !btn) return ask(T.googleInfo(), [{ id: 'google_add', title: '⭐ אני רוצה' }]);
    if (btn === 'google_add') {
      db.setBilling(user.phone, { google: 'wanted' });
      const name = site?.business?.name || user.name;
      await alertOwner(io, { title: '⭐ לקוח רוצה חבילת גוגל', customer: who(name, user.phone), detail: `${googlePrice()} ₪ חד פעמי. לתאם איתו תשלום והקמה.`,
        text: `⭐ לקוח רוצה חבילת גוגל (${googlePrice()} ₪ חד פעמי)\n${name || ''} +${user.phone}\nלתאם איתו תשלום והקמה: https://wa.me/${user.phone}\nאחרי התשלום: ${config.publicUrl}/admin#customers` });
      return say('מעולה! 🙌 נציג יחזור אליך בקרוב לתאם את התשלום ואת ההקמה.');
    }
  }

  // ----- global commands -----
  if (btn === 'restart' || RESTART.test(text)) {
    fs.rmSync(uploadsDir(user.phone), { recursive: true, force: true });
    go('ask_name', {});
    return sendWelcome(io, user.phone, msg.name);
  }
  // A plain "hi" in the middle of an unfinished first build starts over with the greeting.
  if (!site && GREETING.test(text) && !['new', 'ask_name'].includes(user.state)) {
    go('ask_name', {});
    return sendWelcome(io, user.phone, msg.name);
  }
  // "בואו נתחיל" on the bot's first message to a lead (sent from the leads list): a new number
  // gets the greeting below; one already in the middle starts the greeting again or sees the menu.
  if (btn === LEAD_START_BTN && user.state !== 'new') {
    if (site) return ask(T.menu, menuButtons(true));
    go('ask_name', {});
    return sendWelcome(io, user.phone, msg.name);
  }
  if (btn === 'examples' || (!site && EXAMPLES.test(text))) {
    await say(examplesText());
    if (['new', 'ask_name'].includes(user.state)) { go('ask_name', user.state === 'new' ? {} : user.draft); return say('ועכשיו נתחיל: *מה שם העסק?* 😊'); }
    return;
  }
  if (MENU.test(text)) return ask(T.menu, menuButtons(!!site));
  if (btn === 'view' && site) return say(siteUrl(site));
  if (site && user.state !== 'social_link' && /(facebook\.com|fb\.com|fb\.me|instagram\.com)/i.test(text)) return saveSocial(user, site, text, io);
  if (site && btn === 'social_have') {
    // Try to find the pages ourselves first; the owner only confirms.
    if (config.ai.apiKey && !user.draft.socialSearched) {
      await say('🔎 רגע, אני מחפש בעצמי את הדפים של העסק שלך...');
      const found = await findSocialPages(site.business);
      const queue = [found?.facebook && { p: 'fb', url: found.facebook }, found?.instagram && { p: 'ig', url: found.instagram }].filter(Boolean);
      if (queue.length) { go('social_confirm', { ...user.draft, socialSearched: true, found: queue }); return askFound(user, queue[0], io); }
      go('ask_social_links', { ...user.draft, socialSearched: true });
      return ask('לא מצאתי אותם לבד 🙂 ' + T.whichSocial, SOCIAL_WHICH_BTNS);
    }
    go('ask_social_links'); return ask(T.whichSocial, SOCIAL_WHICH_BTNS);
  }
  if (site && user.state === 'social_confirm' && /^found_(yes|no)$/.test(btn || '')) {
    const [cur, ...rest] = user.draft.found || [];
    if (cur && btn === 'found_yes') {
      const updated = db.updateSite(site.id, { business: { ...site.business, [cur.p === 'ig' ? 'instagram' : 'facebook']: cur.url } });
      writeSite(updated);
      await say(T.socialSaved(PLATFORM_NAME[cur.p], siteUrl(updated)));
    }
    const missing = cur && btn === 'found_no' ? [cur.p] : [];
    if (rest.length) { go('social_confirm', { ...user.draft, found: rest, missingSocial: [...(user.draft.missingSocial || []), ...missing] }); return askFound(user, rest[0], io); }
    const todo = [...(user.draft.missingSocial || []), ...missing];
    if (todo.length) { go('social_link', { ...user.draft, found: undefined, missingSocial: undefined, linkQueue: todo }); return ask(LINK_HELP[todo[0]], LINK_BTNS); }
    go('site_ready', { ...user.draft, found: undefined, missingSocial: undefined });
    return ask('סיימנו 🎉 עוד משהו? (אם יש לך עוד דף, פשוט שלח לי את הקישור)', menuButtons(true));
  }
  if (site && /^have_(fb|ig|both)$/.test(btn || '')) {
    const queue = btn === 'have_both' ? ['fb', 'ig'] : [btn.slice(5)];
    go('social_link', { ...user.draft, linkQueue: queue });
    return ask(LINK_HELP[queue[0]], LINK_BTNS);
  }
  if (site && btn === 'link_skip' && user.state === 'social_link') return nextSocialLink(user, site, io, null);
  // ----- guided opening of Facebook / Instagram -----
  if (site && (btn === 'social_help' || /^(?:(?:תעזור לי |עזרה )?(?:ל)?פתוח |פתיחת )?(?:דף |עמוד |חשבון )?(?:פייסבוק|אינסטגרם|פייסבוק ואינסטגרם)$/.test(text))) {
    if (/^.*אינסטגרם$/.test(text) && !/פייסבוק/.test(text)) return startGuide(user, site, ['ig'], io);
    if (/פייסבוק$/.test(text) && !/אינסטגרם/.test(text)) return startGuide(user, site, ['fb'], io);
    return ask(T.guideWhich, [{ id: 'g_fb', title: 'פייסבוק' }, { id: 'g_ig', title: 'אינסטגרם' }, { id: 'g_both', title: 'את שניהם' }]);
  }
  if (site && /^g_(fb|ig|both)$/.test(btn || '')) return startGuide(user, site, btn === 'g_both' ? ['fb', 'ig'] : [btn.slice(2)], io);
  if (site && user.draft.guide && btn === 'g_done') { user.draft.guide.step += 1; db.saveUser(user); return sendGuideStep(user, site, io); }
  if (site && user.draft.guide && btn === 'g_stuck') {
    const g = user.draft.guide;
    const help = `🆘 לקוח צריך עזרה בפתיחת ${PLATFORM_NAME[g.queue[0]]}\n${site.business.name}\n+${user.phone}\nנתקע בשלב ${g.step + 1} מתוך 6\nכדאי להתקשר אליו: tel:+${user.phone}`;
    await alertOwner(io, { title: `לקוח צריך עזרה בפתיחת ${PLATFORM_NAME[g.queue[0]]}`, customer: who(site.business.name, user.phone), detail: `נתקע בשלב ${g.step + 1} מתוך 6. כדאי להתקשר אליו.`, text: help });
    return ask(T.guideStuck, [{ id: 'g_repeat', title: '🔁 הסבר שוב' }, { id: 'g_done', title: '✅ הסתדרתי, הבא' }, { id: 'g_later', title: '⏸️ אחר כך' }]);
  }
  if (site && user.draft.guide && btn === 'g_repeat') return sendGuideStep(user, site, io);
  if (site && btn === 'g_later') { go('site_ready', { ...user.draft, guide: undefined }); return ask(T.guideLater, menuButtons(true)); }
  if (site && btn === 'social_skip') { go('site_ready'); return ask(T.built(siteUrl(site)), menuButtons(true)); }
  const enh = ENHANCE.exec(text);
  if (site && enh) {
    if (!photoEditOn()) return say('שיפור תמונות מקצועי עוד לא זמין. בינתיים כל תמונה עוברת שיפור אוטומטי של תאורה וצבעים.');
    const i = Number(enh[1]) - 1;
    if (!site.photos[i]) return say(`אין תמונה ${enh[1]}. באתר יש ${site.photos.length} תמונות.`);
    go(user.state, { ...user.draft, enhanceIdx: i });
    const styles = availableStyles();
    return pickFrom(io, user.phone, `איך לשפר את תמונה ${enh[1]}?\n${styles.map((k) => `• *${STYLES[k].title}*: ${STYLES[k].desc}`).join('\n')}`,
      [...styles.map((k) => ({ id: `enh_${k}`, title: STYLES[k].title, description: STYLES[k].desc })), { id: 'enh_cancel', title: 'ביטול' }]);
  }
  if (site && btn === 'enh_cancel') return ask(T.menu, menuButtons(true));
  if (site && /^enh_(white|studio|ai|scene)$/.test(btn || '')) {
    const i = user.draft.enhanceIdx;
    const style = btn.slice(4);
    if (!site.photos[i] || !availableStyles().includes(style)) return ask(T.menu, menuButtons(true));
    await say('⏳ משפר את התמונה, זה לוקח כמה שניות...');
    let name;
    try { name = await editSitePhoto(site, site.photos[i], style); } catch (e) {
      console.error('photo edit failed', e.message);
      return say(e.message === 'limit' ? 'הגעת למספר השיפורים המקסימלי לאתר הזה.'
        : /^Gemini|gemini off/.test(e.message) ? 'שיפור ה-AI לא זמין כרגע 🙏 אפשר לבחור "רקע לבן נקי" או לנסות שוב מאוחר יותר.'
        : 'לא הצלחתי לשפר את התמונה הזו. נסה תמונה אחרת.');
    }
    const undo = { business: site.business, content: site.content, photos: site.photos };
    const photos = site.photos.map((p, j) => (j === i ? name : p));
    const updated = db.updateSite(site.id, { photos });
    writeSite(updated);
    go('editing', { ...user.draft, undo, enhanceIdx: undefined });
    const link = `${siteUrl(updated).replace(/\/?$/, '/')}img/${name}`;
    const caption = `✨ התמונה שופרה ועודכנה באתר:\n${siteUrl(updated)}`;
    const btns = [DONE_EDIT_BTN, { id: 'undo', title: '↩️ החזר מקור' }];
    return io.sendImageButtons ? io.sendImageButtons(user.phone, link, caption, btns) : ask(`${caption}\n${link}`, btns);
  }
  // ----- the site's address (<slug>.siteup.co.il). The custom domain, if any, is not touched. -----
  const addrCmd = site && !btn && ADDRESS.exec(text);
  if (addrCmd) {
    if (!addrCmd[1]) {
      go('ask_address', { ...user.draft, newSlug: undefined });
      return ask(`🔗 הכתובת של האתר שלך היום:\n${siteUrl({ slug: site.slug })}\n\nרוצה כתובת אחרת? כתוב לי את הכתובת החדשה (באנגלית, מספרים ומקף), למשל: *moshe-pizza*`, [{ id: 'addr_no', title: 'ביטול' }]);
    }
    return proposeAddress(addrCmd[1]);
  }
  // A sentence or a "field: value" edit here is another request, not an address: leave the address step and handle it normally.
  if (site && user.state === 'ask_address' && !btn && text && (text.split(/\s+/).length > 3 || text.includes(':'))) go('editing', { ...user.draft, newSlug: undefined });
  if (site && user.state === 'ask_address' && !btn && text) return proposeAddress(text);
  if (site && btn === 'addr_no' && user.state === 'ask_address') { go('editing', { ...user.draft, newSlug: undefined }); return ask('בסדר, הכתובת נשארת כמו שהיא.', [DONE_EDIT_BTN]); }
  if (site && btn === 'addr_yes' && user.state === 'ask_address' && user.draft.newSlug) {
    let r;
    try { r = changeAddress(site, user.draft.newSlug); } catch (e) { console.error('address change failed', e.message); r = { error: 'השינוי נכשל, נסה שוב עוד רגע.' }; }
    if (r.error) { go('ask_address', { ...user.draft, newSlug: undefined }); return ask(`${r.error}\nכתוב כתובת אחרת:`, [{ id: 'addr_no', title: 'ביטול' }]); }
    go('editing', { ...user.draft, newSlug: undefined, undo: undefined });
    return ask(`✅ ${addressChangedText(r)}`, [DONE_EDIT_BTN]);
  }
  if (site && (btn === 'edit' || EDIT.test(text))) { go('editing'); return ask(EDIT_HELP(!!config.ai.apiKey, editorUrl(site), photoEditOn()), [DONE_EDIT_BTN]); }
  if (site && btn === 'done_edit') { go('site_ready'); return ask(T.built(siteUrl(site)), menuButtons(true)); }
  if (site && btn === 'undo') {
    if (!user.draft.undo) return ask(T.menu, menuButtons(true));
    const restored = db.updateSite(site.id, user.draft.undo);
    writeSite(restored);
    go('editing', { ...user.draft, undo: undefined });
    return ask(`↩️ ביטלתי את השינוי האחרון.\n${siteUrl(restored)}`, [DONE_EDIT_BTN]);
  }
  if (site && /^(?:(?:אני )?(?:רוצה|תן|תני|תביא|תביאי) )?(?:עוד|הוסף|תוסיף) תמונות(?: מקצועיות| מהמאגר)?[\s!.]*$/.test(text)) {
    if (!stockOn()) return say('האפשרות להוסיף תמונות מקצועיות עוד לא הופעלה. אפשר לשלוח לי תמונות משלך.');
    const have = [...(site.content.stock || []).map((x) => x.id), ...(site.content.rejectedStock || [])];
    const more = await addStockPhotos(site.slug, site.business.category, 3, { skipIds: have }).catch(() => []);
    if (!more.length) return say('לא מצאתי כרגע תמונות נוספות שמתאימות. אפשר לשלוח לי תמונות משלך.');
    go('editing', { ...user.draft, undo: { content: site.content, photos: site.photos } });
    const updated = db.updateSite(site.id, { content: { ...site.content, stock: [...(site.content.stock || []), ...more] }, photos: [...site.photos, ...more.map((x) => x.file)] });
    writeSite(updated);
    return ask(`📸 הוספתי ${more.length} תמונות מקצועיות לגלריה:\n${siteUrl(updated)}`, [DONE_EDIT_BTN, { id: 'undo', title: '↩️ בטל' }]);
  }
  if (site && SHOW_PHOTOS.test(text)) return showPhotos(user, site, io);
  // "I don't want these photos" -> swap the stock photos we picked (customer's own photos stay).
  if (site && (btn === 'swap_photos' || (REPLACE_PHOTOS.test(text) && !DELETE_ALL_PHOTOS.test(text) && !/עוד תמונות/.test(text)))) return swapStockPhotos(user, site, io);
  if (site && (btn === 'own_photos' || DELETE_ALL_PHOTOS.test(text) || OWN_PHOTOS.test(text))) return dropStockPhotos(user, site, io, DELETE_ALL_PHOTOS.test(text) && /כל/.test(text));
  if (site && (btn === 'design' || DESIGN.test(text))) { go('choose_design'); return sendDesigns(site, io); }
  const designPick = /^design_(\d)$/.exec(btn || '');
  if (site && designPick) return applyDesign(user, site, Number(designPick[1]), io);
  if (btn === 'domain' && site) { go('ask_domain'); return say(T.askDomain); }

  switch (user.state) {
    case 'new':
      if (user.draft.previewDeleted) await say(T.previewDeleted(user.draft.previewDeleted, previewDays()));
      go('ask_name', {});
      return sendWelcome(io, user.phone, msg.name);

    case 'ask_name':
      if (!text) return say(T.needText);
      if (GREETING.test(text)) return say(T.askName); // a second "hi" is not the business name
      go('ask_type', { ...user.draft, name: text.slice(0, 80) });
      return ask(T.askType, TYPE_BTNS);

    case 'ask_type':
      if (btn !== 'type_store' && btn !== 'type_showcase') return ask(T.askType, TYPE_BTNS);
      go('ask_category', { ...user.draft, siteType: btn === 'type_store' ? 'store' : 'showcase' });
      return say(T.askCategory);

    case 'ask_category':
      if (!text) return say(T.needText);
      go('ask_phone', { ...user.draft, category: text.slice(0, 300) });
      return ask(T.askPhone(localPhone(user.phone)), [{ id: 'same_phone', title: 'כן, המספר הזה' }, RESTART_BTN]);

    case 'ask_phone': {
      const phone = btn === 'same_phone' ? localPhone(user.phone) : text.replace(/[^\d+\-\s]/g, '').trim();
      if (!phone || phone.replace(/\D/g, '').length < 9) return ask(T.askPhone(localPhone(user.phone)), [{ id: 'same_phone', title: 'כן, המספר הזה' }, RESTART_BTN]);
      go('ask_area', { ...user.draft, phone });
      return ask(T.askArea, [{ id: 'skip', title: 'דלג' }, RESTART_BTN]);
    }

    case 'ask_area':
      go('ask_hours', { ...user.draft, area: btn === 'skip' || SKIP.test(text) ? '' : text.slice(0, 150) });
      return ask(T.askHours, [{ id: 'skip', title: 'דלג' }, RESTART_BTN]);

    case 'ask_hours':
      go('choose_sketch', { ...user.draft, hours: btn === 'skip' || SKIP.test(text) ? '' : text.slice(0, 200), photos: [] });
      return sendSketches(user, io);

    // The customer picks a design from sketches before we build anything.
    case 'choose_sketch': {
      const designs = offeredDesigns(user.draft.siteType || 'showcase');
      // Button/list id carries the design id; a typed number is its position in the sketches; a typed name works too.
      const mb = /^sketch_(\d)$/.exec(btn || '');
      const mt = /^\s*(\d)\s*$/.exec(text);
      const d = (mb && designsFor(user.draft.siteType || 'showcase').find((x) => x.id === Number(mb[1])))
        || (mt && designs[Number(mt[1]) - 1]) || designs.find((x) => text && text.includes(x.name));
      if (!d) return sendSketches(user, io, true);
      if (!stockOn()) { go('ask_photos', { ...user.draft, theme: d.id }); return ask(`בחרת *${d.name}* 👌\n\n${T.askPhotos}`, [{ id: 'build', title: 'בנה את האתר' }, RESTART_BTN]); }
      go('ask_photo_source', { ...user.draft, theme: d.id });
      return ask(T.askPhotoSource(d.name), PHOTO_SOURCE_BTNS);
    }

    case 'ask_photo_source': {
      if (btn === 'photos_auto' || /תבחר|בשבילי|אוטומטי/.test(text)) {
        go('ask_photos', { ...user.draft, photos: [], autoPhotos: true });
        if (user.draft.siteType === 'store') { go('ask_products', { ...user.draft, products: [], pending: [] }); return ask(T.askProducts, STORE_BTNS); }
        return buildSite(user, io);
      }
      if (btn === 'photos_mine' || msg.type === 'image' || /אשלח|שלי/.test(text)) {
        go('ask_photos', { ...user.draft, photos: [] });
        if (msg.type !== 'image') return ask(T.askPhotos, [{ id: 'build', title: 'בנה את האתר' }, RESTART_BTN]);
        return step(msg, io, { ackDelayMs }); // the photo they just sent counts
      }
      return ask(T.askPhotoSource(designsFor(user.draft.siteType || 'showcase').find((x) => x.id === user.draft.theme)?.name || ''), PHOTO_SOURCE_BTNS);
    }

    case 'ask_photos': {
      if (msg.type === 'image') {
        const photos = user.draft.photos || [];
        if (photos.length >= MAX_PHOTOS) return;
        const media = await readPhoto(msg, io);
        const dir = uploadsDir(user.phone);
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${photos.length + 1}-${Date.now()}`);
        fs.writeFileSync(file, media.buffer);
        photos.push({ file, mime: media.mime });
        go('ask_photos', { ...user.draft, photos });
        return scheduleAck(user.phone, io, T.gotPhotos(photos.length), [{ id: 'build', title: 'בנה את האתר' }, RESTART_BTN], ackDelayMs);
      }
      if (btn === 'build' || DONE.test(text)) {
        if (user.draft.siteType === 'store') { go('ask_products', { ...user.draft, products: [], pending: [] }); return ask(T.askProducts, STORE_BTNS); }
        return buildSite(user, io);
      }
      return ask(T.askPhotos, [{ id: 'build', title: 'בנה את האתר' }, RESTART_BTN]);
    }

    case 'ask_products': {
      const products = user.draft.products || [];
      const pending = user.draft.pending || [];
      if (btn === 'build' || DONE.test(text)) {
        if (!products.length) return ask(T.noProducts, STORE_BTNS);
        return buildSite(user, io);
      }
      if (products.length >= MAX_PRODUCTS) return ask(T.tooManyProducts, STORE_BTNS);
      let photo = null;
      if (msg.type === 'image') {
        const media = await readPhoto(msg, io);
        const dir = uploadsDir(user.phone);
        fs.mkdirSync(dir, { recursive: true });
        photo = { file: path.join(dir, `p-${Date.now()}-${products.length + pending.length}`), mime: media.mime };
        fs.writeFileSync(photo.file, media.buffer);
        if (!text) {
          go('ask_products', { ...user.draft, pending: [...pending, photo] });
          return scheduleAck(user.phone, io, T.needProductName, STORE_BTNS, ackDelayMs);
        }
      } else if (pending.length) {
        photo = pending[0];
      }
      if (!text) return ask(T.askProducts, STORE_BTNS);
      const product = { ...parseProduct(text), photo };
      const rest = msg.type !== 'image' && pending.length ? pending.slice(1) : pending;
      go('ask_products', { ...user.draft, products: [...products, product], pending: rest });
      const n = products.length + 1;
      const more = rest.length ? `\n📸 יש עוד ${rest.length === 1 ? 'תמונה אחת' : `${rest.length} תמונות`} בלי שם. כתוב את השם והמחיר של הבאה בתור.` : '';
      return scheduleAck(user.phone, io, `✅ נוסף: *${product.name}*${product.price != null ? ` – ${formatPrice(product.price)}` : ''} (סה"כ ${n} מוצרים)${more}\nשלח עוד מוצר, או לחץ "בנה את החנות".`, STORE_BTNS, ackDelayMs);
    }

    case 'ask_domain': {
      if (!text) return say(T.askDomain);
      await say(T.checking);
      const list = candidates(text, site?.slug || slugify(user.draft.name));
      const results = (await checkDomains(list)).filter((r) => r.available === true);
      if (!results.length) return say(T.noneAvailable);
      const top = results.slice(0, 3);
      go('choose_domain', { ...user.draft, offers: top });
      return ask(T.offer(top.map((r) => `• ${r.domain}`).join('\n')),
        top.map((r, i) => ({ id: `pick_${i}`, title: r.domain })));
    }

    case 'choose_domain': {
      const i = Number(btn?.replace('pick_', ''));
      const offer = user.draft.offers?.[i];
      if (!offer || !site) { go('ask_domain'); return say(T.askDomain); }
      db.updateSite(site.id, { domain: offer.domain, domain_status: 'requested', domain_price_ils: 0 });
      go('site_ready', { offers: undefined });
      const domainInfo = `${offer.domain}${isIlDomain(offer.domain) ? ' – לרשום ידנית אצל רשם ישראלי' : offer.costUsd != null ? ` (עלות ${offer.costUsd}$)` : ''}`;
      await alertOwner(io, { title: 'לקוח בחר דומיין (כלול בדמי ההקמה)', customer: who(site.business.name, user.phone), detail: `${domainInfo}. לקנייה: ${buyUrl(offer.domain)}`,
        text: `💰 ליד חדש לדומיין (כלול בדמי ההקמה)\n${site.business.name}\n${domainInfo}\n🛒 לקנייה: ${buyUrl(offer.domain)}\nלקוח: +${user.phone}\n${config.publicUrl}/admin` });
      return say(T.requested(offer.domain));
    }

    case 'ask_social_links':
      if (site && text) return saveSocial(user, site, text, io);
      return ask(T.whichSocial, SOCIAL_WHICH_BTNS);

    // One platform at a time, with simple "how to copy the link" steps. A bare user name is fine too.
    case 'social_link': {
      const p = (user.draft.linkQueue || ['fb'])[0];
      const url = site && text ? pickSocial(p, text) : '';
      if (!url) return ask(`${text ? 'לא הצלחתי לזהות 🙈 ' : ''}${LINK_HELP[p]}`, LINK_BTNS);
      return nextSocialLink(user, site, io, url);
    }

    case 'choose_design':
      if (msg.type === 'image' && site) return addPhotoToSite(site, msg, io, ackDelayMs);
      if (/^\d$/.test(text) && site && offeredDesigns(site)[Number(text) - 1]) return applyDesign(user, site, offeredDesigns(site)[Number(text) - 1].id, io);
      return sendDesigns(site, io);

    case 'social_guide':
      if (site && /^@?[a-z0-9._]{3,30}$/i.test(text) && user.draft.guide?.queue[0] === 'ig') return saveSocial(user, site, text.startsWith('@') ? text : `@${text}`, io);
      if (site && user.draft.guide) return sendGuideStep(user, site, io, 'לא הבנתי 🙂 הנה השלב שבו עצרנו:');
    // falls through
    case 'ask_social':
      if (site && /^@[\w.]+/.test(text)) return saveSocial(user, site, text, io);
    // falls through
    case 'ask_address':
    case 'editing':
    case 'site_ready': {
      if (msg.type === 'image' && site) return addPhotoToSite(site, msg, io, ackDelayMs);
      if (!site || !text) return ask(T.menu, menuButtons(!!site));
      const res = await applyEdit(site, text);
      if (res.changed) {
        const undo = { business: site.business, content: site.content, photos: site.photos };
        const updated = db.updateSite(site.id, res.fields);
        writeSite(updated);
        go('editing', { ...user.draft, undo });
        return ask(`✅ ${res.reply}\n${siteUrl(updated)}\n\nעוד שינוי? פשוט כתוב אותו.`, [DONE_EDIT_BTN, { id: 'undo', title: '↩️ בטל שינוי' }]);
      }
      if (res.reply) return ask(res.reply, user.state === 'editing' ? [DONE_EDIT_BTN] : menuButtons(true));
      return user.state === 'editing' ? ask(EDIT_HELP(false, editorUrl(site), photoEditOn()), [DONE_EDIT_BTN]) : ask(T.menu, menuButtons(true));
    }

    default:
      go('new', {});
      return sendWelcome(io, user.phone, msg.name);
  }
}

async function buildSite(user, io) {
  await io.sendText(user.phone, T.building);
  const business = { name: user.draft.name, category: user.draft.category, phone: user.draft.phone, area: user.draft.area, hours: user.draft.hours, siteType: user.draft.siteType || 'showcase' };
  const photos = (user.draft.photos || []).filter((p) => fs.existsSync(p.file)).map((p) => ({ buffer: fs.readFileSync(p.file), mime: p.mime }));
  const content = await generateContent(business, photos);
  if (user.draft.theme) content.theme = user.draft.theme;
  const slug = uniqueSlug(business.name, db.slugTaken);
  const photoNames = await savePhotos(slug, photos);
  const products = [];
  for (const p of user.draft.products || []) {
    const photo = p.photo && fs.existsSync(p.photo.file) ? await saveProductPhoto(slug, { buffer: fs.readFileSync(p.photo.file), mime: p.photo.mime }, `photo-${501 + products.length}.jpg`) : null;
    products.push({ name: p.name, price: p.price, desc: p.desc, ...(photo && { photo }) });
  }
  if (products.length) {
    content.products = products;
    content.sections = ['products', 'about', 'gallery', 'services', 'contact'];
    content.titles = { ...content.titles, products: 'החנות שלנו' };
  }
  // Professional photos matching the business type, after the customer's own photos.
  let stock = [];
  if (stockOn()) {
    stock = await addStockPhotos(slug, business.category, Math.min(6, Math.max(3, 7 - photoNames.length))).catch((e) => { console.error('stock photos failed', e.message); return []; });
    if (stock.length) content.stock = stock;
  }
  // Not paid yet: a preview site, deleted after a few days unless they pay (src/preview.js).
  if (unpaid(user, user.phone)) business.preview = { at: new Date().toISOString() };
  let site = db.createSite({ owner_phone: user.phone, slug, business, content, photos: [...photoNames, ...stock.map((x) => x.file)] });
  writeSite(site);
  fs.rmSync(uploadsDir(user.phone), { recursive: true, force: true });
  const theme = user.draft.theme;
  user.state = 'choose_design';
  user.draft = {};
  user.site_id = site.id;
  db.saveUser(user);
  if (stock.length) await io.sendText(user.phone, T.stockAdded(stock.length, photoNames.length));
  // Niche trade: the stock sites barely have photos of it, so the owner's own photos are the way.
  if (stockOn() && stock.length < 3 && photoNames.length < 3) await io.sendText(user.phone, T.nicheNoPhotos);
  // Design already picked from the sketches: go straight to the finished site.
  if (theme) return applyDesign(user, site, theme, io);
  return sendDesigns(site, io);
}

/** Replaces the stock photos of a site with different ones (never a rejected one). Customer's own photos stay. */
export async function swapSiteStock(site) {
  const old = site.content.stock || [];
  const oldFiles = new Set(old.map((x) => x.file));
  const own = site.photos.filter((p) => !oldFiles.has(p));
  const rejected = [...new Set([...(site.content.rejectedStock || []), ...old.map((x) => x.id)])];
  const fresh = await addStockPhotos(site.slug, site.business.category, Math.max(3, Math.min(6, old.length || 4)), { skipIds: rejected }).catch((e) => { console.error('swap stock failed', e.message); return []; });
  if (!fresh.length) return { old, fresh, own, updated: null };
  const ownFirst = site.photos[0] && !oldFiles.has(site.photos[0]);
  const photos = ownFirst ? [...own, ...fresh.map((x) => x.file)] : [...fresh.map((x) => x.file), ...own];
  const updated = db.updateSite(site.id, { content: { ...site.content, stock: fresh, rejectedStock: rejected.slice(-200) }, photos });
  writeSite(updated);
  return { old, fresh, own, updated };
}


/** Sends each gallery photo with a big number caption, then how to reorder by number (or in the online editor). */
async function showPhotos(user, site, io) {
  const say = (t) => io.sendText(user.phone, t);
  if (!site.photos.length) return say('עדיין אין תמונות באתר. פשוט שלח לי תמונה והיא תתווסף.');
  user.state = 'editing'; db.saveUser(user);
  const base = siteUrl(site).replace(/\/?$/, '/');
  const shown = site.photos.slice(0, 10);
  for (const [i, p] of shown.entries()) {
    const caption = `תמונה ${i + 1}${i === 0 ? ' (ראשית, בראש האתר)' : ''}`;
    const link = `${base}img/${encodeURIComponent(p)}`;
    if (io.sendImage) await io.sendImage(user.phone, link, caption); else await say(`${caption}: ${link}`);
  }
  const more = site.photos.length > shown.length ? `\n(הצגתי 10 מתוך ${site.photos.length} תמונות. את כולן רואים בעורך האונליין.)` : '';
  const url = editorUrl(site);
  return io.sendButtons(user.phone, `👆 אלה התמונות לפי הסדר באתר. המספר = המקום של התמונה.${more}\n\nכדי לשנות סדר כתוב למשל:\n• *הזז תמונה 4 למקום 1*\n• *סדר תמונות: 3,1,2* (אלה יבואו ראשונות, השאר אחריהן)\n• *מחק תמונה 2*${url ? `\n\n🖥️ או בעורך האונליין, שם פשוט גוררים את התמונות:\n${url}` : ''}`, [DONE_EDIT_BTN]);
}

async function swapStockPhotos(user, site, io) {
  if (!stockOn()) return dropStockPhotos(user, site, io, false);
  await io.sendText(user.phone, '🔄 מחליף את התמונות שבחרתי בתמונות אחרות מהתחום שלך. רגע...');
  const undo = { content: site.content, photos: site.photos };
  const { old, fresh, own, updated } = await swapSiteStock(site);
  if (!updated) {
    return io.sendButtons(user.phone, `לא מצאתי כרגע תמונות אחרות שמתאימות לתחום. הכי טוב: שלח לי תמונות שלך מהעסק, ואני אשים אותן במקום.`, [{ id: 'own_photos', title: '📸 אשלח משלי' }, DONE_EDIT_BTN]);
  }
  user.state = 'editing'; user.draft = { ...user.draft, undo }; db.saveUser(user);
  return io.sendButtons(user.phone, `✅ החלפתי ${old.length ? `את ${old.length} התמונות` : 'את התמונות'} ב-${fresh.length} תמונות חדשות${own.length ? ' (התמונות ששלחת נשארו)' : ''}:\n${siteUrl(updated)}\n\nאם אתה עדיין רואה את הישנות, רענן את הדף. עדיין לא זה? לחץ *🔄 תמונות אחרות* שוב, או שלח תמונות משלך.`,
    [{ id: 'swap_photos', title: '🔄 תמונות אחרות' }, { id: 'own_photos', title: '📸 אשלח משלי' }, { id: 'undo', title: '↩️ בטל' }]);
}

async function dropStockPhotos(user, site, io, all) {
  const oldFiles = new Set((site.content.stock || []).map((x) => x.file));
  const keep = all ? [] : site.photos.filter((p) => !oldFiles.has(p));
  const undo = { content: site.content, photos: site.photos };
  const rejected = [...new Set([...(site.content.rejectedStock || []), ...(site.content.stock || []).map((x) => x.id)])];
  const updated = db.updateSite(site.id, { content: { ...site.content, stock: [], rejectedStock: rejected.slice(-200) }, photos: keep });
  writeSite(updated);
  user.state = 'editing'; user.draft = { ...user.draft, undo }; db.saveUser(user);
  return io.sendButtons(user.phone, `🗑 הורדתי ${all ? 'את כל התמונות' : 'את התמונות שבחרתי'} מהאתר.\n📸 עכשיו פשוט שלח לי תמונות מהעסק (אפשר כמה ביחד), וכל תמונה תעלה לאתר מיד. הראשונה תהיה התמונה הגדולה למעלה.`,
    [DONE_EDIT_BTN, { id: 'undo', title: '↩️ בטל' }]);
}

const PHOTO_SOURCE_BTNS = [{ id: 'photos_mine', title: '📸 אשלח תמונות' }, { id: 'photos_auto', title: '✨ תבחרו בשבילי' }, RESTART_BTN];
const sketchUrl = (type, id, ext) => `${config.publicUrl}/sketches/${type}-${id}.${ext}`;

async function sendSketches(user, io, again = false) {
  const type = user.draft.siteType === 'store' ? 'store' : 'showcase';
  const designs = offeredDesigns(type);
  if (again) return pickFrom(io, user.phone, T.pickSketch, designs.map((d, i) => ({ id: `sketch_${d.id}`, title: `${i + 1}. ${d.name}`, description: d.desc })));
  await io.sendText(user.phone, T.sketchIntro(type));
  for (const [i, d] of designs.entries()) {
    const caption = T.sketchCaption({ ...d, n: i + 1 }, sketchUrl(type, d.id, 'html'));
    const btns = [{ id: `sketch_${d.id}`, title: `✅ בחר ${d.name}` }];
    if (io.sendImageButtons) await io.sendImageButtons(user.phone, sketchUrl(type, d.id, 'jpg'), caption, btns);
    else await io.sendButtons(user.phone, caption, btns);
  }
}
const ask3 = (io, to, text, buttons) => io.sendButtons(to, text, buttons.slice(0, 3));
// More than 3 choices: a WhatsApp list when the transport has one, else the text lists them all.
const pickFrom = (io, to, text, options) => (options.length > 3 && io.sendList
  ? io.sendList(to, text, 'בחירה', options)
  : io.sendButtons(to, options.length > 3 ? `${text}\n\n${options.map((o) => o.title).join('\n')}` : text, options.slice(0, 3)));

const designUrl = (site, id) => `${siteUrl(site).replace(/\/?$/, '/')}design-${id}.html`;

async function sendDesigns(site, io) {
  const DESIGNS = offeredDesigns(site);
  await io.sendText(site.owner_phone, T.chooseDesign(DESIGNS.map((d, i) => `*${i + 1}. ${d.name}* (${d.desc})\n${designUrl(site, d.id)}`).join('\n\n')));
  return pickFrom(io, site.owner_phone, T.pickDesign, DESIGNS.map((d, i) => ({ id: `design_${d.id}`, title: `${i + 1}. ${d.name}`, description: d.desc })));
}

async function applyDesign(user, site, id, io) {
  const updated = db.updateSite(site.id, { content: { ...site.content, theme: id } });
  writeSite(updated);
  // Premium package (free for now): let the admin know who picked it.
  if (isPremium(updated, id) && !isPremium(site, site.content.theme)) {
    await alertOwner(io, { title: 'לקוח בחר בעיצוב הפרימיום', customer: who(updated.business.name, user.phone), detail: siteUrl(updated),
      text: `💎 לקוח בחר בעיצוב הפרימיום (סרטון + עיצוב פרימיום)\n${updated.business.name}\nלקוח: +${user.phone}\n${siteUrl(updated)}\n${config.publicUrl}/admin` });
  }
  // Not paid yet: show the finished site, then the two ways forward (call back / pay).
  if (isPreview(updated) && unpaid(user, user.phone)) {
    user.state = 'await_payment';
    db.saveUser(user);
    await io.sendButtons(user.phone, T.previewReady(siteUrl(updated), previewEndsShort(updated)), OFFER_BTNS);
    if (onceIn10Min(`built_alert:${updated.id}`)) {
      await alertOwner(io, { title: '🌐 לקוח חדש בנה אתר (עוד לא שילם)', customer: who(updated.business.name, user.phone), detail: `${siteUrl(updated)}. כדאי להתקשר אליו.`,
        text: `🌐 לקוח חדש בנה אתר בבוט (עוד לא שילם)\n${updated.business.name}\nמספר: +${user.phone}\n${siteUrl(updated)}\nכדאי להתקשר: tel:+${user.phone}\n${config.publicUrl}/admin#customers` });
    }
    return;
  }
  user.state = 'site_ready';
  const firstTime = !user.draft.socialAsked && !site.business.facebook && !site.business.instagram;
  user.draft = { ...user.draft, socialAsked: true };
  db.saveUser(user);
  await io.sendButtons(user.phone, T.built(siteUrl(updated)), menuButtons(true));
  const miss = missingLegal(updated.business);
  if (firstTime && updated.business.siteType === 'store' && miss.length) {
    await io.sendText(user.phone, `⚖️ לפי החוק, בחנות אונליין חייבים להציג בתקנון פרטים על העסק. הוספתי לאתר תקנון, מדיניות פרטיות והצהרת נגישות, ורק חסרים: ${miss.join(', ')}.\nאפשר להשלים כאן, בחלק "פרטים משפטיים":\n${editorUrl(updated)}`);
  }
  if (firstTime) {
    user.state = 'ask_social';
    db.saveUser(user);
    return io.sendButtons(user.phone, T.askSocial, [
      { id: 'social_have', title: 'יש לי' }, { id: 'social_help', title: 'תעזור לי לפתוח' }, { id: 'social_skip', title: 'לא עכשיו' },
    ]);
  }
}

async function startGuide(user, site, queue, io) {
  const todo = queue.filter((p) => !(p === 'fb' ? site.business.facebook : site.business.instagram));
  if (!todo.length) return io.sendButtons(user.phone, `כבר חיברת את ${queue.map((p) => PLATFORM_NAME[p]).join(' ו')} לאתר 👍\nרוצה להחליף? פשוט שלח לי קישור חדש.`, menuButtons(true));
  const resume = user.draft.guide && user.draft.guide.queue[0] === todo[0] ? user.draft.guide.step : 0;
  user.state = 'social_guide';
  user.draft = { ...user.draft, guide: { queue: todo, step: resume } };
  db.saveUser(user);
  if (!resume) await io.sendText(user.phone, T.guideIntro(todo.map((p) => PLATFORM_NAME[p]).join(' ואחר כך ')));
  return sendGuideStep(user, site, io);
}

async function sendGuideStep(user, site, io, prefix = '') {
  const g = user.draft.guide;
  const steps = guideSteps(g.queue[0], socialTexts(site));
  const step = steps[Math.min(g.step, steps.length - 1)];
  const text = (prefix ? `${prefix}\n\n` : '') + step.text;
  const buttons = step.last ? GUIDE_BUTTONS.slice(1) : GUIDE_BUTTONS;
  if (step.image) {
    let link = null;
    try { link = (await makeSocialImages(site))[step.image]; } catch (e) { console.error('social images failed', e.message); }
    if (link && io.sendImageButtons) await io.sendImageButtons(user.phone, link, text, buttons);
    else await io.sendButtons(user.phone, link ? `${text}\n${link}` : text, buttons);
  } else {
    await io.sendButtons(user.phone, text, buttons);
  }
  if (step.copy) await io.sendText(user.phone, step.copy);
}

const SOCIAL_WHICH_BTNS = [{ id: 'have_fb', title: 'פייסבוק' }, { id: 'have_ig', title: 'אינסטגרם' }, { id: 'have_both', title: 'גם וגם' }];
const LINK_BTNS = [{ id: 'link_skip', title: 'דלג' }, { id: 'social_help', title: 'אין לי, תעזור לפתוח' }];
const LINK_HELP = {
  ig: '📸 *אינסטגרם*: פשוט כתוב לי את *שם המשתמש* שלך, זה שמופיע למעלה בפרופיל.\nלמשל: pizzamoshe\n\n(אם נוח לך יותר: בפרופיל לחץ ⋯ למעלה ← "העתק כתובת URL של הפרופיל", חזור לכאן, לחיצה ארוכה בתיבת ההודעה ← "הדבק" ← שלח)',
  fb: '👍 *פייסבוק*: ככה מעתיקים את הקישור לדף העסקי (30 שניות):\n1. פתח את אפליקציית פייסבוק ועבור לדף של העסק.\n2. לחץ על *⋯* (שלוש נקודות) מתחת לשם הדף.\n3. לחץ *"העתק קישור"* (או "שתף" ← "העתק קישור").\n4. חזור לכאן, לחיצה ארוכה בתיבת ההודעה ← *"הדבק"* ← שלח.\n\nאם כתוב בדף שם משתמש (למשל @pizzamoshe), אפשר לשלוח רק אותו.',
};

/** facebook/instagram link from a pasted link, shared text, "@name" or a bare user name. */
export function pickSocial(platform, text) {
  const t = String(text || '').trim();
  const urls = t.match(/(?:https?:\/\/)?(?:[\w-]+\.)*(?:facebook\.com|fb\.com|fb\.me|instagram\.com)\/[^\s]+/gi) || [];
  for (const u of urls) {
    const kind = /instagram\.com/i.test(u) ? 'instagram' : 'facebook';
    if ((platform === 'ig') === (kind === 'instagram')) { const r = socialUrl(kind, u.replace(/[?#].*$/, '')); if (r) return r; }
  }
  const name = /^@?([a-z0-9._]{3,50})$/i.exec(t);
  if (name && !/^\d+$/.test(name[1])) return socialUrl(platform === 'ig' ? 'instagram' : 'facebook', platform === 'ig' ? `@${name[1]}` : `https://www.facebook.com/${name[1]}`);
  return '';
}

function askFound(user, f, io) {
  return io.sendButtons(user.phone, `מצאתי את ${f.p === 'ig' ? 'האינסטגרם' : 'דף הפייסבוק'} הזה, זה שלך?\n${f.url}`, [{ id: 'found_yes', title: '✅ כן, זה שלי' }, { id: 'found_no', title: '❌ לא' }]);
}

async function nextSocialLink(user, site, io, url) {
  const [p, ...rest] = user.draft.linkQueue || ['fb'];
  let updated = site;
  if (url) {
    updated = db.updateSite(site.id, { business: { ...site.business, [p === 'ig' ? 'instagram' : 'facebook']: url } });
    writeSite(updated);
    await io.sendText(user.phone, T.socialSaved(PLATFORM_NAME[p], siteUrl(updated)));
  }
  if (rest.length) {
    user.state = 'social_link'; user.draft = { ...user.draft, linkQueue: rest }; db.saveUser(user);
    return io.sendButtons(user.phone, LINK_HELP[rest[0]], LINK_BTNS);
  }
  user.state = 'site_ready'; user.draft = { ...user.draft, linkQueue: undefined }; db.saveUser(user);
  return io.sendButtons(user.phone, url ? 'סיימנו 🎉 מה עוד?' : T.menu, menuButtons(true));
}

async function saveSocial(user, site, text, io) {
  const words = text.split(/\s+/);
  const fb = words.filter((w) => /(facebook\.com|fb\.com|fb\.me)/i.test(w)).map((w) => socialUrl('facebook', w)).find(Boolean);
  const igWord = words.find((w) => /instagram\.com/i.test(w)) || words.find((w) => /^@[\w.]+$/.test(w));
  const ig = igWord ? socialUrl('instagram', igWord) : '';
  if (!fb && !ig) return io.sendText(user.phone, T.socialBad);
  const business = { ...site.business, ...(fb && { facebook: fb }), ...(ig && { instagram: ig }) };
  const updated = db.updateSite(site.id, { business });
  writeSite(updated);
  const names = [fb && 'פייסבוק', ig && 'אינסטגרם'].filter(Boolean).join(' ו');
  // In the guided flow, go on to the next platform that is still missing.
  const rest = (user.draft.guide?.queue || []).filter((p) => !(p === 'fb' ? business.facebook : business.instagram));
  if (user.state === 'social_guide' && rest.length) {
    await io.sendText(user.phone, T.socialSaved(names, siteUrl(updated)));
    user.draft = { ...user.draft, guide: { queue: rest, step: 0 } };
    db.saveUser(user);
    await io.sendText(user.phone, T.guideNext(PLATFORM_NAME[rest[0]]));
    return sendGuideStep(user, updated, io);
  }
  user.state = 'site_ready';
  user.draft = { ...user.draft, guide: undefined };
  db.saveUser(user);
  return io.sendButtons(user.phone, T.socialSaved(names, siteUrl(updated)), menuButtons(true));
}

async function addPhotoToSite(site, msg, io, ackDelayMs) {
  const caption = (msg.text || '').trim();
  if (caption && site.business.siteType === 'store') {
    // A photo with "name - price" becomes a product.
    const product = parseProduct(caption);
    const media = await readPhoto(msg, io);
    const photo = await saveProductPhoto(site.slug, media, `photo-${501 + crypto.randomInt(1e6)}.jpg`);
    const updated = db.updateSite(site.id, { content: { ...site.content, products: [...(site.content.products || []), { ...product, photo }] } });
    writeSite(updated);
    return scheduleAck(site.owner_phone, io, `✅ המוצר *${product.name}*${product.price != null ? ` – ${formatPrice(product.price)}` : ''} נוסף לאתר:\n${siteUrl(updated)}`, menuButtons(true), ackDelayMs);
  }
  if (site.photos.length >= MAX_PHOTOS) return;
  const media = await readPhoto(msg, io);
  const [name] = await savePhotos(site.slug, [media], site.photos.length + Date.now() % 100000);
  const updated = db.updateSite(site.id, { photos: [...site.photos, name] });
  writeSite(updated);
  return scheduleAck(site.owner_phone, io, T.updated(siteUrl(updated)), menuButtons(true), ackDelayMs);
}

/** Called after the admin approves a number: tell the customer and start the flow. */
export async function onApproved(phone, io) {
  // A gift site we built for this number before they talked to us becomes theirs.
  const gift = claimGift(phone);
  if (gift) return io.sendButtons(phone, `${T.approved}\n\n🎁 האתר שהכנו לעסק שלך כבר שלך:\n${siteUrl(gift)}\n\nאפשר לשנות בו הכל: פשוט כתוב לי מה לשנות, או שלח תמונות של העסק.`, menuButtons(true));
  const user = db.getUser(phone);
  // Built the site before paying: it's theirs for good now, carry on from it.
  const own = user.site_id ? db.getSite(user.site_id) : null;
  if (own) {
    const site = keepSite(own);
    const social = !site.business.facebook && !site.business.instagram;
    user.state = social ? 'ask_social' : 'site_ready';
    user.draft = { socialAsked: true };
    db.saveUser(user);
    await io.sendButtons(phone, `${T.approved}\n\nהאתר שלך נשמר:\n${siteUrl(site)}\n\nעכשיו אפשר להמשיך: כתוב לי מה לשנות, שלח תמונות, או בחר דומיין משלך.`, menuButtons(true));
    if (social) await io.sendButtons(phone, T.askSocial, [{ id: 'social_have', title: 'יש לי' }, { id: 'social_help', title: 'תעזור לי לפתוח' }, { id: 'social_skip', title: 'לא עכשיו' }]);
    return;
  }
  user.state = 'ask_name';
  user.draft = {};
  db.saveUser(user);
  await io.sendText(phone, T.approved);
  await sendWelcome(io, phone, user.name);
}

/** The Google profile is ready: the review link, and a message the customer can forward to their own customers. */
export function reviewLinkText(url) {
  return `⭐ פרופיל העסק שלך בגוגל מוכן!\nזה הקישור שבו לקוחות כותבים לך ביקורת:\n${url}\n\nאפשר להעתיק ולשלוח לכל לקוח אחרי עבודה:\n"היי, תודה שבחרת בנו 🙏 נשמח אם תכתבו לנו ביקורת קצרה בגוגל: ${url}"`;
}
/** A review link as Google gives it (g.page, maps.app.goo.gl, search.google.com/local/writereview...), or ''. */
export function cleanReviewUrl(v) {
  try {
    const u = new URL(String(v || '').trim());
    return u.protocol === 'https:' && /(^|\.)(google\.com|google\.co\.il|g\.page|goo\.gl)$/.test(u.hostname) ? u.href : '';
  } catch { return ''; }
}

/** 972501234567 → 050-1234567 */
export function localPhone(intl) {
  const d = String(intl).replace(/\D/g, '');
  const local = d.startsWith('972') ? `0${d.slice(3)}` : d;
  return local.length === 10 ? `${local.slice(0, 3)}-${local.slice(3)}` : local;
}
