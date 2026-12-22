/**
 * Free Google traffic, part 2: a landing page for each search phrase people use when they want a
 * site ("אתר לעסק בוואטסאפ", "בניית אתר זול לעסק קטן", "בניית אתר למאפייה"...) and short articles
 * that answer the questions they search ("כמה עולה אתר לעסק קטן?"). Every page has its own title,
 * description, canonical address and structured data, links to the other pages and to the live
 * example sites, and ends with a WhatsApp button to the bot. All pages are listed in sitemap.xml.
 */
import { config, siteUrl } from './config.js';
import * as db from './db.js';
import { homeUrl } from './seo.js';
import { PLANS, yearlyOffered, freeText } from './plans.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const WA_NUMBER = '972552669264';
const waLink = (text) => `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(text)}`;
/** Prices as the bot quotes them (src/bot.js: setupPrice(), billing.monthlyPrice(); regular price 500). */
export const prices = () => ({
  setup: Number(config.pricing?.setup || 300) || 300,
  regular: 500,
  monthly: Number(config.pricing?.monthly ?? 39) || 0,
});

// ---------------------------------------------------------------------------------------------
// Pages for the main search phrases
// ---------------------------------------------------------------------------------------------
export const KEYWORD_PAGES = [
  {
    path: '/whatsapp-website', short: 'אתר לעסק בוואטסאפ',
    title: 'אתר לעסק בוואטסאפ: בונים אתר בשיחה, תוך דקות | SiteUp',
    desc: (p) => `בונים אתר לעסק ישר מהוואטסאפ: עונים על כמה שאלות, שולחים תמונות ומקבלים אתר מוכן עם דומיין משלכם. רואים את האתר לפני שמשלמים. הקמה ${p.setup} ₪.`,
    h1: 'אתר לעסק, ישר מהוואטסאפ',
    lead: 'בלי מחשב, בלי מתכנת ובלי ללמוד מערכת חדשה. כותבים "היי" לבוט של SiteUp בוואטסאפ, מספרים על העסק במילים שלכם ושולחים כמה תמונות. תוך דקות מקבלים קישור לאתר מוכן.',
    wa: 'היי, אני רוצה אתר לעסק',
    body: (p) => `
<h2>למה דווקא בוואטסאפ?</h2>
<p>כי זו האפליקציה שכל בעל עסק כבר פותח עשרות פעמים ביום. במקום לשבת מול מערכת לבניית אתרים, לבחור תבניות ולכתוב טקסטים, פשוט עונים על שאלות קצרות בצ׳אט, כמו בשיחה עם חבר שמבין באתרים.</p>
<ul class="checks">
  <li>את הטקסטים כותבים בשבילכם, לפי מה שסיפרתם על העסק.</li>
  <li>התמונות שאתם שולחים משתפרות אוטומטית (תאורה, חדות, רקע).</li>
  <li>בוחרים עיצוב מתוך כמה אפשרויות ורואים איך זה נראה בנייד.</li>
  <li>האתר כולל כפתור חיוג, כפתור וואטסאפ, ניווט בוויז ובמפות, ושעות פתיחה.</li>
  <li>רוצים לשנות מחיר או להוסיף תמונה? שולחים הודעה והאתר מתעדכן.</li>
</ul>
<h2>מה מקבלים בסוף?</h2>
<p>אתר מקצועי שנראה מעולה בטלפון, עם דומיין משלכם (למשל השם-שלכם.co.il), מותאם לגוגל, עם תפריט נגישות, הצהרת נגישות, מדיניות פרטיות ותקנון כנדרש בישראל. אפשר לבחור אתר תדמית (דף נחיתה) או חנות עם סל קניות שההזמנות ממנה מגיעות אליכם לוואטסאפ.</p>
<h2>קודם רואים, אחר כך משלמים</h2>
<p>בונים את כל האתר בבוט ורואים אותו לפני שמשלמים שקל. אם מתאים לכם, ההקמה עולה ${p.setup} ₪ במבצע ההיכרות (במקום ${p.regular} ₪), כולל דומיין, ואחר כך ${p.monthly} ₪ לחודש לאחסון, חידוש הדומיין ועדכונים. בלי התחייבות.</p>`,
    faq: (p) => [
      ['צריך להתקין אפליקציה?', 'לא. הכל קורה בוואטסאפ הרגיל שלכם. שומרים את המספר 055-2669264 או לוחצים על הכפתור בעמוד הזה.'],
      ['כמה זמן לוקח עד שהאתר באוויר?', 'האתר עצמו מוכן תוך דקות. חיבור דומיין משלכם לוקח בדרך כלל עד יום.'],
      ['מה אם לא אהבתי את האתר?', `לא משלמים. רואים את האתר המוכן לפני התשלום, ורק אם מתאים משלמים ${p.setup} ₪ הקמה.`],
    ],
  },
  {
    path: '/cheap-website', short: 'בניית אתר זול לעסק קטן',
    title: (p) => `בניית אתר זול לעסק קטן: ${p.setup} ₪ הקמה ו-${p.monthly} ₪ לחודש | SiteUp`,
    desc: (p) => `מחפשים בניית אתר זולה לעסק קטן? אנחנו בונים בשבילכם בוואטסאפ, ורואים את האתר לפני שמשלמים: ${p.setup} ₪ הקמה כולל דומיין, ${p.monthly} ₪ לחודש כולל אחסון. בלי התחייבות.`,
    h1: 'אתר לעסק קטן: אנחנו בונים בשבילכם, ורואים אותו לפני שמשלמים',
    lead: 'אתר לעסק קטן לא צריך לעלות אלפי שקלים. כי רוב העבודה אצלנו אוטומטית, אנחנו יכולים לתת אתר מקצועי במחיר שעסק קטן באמת יכול להרשות לעצמו.',
    wa: 'היי, אני רוצה אתר זול לעסק',
    body: (p) => `
<h2>כמה זה עולה, בדיוק</h2>
<div class="price-box">
  <div><b>${p.setup} ₪</b><span>הקמה חד פעמית במבצע ההיכרות (במקום ${p.regular} ₪), כולל דומיין משלכם</span></div>
  <div><b>${p.monthly} ₪</b><span>לחודש: אחסון, חידוש הדומיין, אבטחה ועדכונים קטנים בוואטסאפ</span></div>
${yearlyOffered() ? `  <div><b>${PLANS.yearly.amount()} ₪</b><span>או תשלום אחד לשנה מראש${freeText() ? `, ${freeText()}` : ''}</span></div>\n` : ''}</div>
<p>המחירים כוללים מע״מ. אין התחייבות, ואפשר להפסיק בכל חודש. ואת האתר רואים מוכן לפני שמשלמים.</p>
<h2>למה זה לא עולה אלפי שקלים?</h2>
<p>בבניית אתר רגילה משלמים על שעות עבודה: פגישות, כתיבת טקסטים, עיצוב, תיקונים ועוד סבב תיקונים. אצלנו הבוט אוסף את הפרטים בוואטסאפ, כותב את הטקסטים, משפר את התמונות ובונה את האתר בעיצוב מקצועי מוכן. אתם חוסכים את השעות, ולכן גם את הכסף.</p>
<h2>מה מקבלים</h2>
<ul class="checks">
  <li>עיצוב מודרני שנראה מעולה בנייד, ולא תבנית אפורה.</li>
  <li>דומיין משלכם, רשום על שמכם, ולא כתובת ארוכה של מערכת אחרת.</li>
  <li>מותאם לגוגל: כותרות, תיאור ונתונים מובנים לכל עסק.</li>
  <li>נגישות, מדיניות פרטיות ותקנון כנדרש בחוק בישראל.</li>
  <li>אפשרות לחנות עם מוצרים, מחירים והזמנות לוואטסאפ.</li>
</ul>
<p>רוצים להשוות? קראו את המדריך <a href="/blog/website-cost">כמה עולה אתר לעסק קטן</a>, שמסביר כמה גובים בדרך כלל בכל אחת מהאפשרויות.</p>`,
    faq: (p) => [
      ['יש עלויות נוספות חוץ מההקמה והחודשי?', `לא. ההקמה (${p.setup} ₪) כוללת את הדומיין, והמנוי החודשי (${p.monthly} ₪) כולל אחסון וחידוש דומיין.`],
      ['יש התחייבות?', 'לא. אפשר להפסיק את המנוי בכל חודש.'],
      ['אפשר לראות את האתר לפני שמשלמים?', 'כן. בונים את האתר בבוט, רואים אותו מוכן, ורק אז מחליטים.'],
    ],
  },
  {
    path: '/landing-page', short: 'דף נחיתה לעסק',
    title: 'בניית דף נחיתה לעסק בוואטסאפ, מוכן תוך דקות | SiteUp',
    desc: (p) => `דף נחיתה לעסק עם כפתור וואטסאפ, חיוג וניווט, מותאם לנייד ולגוגל. בונים אותו בשיחת וואטסאפ ורואים אותו לפני התשלום. ${p.setup} ₪ הקמה כולל דומיין.`,
    h1: 'דף נחיתה לעסק שמביא פניות לוואטסאפ',
    lead: 'דף נחיתה הוא עמוד אחד ממוקד שמסביר מה העסק עושה ומוביל את המבקר לפעולה אחת: לשלוח הודעה או להתקשר. בדיוק מה שרוב העסקים הקטנים צריכים.',
    wa: 'היי, אני רוצה דף נחיתה לעסק',
    body: (p) => `
<h2>מה יש בדף נחיתה של SiteUp</h2>
<ul class="checks">
  <li>כותרת חזקה ותמונה ראשית שמציגה את העסק במבט ראשון.</li>
  <li>כפתורי וואטסאפ וחיוג שתמיד בהישג יד, גם כשגוללים.</li>
  <li>אודות, שירותים, גלריית תמונות, שעות פתיחה וניווט בוויז.</li>
  <li>קישורים לפייסבוק, אינסטגרם וטיקטוק של העסק.</li>
  <li>מותאם לגוגל ולשיתוף ברשתות (תמונה וכותרת יפות כששולחים את הקישור).</li>
</ul>
<h2>מתי דף נחיתה מתאים?</h2>
<p>כמעט לכל עסק שנותן שירות: מספרה, קוסמטיקאית, אינסטלטור, נגר, מאמן כושר או צלם. הלקוחות רוצים לראות עבודות, להבין מה אתם עושים ולשלוח הודעה. לא צריך עשרה עמודים בשביל זה. הרחבנו על זה במאמר <a href="/blog/what-is-landing-page">מה זה דף נחיתה ומתי עסק צריך אותו</a>.</p>
<h2>ואם אני מוכר מוצרים?</h2>
<p>אפשר לבחור <a href="/online-store">חנות אונליין</a> במקום, עם מוצרים, מחירים וסל קניות. ההזמנה מגיעה אליכם לוואטסאפ.</p>`,
    faq: (p) => [
      ['מה ההבדל בין דף נחיתה לאתר תדמית?', 'דף נחיתה הוא אתר תדמית קצר וממוקד בעמוד אחד. אצלנו הוא כולל את כל מה שאתר תדמית קטן צריך: אודות, שירותים, גלריה ויצירת קשר.'],
      ['אפשר להשתמש בדף בקמפיין ממומן?', 'כן. הדף מהיר ומותאם לנייד, אז הוא מתאים לקישור ממודעות בפייסבוק, אינסטגרם או גוגל.'],
      ['כמה זה עולה?', `${p.setup} ₪ הקמה כולל דומיין, ואחר כך ${p.monthly} ₪ לחודש.`],
    ],
  },
  {
    path: '/online-store', short: 'חנות אונליין לעסק קטן',
    title: 'חנות אונליין לעסק קטן, הזמנות ישר לוואטסאפ | SiteUp',
    desc: (p) => `פותחים חנות אונליין לעסק קטן בשיחת וואטסאפ: מוצרים, מחירים, סל קניות, וההזמנות מגיעות אליכם לוואטסאפ. ${p.setup} ₪ הקמה, ${p.monthly} ₪ לחודש.`,
    h1: 'חנות אונליין לעסק קטן, בלי סיבוכים',
    lead: 'מאפייה, חנות בגדים קטנה, מוצרים בעבודת יד או קייטרינג ביתי: שולחים בוואטסאפ את המוצרים והמחירים, ומקבלים חנות יפה שבה לקוחות בוחרים מוצרים ושולחים לכם הזמנה.',
    wa: 'היי, אני רוצה חנות אונליין לעסק',
    body: (p) => `
<h2>איך עובדת החנות</h2>
<ol class="steps">
  <li>הלקוח נכנס לחנות מהנייד ורואה את המוצרים עם תמונות ומחירים.</li>
  <li>מוסיף לסל את מה שהוא רוצה.</li>
  <li>לוחץ "שליחת הזמנה", וההזמנה המסודרת מגיעה אליכם לוואטסאפ.</li>
  <li>אתם מאשרים, מתאמים איסוף או משלוח, ומקבלים תשלום כמו שאתם רגילים (ביט, העברה, מזומן).</li>
</ol>
<h2>למה הזמנה לוואטסאפ ולא סליקה?</h2>
<p>לעסק קטן זה הרבה יותר פשוט: אין עמלות סליקה, אין הגדרות משלוחים מסובכות, ואתם מדברים ישירות עם הלקוח. מתאים במיוחד לעסקים שמכינים לפי הזמנה.</p>
<h2>עדכון מוצרים</h2>
<p>מוצר חדש, מחיר שהשתנה או מוצר שאזל? שולחים הודעה לבוט או מעדכנים בעורך פשוט מהנייד. ראו לדוגמה את <a href="/website-for/bakery">החנות של המאפייה לדוגמה</a>.</p>`,
    faq: (p) => [
      ['כמה מוצרים אפשר להכניס?', 'כמה שצריך לעסק קטן. כל מוצר עם תמונה, מחיר ותיאור קצר.'],
      ['אפשר לקבל תשלום באשראי באתר?', 'כרגע ההזמנה מגיעה לוואטסאפ ואת התשלום מסדרים ישירות מול הלקוח, למשל בביט.'],
      ['כמה עולה חנות?', `אותו מחיר כמו אתר: ${p.setup} ₪ הקמה כולל דומיין, ו-${p.monthly} ₪ לחודש.`],
    ],
  },
];

