// Editing a built site from WhatsApp: simple commands always work; anything else goes to Claude (if configured).
import { aiEdit } from './ai.js';
import { parseProduct, formatPrice } from './generator.js';

const RULES = [
  [/^(?:שם(?: העסק)?)\s*[:\-]\s*(.+)$/s, (m, s) => { s.business.name = m[1]; return 'שם העסק'; }],
  [/^(?:טלפון|מספר(?: טלפון)?)\s*[:\-]\s*(.+)$/s, (m, s) => { s.business.phone = m[1]; return 'הטלפון'; }],
  [/^(?:כתובת|אזור|מיקום)\s*[:\-]\s*(.+)$/s, (m, s) => { s.business.area = m[1]; return 'הכתובת'; }],
  [/^(?:שעות(?: פעילות| פתיחה)?)\s*[:\-]\s*(.+)$/s, (m, s) => { s.business.hours = m[1]; return 'שעות הפעילות'; }],
  [/^(?:כותרת)\s*[:\-]\s*(.+)$/s, (m, s) => { s.content.headline = m[1]; return 'הכותרת'; }],
  [/^(?:כותרת משנה|סלוגן)\s*[:\-]\s*(.+)$/s, (m, s) => { s.content.tagline = m[1]; return 'כותרת המשנה'; }],
  [/^(?:אודות|עלינו|תיאור|מי אנחנו)\s*[:\-]\s*(.+)$/s, (m, s) => { s.content.about = m[1]; return 'הטקסט "מי אנחנו"'; }],
  [/^הוסף שירות\s*[:\-]?\s*([^\n\-–:]+)(?:\s*[\-–:]\s*(.+))?$/s, (m, s) => { s.content.services.push({ title: m[1].trim(), text: (m[2] || '').trim() }); return `השירות "${m[1].trim()}"`; }],
  [/^(?:מחק|הסר) שירות\s*(\d+)$/, (m, s) => { const i = Number(m[1]) - 1; if (!s.content.services[i]) return null; s.content.services.splice(i, 1); return `שירות ${m[1]} נמחק`; }],
  [/^הוסף מוצר\s*[:\-]?\s*(.+)$/s, (m, s) => { const p = parseProduct(m[1]); s.content.products = [...(s.content.products || []), p]; return `המוצר "${p.name}" נוסף${p.price != null ? ` (${formatPrice(p.price)})` : ''}`; }],
  [/^(?:מחק|הסר) מוצר\s*(\d+)$/, (m, s) => { const i = Number(m[1]) - 1; if (!s.content.products?.[i]) return null; s.content.products.splice(i, 1); return `מוצר ${m[1]} נמחק`; }],
  [/^מחיר\s*(?:ל)?מוצר\s*(\d+)\s*[:\-]?\s*(\d+(?:[.,]\d{1,2})?)/, (m, s) => { const i = Number(m[1]) - 1; if (!s.content.products?.[i]) return null; s.content.products[i].price = Number(m[2].replace(',', '.')); return `המחיר של "${s.content.products[i].name}" עודכן ל-${formatPrice(s.content.products[i].price)}`; }],
  [/^(?:מחק|הסר|תמחק|תסיר) (?:את )?תמונה(?: מספר)?\s*(\d+)$/, (m, s) => { const i = Number(m[1]) - 1; if (!s.photos[i]) return null; s.photos.splice(i, 1); return `תמונה ${m[1]} נמחקה`; }],
  // "הזז תמונה 3 למקום 1" / "תמונה 3 למקום 1"
  [/^(?:(?:הזז|תזיז|תזיזי|העבר|תעביר|תעבירי|שים|תשים|תשימי) (?:את )?)?תמונה(?: מספר)?\s*(\d+)\s*(?:ל|אל |למקום |למיקום |אל מקום )\s*(?:מקום|מיקום)?\s*(\d+)$/, (m, s) => {
    const from = Number(m[1]) - 1, to = Number(m[2]) - 1;
    if (!s.photos[from] || to < 0 || to >= s.photos.length) return null;
    s.photos.splice(to, 0, ...s.photos.splice(from, 1));
    return `תמונה ${m[1]} הועברה למקום ${m[2]}${to === 0 ? ' (עכשיו היא התמונה הראשית)' : ''}`;
  }],
  // "סדר תמונות: 3,1,2" -> those first in that order, the rest keep their order after them.
  [/^(?:סדר|סדר תמונות|סדר את התמונות|תסדר את התמונות|תסדר תמונות)\s*[:\-]?\s*(\d+(?:\s*[,،\s]\s*\d+)+)$/, (m, s) => {
    const nums = [...new Set(m[1].split(/[,،\s]+/).map(Number))];
    if (nums.some((n) => !s.photos[n - 1])) return null;
    const first = nums.map((n) => s.photos[n - 1]);
    s.photos = [...first, ...s.photos.filter((p) => !first.includes(p))];
    return `סדר התמונות עודכן (${nums.join(', ')})`;
  }],
  [/^תמונה ראשית\s*[:\-]?\s*(\d+)$/, (m, s) => { const i = Number(m[1]) - 1; if (!s.photos[i]) return null; s.photos.unshift(...s.photos.splice(i, 1)); return `תמונה ${m[1]} היא עכשיו התמונה הראשית`; }],
];

