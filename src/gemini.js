/**
 * Google Gemini image model ("Nano Banana") via the Gemini API (key from aistudio.google.com/apikey).
 * Used for: AI images that match the business type, AI enhancement of customer photos,
 * and backgrounds for the Facebook/Instagram cover. Paid per image (~$0.03-0.04 at 1K, Dec 2026).
 */
import { config } from './config.js';

export const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-2.1';
export const geminiOn = () => !!config.gemini.apiKey;

/**
 * Generates (or, with images, edits) one image. Returns { buffer, mime }.
 * images: [{ buffer, mime }] sent along with the prompt (for editing).
 */
export async function generateImage(prompt, { aspectRatio = '4:3', images = [], fetchImpl = fetch } = {}) {
  if (!geminiOn()) throw new Error('gemini off');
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
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${String(data.error?.message || '').slice(0, 200)}`);
  const img = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!img) throw new Error('Gemini returned no image');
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

export const coverPrompt = (query) =>
  `A wide, beautiful banner background photo for a small business: ${query}. `
  + 'Calm, slightly blurred, with empty space in the middle for a title. No text, no letters, no logos.';