// ---------------------------------------------------------------------------------------------
// Page per trade ("בניית אתר ל...")
// ---------------------------------------------------------------------------------------------
export const TRADES = [
  {
    slug: 'bakery', name: 'מאפייה', forName: 'למאפייה', demo: 'demo-bakery', icon: '🥐',
    lead: 'לקוחות של מאפייה רוצים לדעת מה יש היום, כמה זה עולה ואיך מזמינים. אתר עם חנות קטנה עונה על הכל, וההזמנות מגיעות אליכם לוואטסאפ מסודרות.',
    must: ['תפריט מוצרים עם תמונות ומחירים (חלות, עוגות, מאפים)', 'הזמנה מראש לשישי ולחגים, ישר לוואטסאפ', 'שעות פתיחה וניווט למאפייה', 'גלריית תמונות שמעוררת תיאבון', 'כשרות, אלרגנים ואפשרויות ללא גלוטן אם יש'],
    tip: 'צלמו את המאפים באור יום ליד חלון. הבוט ישפר את התמונות, אבל אור טבעי עושה את רוב העבודה.',
    faq: [['אפשר לקבל הזמנות לשישי דרך האתר?', 'כן. הלקוח בוחר מוצרים בסל ושולח, וההזמנה מגיעה אליכם לוואטסאפ עם הפירוט המלא.'], ['אפשר לעדכן מחירים לבד?', 'כן. שולחים הודעה לבוט או מעדכנים בעורך מהנייד.']],
  },
  {
    slug: 'barber', name: 'מספרה', forName: 'למספרה', demo: 'demo-barber', icon: '💈',
    lead: 'אתר למספרה צריך לעשות דבר אחד טוב: להראות את העבודות שלכם ולתת ללקוח לקבוע תור בלחיצה. בלי לחפש מספר ובלי לחכות שתענו לטלפון באמצע תספורת.',
    must: ['גלריית תספורות ועיצובי זקן', 'כפתור "קביעת תור" לוואטסאפ', 'מחירון שירותים', 'שעות פתיחה וכתובת עם ניווט', 'קישור לאינסטגרם או לטיקטוק של המספרה'],
    tip: 'העלו תמונות של תספורות אמיתיות שעשיתם, מכמה זוויות. זה מה שלקוחות חדשים מחפשים.',
    faq: [['האתר מתאים גם למספרת נשים?', 'כן. בוחרים עיצוב וצבעים שמתאימים לסגנון שלכם, והטקסטים נכתבים לפי מה שסיפרתם.'], ['אפשר להוסיף מחירון?', 'כן. שולחים את רשימת השירותים והמחירים בוואטסאפ והם מופיעים באתר.']],
  },
  {
    slug: 'cosmetics', name: 'קוסמטיקאית', forName: 'לקוסמטיקאית', demo: 'demo-cosmetics', icon: '✨',
    lead: 'בקוסמטיקה הלקוחה בוחרת לפי תחושה: נקי, מקצועי, מפנק. אתר יפה עם תמונות של הקליניקה, הסבר על הטיפולים וכפתור לקביעת תור עושה את הרושם הראשון בשבילך.',
    must: ['רשימת טיפולים עם הסבר קצר לכל אחד', 'תמונות של הקליניקה ושל תוצאות (באישור הלקוחות)', 'קביעת טיפול בוואטסאפ', 'הכשרות ותעודות', 'כתובת, שעות פעילות וחניה'],
    tip: 'תמונה שלך בקליניקה בונה אמון יותר מכל טקסט. לקוחות רוצים לדעת מי מטפלת בהן.',
    faq: [['אפשר להראות תמונות לפני ואחרי?', 'כן, בגלריה. רק חשוב לקבל אישור מהלקוחות לפני שמפרסמים.'], ['יש עיצוב מתאים לקוסמטיקה?', 'כן. יש כמה עיצובים, כולל עיצוב פרימיום נקי ויוקרתי כמו באתר לדוגמה.']],
  },
  {
    slug: 'nails', name: 'מניקוריסטית', forName: 'למניקוריסטית', demo: 'demo-nails', icon: '💅',
    lead: 'בציפורניים העבודות מדברות. אתר עם גלריית עיצובים, מחירון וכפתור לתור בוואטסאפ הופך עוקבות מאינסטגרם ללקוחות קבועות.',
    must: ['גלריית עיצובים (לק ג׳ל, בנייה, פרנץ׳)', 'מחירון ברור', 'קביעת תור בוואטסאפ', 'הקפדה על סטריליות וחומרים', 'קישור לאינסטגרם'],
    tip: 'צלמו כל עיצוב מוכן על רקע בהיר ונקי. הבוט יכול גם לנקות את הרקע אוטומטית.',
    faq: [['אני עובדת מהבית, צריך כתובת באתר?', 'לא חובה. אפשר לכתוב רק עיר או אזור, והלקוחות יקבלו כתובת מדויקת בוואטסאפ.'], ['אפשר לעדכן את הגלריה?', 'כן. שולחים תמונות חדשות לבוט והן נכנסות לאתר.']],
  },
  {
    slug: 'plumber', name: 'אינסטלטור', forName: 'לאינסטלטור', demo: 'demo-plumber', icon: '🔧',
    lead: 'מי שמחפש אינסטלטור בדרך כלל צריך אותו עכשיו. אתר עם כפתור חיוג גדול, אזורי שירות ותיאור שירותים ברור מוודא שהשיחה תגיע אליכם ולא למתחרה.',
    must: ['כפתור חיוג וכפתור וואטסאפ בולטים', 'אזורי שירות וזמינות (כולל חירום)', 'רשימת שירותים: סתימות, נזילות, דודים', 'תמונות עבודות וציוד', 'אחריות ושנות ניסיון'],
    tip: 'כתבו בדיוק באילו ערים ושכונות אתם עובדים. זה עוזר גם ללקוחות וגם לגוגל להבין איפה להציג אתכם.',
    faq: [['האתר יעזור לי להופיע בחיפוש "אינסטלטור ב..."?', 'האתר בנוי עם הנתונים שגוגל מבין (שם, אזור, טלפון). כדאי לחבר אליו גם פרופיל עסק בגוגל. ראו את המדריך שלנו להופעה בגוגל.'], ['אפשר לשים מספר חירום נפרד?', 'כן. אפשר לציין זמינות חירום בטקסט ובשעות הפעילות.']],
  },
  {
    slug: 'carpenter', name: 'נגר', forName: 'לנגר', demo: 'demo-carpenter', icon: '🪵',
    lead: 'בנגרות הלקוח קונה לפי עבודות קודמות. אתר עם גלריה של מטבחים, ארונות ורהיטים שבניתם, וכפתור להצעת מחיר בוואטסאפ, שווה יותר מכל כרטיס ביקור.',
    must: ['גלריית עבודות גדולה ואיכותית', 'סוגי עבודות: מטבחים, ארונות, רהיטים בהזמנה', 'תהליך העבודה: מדידה, תכנון, ייצור, התקנה', 'כפתור "קבלת הצעת מחיר" בוואטסאפ', 'אזור שירות'],
    tip: 'צלמו כל עבודה גמורה כמה פעמים: תמונה רחבה ותמונות קרובות של פרטים וגימור.',
    faq: [['יש לי הרבה תמונות, כולן ייכנסו?', 'שולחים את הטובות ביותר. אפשר לסדר את הסדר שלהן בעורך ולהוסיף תמונות בכל זמן.'], ['אפשר אתר גם לנגרייה עם אולם תצוגה?', 'כן. מוסיפים כתובת, שעות פתיחה וניווט.']],
  },
  {
    slug: 'electrician', name: 'חשמלאי', forName: 'לחשמלאי', icon: '⚡',
    lead: 'לקוחות שמחפשים חשמלאי רוצים לדעת שאתם מוסמכים, זמינים ומגיעים לאזור שלהם. אתר פשוט וברור עם כפתור חיוג עושה בדיוק את זה.',
    must: ['רישיון חשמלאי וסוג ההסמכה', 'שירותים: תקלות, לוחות חשמל, הכנה לרכב חשמלי, תאורה', 'אזורי שירות וזמינות', 'כפתור חיוג ווואטסאפ', 'תמונות עבודות מסודרות'],
    tip: 'הזכירו שירותים שאנשים מחפשים היום, כמו עמדת טעינה לרכב חשמלי. זו מילת חיפוש שכדאי שתופיע אצלכם.',
    faq: [['אפשר להראות את מספר הרישיון באתר?', 'כן. כותבים אותו בבוט והוא מופיע בחלק "אודות".'], ['האתר מתאים גם לקבלן חשמל עם עובדים?', 'כן. מספרים על העסק והצוות, והטקסטים נכתבים בהתאם.']],
  },
  {
    slug: 'fitness-trainer', name: 'מאמן כושר', forName: 'למאמן כושר', icon: '🏋️',
    lead: 'מאמן כושר מוכר בעיקר את עצמו. אתר עם התמונה שלך, השיטה, סוגי האימונים וסיפורי הצלחה, עם כפתור לאימון ניסיון בוואטסאפ, הופך עוקבים ללקוחות.',
    must: ['קצת עליך: ניסיון, הסמכות, הגישה שלך', 'סוגי אימונים: אישי, קבוצתי, אונליין', 'תוצאות וסיפורי לקוחות', 'כפתור לאימון ניסיון בוואטסאפ', 'מיקום האימונים ושעות'],
    tip: 'תמונות אמיתיות מאימונים שלך עובדות הרבה יותר טוב מתמונות מאגר.',
    faq: [['אפשר למכור חבילות אימונים באתר?', 'אפשר לבחור חנות ולהציג חבילות עם מחירים. ההזמנה מגיעה אליך לוואטסאפ.'], ['אני מאמן אונליין, זה מתאים?', 'כן. פשוט לא מציינים כתובת, ומסבירים איך האימונים מתנהלים.']],
  },
  {
    slug: 'photographer', name: 'צלם', forName: 'לצלם', icon: '📷',
    lead: 'לצלם, האתר הוא תיק העבודות. עיצוב נקי שמשאיר את הבמה לתמונות, עם חלוקה לסוגי צילום וכפתור לבדיקת תאריך פנוי, זה כל מה שצריך.',
    must: ['גלריה גדולה של העבודות הכי טובות', 'סוגי צילום: חתונות, משפחה, תדמית, מוצרים', 'חבילות ומחירים (או "החל מ...")', 'בדיקת תאריך פנוי בוואטסאפ', 'קישור לאינסטגרם'],
    tip: 'פחות זה יותר: 12 תמונות מעולות עדיפות על 60 בינוניות.',
    faq: [['התמונות שלי יישארו באיכות טובה?', 'כן. התמונות מוקטנות בחכמה כדי שהאתר ייטען מהר, בלי לפגוע במראה.'], ['אפשר עיצוב כהה שמבליט תמונות?', 'כן. בוחרים מתוך כמה עיצובים, כולל עיצובים כהים ויוקרתיים.']],
  },
];

