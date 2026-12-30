import path from 'node:path';

const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  baseDomain: env.BASE_DOMAIN || 'localhost',
  publicUrl: (env.PUBLIC_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  admin: {
    user: env.ADMIN_USER || 'admin',
    password: env.ADMIN_PASSWORD || '',
    whatsapp: env.ADMIN_WHATSAPP || '',
  },
  whatsapp: {
    token: env.WHATSAPP_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    verifyToken: env.WHATSAPP_VERIFY_TOKEN || '',
    appSecret: env.WHATSAPP_APP_SECRET || '',
    graphVersion: env.GRAPH_API_VERSION || 'v23.0',
  },
  ai: {
    apiKey: env.ANTHROPIC_API_KEY || '',
    model: env.CLAUDE_MODEL || 'claude-opus-5-5',
  },
  // Self-hosted background removal (deploy/rembg). Free; used when there is no Photoroom key.
  rembgUrl: (env.REMBG_URL || '').replace(/\/$/, ''),
  // Free stock photos by business type (https://www.pexels.com/api/).
  pexels: { apiKey: env.PEXELS_API_KEY || '' },
  pixabay: { apiKey: env.PIXABAY_API_KEY || '' },
  // Google Gemini image model (Nano Banana): AI photos, photo enhancement, social covers.
  gemini: { apiKey: env.GEMINI_API_KEY || '', model: env.GEMINI_IMAGE_MODEL || '', transcribeModel: env.GEMINI_TRANSCRIBE_MODEL || '' },
  photoroom: {
    apiKey: env.PHOTOROOM_API_KEY || '',
    studio: env.PHOTOROOM_STUDIO || 'true',
  },
  // Trendsloop store checkout (src/trendsloopShop.js). env: live, or sandbox for tests without real money.
  paypal: { clientId: env.PAYPAL_CLIENT_ID || '', secret: env.PAYPAL_SECRET || '', env: env.PAYPAL_ENV || 'live' },
  porkbun: {
    apiKey: env.PORKBUN_API_KEY || '',
    secretKey: env.PORKBUN_SECRET_KEY || '',
  },
  // "Built with ..." credit at the bottom of every customer site, linking to the owner's WhatsApp.
  brand: {
    name: env.BRAND_NAME || 'אתר בוואטסאפ',
    whatsapp: env.BRAND_WHATSAPP || '',
    // Operator details required on our own terms/privacy pages (Israeli consumer + privacy law).
    legalName: env.BRAND_LEGAL_NAME || '',
    taxId: env.BRAND_TAX_ID || '',
    address: env.BRAND_ADDRESS || '',
    email: env.BRAND_EMAIL || '',
    // Where new customers pay the setup fee: a Bit payment link, or a phone number for Bit.
    bitUrl: env.BRAND_BIT_URL || '',
  },
  // The Trendsloop store: where Israeli customers pay in Bit (a phone number, or a https payment link). Empty = no Bit button.
  // AliExpress Open Platform (dropshipping app): lets the store read a product with all its choices from a link.
  aliexpress: { appKey: env.ALIEXPRESS_APP_KEY || '', secret: env.ALIEXPRESS_APP_SECRET || '' },
  trendsloop: { bit: env.TRENDSLOOP_BIT || '' },
  // domain: our own brand domain (e.g. siteup.co.il). When set, every site lives at <slug>.<domain>
  // and the admin/editor links use it; the old BASE_DOMAIN keeps working as a legacy alias.
  server: { ip: env.SERVER_IP || '', domain: env.MAIN_DOMAIN || '' },
  home: { sites: env.HOME_SITES || '' },
  legacyDomains: [],
  // Running costs pulled automatically from the providers (see costsync.js). All optional.
  costs: {
    anthropicAdminKey: env.ANTHROPIC_ADMIN_KEY || '',
    metaAdAccount: env.META_AD_ACCOUNT || '',
    metaAdsToken: env.META_ADS_TOKEN || '',
    hetznerToken: env.HETZNER_API_TOKEN || '',
  },
  // What a customer pays (₪ incl. VAT). Recorded as income when the admin approves a customer.
  pricing: { setup: env.PRICE_SETUP_ILS || '300', monthly: env.PRICE_MONTHLY_ILS || '39', yearly: env.PRICE_YEARLY_ILS || '390', google: env.PRICE_GOOGLE_ILS || '290' },
  // A customer who hasn't paid builds the site first; an unpaid preview site is deleted after this many days.
  preview: { days: env.PREVIEW_DAYS || '7' },
  // Launch offer ("300 ₪ instead of 500") for the first N paying customers; the homepage shows how many are left.
  promo: { spots: env.LAUNCH_SPOTS || '10' },
  eurToUsd: Number(env.EUR_TO_USD || 1.17),
  domainMarkupIls: Number(env.DOMAIN_MARKUP_ILS || 40),
  usdToIls: Number(env.USD_TO_ILS || 3.7),
  // Only numbers the admin approved (after payment) can use the bot.
  requireApproval: (env.REQUIRE_APPROVAL || 'true') === 'true',
  enableSimulator: (env.ENABLE_SIMULATOR || 'true') === 'true',
};

