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
  porkbun: {
    apiKey: env.PORKBUN_API_KEY || '',
    secretKey: env.PORKBUN_SECRET_KEY || '',
  },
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