// ---------------------------------------------------------------------------------------------
// Articles answering what people search
// ---------------------------------------------------------------------------------------------
export const ARTICLES = [
  {
    slug: 'website-cost', date: '2026-12-20',
    title: 'כמה עולה אתר לעסק קטן? המדריך המלא (2026)',
    h1: 'כמה עולה אתר לעסק קטן?',
    desc: 'כמה עולה לבנות אתר לעסק קטן בישראל: בונה אתרים, מערכות "תעשה זאת בעצמך" ואתר מוכן בוואטסאפ. כל העלויות, כולל דומיין, אחסון ועלויות חודשיות.',
    body: (p) => `
<p>זו אחת השאלות הראשונות שכל בעל עסק שואל, והתשובה הכנה היא: תלוי איך בונים. הנה שלוש הדרכים העיקריות, ומה כל אחת עולה בדרך כלל.</p>
<h2>1. בונה אתרים או סטודיו</h2>
<p>בונה אתרים פרטי או סטודיו בונה לכם אתר לפי הזמנה, לרוב על וורדפרס. דף נחיתה עולה בדרך כלל כמה אלפי שקלים, אתר תדמית עם כמה עמודים יותר מזה, וחנות אונליין יכולה להגיע לעשרות אלפי שקלים. בנוסף יש לרוב תשלום שנתי או חודשי על אחסון, תחזוקה ועדכונים.</p>
<p><b>יתרונות:</b> עבודה אישית ועיצוב לפי בקשה. <b>חסרונות:</b> המחיר, זמן ההמתנה (שבועות), ותלות במישהו אחר לכל שינוי קטן.</p>
<h2>2. לבנות לבד במערכת (כמו Wix)</h2>
<p>מערכות לבניית אתרים עולות כמה עשרות עד יותר ממאה שקלים בחודש, לפי המסלול, ולפעמים צריך לשלם על הדומיין בנפרד. הכסף נמוך יחסית, אבל המחיר האמיתי הוא הזמן: ללמוד את המערכת, לכתוב טקסטים, לסדר תמונות ולדאוג שהאתר נראה טוב בנייד.</p>
<p><b>יתרונות:</b> שליטה מלאה. <b>חסרונות:</b> הרבה שעות עבודה, ובעלי עסקים רבים נתקעים באמצע.</p>
<h2>3. אתר מוכן בוואטסאפ (SiteUp)</h2>
<p>אצלנו עונים על כמה שאלות בוואטסאפ ושולחים תמונות, והאתר נבנה תוך דקות. ההקמה עולה ${p.setup} ₪ במבצע ההיכרות (במקום ${p.regular} ₪), כולל דומיין משלכם, ואחר כך ${p.monthly} ₪ לחודש כולל אחסון, חידוש דומיין ועדכונים קטנים. רואים את האתר מוכן לפני שמשלמים.</p>
<p><b>יתרונות:</b> מחיר נמוך, מהירות, בלי ללמוד כלום. <b>חסרונות:</b> פחות מתאים לאתרים גדולים ומורכבים עם עשרות עמודים.</p>
<h2>עלויות שכדאי להכיר בכל מקרה</h2>
<ul class="checks">
  <li><b>דומיין:</b> כתובת .co.il עולה בדרך כלל עשרות שקלים בשנה. אצלנו היא כלולה.</li>
  <li><b>אחסון:</b> השרת שהאתר יושב עליו. בדרך כלל תשלום חודשי או שנתי.</li>
  <li><b>נגישות ומסמכים משפטיים:</b> בישראל אתר עסקי צריך לעמוד בתקנות הנגישות ולכלול מדיניות פרטיות. אצל חלק מהספקים זו תוספת.</li>
  <li><b>עדכונים:</b> שינוי מחיר או תמונה. אצל בונה אתרים זה לפעמים בתשלום לפי שעה.</li>
</ul>
<h2>אז מה מתאים לעסק קטן?</h2>
<p>אם אתם עסק קטן שצריך אתר יפה שמביא פניות לוואטסאפ, אין סיבה לשלם אלפי שקלים. אם אתם צריכים מערכת מורכבת עם הזמנת תורים מסונכרנת, אזור אישי או אלפי מוצרים, כדאי לפנות לבונה אתרים. רוצים לראות מה מקבלים? הציצו ב<a href="/#gallery">אתרים שבנינו</a> או קראו עוד על <a href="/cheap-website">בניית אתר זול לעסק קטן</a>.</p>`,
  },
  {
    slug: 'website-or-facebook', date: '2026-12-20',
    title: 'עסק קטן צריך אתר, או שמספיק דף פייסבוק ואינסטגרם?',
    h1: 'אתר או דף פייסבוק: מה עסק קטן באמת צריך?',
    desc: 'הרבה עסקים קטנים מסתפקים בפייסבוק ובאינסטגרם. מתי זה מספיק, מתי זה מפסיד לקוחות, ולמה אתר פשוט משלים את הרשתות ולא מחליף אותן.',
    body: (p) => `
<p>יש לכם עמוד פייסבוק פעיל ואינסטגרם עם עוקבים. למה לשלם על אתר? שאלה טובה. הנה התשובה בלי למכור לכם אשליות.</p>
<h2>מה הרשתות עושות טוב</h2>
<p>פייסבוק ואינסטגרם מעולים כדי להישאר בראש של לקוחות קיימים, להראות עבודות חדשות ולהגיע לאנשים דרך שיתופים. אין צורך לוותר עליהם.</p>
<h2>איפה הם מפסידים לכם לקוחות</h2>
<ul class="checks">
  <li><b>חיפוש בגוגל:</b> מי שמחפש "קוסמטיקאית ברמת גן" מקבל בעיקר אתרים ופרופילים בגוגל. דף פייסבוק מופיע שם הרבה פחות.</li>
  <li><b>לא כולם ברשתות:</b> חלק מהלקוחות אין להם פייסבוק, או שהם לא רוצים להתחבר כדי לראות פרטים.</li>
  <li><b>המידע מתפזר:</b> מחירים, שעות ושירותים נקברים בין פוסטים. באתר הכל מסודר בעמוד אחד.</li>
  <li><b>אמינות:</b> לקוחות רבים בודקים אם לעסק יש אתר לפני שהם פונים. כתובת משלכם נראית רצינית יותר.</li>
  <li><b>הבית שלכם:</b> את הרשתות אתם לא מנהלים. חשבון יכול להיחסם והחשיפה יכולה לרדת. האתר שייך לכם.</li>
</ul>
<h2>השילוב הנכון</h2>
<p>האתר הוא כרטיס הביקור הקבוע: מי אתם, מה אתם עושים, כמה זה עולה ואיך יוצרים קשר. הרשתות מביאות תנועה, והאתר הופך אותה לפנייה בוואטסאפ. ובאתר של SiteUp יש קישורים ישירים לפייסבוק, לאינסטגרם ולטיקטוק שלכם.</p>
<h2>כמה זה עולה?</h2>
<p>פחות ממה שחושבים: ${p.setup} ₪ הקמה כולל דומיין ו-${p.monthly} ₪ לחודש, והאתר נבנה בשיחת <a href="/whatsapp-website">וואטסאפ</a> תוך דקות. רוצים לדעת איך מופיעים גם בגוגל? קראו את <a href="/blog/show-up-on-google">המדריך להופעה בגוגל</a>.</p>`,
  },
  {
    slug: 'show-up-on-google', date: '2026-12-20',
    title: 'איך עסק קטן מופיע בגוגל? 6 צעדים בחינם',
    h1: 'איך מופיעים בגוגל עם עסק קטן (בחינם)',
    desc: 'מדריך פשוט לבעלי עסקים קטנים: איך להופיע בחיפוש בגוגל ובגוגל מפות בלי לשלם על פרסום. פרופיל עסק, אתר, ביקורות, אינדקסים ועוד.',
    body: (p) => `
<p>רוב הלקוחות מחפשים בגוגל לפני שהם פונים לעסק. החדשות הטובות: אפשר להופיע שם בלי לשלם שקל על פרסום. זה לוקח קצת זמן, אבל זה מצטבר.</p>
<h2>1. פתחו פרופיל עסק בגוגל</h2>
<p>הפרופיל (Google Business Profile) הוא מה שמופיע בצד החיפוש ובגוגל מפות, עם שעות, טלפון, תמונות וביקורות. הוא בחינם. מחפשים בגוגל "Google Business Profile", ממלאים פרטים ומאמתים את העסק. בלי אימות הפרופיל לא מוצג.</p>
<h2>2. תהיה לכם כתובת אתר משלכם</h2>
<p>גוגל אוהב אתרים מהירים, מותאמים לנייד ועם מידע ברור. אתר עם דומיין משלכם, שבו כתוב מה אתם עושים ובאיזה אזור, עוזר לגוגל להבין למי להציג אתכם. כל אתר של SiteUp נבנה כך מראש, עם כותרות, תיאור ונתונים מובנים לגוגל.</p>
<h2>3. כתבו את המילים שהלקוחות מחפשים</h2>
<p>אם אתם "סטודיו לטיפוח" אבל אנשים מחפשים "קוסמטיקאית", כתבו גם את המילה שלהם. ציינו עיר ושכונות: "אינסטלטור בנתניה" ימצא יותר מ"שירותי אינסטלציה".</p>
<h2>4. בקשו ביקורות</h2>
<p>אחרי עבודה טובה, שלחו ללקוח קישור לכתיבת ביקורת בגוגל. ביקורות הן אחד הדברים שהכי משפיעים על ההופעה בגוגל מפות, וגם על ההחלטה של הלקוח הבא.</p>
<h2>5. הירשמו לאינדקסים</h2>
<p>רישום בחינם באינדקסים כמו דפי זהב, B144 ואתרי תחום, עם אותו שם, טלפון וקישור לאתר, מחזק את האמינות של העסק בעיני גוגל.</p>
<h2>6. קשרו הכל ביחד</h2>
<p>שימו את קישור האתר בפרופיל בגוגל, בפייסבוק ובאינסטגרם, ואת קישורי הרשתות באתר. ככה גוגל מבין שכל אלה הם אותו עסק.</p>
<h2>כמה זמן זה לוקח?</h2>
<p>בדרך כלל שבועות עד חודשים. אם צריך לקוחות כבר מחר, אפשר במקביל לפרסם בממומן. אבל הצעדים האלה הם הבסיס שממשיך לעבוד בחינם. עוד אין לכם אתר? <a href="/whatsapp-website">בונים אחד בוואטסאפ תוך דקות</a>.</p>`,
  },
  {
    slug: 'what-is-landing-page', date: '2026-12-20',
    title: 'מה זה דף נחיתה, ומתי עסק קטן צריך אחד?',
    h1: 'מה זה דף נחיתה, ומתי עסק צריך אותו?',
    desc: 'הסבר פשוט: מה זה דף נחיתה, מה ההבדל בינו לבין אתר תדמית, מה חייב להיות בו כדי שיביא פניות, ומתי הוא מספיק לעסק קטן.',
    body: (p) => `
<p>"דף נחיתה" הוא אחד המונחים הכי נפוצים בעולם האתרים, והוא פשוט יותר ממה שהוא נשמע.</p>
<h2>ההגדרה בקצרה</h2>
<p>דף נחיתה הוא עמוד אחד שמטרתו להביא את המבקר לפעולה אחת: להשאיר פרטים, לשלוח הודעה, להתקשר או לקנות. בניגוד לאתר עם הרבה עמודים, כאן אין הסחות דעת. הכל בעמוד אחד שגוללים בו.</p>
<h2>מה ההבדל מאתר תדמית?</h2>
<p>אתר תדמית מציג את העסק לעומק ויכול לכלול כמה עמודים. דף נחיתה ממוקד בפעולה. לעסק קטן ההבדל הולך ומיטשטש: דף אחד טוב עם אודות, שירותים, תמונות ויצירת קשר הוא בעצם אתר תדמית קטן, וזה כל מה שרוב העסקים צריכים.</p>
<h2>מה חייב להיות בדף נחיתה טוב</h2>
<ul class="checks">
  <li>כותרת ברורה שאומרת מה אתם עושים ולמי.</li>
  <li>תמונה ראשית אמיתית של העסק או העבודה.</li>
  <li>כפתור פעולה אחד בולט, למשל וואטסאפ, שחוזר לאורך הדף.</li>
  <li>סיבות לבחור בכם: ניסיון, אחריות, שירות.</li>
  <li>הוכחות: תמונות עבודות וביקורות.</li>
  <li>טעינה מהירה ומראה מושלם בנייד, כי שם רוב הגולשים.</li>
</ul>
<h2>מתי דף נחיתה מספיק?</h2>
<p>לרוב העסקים שנותנים שירות: מספרות, קוסמטיקה, בעלי מקצוע, מאמנים וצלמים. אם אתם מוכרים מוצרים, כדאי לשקול <a href="/online-store">חנות אונליין</a> קטנה.</p>
<p>ב-SiteUp בונים <a href="/landing-page">דף נחיתה לעסק</a> בשיחת וואטסאפ, עם כל מה שברשימה הזו, ב-${p.setup} ₪ הקמה ו-${p.monthly} ₪ לחודש.</p>`,
  },
  {
    slug: 'website-legal-requirements', date: '2026-12-20',
    title: 'מה חייב להיות באתר של עסק בישראל? נגישות, פרטיות ותקנון',
    h1: 'מה חובה שיהיה באתר של עסק בישראל?',
    desc: 'נגישות אתרים, הצהרת נגישות, מדיניות פרטיות ותקנון: מה החוק בישראל דורש מאתר של עסק קטן, ולמה כדאי לסדר את זה מההתחלה.',
    body: (p) => `
<p>הרבה בעלי עסקים לא יודעים שגם לאתר קטן יש חובות לפי החוק בישראל. הנה הדברים העיקריים, בשפה פשוטה. (זה מידע כללי ולא ייעוץ משפטי.)</p>
<h2>נגישות</h2>
<p>תקנות שוויון זכויות לאנשים עם מוגבלות מחייבות את רוב האתרים העסקיים להיות נגישים: ניגודיות צבעים מספקת, טקסט חלופי לתמונות, אפשרות לנווט במקלדת ועוד. בפועל, על אתרים לא נגישים מוגשות תביעות.</p>
<h2>הצהרת נגישות</h2>
<p>עמוד שמסביר מה נעשה כדי להנגיש את האתר, ואיך פונים לרכז הנגישות אם משהו לא עובד.</p>
<h2>מדיניות פרטיות</h2>
<p>אם האתר אוסף מידע, למשל טופס, הזמנה או אפילו סטטיסטיקת כניסות, צריך להסביר מה נאסף ולמה. זה חשוב במיוחד מאז שנכנס לתוקף תיקון 13 לחוק הגנת הפרטיות.</p>
<h2>תקנון</h2>
<p>אם מוכרים באתר, צריך תנאי שימוש ומדיניות ביטולים והחזרות לפי חוק הגנת הצרכן.</p>
<h2>איך זה עובד אצלנו</h2>
<p>כל אתר של SiteUp נבנה עם תפריט נגישות, הצהרת נגישות, מדיניות פרטיות ותקנון, מותאמים לעסק שלכם. בלי תוספת תשלום: ${p.setup} ₪ הקמה ו-${p.monthly} ₪ לחודש. <a href="/whatsapp-website">איך בונים אתר בוואטסאפ</a>.</p>`,
  },
];