export const sitesDir = () => path.join(config.dataDir, 'sites');

/** The address a site is reachable at before it has its own domain. */
export function siteUrl(site) {
  if (site.domain && site.domain_status === 'active') return `https://${site.domain}`;
  if (config.baseDomain === 'localhost') return `${config.publicUrl}/s/${site.slug}/`;
  return `https://${site.slug}.${config.baseDomain}`;
}

/**
 * Keys the admin can set from the /admin/settings page. Values saved there (in the DB)
 * override the .env values, so the owner never has to edit files on the server.
 */
export const EDITABLE = [
  { key: 'whatsapp.token', label: 'WhatsApp access token', secret: true },
  { key: 'whatsapp.phoneNumberId', label: 'WhatsApp Phone number ID' },
  { key: 'whatsapp.appSecret', label: 'Meta App secret', secret: true },
  { key: 'admin.whatsapp', label: 'המספר שלך לקבלת התראות (למשל 972501234567)' },
  { key: 'brand.name', label: 'שם השירות שלך (מופיע בתחתית כל אתר: "נבנה עם ...")' },
  { key: 'brand.whatsapp', label: 'מספר וואטסאפ לקישור בתחתית האתרים (ריק = המספר שלך לקבלת התראות)' },
  { key: 'brand.legalName', label: 'פרטים משפטיים של SiteUp: שם בעל העסק / החברה (מופיע בתקנון ובמדיניות הפרטיות)' },
  { key: 'brand.taxId', label: 'מספר עוסק / ח.פ. של SiteUp' },
  { key: 'brand.address', label: 'כתובת העסק של SiteUp' },
  { key: 'brand.email', label: 'אימייל לפניות (פרטיות, נגישות, ביטולים)' },
  { key: 'brand.bitUrl', label: 'תשלום בביט: קישור הביט שלך (https://...) או מספר הטלפון של הביט. לקוח חדש שרוצה לרכוש יקבל אותו' },
  { key: 'ai.apiKey', label: 'Anthropic API key (כתיבת תוכן לאתרים)', secret: true },
  { key: 'gemini.apiKey', label: 'Gemini API key (תמונות AI - Nano Banana, מ-aistudio.google.com/apikey)', secret: true },
  { key: 'gemini.model', label: 'דגם תמונות Gemini (ריק = gemini-nano-banana-2.1)' },
  { key: 'gemini.transcribeModel', label: 'דגם Gemini לתמלול הודעות קוליות של לידים (ריק = gemini-flash-latest)' },
  { key: 'pixabay.apiKey', label: 'Pixabay API key (תמונות מקצועיות לפי תחום העסק, חינם)', secret: true },
  { key: 'pexels.apiKey', label: 'Pexels API key (תמונות מקצועיות לפי תחום העסק, חינם)', secret: true },
  { key: 'photoroom.apiKey', label: 'Photoroom API key (עריכת תמונות מקצועית)', secret: true },
  { key: 'photoroom.studio', label: 'רקע סטודיו AI (true/false, דורש Plus plan)' },
  { key: 'paypal.clientId', label: '🛍️ חנות Trendsloop: PayPal Client ID (מ-developer.paypal.com, לשונית Live)' },
  { key: 'paypal.secret', label: '🛍️ חנות Trendsloop: PayPal Secret', secret: true },
  { key: 'paypal.env', label: '🛍️ חנות Trendsloop: live = כסף אמיתי, sandbox = ניסיון (ריק = live)' },
  { key: 'trendsloop.bit', label: '🛍️ חנות Trendsloop: תשלום בביט ללקוחות בישראל. מספר הטלפון שמקבל את הכסף (0501234567) או קישור תשלום (https://...). ריק = בלי כפתור ביט' },
  { key: 'aliexpress.appKey', label: '🛍️ חנות Trendsloop: AliExpress App Key (מ-openservice.aliexpress.com, אפליקציה מסוג Dropshipping)' },
  { key: 'aliexpress.secret', label: '🛍️ חנות Trendsloop: AliExpress App Secret', secret: true },
  { key: 'server.domain', label: 'הדומיין הראשי של SiteUp (למשל siteup.co.il). כל אתר יקבל כתובת <שם>.הדומיין. לפני השמירה צריך רשומות A ל-@ ול-* שמצביעות על השרת' },
  { key: 'home.sites', label: 'אתרי לקוחות שיוצגו באתר של SiteUp ב"אתרים שבנינו" (שמות האתרים מהכתובת, מופרדים בפסיק, למשל amil-klkrim). אתרי הדוגמה מוצגים תמיד' },
  { key: 'server.ip', label: 'כתובת IP של השרת (לחיבור דומיינים; ריק = אוטומטי)' },
  { key: 'porkbun.apiKey', label: 'Porkbun API key', secret: true },
  { key: 'porkbun.secretKey', label: 'Porkbun secret key', secret: true },
  { key: 'pricing.setup', label: '💰 דמי הקמה ללקוח (₪). נרשם כהכנסה כשלוחצים "אשר תשלום" ליד לקוח (ריק = 300)' },
  { key: 'pricing.monthly', label: '💰 מנוי חודשי ללקוח (₪). נרשם כהכנסה חודשית מיום אישור התשלום עד "הפסיק לשלם" או חסימה (ריק = 39, 0 = לא לרשום)' },
  { key: 'pricing.yearly', label: '💰 מנוי שנתי מראש ללקוח (₪), במקום 12 תשלומים חודשיים (ריק = 390, 0 = לא להציע)' },
  { key: 'pricing.google', label: '💰 חבילת גוגל, חד פעמי (₪): הקמת פרופיל עסק בגוגל וקישור לביקורות (ריק = 290, 0 = לא להציע)' },
  { key: 'preview.days', label: '⏳ לקוח שעוד לא שילם בונה את האתר ורואה אותו. אחרי כמה ימים בלי תשלום האתר נמחק (המספר נשאר אצלך בלקוחות). ריק = 7' },
  { key: 'promo.spots', label: '🔥 מבצע ההשקה: לכמה לקוחות ראשונים (ריק = 10, 0 = להסתיר). בדף הבית מופיע "נשארו X מתוך 10 מקומות" רק אחרי 3 לקוחות משלמים, לפי הלקוחות שלחצת להם "אשר תשלום"' },
  { key: 'costs.anthropicAdminKey', label: '💰 Anthropic Admin API key (sk-ant-admin...) – החיוב האמיתי של Claude API מתעדכן לבד בלשונית העלויות', secret: true },
  { key: 'costs.metaAdAccount', label: '💰 מספר חשבון המודעות בפייסבוק (Ad account ID) – הוצאות הפרסום מתעדכנות לבד' },
  { key: 'costs.metaAdsToken', label: '💰 טוקן Meta עם הרשאת ads_read לחשבון המודעות (ריק = טוקן הוואטסאפ)', secret: true },
  { key: 'costs.hetznerToken', label: '💰 Hetzner Cloud API token (Read) – מחיר השרתים מתעדכן לבד', secret: true },
];

