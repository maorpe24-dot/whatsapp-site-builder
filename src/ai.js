import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { trackClaude } from './costs.js';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'tagline', 'about', 'services', 'cta', 'primaryColor', 'accentColor'],
  properties: {
    headline: { type: 'string', description: 'כותרת ראשית קצרה (עד 6 מילים)' },
    tagline: { type: 'string', description: 'משפט משנה אחד שמסביר מה העסק נותן' },
    about: { type: 'string', description: '2-3 משפטים על העסק, חמים ואמינים' },
    services: {
      type: 'array',
      description: '3-6 שירותים או מוצרים עיקריים',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'text'],
        properties: { title: { type: 'string' }, text: { type: 'string' } },
      },
    },
    cta: { type: 'string', description: 'טקסט לכפתור פנייה, 2-4 מילים' },
    primaryColor: { type: 'string', description: 'צבע ראשי בפורמט #RRGGBB שמתאים לאופי העסק ולתמונות' },
    accentColor: { type: 'string', description: 'צבע משני בפורמט #RRGGBB' },
  },
};

const SYSTEM = `אתה קופירייטר שכותב דפי נחיתה בעברית לעסקים קטנים בישראל.
כתוב בעברית טבעית, קצרה ומשכנעת, בלי סופרלטיבים ריקים ובלי להמציא עובדות
(מחירים, שנות ותק, פרסים, ביקורות) שבעל העסק לא מסר.
אם צורפו תמונות, השתמש בהן כדי להבין את סגנון העסק ולבחור צבעים מתאימים.`;

let client, clientKey;
const getClient = () => {
  if (!client || clientKey !== config.ai.apiKey) {
    client = new Anthropic({ apiKey: config.ai.apiKey });
    clientKey = config.ai.apiKey;
  }
  return client;
};

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Writes the site copy. Falls back to a template if AI is not configured or fails. */
export async function generateContent(business, photos = []) {
  if (!config.ai.apiKey) return fallbackContent(business);
  try {
    const images = photos.slice(0, 3).map((p) => ({
      type: 'image',
      source: { type: 'base64', media_type: p.mime, data: p.buffer.toString('base64') },
    }));
    const facts = [
      `שם העסק: ${business.name}`,
      `תחום ומה העסק עושה: ${business.category}`,
      business.area && `אזור / כתובת: ${business.area}`,
      business.hours && `שעות פעילות: ${business.hours}`,
    ].filter(Boolean).join('\n');

    const res = await getClient().beta.messages.create({
      model: config.ai.model,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: [...images, { type: 'text', text: `כתוב תוכן לדף נחיתה לעסק:\n${facts}` }] }],
    });
    trackClaude(res);
    if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') throw new Error(`stop_reason ${res.stop_reason}`);
    const text = res.content.find((b) => b.type === 'text')?.text;
    const c = JSON.parse(text);
    if (!HEX.test(c.primaryColor)) c.primaryColor = '#1f6feb';
    if (!HEX.test(c.accentColor)) c.accentColor = '#f59e0b';
    c.services = (c.services || []).slice(0, 6);
    return c;
  } catch (err) {
    console.error('AI content failed, using fallback:', err.message);
    return fallbackContent(business);
  }
}

export function fallbackContent(business) {
  return {
    headline: business.name,
    tagline: business.category,
    about: `${business.name} – ${business.category}${business.area ? ` ב${business.area}` : ''}. נשמח לעמוד לשירותכם ולתת לכם יחס אישי ומקצועי.`,
    services: [],
    cta: 'דברו איתנו בוואטסאפ',
    primaryColor: '#1f6feb',
    accentColor: '#f59e0b',
  };
}

const EDIT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['changed', 'reply', 'business', 'content', 'removePhotos', 'heroPhoto'],
  properties: {
    changed: { type: 'boolean', description: 'true אם ביצעת שינוי באתר' },
    reply: { type: 'string', description: 'משפט קצר ללקוח: מה שינית, או שאלת הבהרה אם הבקשה לא ברורה' },
    business: {
      type: 'object', additionalProperties: false,
      required: ['name', 'phone', 'area', 'hours'],
      properties: { name: { type: 'string' }, phone: { type: 'string' }, area: { type: 'string' }, hours: { type: 'string' } },
    },
    content: {
      type: 'object', additionalProperties: false,
      required: ['headline', 'tagline', 'about', 'services', 'cta', 'primaryColor', 'accentColor'],
      properties: {
        headline: { type: 'string' }, tagline: { type: 'string' }, about: { type: 'string' }, cta: { type: 'string' },
        primaryColor: { type: 'string' }, accentColor: { type: 'string' },
        services: {
          type: 'array',
          items: { type: 'object', additionalProperties: false, required: ['title', 'text'], properties: { title: { type: 'string' }, text: { type: 'string' } } },
        },
      },
    },
    removePhotos: { type: 'array', items: { type: 'integer' }, description: 'מספרי תמונות למחיקה (1 = הראשונה). ריק אם לא ביקשו' },
    heroPhoto: { type: 'integer', description: 'מספר התמונה שתהיה התמונה הראשית, או 0 בלי שינוי' },
  },
};

