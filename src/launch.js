// Homepage conversion helpers: the launch-offer spots counter and the sticky WhatsApp button on phones.
import { config } from './config.js';
import * as db from './db.js';

const WA = 'https://wa.me/972552669264?text=%D7%94%D7%99%D7%99%2C%20%D7%94%D7%92%D7%A2%D7%AA%D7%99%20%D7%9E%D7%94%D7%90%D7%AA%D7%A8%20%D7%A9%D7%9C%20SiteUp';
const FULL_SETUP_PRICE = 500; // the regular setup price the bot quotes ("300 ₪ instead of 500 ₪")

/** The counter is shown only from this many paying customers on ("10 of 10 left" says nobody bought yet). */
export const SHOW_COUNT_FROM = 3;

/**
 * The launch offer is for the first N customers (bot.js `pending` text: 10). A spot is taken only when
 * the admin pressed "confirm payment" for a customer (that records the setup fee as income), so the
 * number on the homepage is always true. The owner's own number never counts.
 */
export function launchSpots() {
  const total = Math.max(0, Math.floor(Number(config.promo.spots ?? 10)) || 0);
  const taken = db.countPaidCustomers([config.admin.whatsapp].filter(Boolean));
  return { total, taken, left: Math.max(0, total - taken) };
}

const offerBox = ({ total, taken, left }, setup) => `<div class="launch" role="note">
  <p class="launch-top">🔥 מבצע השקה ל-${total} הלקוחות הראשונים</p>
  <p class="launch-price">הקמת אתר ב-<b>${setup} ₪</b> <s>${FULL_SETUP_PRICE} ₪</s>, כולל דומיין שרשום על שמכם</p>${taken >= SHOW_COUNT_FROM ? `
  <p class="launch-left"><b>נשארו ${left} מתוך ${total} מקומות</b></p>
  <div class="launch-meter" aria-hidden="true"><i style="width:${Math.round((taken / total) * 100)}%"></i></div>` : ''}
</div>`;

const STYLE = `<style id="launch-css">
  .launch { width: min(440px, calc(100% - 40px)); margin: -4px auto 26px; padding: 14px 18px 16px; border-radius: 20px; background: #fff7ed; border: 1px solid #fed7aa; color: #1d1d1f; text-align: center; }
  .launch p { margin: 0; } .launch-top { font-weight: 800; color: #c2410c; font-size: 1.05rem; }
  .launch-price { margin-top: 4px !important; font-size: 1.05rem; } .launch-price s { color: #6e6e73; }
  .launch-left { margin-top: 8px !important; font-size: 1.15rem; }
  .launch-meter { height: 8px; border-radius: 99px; background: #fed7aa; margin-top: 8px; overflow: hidden; direction: rtl; }
  .launch-meter i { display: block; height: 100%; min-width: 8px; background: #ea580c; border-radius: 99px; }
  .sticky-wa { display: none; }
  @media (max-width: 819px) {
    .sticky-wa { display: flex; position: fixed; z-index: 35; inset: auto 0 0 0; padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); background: rgba(255,255,255,.94); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); border-top: 1px solid rgba(0,0,0,.08); box-shadow: 0 -6px 20px rgba(0,0,0,.08); transform: translateY(110%); transition: transform .3s ease; }
    .sticky-wa.on { transform: none; }
    .sticky-wa a { flex: 1; display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 54px; border-radius: 16px; background: #25d366; color: #fff; font-family: inherit; font-weight: 700; font-size: 1.12rem; line-height: 1.2; text-decoration: none; text-align: center; }
    .sticky-wa svg { width: 26px; height: 26px; fill: #fff; flex: none; }
    .sticky-wa small { display: block; font-weight: 500; font-size: .82rem; opacity: .95; }
    .float-wa { display: none !important; }
    footer { padding-bottom: 96px !important; }
  }
</style>`;

const WA_ICON = '<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.2.6 4.4 1.7 6.3L3.2 29l7.3-1.9c1.8 1 3.9 1.5 5.9 1.5 7 0 12.7-5.7 12.7-12.6C29.1 8.6 23 3 16 3zm0 23.1c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.3 1.1 1.2-4.2-.3-.4c-1-1.6-1.5-3.5-1.5-5.4 0-5.8 4.8-10.5 10.6-10.5s10.6 4.7 10.6 10.5S21.8 26.1 16 26.1zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1c-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.6-1.8-1.7-2.1s0-.5.1-.6l.5-.6c.2-.2.2-.4.3-.6s0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4s-1.2 1.1-1.2 2.7 1.2 3.1 1.4 3.3 2.4 3.6 5.7 5c.8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5s.3-1.4.2-1.5c-.1-.2-.3-.3-.7-.4z"/></svg>';

/**
 * Phones: one big WhatsApp button fixed to the bottom of the screen (replaces the small round one),
 * shown once the visitor scrolls past the hero button. Clicks are counted by the click script (wa.me link).
 */
const stickyBar = (spots) => `<div class="sticky-wa" id="stickyWa"><a href="${WA}" target="_blank" rel="noopener">${WA_ICON}<span>בואו נבנה לכם אתר בוואטסאפ${spots ? `<small>🔥 ${spots.taken >= SHOW_COUNT_FROM ? `נשארו ${spots.left} מקומות במבצע ההשקה` : 'מבצע השקה'}</small>` : ''}</span></a></div>
<script>(() => {
  const bar = document.getElementById('stickyWa'), cta = document.querySelector('.hero .ctas');
  if (!bar) return;
  if (!cta || !('IntersectionObserver' in window)) { bar.classList.add('on'); return; }
  new IntersectionObserver(([e]) => bar.classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < 0)).observe(cta);
})();</script>`;

/**
 * The homepage with the launch offer box in the hero (only while spots are left) and the sticky
 * WhatsApp button on phones. Safe to call twice.
 */
export function homeWithLaunchOffer(html, spots = launchSpots(), setup = Number(config.pricing.setup || 300)) {
  if (html.includes('id="launch-css"')) return html;
  const live = spots.total > 0 && spots.left > 0;
  let out = html.replace('</head>', `${STYLE}\n</head>`);
  if (live && out.includes('<!--launch-->')) out = out.replace('<!--launch-->', () => offerBox(spots, setup));
  else if (live) out = out.replace(/(<header class="hero">[\s\S]*?)(<div class="ctas">)/, (m, a, b) => `${a}${offerBox(spots, setup)}\n    ${b}`);
  return out.replace(/<\/body>/i, `${stickyBar(live ? spots : null)}\n</body>`);
}
