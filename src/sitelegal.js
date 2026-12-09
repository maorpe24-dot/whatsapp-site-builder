/**
 * Legal pages every customer site gets, written next to index.html:
 *  - accessibility.html: הצהרת נגישות (תקנות שוויון זכויות לאנשים עם מוגבלות, תקנה 35; ת"י 5568 / WCAG 2.0 AA)
 *  - privacy.html: מדיניות פרטיות (חוק הגנת הפרטיות, כולל תיקון 13)
 *  - terms.html: תקנון האתר; בחנות כולל עסקת מכר מרחוק וביטול עסקה (חוק הגנת הצרכן, סעיף 14ג)
 * Plus the shared accessibility menu and the footer links. Templates, not legal advice.
 */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Accessibility (contrast 4.5:1): darkens the owner's main color until white text on it, and it on white, is readable. */
export function readableColor(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return hex;
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const contrast = () => 1.05 / (0.2126 * lum(r) + 0.7152 * lum(g) + 0.0722 * lum(b) + 0.05);
  for (let i = 0; i < 40 && contrast() < 5.6; i++) [r, g, b] = [r, g, b].map((v) => Math.round(v * 0.93));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export const LEGAL_FILES = { accessibility: 'accessibility.html', privacy: 'privacy.html', terms: 'terms.html' };

const HE_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const heDate = (d) => `${d.getDate()} ב${HE_MONTHS[d.getMonth()]} ${d.getFullYear()}`;

/** Links shown in every site footer. */
export function legalLinks() {
  return `<div class="legal-links"><a href="${LEGAL_FILES.accessibility}">הצהרת נגישות</a> · <a href="${LEGAL_FILES.privacy}">מדיניות פרטיות</a> · <a href="${LEGAL_FILES.terms}">תקנון</a></div>`;
}

/** Accessibility menu (button + panel). Real fixes are in the markup; this adds user controls on top. */
export const A11Y_CSS = `
  .skip { position: absolute; right: 8px; top: -60px; z-index: 50; background: #111; color: #fff; padding: 10px 16px; border-radius: 8px; font: 700 1rem system-ui, Arial, sans-serif; }
  .skip:focus { top: 8px; }
  a:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible, summary:focus-visible { outline: 3px solid #1a5fd0; outline-offset: 2px; box-shadow: 0 0 0 5px #fff; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .legal-links { margin-top: 8px; font-size: .85rem; } .legal-links a { color: inherit; }
  .a11y-btn { position: fixed; top: 50%; left: 0; z-index: 40; width: 46px; height: 46px; border: 0; border-radius: 0 10px 10px 0; background: #1a5fd0; color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(0,0,0,.3); }
  .a11y-btn svg { width: 28px; height: 28px; fill: #fff; }
  .a11y-panel { position: fixed; top: 50%; left: 52px; transform: translateY(-50%); z-index: 41; width: 250px; background: #fff; color: #111; border: 2px solid #1a5fd0; border-radius: 12px; padding: 12px; font: 15px/1.4 system-ui, Arial, sans-serif; box-shadow: 0 8px 30px rgba(0,0,0,.3); }
  .a11y-panel[hidden] { display: none; }
  .a11y-panel h2 { font-size: 1.05rem; margin: 0 0 8px; text-align: right; } .a11y-panel h2::before, .a11y-panel h2::after { display: none; }
  .a11y-panel button { display: block; width: 100%; margin: 4px 0; padding: 8px 10px; border: 1px solid #bbb; border-radius: 8px; background: #f6f6f6; color: #111; font: inherit; text-align: right; cursor: pointer; }
  .a11y-panel button[aria-pressed="true"] { background: #1a5fd0; color: #fff; border-color: #1a5fd0; }
  .a11y-panel a { color: #1a5fd0; display: block; margin-top: 8px; }
  html.a11y-font-1 { font-size: 112.5%; } html.a11y-font-2 { font-size: 125%; } html.a11y-font-3 { font-size: 140%; }
  html.a11y-contrast body, html.a11y-contrast body * { background-color: #000 !important; color: #fff !important; border-color: #fff !important; text-shadow: none !important; box-shadow: none !important; }
  html.a11y-contrast a, html.a11y-contrast a * { color: #ff0 !important; }
  html.a11y-contrast img { filter: none !important; }
  html.a11y-gray { filter: grayscale(1); }
  html.a11y-links a { text-decoration: underline !important; outline: 2px dashed currentColor; outline-offset: 2px; }
  html.a11y-readable body, html.a11y-readable body * { font-family: Arial, Helvetica, sans-serif !important; letter-spacing: .02em; }
  html.a11y-still *, html.a11y-still *::before, html.a11y-still *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; } }`;

const A11Y_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm9 7h-6v13h-2v-6h-2v6H9V9H3V7h18v2z"/></svg>';

export function a11yWidget(statementHref = LEGAL_FILES.accessibility) {
  return `<button class="a11y-btn" id="a11yBtn" aria-label="תפריט נגישות" aria-expanded="false" aria-controls="a11yPanel">${A11Y_ICON}</button>
<div class="a11y-panel" id="a11yPanel" role="dialog" aria-label="הגדרות נגישות" hidden>
  <h2>נגישות</h2>
  <button data-a11y="font">הגדלת טקסט</button>
  <button data-a11y="contrast" aria-pressed="false">ניגודיות גבוהה</button>
  <button data-a11y="gray" aria-pressed="false">גווני אפור</button>
  <button data-a11y="links" aria-pressed="false">הדגשת קישורים</button>
  <button data-a11y="readable" aria-pressed="false">גופן קריא</button>
  <button data-a11y="still" aria-pressed="false">עצירת אנימציות</button>
  <button data-a11y="reset">איפוס הגדרות</button>
  <a href="${statementHref}">הצהרת נגישות</a>
</div>
<script>
(() => {
  const KEY = 'a11y', root = document.documentElement, btn = document.getElementById('a11yBtn'), panel = document.getElementById('a11yPanel');
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  const apply = () => {
    root.classList.remove('a11y-font-1', 'a11y-font-2', 'a11y-font-3');
    if (s.font) root.classList.add('a11y-font-' + s.font);
    for (const k of ['contrast', 'gray', 'links', 'readable', 'still']) {
      root.classList.toggle('a11y-' + k, !!s[k]);
      const b = panel.querySelector('[data-a11y="' + k + '"]'); if (b) b.setAttribute('aria-pressed', String(!!s[k]));
    }
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
  };
  const toggle = (open) => { panel.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open) panel.querySelector('button').focus(); };
  btn.onclick = () => toggle(panel.hidden);
  panel.onclick = (e) => {
    const k = e.target.dataset && e.target.dataset.a11y; if (!k) return;
    if (k === 'font') s.font = ((s.font || 0) + 1) % 4;
    else if (k === 'reset') s = {};
    else s[k] = !s[k];
    apply();
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { toggle(false); btn.focus(); } });
  apply();
})();
</script>`;
}

function page(site, title, body) {
  const b = site.business;
  const p = /^#[0-9a-f]{6}$/i.test(site.content?.primaryColor || '') ? readableColor(site.content.primaryColor) : '#1a5fd0';
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | ${esc(b.name)}</title>
<meta name="robots" content="noindex">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, Arial, sans-serif; line-height: 1.75; color: #1c1c1c; background: #fff; }
  main { max-width: 780px; margin: 0 auto; padding: 24px 20px 80px; }
  header { background: ${p}; } header a { display: block; max-width: 780px; margin: 0 auto; padding: 14px 20px; color: #fff; font-weight: 700; text-decoration: none; }
  h1 { font-size: 1.9rem; line-height: 1.3; margin: 0 0 4px; } h2 { font-size: 1.25rem; margin: 1.6em 0 .3em; }
  a { color: #1a5fd0; } small { color: #555; } li { margin: 4px 0; }
  .box { background: #f4f6fa; border-radius: 10px; padding: 12px 16px; }
  footer { text-align: center; color: #555; font-size: .9rem; padding: 20px; border-top: 1px solid #eee; }
${A11Y_CSS}
</style>
</head>
<body>
<a class="skip" href="#main">דלג לתוכן</a>
<header><a href="./">→ חזרה לאתר ${esc(b.name)}</a></header>
<main id="main">
${body}
</main>
<footer>© ${new Date().getFullYear()} ${esc(b.name)}${legalLinks()}</footer>
${a11yWidget()}
</body>
</html>
`;
}

/** Owner identity line: legal name, עוסק / ח.פ., address, as far as the owner filled them in. */
function ownerDetails(b) {
  const parts = [];
  parts.push(`<li>שם העסק: ${esc(b.name)}</li>`);
  if (b.legalName) parts.push(`<li>בעל העסק / שם רשום: ${esc(b.legalName)}</li>`);
  if (b.taxId) parts.push(`<li>מספר עוסק / ח.פ.: ${esc(b.taxId)}</li>`);
  if (b.address || b.area) parts.push(`<li>כתובת: ${esc(b.address || b.area)}</li>`);
  if (b.phone) parts.push(`<li>טלפון: <a href="tel:${esc(String(b.phone).replace(/[^\d+]/g, ''))}" dir="ltr">${esc(b.phone)}</a></li>`);
  if (b.email) parts.push(`<li>דוא"ל: <a href="mailto:${esc(b.email)}" dir="ltr">${esc(b.email)}</a></li>`);
  return `<ul>${parts.join('')}</ul>`;
}

const contactLine = (b) => [
  b.phone && `בטלפון <a href="tel:${esc(String(b.phone).replace(/[^\d+]/g, ''))}" dir="ltr">${esc(b.phone)}</a>`,
  b.phone && 'בוואטסאפ לאותו מספר',
  b.email && `בדוא"ל <a href="mailto:${esc(b.email)}" dir="ltr">${esc(b.email)}</a>`,
].filter(Boolean).join(', ');

export function accessibilityPage(site, now = new Date()) {
  const b = site.business;
  const coord = b.a11yName || b.legalName || b.name;
  return page(site, 'הצהרת נגישות', `<h1>הצהרת נגישות</h1>
<small>עודכנה לאחרונה: ${heDate(now)}</small>
<p>${esc(b.name)} רואה חשיבות רבה במתן שירות שוויוני ונגיש לכלל הלקוחות, ובכלל זה לאנשים עם מוגבלות. השקענו מאמצים כדי שהאתר יהיה נוח, ידידותי ונגיש לשימוש.</p>

<h2>רמת הנגישות באתר</h2>
<p>האתר הותאם לדרישות תקנות שוויון זכויות לאנשים עם מוגבלות (התאמות נגישות לשירות), התשע"ג-2013, ולתקן הישראלי ת"י 5568 המבוסס על הנחיות WCAG 2.0 של ארגון W3C, ברמה AA.</p>

<h2>מה עשינו כדי להנגיש את האתר</h2>
<ul>
<li>מבנה עמוד ברור עם כותרות, אזורים מסומנים (header, main, footer) וקישור "דלג לתוכן" בתחילת כל עמוד.</li>
<li>האתר מוגדר בשפה העברית ובכיוון כתיבה מימין לשמאל, כך שקוראי מסך מקריאים אותו נכון.</li>
<li>ניווט מלא במקלדת (Tab, Shift+Tab, Enter, Esc) עם סימון בולט של הרכיב שנמצא בפוקוס.</li>
<li>טקסט חלופי לתמונות, ותוויות לכפתורים, לקישורים ולשדות טופס.</li>
<li>תצוגה מותאמת לכל גודל מסך, כולל טלפונים, והגדלת תצוגה עד 200% בלי לאבד תוכן.</li>
<li>כיבוד הגדרת "הפחתת תנועה" של מערכת ההפעלה.</li>
<li>תפריט נגישות (הכפתור בצד המסך) המאפשר: הגדלת טקסט, ניגודיות גבוהה, גווני אפור, הדגשת קישורים, גופן קריא ועצירת אנימציות.</li>
</ul>

<h2>דפדפנים וטכנולוגיות מסייעות</h2>
<p>האתר מותאם לשימוש בדפדפנים העדכניים Chrome, Safari, Edge ו-Firefox, במחשב ובטלפון, ולשימוש עם קוראי המסך NVDA, JAWS, VoiceOver ו-TalkBack.</p>

<h2>הסדרי נגישות במקום העסק</h2>
<p>${b.a11yPhysical ? esc(b.a11yPhysical) : `לפרטים על הסדרי הנגישות הפיזיים במקום העסק (ככל שיש קבלת קהל), ניתן לפנות אלינו ${contactLine(b)}.`}</p>

<h2>חלקים שאינם נגישים במלואם</h2>
<p>אנו ממשיכים לשפר את נגישות האתר. ייתכן שתמונות או תכנים מסוימים שהועלו לאתר, או תכנים של צד שלישי (כמו מפות, וואטסאפ ורשתות חברתיות שאליהם האתר מקשר), אינם נגישים במלואם. אם נתקלתם בבעיה, נשמח שתספרו לנו ונטפל בה בהקדם.</p>

<h2>פנייה בנושא נגישות</h2>
<div class="box">
<p style="margin:0">רכז/ת הנגישות: <b>${esc(coord)}</b><br>
${b.phone ? `טלפון: <a href="tel:${esc(String(b.phone).replace(/[^\d+]/g, ''))}" dir="ltr">${esc(b.phone)}</a><br>` : ''}
${b.email ? `דוא"ל: <a href="mailto:${esc(b.email)}" dir="ltr">${esc(b.email)}</a><br>` : ''}
${b.address || b.area ? `כתובת: ${esc(b.address || b.area)}` : ''}</p>
</div>
<p>כדי שנוכל לטפל בפנייה, נשמח אם תציינו את תיאור הבעיה, העמוד שבו נתקלתם בה, והדפדפן או הטכנולוגיה המסייעת שבהם השתמשתם.</p>`);
}

export function privacyPage(site, now = new Date()) {
  const b = site.business;
  const isStore = b.siteType === 'store';
  return page(site, 'מדיניות פרטיות', `<h1>מדיניות פרטיות</h1>
<small>עודכנה לאחרונה: ${heDate(now)}</small>
<p>מדיניות זו מסבירה איזה מידע נאסף כשאתם משתמשים באתר של ${esc(b.name)}, למה, ומה הזכויות שלכם לפי חוק הגנת הפרטיות, התשמ"א-1981.</p>

<h2>מי אחראי על המידע</h2>
${ownerDetails(b)}

<h2>איזה מידע נאסף</h2>
<ul>
<li><b>האתר עצמו לא שומר עליכם מידע אישי.</b> אין באתר טופס ששומר פרטים, אין הרשמה, ואין כלי מעקב, פרסום או סטטיסטיקה (כמו Google Analytics או פיקסל של פייסבוק).</li>
<li>כשאתם לוחצים על כפתור וואטסאפ או טלפון, אתם עוברים לאפליקציה שלכם ופונים אלינו ישירות. המידע שתמסרו בשיחה (למשל שם, מספר טלפון ותוכן הפנייה) יגיע אלינו ויישמר אצלנו כדי לענות לכם ולתת לכם שירות.</li>
${isStore ? '<li>בסל הקניות, הפרטים שאתם מקלידים (שם, כתובת והערות) לא נשלחים לאתר ולא נשמרים בו: הם מצורפים להודעת וואטסאפ שאתם שולחים אלינו בעצמכם. תכולת הסל נשמרת רק בדפדפן שלכם.</li>' : ''}
<li>שרת האחסון של האתר רושם באופן אוטומטי נתונים טכניים (כמו כתובת IP, סוג הדפדפן ומועד הכניסה) לצורכי אבטחה ותפעול בלבד.</li>
</ul>
<p>אינכם חייבים למסור לנו מידע, אבל בלי פרטי התקשרות לא נוכל לחזור אליכם${isStore ? ' או לטפל בהזמנה' : ''}.</p>

<h2>למה אנחנו משתמשים במידע</h2>
<ul>
<li>כדי לענות לפניות, לתאם שירות${isStore ? ', לטפל בהזמנות, במשלוחים ובהחזרות' : ''}.</li>
<li>כדי לעמוד בחובות לפי דין (למשל שמירת חשבוניות).</li>
<li>לא נשלח לכם דברי פרסומת בלי הסכמה מפורשת שלכם מראש, וניתן לבקש להפסיק לקבל אותם בכל עת.</li>
</ul>

<h2>עם מי המידע משותף</h2>
<p>איננו מוכרים מידע. המידע עובר רק דרך ספקים שמפעילים את השירות: WhatsApp (Meta) להעברת הודעות, וספק אחסון שהשרתים שלו נמצאים באירופה. ייתכן שחלק מהמידע יישמר אצל ספקים אלה מחוץ לישראל, בהתאם לתקנות הגנת הפרטיות (העברת מידע אל מאגרי מידע שמחוץ לגבולות המדינה).</p>

<h2>עוגיות (Cookies)</h2>
<p>האתר אינו משתמש בעוגיות מעקב או פרסום. נשמרות בדפדפן שלכם רק הגדרות הכרחיות שאתם בוחרים${isStore ? ', כמו תכולת סל הקניות והגדרות הנגישות' : ', כמו הגדרות הנגישות'}, ואפשר למחוק אותן דרך הגדרות הדפדפן.</p>

<h2>כמה זמן נשמר המידע</h2>
<p>פניות נשמרות עד שנתיים מהפנייה האחרונה, ומסמכים שחובה לשמור לפי חוק נשמרים לתקופה שהחוק קובע. לאחר מכן המידע נמחק.</p>

<h2>אבטחת מידע</h2>
<p>האתר מוצפן (HTTPS), והגישה למידע מוגבלת לבעלי העסק בלבד. אין שיטה שמבטיחה הגנה מוחלטת, אך אנו פועלים לשמור על המידע באמצעים סבירים.</p>

<h2>הזכויות שלכם</h2>
<p>אתם רשאים לעיין במידע שנשמר עליכם, לבקש לתקן אותו אם אינו נכון או מלא, ולבקש למחוק אותו או להפסיק לקבל פניות שיווקיות. לכל בקשה פנו אלינו ${contactLine(b)}, ונענה תוך 30 יום.</p>

<h2>שינויים במדיניות</h2>
<p>אם המדיניות תשתנה, הגרסה המעודכנת תפורסם בעמוד זה עם תאריך העדכון.</p>`);
}

export function termsPage(site, now = new Date()) {
  const b = site.business;
  const isStore = b.siteType === 'store';
  const store = isStore ? `
<h2>הזמנות ומחירים</h2>
<ul>
<li>ההזמנה נשלחת אלינו בוואטסאפ מתוך סל הקניות. ההזמנה מתקבלת רק לאחר שנאשר לכם אותה, כולל זמינות המוצר, המחיר הסופי ומועד האספקה.</li>
<li>המחירים באתר בשקלים חדשים${b.vatNote ? `, ${esc(b.vatNote)}` : ' וכוללים מע"מ, אם העסק חייב בגבייתו'}. במקרה של טעות סופר בולטת במחיר, נעדכן אתכם לפני החיוב ותוכלו לבטל ללא עלות.</li>
<li>התמונות להמחשה בלבד, וייתכנו הבדלים קלים בין התמונה למוצר.</li>
<li>אמצעי תשלום: ${b.paymentLink ? 'באמצעות קישור התשלום שבסל הקניות, או ' : ''}כפי שיתואם איתכם בהודעה.</li>
</ul>

<h2>משלוח ואיסוף</h2>
<p>${b.shipping ? esc(b.shipping) : 'אפשרויות המשלוח או האיסוף, העלות ומועד האספקה יימסרו לכם באישור ההזמנה, לפני התשלום.'}</p>

<h2>ביטול עסקה והחזרות</h2>
<ul>
<li>לפי חוק הגנת הצרכן, התשמ"א-1981, ניתן לבטל עסקה בכתב (בוואטסאפ, בהודעה או בדוא"ל) תוך 14 יום מיום קבלת המוצר או מיום קבלת מסמך פרטי העסקה, לפי המאוחר.</li>
<li>אם הביטול אינו בשל פגם או אי-התאמה, ינוכו דמי ביטול בשיעור 5% ממחיר העסקה או 100 ₪, לפי הנמוך מביניהם. המוצר יוחזר באריזתו, כשלא נעשה בו שימוש ולא נפגם.</li>
<li>אם הביטול בשל פגם, אי-התאמה או אי-אספקה במועד, הכסף יוחזר במלואו בלי דמי ביטול.</li>
<li>אדם עם מוגבלות, אזרח ותיק (מעל גיל 65) ועולה חדש (עד 5 שנים מיום קבלת המעמד) רשאים לבטל תוך 4 חודשים, בתנאים שבחוק.</li>
<li>לפי החוק, לא ניתן לבטל עסקה לגבי טובין פסידים כמו מזון, מוצרים שיוצרו במיוחד לפי הזמנתכם, ומוצרים הניתנים להקלטה, לשעתוק או לשכפול שפתחתם את אריזתם המקורית.</li>
<li>הכסף יוחזר תוך 14 יום מקבלת הודעת הביטול, באותו אמצעי תשלום.</li>
${b.returns ? `<li>${esc(b.returns)}</li>` : ''}
</ul>` : `
<h2>השירותים</h2>
<p>האתר מציג מידע על העסק והשירותים שלו. המחירים, הזמינות ותנאי השירות נקבעים בפנייה ישירה אלינו, ואינם מהווים הצעה מחייבת עד לאישור שלנו.</p>`;
  return page(site, isStore ? 'תקנון האתר ומדיניות ביטולים' : 'תקנון האתר', `<h1>${isStore ? 'תקנון האתר ומדיניות ביטולים' : 'תקנון האתר'}</h1>
<small>עודכן לאחרונה: ${heDate(now)}</small>
<p>השימוש באתר של ${esc(b.name)} כפוף לתנאים אלה. התקנון כתוב בלשון רבים ופונה לכל המגדרים.</p>

<h2>פרטי העסק</h2>
${ownerDetails(b)}
${store}

<h2>תוכן האתר</h2>
<p>אנו משתדלים שהמידע באתר יהיה מדויק ועדכני, אך ייתכנו טעויות או שינויים. התמונות והתכנים באתר שייכים לעסק או לבעלי הזכויות בהם, ואין להעתיק אותם ללא רשות. חלק מהתמונות הן תמונות להמחשה ממאגרי תמונות חופשיים.</p>

<h2>קישורים לאתרים אחרים</h2>
<p>האתר מקשר לשירותים חיצוניים, כמו וואטסאפ, מפות ורשתות חברתיות. השימוש בהם כפוף לתנאים ולמדיניות הפרטיות שלהם.</p>

<h2>פרטיות ונגישות</h2>
<p>פרטים על המידע שנאסף מופיעים ב<a href="${LEGAL_FILES.privacy}">מדיניות הפרטיות</a>, ופרטים על נגישות האתר ב<a href="${LEGAL_FILES.accessibility}">הצהרת הנגישות</a>.</p>

<h2>יצירת קשר</h2>
<p>לכל שאלה ניתן לפנות אלינו ${contactLine(b)}.</p>

<h2>דין וסמכות שיפוט</h2>
<p>על תקנון זה יחולו דיני מדינת ישראל.</p>`);
}

/** Which legal details the owner still needs to give us (shown in the editor / bot reminders). */
export function missingLegal(business) {
  const miss = [];
  if (!business.email) miss.push('אימייל לפניות');
  if (business.siteType === 'store') {
    if (!business.legalName) miss.push('שם בעל העסק');
    if (!business.taxId) miss.push('מספר עוסק / ח.פ.');
    if (!business.address) miss.push('כתובת העסק');
  }
  return miss;
}