const envDefaults = Object.fromEntries(EDITABLE.map(({ key }) => [key, getPath(key)]));

function getPath(key) {
  const [a, b] = key.split('.');
  return config[a][b];
}

/** Applies saved settings ({ key: value }) on top of the .env defaults. Empty value = back to .env. */
export function applySettings(saved) {
  for (const { key } of EDITABLE) {
    const [a, b] = key.split('.');
    config[a][b] = saved[key] || envDefaults[key];
  }
  const domain = cleanDomain(config.server.domain);
  config.baseDomain = domain || envBase.baseDomain;
  config.publicUrl = domain ? `https://${domain}` : envBase.publicUrl;
  config.legacyDomains = [envBase.baseDomain].filter((d) => d && d !== 'localhost' && d !== config.baseDomain);
}

const envBase = { baseDomain: config.baseDomain, publicUrl: config.publicUrl };

/** "https://www.SiteUp.co.il/" -> "siteup.co.il" ('' if it doesn't look like a domain). */
export function cleanDomain(v) {
  const d = String(v || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : '';
}

/**
 * Which of our own hostnames is this? '' = the main (bare) host, a slug = <slug>.<our domain>,
 * null = not ours (a customer's own domain, or unknown). Also accepts the legacy domain(s).
 */
export function ourHost(host) {
  const h = String(host || '').toLowerCase().replace(/^www\./, '');
  for (const d of [config.baseDomain, ...config.legacyDomains]) {
    if (h === d) return '';
    if (h.endsWith(`.${d}`)) return h.slice(0, -d.length - 1);
  }
  return null;
}

export const getConfigValue = getPath;