const clone = (site) => ({ business: structuredClone(site.business), content: { ...structuredClone(site.content), services: [...(site.content.services || [])], products: structuredClone(site.content.products || []) }, photos: [...site.photos] });

/**
 * Returns { changed, reply, fields } where fields can be passed to db.updateSite.
 * changed=false means nothing matched (reply explains or asks).
 */
export async function applyEdit(site, request) {
  const text = request.trim().slice(0, 1500);
  const next = clone(site);
  for (const [re, fn] of RULES) {
    const m = re.exec(text);
    if (!m) continue;
    const what = fn(m, next);
    if (!what) return { changed: false, reply: 'לא מצאתי את מה שביקשת לשנות. בדוק את המספר ונסה שוב.' };
    return { changed: true, reply: /נמחק|ראשית|נוסף|עודכן|הועברה/.test(what) ? what : `עדכנתי את ${what}`, fields: next };
  }
  const ai = await aiEdit(site, text).catch((e) => { console.error('AI edit failed', e.message); return undefined; });
  if (ai === null) return { changed: false, reply: null }; // AI not configured -> caller shows the help text
  if (!ai) return { changed: false, reply: 'לא הצלחתי לבצע את השינוי כרגע. נסה שוב עוד רגע.' };
  if (!ai.changed) return { changed: false, reply: ai.reply };
  let photos = site.photos.filter((_, i) => !ai.removePhotos.includes(i + 1));
  const hero = site.photos[ai.heroPhoto - 1];
  if (hero && photos.includes(hero)) photos = [hero, ...photos.filter((p) => p !== hero)];
  return {
    changed: true,
    reply: ai.reply,
    fields: { business: { ...site.business, ...ai.business }, content: { ...ai.content, theme: site.content.theme }, photos },
  };
}

export const EDIT_HELP = (aiOn, url, enhanceOn) => (url ? `🖥️ *עורך אונליין:* אפשר לשנות טקסטים, תמונות, סדר, צבעים וכתובת האתר בקלות, ולפרסם בלחיצה על "אישור":\n${url}\n\nאו כאן בצ'אט:\n` : '') + (aiOn
  ? '✏️ כתוב לי מה לשנות באתר, במילים שלך. למשל:\n• "תשנה את שעות הפתיחה ל-א-ה 8:00-20:00"\n• "תוסיף שאנחנו עושים גם משלוחים"\n• "תמחק את התמונה השלישית"\n\nכדי להוסיף תמונה, פשוט שלח אותה.'
  : '✏️ כדי לשנות את האתר, כתוב שורה אחת בפורמט הזה:\n• שעות: א-ה 8:00-20:00\n• טלפון: 050-1234567\n• כתובת: הרצל 10, חיפה\n• כותרת: הפיצה הכי טובה בחיפה\n• אודות: (טקסט חדש ל"מי אנחנו")\n• הוסף שירות: משלוחים - עד הבית תוך 30 דקות\n• מחק שירות 2\n• מחק תמונה 3\n• תמונה ראשית 2\n• הזז תמונה 4 למקום 1\n• סדר תמונות: 3,1,2\n• הוסף מוצר: עוגת שוקולד - 120\n• מחיר מוצר 2: 99\n• מחק מוצר 3\n\nכדי להוסיף תמונה, פשוט שלח אותה. כדי להוסיף מוצר עם תמונה, שלח תמונה עם הכיתוב "שם - מחיר".') + '\n🔗 לשינוי כתובת האתר (הקישור) כתוב: *כתובת האתר*' + '\n🖼️ לראות את כל התמונות עם המספר של כל אחת כתוב: *הצג תמונות*' + '\n📸 לתמונות מקצועיות נוספות שמתאימות לתחום שלך כתוב: *עוד תמונות*\n🔄 להחלפת כל התמונות שבחרתי כתוב: *תמונות אחרות*' + '\n📣 לעזרה בפתיחת דף עסקי כתוב: *פייסבוק* או *אינסטגרם*' + (enhanceOn ? '\n✨ לשיפור מקצועי של תמונה (רקע לבן, רקע שמתאים לעסק או שיפור AI) כתוב: *שפר תמונה 2*' : '');