// ---------------------------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------------------------
const val = (v, p) => (typeof v === 'function' ? v(p) : v);
const tradePath = (t) => `/website-for/${t.slug}`;
const articlePath = (a) => `/blog/${a.slug}`;

/** Every page in this module (for the sitemap). */
export function landingPaths() {
  return [...KEYWORD_PAGES.map((k) => k.path), '/website-for', ...TRADES.map(tradePath), '/blog', ...ARTICLES.map(articlePath)];
}

/** A live demo site and its first photo, when it exists on this server. */
function demoSite(slug, getSite) {
  if (!slug) return null;
  try {
    const s = getSite(slug);
    return s?.photos?.length ? { url: siteUrl(s), img: `/s/${s.slug}/img/${s.photos[0]}`, name: s.business?.name } : null;
  } catch { return null; }
}

const CSS = `
  :root { --p: #0763bf; --ink: #1d1d1f; --mute: #6e6e73; --bg2: #f5f5f7; --wa: #25d366; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Heebo, system-ui, Arial, sans-serif; color: var(--ink); line-height: 1.7; -webkit-font-smoothing: antialiased; }
  a { color: var(--p); }
  img { max-width: 100%; }
  .wrap { max-width: 860px; margin: 0 auto; padding: 0 20px; }
  .top { position: sticky; top: 0; z-index: 10; background: rgba(255,255,255,.9); backdrop-filter: blur(10px); border-bottom: 1px solid #e5e5ea; }
  .top .wrap { display: flex; align-items: center; gap: 16px; height: 56px; max-width: 1080px; }
  .logo { font-weight: 800; font-size: 1.3rem; color: var(--ink); text-decoration: none; }
  .top nav { display: flex; gap: 16px; margin-inline-start: auto; font-size: .95rem; }
  .top nav a { color: var(--ink); text-decoration: none; }
  @media (max-width: 640px) { .top nav { display: none; } }
  .go { background: var(--wa); color: #fff; text-decoration: none; font-weight: 700; padding: 7px 16px; border-radius: 999px; font-size: .95rem; white-space: nowrap; }
  @media (max-width: 640px) { .go { margin-inline-start: auto; } }
  .crumbs { font-size: .85rem; color: var(--mute); margin: 18px 0 0; }
  .crumbs a { color: var(--mute); }
  .hero { padding: 22px 0 8px; }
  h1 { font-size: clamp(1.9rem, 6vw, 2.8rem); line-height: 1.15; margin: 8px 0 14px; letter-spacing: -.02em; }
  h2 { font-size: clamp(1.35rem, 4vw, 1.7rem); line-height: 1.25; margin: 38px 0 10px; }
  .lead { font-size: 1.18rem; color: #424245; margin: 0 0 22px; }
  .meta { color: var(--mute); font-size: .9rem; margin: -6px 0 18px; }
  .btn { display: inline-flex; align-items: center; gap: 8px; background: var(--wa); color: #fff; text-decoration: none; font-weight: 800; font-size: 1.1rem; padding: 15px 26px; border-radius: 999px; box-shadow: 0 10px 24px -12px rgba(37,211,102,.9); }
  .btn svg { width: 24px; height: 24px; fill: #fff; }
  .note { color: var(--mute); font-size: .9rem; margin: 10px 0 0; }
  .shot { display: block; position: relative; margin: 26px 0 6px; border-radius: 22px; overflow: hidden; box-shadow: 0 24px 50px -30px rgba(0,0,0,.5); text-decoration: none; color: #fff; aspect-ratio: 16/10; background: #ddd; }
  .shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .shot span { position: absolute; inset: auto 0 0 0; padding: 40px 18px 14px; background: linear-gradient(transparent, rgba(0,0,0,.75)); font-weight: 700; }
  ul.checks { list-style: none; padding: 0; display: grid; gap: 10px; }
  ul.checks li { position: relative; padding-inline-start: 30px; }
  ul.checks li::before { content: '✓'; position: absolute; inset-inline-start: 0; top: 0; color: #fff; background: var(--p); width: 21px; height: 21px; border-radius: 50%; font-size: .8rem; display: grid; place-items: center; margin-top: 4px; }
  ol.steps { padding-inline-start: 1.3em; display: grid; gap: 8px; }
  .price-box { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin: 14px 0; }
  .price-box div { background: var(--bg2); border-radius: 18px; padding: 18px 20px; }
  .price-box b { display: block; font-size: 2rem; color: var(--p); line-height: 1.1; }
  .price-box span { color: #424245; font-size: .95rem; }
  .tip { background: #eef6ff; border-radius: 16px; padding: 14px 18px; margin: 20px 0; }
  .cta { background: linear-gradient(135deg, #0763bf, #0a84ff); color: #fff; border-radius: 26px; padding: 30px 24px; margin: 44px 0; text-align: center; }
  .cta h2 { margin: 0 0 8px; color: #fff; }
  .cta p { margin: 0 0 20px; opacity: .92; }
  .faq details { background: var(--bg2); border-radius: 16px; padding: 2px 20px; margin: 10px 0; }
  .faq summary { cursor: pointer; font-weight: 700; padding: 14px 0; }
  .faq details p { margin: 0 0 14px; color: #424245; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr)); gap: 12px; margin: 14px 0; }
  .cards a { display: block; background: var(--bg2); border-radius: 16px; padding: 14px 16px; text-decoration: none; color: var(--ink); font-weight: 600; }
  .cards a small { display: block; color: var(--mute); font-weight: 400; }
  .cards a:hover { background: #ebebf0; }
  footer { background: var(--bg2); margin-top: 50px; padding: 30px 0 90px; font-size: .9rem; color: var(--mute); }
  footer h3 { font-size: .95rem; color: var(--ink); margin: 14px 0 6px; }
  footer .links { display: flex; flex-wrap: wrap; gap: 6px 14px; }
  footer a { color: #424245; text-decoration: none; }
  .float { position: fixed; bottom: 16px; left: 16px; right: 16px; z-index: 9; display: none; justify-content: center; }
  @media (max-width: 700px) { .float { display: flex; } .float .btn { width: 100%; justify-content: center; } }
`;