const EDIT_SYSTEM = `אתה עורך את התוכן של דף נחיתה בעברית לעסק קטן, לפי בקשה של בעל העסק בוואטסאפ.
החזר את כל השדות במצבם המעודכן. שנה רק את מה שהתבקש, והשאר את כל השאר בדיוק כמו שהוא.
אל תמציא עובדות שבעל העסק לא מסר. אם הבקשה לא ברורה או לא קשורה לאתר, אל תשנה כלום (changed=false) ושאל שאלה קצרה ב-reply.
התמונות ממוספרות לפי הסדר באתר: 1 היא התמונה הראשית, 2 והלאה בגלריה.`;

/** Applies a free-text change request to a site with Claude. Returns null if AI isn't configured. */
export async function aiEdit(site, request) {
  if (!config.ai.apiKey) return null;
  const { theme, ...content } = site.content;
  const current = { business: site.business, content, photoCount: site.photos.length };
  const res = await getClient().beta.messages.create({
    model: config.ai.model,
    max_tokens: 6000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: EDIT_SCHEMA } },
    system: EDIT_SYSTEM,
    messages: [{ role: 'user', content: `האתר כרגע:\n${JSON.stringify(current, null, 2)}\n\nהבקשה של בעל העסק:\n${request}` }],
  });
  trackClaude(res);
  if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') throw new Error(`stop_reason ${res.stop_reason}`);
  const out = JSON.parse(res.content.find((b) => b.type === 'text')?.text);
  if (!HEX.test(out.content.primaryColor)) out.content.primaryColor = content.primaryColor;
  if (!HEX.test(out.content.accentColor)) out.content.accentColor = content.accentColor;
  out.content.services = out.content.services.slice(0, 8);
  return out;
}

/** Hebrew business type → short English stock-photo search query ("מספרה לגברים" → "men barber shop"). */
export async function stockQuery(category) {
  if (!config.ai.apiKey) return null;
  try {
    const res = await getClient().messages.create({
      model: config.ai.model,
      max_tokens: 300,
      messages: [{ role: 'user', content: `An Israeli small business describes its trade as: "${String(category).slice(0, 120)}".
Plan a stock-photo search (Pixabay) for its website. Photos must show THIS trade: its work, tools, products and results, not random people or models.
Reply with JSON only: {"queries": [3 short English queries, 2-4 words each, most specific first], "tags": [5-8 lowercase English word stems that a relevant photo's tags must contain at least one of], "people": true if the trade is mainly about people's looks (hair, makeup, fitness) else false, "avoid": [3-8 lowercase English word stems of photos that look related by a shared word but show something else (e.g. for foam: beer, coffee)]}` }],
    });
    trackClaude(res);
    const raw = res.content.find((b) => b.type === 'text')?.text || '';
    const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    const clean = (a, n) => (Array.isArray(a) ? a : []).map((x) => String(x).toLowerCase().replace(/[^a-z\s-]/g, '').trim()).filter(Boolean).slice(0, n);
    const queries = clean(j.queries, 4);
    return queries.length ? { queries, tags: clean(j.tags, 10), people: !!j.people, avoid: clean(j.avoid, 10) } : null;
  } catch { return null; }
}

/**
 * Looks for the business's own Facebook page / Instagram profile on the web (Claude + web search),
 * so the owner only has to confirm. Returns { facebook, instagram } (URLs or '') or null when AI is off.
 */
export async function findSocialPages(business, { model = 'claude-haiku-5-5', rethrow = false } = {}) {
  if (!config.ai.apiKey) return null;
  try {
    const messages = [{ role: 'user', content: `Find the official Facebook page and Instagram profile of this Israeli small business.
Name: ${String(business.name || '').slice(0, 80)}
Trade: ${String(business.category || '').slice(0, 120)}
Area: ${String(business.area || '').slice(0, 80)}
Phone: ${String(business.phone || '').slice(0, 20)}
Only return a page if you are fairly sure it is THIS business (same name, and trade or area or phone match). Never guess.
Reply at the end with JSON only: {"facebook": "https://www.facebook.com/... or empty", "instagram": "https://www.instagram.com/... or empty"}` }];
    let res;
    for (let i = 0; i < 3; i++) {
      res = await getClient().messages.create({ model, max_tokens: 1500, tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 4 }], messages });
      trackClaude(res);
      if (res.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: res.content });
    }
    const raw = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    const j = JSON.parse(raw.slice(raw.lastIndexOf('{'), raw.lastIndexOf('}') + 1));
    const ok = (u, host) => (typeof u === 'string' && new RegExp(`^https?://(www\\.|m\\.)?${host}/[^\\s"'<>]+$`, 'i').test(u) ? u.replace(/[?#].*$/, '') : '');
    return { facebook: ok(j.facebook, 'facebook\\.com'), instagram: ok(j.instagram, 'instagram\\.com') };
  } catch (e) {
    if (rethrow) throw e;
    console.error('findSocialPages', e.message);
    return { facebook: '', instagram: '' };
  }
}
