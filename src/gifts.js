/**
 * Gift sites ("אתר מתנה"): a ready site that SiteUp builds for a potential customer (a lead from the
 * admin's lead list) before they ever talked to us, so the admin can send them "I made you a site,
 * take a look". The idea: a free, ready site feels like a gift; talking to a bot feels like a commitment.
 *
 * - Built from the lead's name, trade and city only, with professional stock photos (never photos of
 *   the business itself) and AI copy that doesn't invent facts.
 * - The page says clearly at the top that it is a free draft SiteUp made for the business, with a
 *   button to claim it (opens a WhatsApp chat with the bot). It is not indexed and not in the sitemap.
 * - The site's owner is the lead's phone number. When that number is approved as a customer, the
 *   site becomes theirs (see claimGift): the banner goes away and the bot continues from "site ready".
 * - Nothing is sent to the business from here: the admin sends the message from their own WhatsApp.
 */
import { config, siteUrl } from './config.js';
import * as db from './db.js';
import { writeSite } from './generator.js';
import { generateContent } from './ai.js';
import { addStockPhotos, stockOn } from './stock.js';
import { uniqueSlug } from './slug.js';
import { phoneKey } from './leads.js';

export const isGift = (site) => !!site?.business?.gift;

// The design that suits each trade in the lead list best (ids of the offered showcase designs).
const DESIGN_BY_TRADE = [
  [/מספר|שיער|ספר|ברבר/, 3], [/קוסמטי|יופי|ציפורנ|איפור/, 6], [/צלם|צילום/, 3],
  [/נגר|רפד|ריפוד|גינון|גנן/, 5], [/וילונ|עיצוב/, 6],
  [/חשמל|מזגנ|מיזוג|מחשב|אבטחה|מוסך|מנעול|אלומיניום|מתכת/, 4],
];
export function designForTrade(trade) {
  const t = String(trade || '');
  for (const [re, id] of DESIGN_BY_TRADE) if (re.test(t)) return id;
  return 1; // מודרני: painters, plumbers, movers, handymen...
}

/** The gift site already built for this lead, if any. */
export function giftForLead(leadId, sites = db.listSites()) {
  return sites.find((s) => s.business?.gift?.leadId === Number(leadId)) || null;
}

/** "Hairdresser / hair styling" -> "Hairdresser, hair styling" (the lead list joins trades with "/"). */
const tradeText = (t) => String(t || '').split('/').map((x) => x.trim()).filter(Boolean).join(', ');

/** Builds a gift site for a lead. Returns the site (an existing one if it was built already). */
export async function buildGiftSite(lead, { theme } = {}) {
  const have = giftForLead(lead.id);
  if (have) return have;
  const owner = lead.phone_key || phoneKey(lead.phone) || `lead-${lead.id}`;
  const business = {
    name: String(lead.name || '').trim(), category: tradeText(lead.trade), area: String(lead.city || '').trim(),
    phone: lead.phone, siteType: 'showcase',
    gift: { leadId: lead.id, at: new Date().toISOString() },
  };
  if (!business.name) throw new Error('ללקוח הפוטנציאלי אין שם עסק');
  const content = await generateContent(business, []);
  content.theme = Number(theme) || designForTrade(lead.trade);
  const slug = uniqueSlug(business.name, db.slugTaken);
  let stock = [];
  if (stockOn()) {
    stock = await addStockPhotos(slug, business.category, 6).catch((e) => { console.error('gift stock failed', slug, e.message); return []; });
    if (stock.length) content.stock = stock;
  }
  const site = db.createSite({ owner_phone: owner, slug, business, content, photos: stock.map((x) => x.file) });
  writeSite(site);
  return site;
}

/** The personal WhatsApp message the admin sends the business (editable before sending). */
export function giftMessage(site) {
  const b = site.business;
  return `היי ${b.name} 👋
ראיתי שלעסק שלכם עדיין אין אתר, אז הכנתי לכם אחד, בחינם וללא התחייבות:
${siteUrl(site)}

אם הוא מוצא חן בעיניכם, הוא שלכם: 300 ₪ במקום 500 ₪ (מבצע ל-10 הלקוחות הראשונים), כולל כתובת משלכם (דומיין), ואחר כך 39 ₪ לחודש כולל אחסון, בלי התחייבות. אפשר לשנות בו הכל: טקסטים, תמונות ועיצוב.
אם לא מתאים, פשוט תתעלמו 🙂

${config.brand.name || 'SiteUp'}
(לא רוצים עוד הודעות? כתבו "הסר")`;
}

/** wa.me link that opens a chat with the lead with the message ready (the admin presses send). */
export function giftWaLink(site, text = giftMessage(site)) {
  const to = phoneKey(site.business.phone);
  return /^9725\d{8}$/.test(to || '') ? `https://wa.me/${to}?text=${encodeURIComponent(text)}` : null;
}

/**
 * When a number is approved as a customer and a gift site was made for that number, the site becomes
 * theirs: the gift banner goes away and the bot treats it as their site. Returns the site or null.
 */
export function claimGift(phone) {
  const user = db.findUser(phone);
  if (!user || user.site_id) return null;
  const site = db.listSites().find((s) => s.owner_phone === phone && isGift(s));
  if (!site) return null;
  const { gift, ...business } = site.business;
  const updated = db.updateSite(site.id, { business: { ...business, giftClaimed: gift.at } });
  writeSite(updated);
  const u = db.getUser(phone);
  u.site_id = updated.id;
  u.state = 'site_ready';
  u.draft = {};
  db.saveUser(u);
  return updated;
}