const WA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.6 14.2c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5-4.5-.2-.2-1.2-1.6-1.2-3s.8-2.2 1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2 .9c.3.2.5.2.6.4.1.1.1.7-.2 1.3z"/></svg>';

function footer() {
  const k = KEYWORD_PAGES.map((x) => `<a href="${x.path}">${esc(x.short)}</a>`).join('');
  const t = TRADES.map((x) => `<a href="${tradePath(x)}">אתר ${esc(x.forName)}</a>`).join('');
  const a = ARTICLES.map((x) => `<a href="${articlePath(x)}">${esc(x.h1)}</a>`).join('');
  return `<footer><div class="wrap">
  <h3>בניית אתר לעסק</h3><div class="links"><a href="/">SiteUp, דף הבית</a>${k}</div>
  <h3>אתר לפי תחום</h3><div class="links">${t}</div>
  <h3>מאמרים</h3><div class="links"><a href="/blog">כל המאמרים</a>${a}</div>
  <p style="margin-top:22px">© 2026 SiteUp · <a href="/accessibility">הצהרת נגישות</a> · <a href="/privacy">מדיניות פרטיות</a> · <a href="/terms">תנאי שימוש</a></p>
</div></footer>`;
}

function cta(wa, p) {
  return `<section class="cta">
  <h2>רוצים אתר כזה לעסק שלכם?</h2>
  <p>כתבו "היי" לבוט שלנו בוואטסאפ. בונים את האתר תוך דקות ורואים אותו לפני שמשלמים. הקמה ${p.setup} ₪, ואחר כך ${p.monthly} ₪ לחודש.</p>
  <a class="btn" href="${esc(waLink(wa))}">${WA_SVG} בנו לי אתר בוואטסאפ</a>
</section>`;
}

