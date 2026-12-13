/**
 * Google Gemini image model ("Nano Banana") via the Gemini API (key from aistudio.google.com/apikey).
 * Used for: AI images that match the business type, AI enhancement of customer photos,
 * and backgrounds for the Facebook/Instagram cover. Paid per image (~$0.03-0.04 at 1K, Dec 2026).
 */
import { config } from './config.js';
import { track, PRICES } from './costs.js';

export const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-2.1';
/**
 * When Google refuses for billing/quota (429 "exceeded your current quota", or a billing error), image features are
 * paused for a while instead of failing for every customer: the editor and bot stop offering AI photo styles and
 * site photos fall back to stock photos. A successful admin "check" or a key change clears it.
 */
const PAUSE_MS = 30 * 60 * 1000;
let paused = { until: 0, reason: '' };
export const geminiKeySet = () => !!config.gemini.apiKey;
export const geminiOn = () => geminiKeySet() && Date.now() >= paused.until;
export const geminiPause = () => (Date.now() < paused.until ? { ...paused } : null);
export const clearGeminiPause = () => { paused = { until: 0, reason: '' }; };
export const isBillingError = (status, message) =>
  status === 429 || /quota|billing|prepay|credits?\b|payment/i.test(String(message || ''));

/** Hebrew explanation for the admin of a Gemini error. */
export function explainGeminiError(message) {
  const m = String(message || '');
  if (/Gemini 429|quota|billing|prepay|payment/i.test(m)) {
    return 'גוגל חוסמים את יצירת התמונות כי לחשבון Gemini אין אמצעי תשלום פעיל (או שנגמרה המכסה). '
      + 'מה לעשות: להיכנס ל-aistudio.google.com, ללחוץ על Billing (או Get API key > Set up billing) בפרויקט של המפתח, '
      + 'ולהוסיף כרטיס אשראי. אחרי זה ללחוץ כאן שוב על "בדוק תמונות AI".';
  }
  if (/Gemini 40[03]/.test(m) && /key|permission|API_KEY/i.test(m)) return 'מפתח ה-Gemini לא תקין. צריך ליצור מפתח חדש ב-aistudio.google.com/apikey ולהדביק אותו בהגדרות.';
  if (/Gemini 404/.test(m)) return 'הדגם שהוגדר לא קיים. מחק את "דגם תמונות Gemini" בהגדרות כדי לחזור לברירת המחדל.';
  return '';
}

/**
 * Generates (or, with images, edits) one image. Returns { buffer, mime }.
 * images: [{ buffer, mime }] sent along with the prompt (for editing).
 */
export async function generateImage(prompt, { aspectRatio = '4:3', images = [], fetchImpl = fetch, force = false } = {}) {
  if (!(force ? geminiKeySet() : geminiOn())) throw new Error('gemini off');
  const model = config.gemini.model || DEFAULT_IMAGE_MODEL;
  const parts = [
    ...images.map((im) => ({ inlineData: { mimeType: im.mime || 'image/jpeg', data: Buffer.from(im.buffer).toString('base64') } })),
    { text: prompt },
  ];
  const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': config.gemini.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio } },
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = String(data.error?.message || '');
    if (isBillingError(res.status, msg)) {
      paused = { until: Date.now() + PAUSE_MS, reason: msg.slice(0, 200) };
      console.error(`Gemini paused for ${PAUSE_MS / 60000} min (billing/quota): ${msg.slice(0, 200)}`);
    }
    throw new Error(`Gemini ${res.status}: ${msg.slice(0, 200)}`);
  }
  clearGeminiPause();
  const img = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!img) throw new Error('Gemini returned no image');
  track('gemini', PRICES.geminiImage);
  return { buffer: Buffer.from(img.data, 'base64'), mime: img.mimeType || 'image/png' };
}

/** Prompts for site photos: several different scenes for the same business type. */
export const SCENES = [
  'the inside of the business, inviting and tidy',
  'a professional at work, hands and tools in focus',
  'a close-up detail of the products or the result of the work',
  'a happy customer being served',
  'an elegant flat-lay of the typical items of this trade',
  'the storefront or workspace in warm daylight',
];
export const sitePhotoPrompt = (query, scene) =>
  `A realistic, high-quality professional photograph for the website of a small business: ${query}. `
  + `Scene: ${scene}. Natural light, modern, clean composition, authentic and not staged, Israeli/Mediterranean setting. `
  + 'No text, no letters, no logos, no watermarks.';

export const ENHANCE_PROMPT = 'Improve this photo for a business website like a professional photographer would: '
  + 'better lighting and exposure, true natural colors, sharper details, straightened and nicely framed. '
  + 'Keep the subject, products and people exactly the same (do not invent or remove anything). No text.';

/** Replace only the background of a customer photo with a setting that fits the photo and the business. */
export const scenePrompt = (query) =>
  'Replace ONLY the background of this photo with a realistic, beautiful setting that fits the subject and a small business of this kind: '
  + `${String(query || 'a small local business').slice(0, 120)}. `
  + 'For example: a product on a matching surface in a styled scene, food on a table in a nice restaurant or kitchen, '
  + 'a finished job in a fitting room or space. Soft natural light that matches the subject, natural shadows, slight depth of field. '
  + 'Keep the main subject (product, food, person or work result) EXACTLY as it is: same shape, colors, text, details, size and position; '
  + 'do not redraw, add or remove anything on it. No text, no letters, no logos, no watermarks.';

export const coverPrompt = (query) =>
  `A wide, beautiful banner background photo for a small business: ${query}. `
  + 'Calm, slightly blurred, with empty space in the middle for a title. No text, no letters, no logos.';
