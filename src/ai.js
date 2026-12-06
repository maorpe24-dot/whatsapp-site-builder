import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';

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