function faqHtml(items) {
  if (!items?.length) return '';
  return `<section class="faq"><h2>שאלות נפוצות</h2>${items.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>`;
}

function layout({ base, path, title, desc, crumbs, main, wa, ld = [], ogType = 'website', image }) {
  const url = `${base}${path}`;
  const img = image ? (image.startsWith('http') ? image : base + image) : `${base}/home/img/promo.jpg`;
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['SiteUp', '/'], ...crumbs].map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: base + p })) };
  const crumbHtml = [['SiteUp', '/'], ...crumbs].map(([n, p], i, all) => (i === all.length - 1 ? esc(n) : `<a href="${p}">${esc(n)}</a>`)).join(' › ');
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="${ogType}">
<meta property="og:locale" content="he_IL">
<meta property="og:site_name" content="SiteUp">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0763bf">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;600;700;800&display=swap">
<style>${CSS}</style>
${[bc, ...ld].map((o) => `<script type="application/ld+json">${json(o)}</script>`).join('\n')}
</head>
<body>
<div class="top"><div class="wrap"><a class="logo" href="/">SiteUp</a><nav><a href="/#gallery">אתרים שבנינו</a><a href="/website-for">לפי תחום</a><a href="/blog">מאמרים</a><a href="/#faq">שאלות נפוצות</a></nav><a class="go" href="${esc(waLink(wa))}">דברו איתנו</a></div></div>
<main class="wrap">
<p class="crumbs">${crumbHtml}</p>
${main}
</main>
${footer()}
<div class="float"><a class="btn" href="${esc(waLink(wa))}">${WA_SVG} בנו לי אתר בוואטסאפ</a></div>
</body>
</html>`;
}

const tradeCards = (except) => `<div class="cards">${TRADES.filter((t) => t.slug !== except).map((t) => `<a href="${tradePath(t)}">${t.icon} אתר ${esc(t.forName)}</a>`).join('')}</div>`;
const articleCards = (except) => `<div class="cards">${ARTICLES.filter((a) => a.slug !== except).map((a) => `<a href="${articlePath(a)}">${esc(a.h1)}<small>מאמר</small></a>`).join('')}</div>`;

function serviceLd(base, path, name, desc, p) {
  return {
    '@context': 'https://schema.org', '@type': 'Service', name, serviceType: 'בניית אתרים לעסקים קטנים', description: desc, url: base + path,
    provider: { '@type': 'Organization', '@id': `${base}/#org`, name: 'SiteUp', url: `${base}/` }, areaServed: { '@type': 'Country', name: 'Israel' },
    offers: { '@type': 'Offer', price: String(p.setup), priceCurrency: 'ILS', description: `הקמת אתר כולל דומיין, ואחר כך ${p.monthly} ₪ לחודש` },
  };
}
const faqLd = (items) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });

export function keywordPage(page, { base = homeUrl(), getSite = db.getSiteBySlug } = {}) {
  const p = prices();
  const title = val(page.title, p), desc = val(page.desc, p), faq = val(page.faq, p) || [];
  const demo = demoSite(page.path === '/online-store' ? 'demo-bakery' : page.path === '/landing-page' ? 'demo-barber' : 'demo-cosmetics', getSite);
  const main = `<section class="hero">
  <h1>${esc(page.h1)}</h1>
  <p class="lead">${esc(page.lead)}</p>
  <a class="btn" href="${esc(waLink(page.wa))}">${WA_SVG} מתחילים בוואטסאפ</a>
  <p class="note">חינם לבנות ולראות. משלמים רק אם האתר מתאים לכם.</p>
  ${demo ? `<a class="shot" href="${esc(demo.url)}" target="_blank" rel="noopener"><img src="${esc(demo.img)}" alt="אתר לדוגמה שנבנה בוואטסאפ: ${esc(demo.name)}" loading="lazy"><span>אתר לדוגמה: ${esc(demo.name)} ‹ לצפייה</span></a>` : ''}
</section>
${val(page.body, p)}
${faqHtml(faq)}
${cta(page.wa, p)}
<h2>אתר לפי תחום</h2>
${tradeCards()}
<h2>מאמרים שיעזרו לכם</h2>
${articleCards()}`;
  return layout({ base, path: page.path, title, desc, crumbs: [[page.short, page.path]], main, wa: page.wa, ld: [serviceLd(base, page.path, page.short, desc, p), ...(faq.length ? [faqLd(faq)] : [])], image: demo?.img });
}

export function tradePage(t, { base = homeUrl(), getSite = db.getSiteBySlug } = {}) {
  const p = prices();
  const path = tradePath(t);
  const title = `בניית אתר ${t.forName}, בוואטסאפ תוך דקות | SiteUp`;
  const desc = `אתר ${t.forName} שמביא לקוחות: ${t.must.slice(0, 2).join(', ')}. בונים בשיחת וואטסאפ ורואים לפני שמשלמים. ${p.setup} ₪ הקמה כולל דומיין.`;
  const demo = demoSite(t.demo, getSite);
  const others = TRADES.filter((x) => x.slug !== t.slug && x.demo).slice(0, 3).map((x) => [x, demoSite(x.demo, getSite)]).filter(([, d]) => d);
  const wa = `היי, אני רוצה אתר ${t.forName}`;
  const faq = [...t.faq, ['כמה עולה אתר?', `${p.setup} ₪ הקמה במבצע ההיכרות (במקום ${p.regular} ₪), כולל דומיין משלכם, ואחר כך ${p.monthly} ₪ לחודש. בלי התחייבות.`]];
  const main = `<section class="hero">
  <h1>בניית אתר ${esc(t.forName)}</h1>
  <p class="lead">${esc(t.lead)}</p>
  <a class="btn" href="${esc(waLink(wa))}">${WA_SVG} בנו לי אתר ${esc(t.forName)}</a>
  <p class="note">בונים בוואטסאפ תוך דקות. חינם לראות, משלמים רק אם מתאים.</p>
  ${demo ? `<a class="shot" href="${esc(demo.url)}" target="_blank" rel="noopener"><img src="${esc(demo.img)}" alt="אתר לדוגמה ${esc(t.forName)}: ${esc(demo.name)}" loading="lazy"><span>אתר לדוגמה ${esc(t.forName)}: ${esc(demo.name)} ‹ לצפייה באתר</span></a>` : ''}
</section>
<h2>מה כדאי שיהיה באתר ${esc(t.forName)}</h2>
<ul class="checks">${t.must.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
<p class="tip">💡 <b>טיפ:</b> ${esc(t.tip)}</p>
<h2>איך בונים את האתר</h2>
<ol class="steps">
  <li>כותבים "היי" לבוט של SiteUp בוואטסאפ (055-2669264).</li>
  <li>עונים על כמה שאלות קצרות: שם העסק, מה אתם עושים, איפה ומתי.</li>
  <li>שולחים תמונות ובוחרים עיצוב. הטקסטים נכתבים בשבילכם.</li>
  <li>מקבלים קישור לאתר מוכן ${esc(t.forName)}, ומחליטים אם הוא מתאים.</li>
</ol>
<p>האתר כולל דומיין משלכם, כפתורי וואטסאפ וחיוג, ניווט, התאמה לגוגל ולנייד, ונגישות ומסמכים משפטיים כנדרש בחוק. רוצים לדעת כמה זה עולה בהשוואה לאפשרויות אחרות? קראו <a href="/blog/website-cost">כמה עולה אתר לעסק קטן</a>.</p>
${faqHtml(faq)}
${cta(wa, p)}
${others.length ? `<h2>עוד אתרים לדוגמה</h2><div class="cards">${others.map(([x, d]) => `<a href="${esc(d.url)}" target="_blank" rel="noopener">${x.icon} ${esc(d.name)}<small>אתר לדוגמה ${esc(x.forName)}</small></a>`).join('')}</div>` : ''}
<h2>אתר לתחומים נוספים</h2>
${tradeCards(t.slug)}`;
  return layout({ base, path, title, desc, crumbs: [['אתר לפי תחום', '/website-for'], [`אתר ${t.forName}`, path]], main, wa, ld: [serviceLd(base, path, `בניית אתר ${t.forName}`, desc, p), faqLd(faq)], image: demo?.img });
}

export function tradesIndexPage({ base = homeUrl() } = {}) {
  const p = prices();
  const wa = 'היי, אני רוצה אתר לעסק';
  const main = `<section class="hero"><h1>בניית אתר לפי תחום</h1>
<p class="lead">לכל עסק צריך אתר קצת אחר. בחרו את התחום שלכם וראו מה כדאי שיהיה באתר, עם אתר לדוגמה שנבנה בוואטסאפ.</p></section>
${tradeCards()}
<p>התחום שלכם לא ברשימה? לא משנה. הבוט בונה אתר לכל עסק: מסעדות, גננים, מורים פרטיים, מטפלים, נותני שירות ועוד.</p>
${cta(wa, p)}`;
  return layout({ base, path: '/website-for', title: 'בניית אתר לעסק לפי תחום: מספרה, מאפייה, קוסמטיקה ועוד | SiteUp', desc: `בניית אתר לעסק לפי תחום: מספרה, מאפייה, קוסמטיקאית, נגר, אינסטלטור, חשמלאי, מאמן כושר וצלם. בוואטסאפ תוך דקות, ${p.setup} ₪ הקמה.`, crumbs: [['אתר לפי תחום', '/website-for']], main, wa });
}

export function articlePage(a, { base = homeUrl() } = {}) {
  const p = prices();
  const path = articlePath(a);
  const wa = 'היי, קראתי מאמר באתר ואני רוצה אתר לעסק';
  const fmt = new Date(`${a.date}T12:00:00Z`).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
  const main = `<article>
<h1>${esc(a.h1)}</h1>
<p class="meta">צוות SiteUp · ${esc(fmt)}</p>
${a.body(p)}
</article>
${cta(wa, p)}
<h2>עוד מאמרים</h2>
${articleCards(a.slug)}`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.desc, inLanguage: 'he-IL',
    datePublished: a.date, dateModified: a.date, mainEntityOfPage: base + path, image: `${base}/home/img/promo.jpg`,
    author: { '@type': 'Organization', name: 'SiteUp', url: `${base}/` }, publisher: { '@type': 'Organization', name: 'SiteUp', url: `${base}/` },
  };
  return layout({ base, path, title: `${a.title} | SiteUp`, desc: a.desc, crumbs: [['מאמרים', '/blog'], [a.h1, path]], main, wa, ld: [ld], ogType: 'article' });
}

export function blogIndexPage({ base = homeUrl() } = {}) {
  const p = prices();
  const wa = 'היי, אני רוצה אתר לעסק';
  const main = `<section class="hero"><h1>מאמרים לבעלי עסקים קטנים</h1>
<p class="lead">תשובות קצרות וברורות לשאלות על אתרים, מחירים והופעה בגוגל.</p></section>
<div class="cards">${ARTICLES.map((a) => `<a href="${articlePath(a)}">${esc(a.h1)}<small>${esc(a.desc)}</small></a>`).join('')}</div>
${cta(wa, p)}`;
  return layout({ base, path: '/blog', title: 'מאמרים על בניית אתר לעסק קטן | SiteUp', desc: 'מדריכים קצרים לבעלי עסקים קטנים: כמה עולה אתר, אתר או פייסבוק, איך מופיעים בגוגל, מה זה דף נחיתה ומה חובה שיהיה באתר בישראל.', crumbs: [['מאמרים', '/blog']], main, wa });
}

/** Homepage section linking to all the pages above (internal links help Google find them). */
export function guidesSection() {
  return `<section id="guides" class="guides-sec"><style>
  .guides-sec { padding: clamp(40px, 6vw, 70px) 0; }
  .guides-sec h2 { text-align: center; }
  .g-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; max-width: 900px; margin: 0 auto 26px; }
  .g-grid.wide { grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); }
  .g-grid a { background: #f5f5f7; border-radius: 14px; padding: 10px 14px; font-size: .95rem; line-height: 1.35; text-decoration: none; color: #1d1d1f; font-weight: 600; }
  .g-grid a:hover { background: #ebebf0; }
  .guides-sec h3 { text-align: center; margin: 10px 0 14px; }
</style><div class="wrap">
  <h2>בניית אתר לכל עסק</h2>
  <div class="g-grid">${TRADES.map((t) => `<a href="${tradePath(t)}">${t.icon} אתר ${esc(t.forName)}</a>`).join('')}${KEYWORD_PAGES.map((k) => `<a href="${k.path}">${esc(k.short)}</a>`).join('')}</div>
  <h3>מאמרים</h3>
  <div class="g-grid wide">${ARTICLES.map((a) => `<a href="${articlePath(a)}">${esc(a.h1)}</a>`).join('')}</div>
</div></section>`;
}

/** The homepage with the guides section right before the contact section. */
export const homeWithGuides = (html) => html.replace(/<section id="contact"/, () => `${guidesSection()}\n\n<section id="contact"`);

/** Express routes for all the pages. `wrap` adds the click-counting script. */
export function landingRoutes(app, wrap = (h) => h) {
  const send = (res, html) => res.set('Cache-Control', 'max-age=600').type('html').send(wrap(html));
  for (const k of KEYWORD_PAGES) app.get(k.path, (req, res) => send(res, keywordPage(k)));
  app.get('/website-for', (req, res) => send(res, tradesIndexPage()));
  app.get('/website-for/:slug', (req, res, next) => { const t = TRADES.find((x) => x.slug === req.params.slug); return t ? send(res, tradePage(t)) : next(); });
  app.get('/blog', (req, res) => send(res, blogIndexPage()));
  app.get('/blog/:slug', (req, res, next) => { const a = ARTICLES.find((x) => x.slug === req.params.slug); return a ? send(res, articlePage(a)) : next(); });
}
