import dnsPromises from 'node:dns/promises';
import { config } from './config.js';

const API = 'https://api.porkbun.com/api/json/v3';
export const SUGGEST_TLDS = ['com', 'co', 'net', 'online'];

const auth = () => ({ apikey: config.porkbun.apiKey, secretapikey: config.porkbun.secretKey });
export const porkbunConfigured = () => !!(config.porkbun.apiKey && config.porkbun.secretKey);

async function call(path, body = {}) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...auth(), ...body }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status !== 'SUCCESS') throw new Error(`Porkbun ${path}: ${data.message || res.status}`);
  return data;
}

/** Customer-facing yearly price in ILS, rounded up to a "nice" number. */
export function priceIls(usd) {
  const raw = usd * config.usdToIls + config.domainMarkupIls;
  return Math.ceil(raw / 10) * 10 - 1; // e.g. 79, 89, 99
}

function parseResult(domain, r) {
  const avail = r?.avail === 'yes' || r?.avail === true || r?.available === true;
  const usd = Number(r?.price ?? r?.registrationPrice ?? r?.pricing?.registration);
  const premium = r?.premium === 'yes' || r?.premium === true;
  return { domain, available: avail && !premium, premium, costUsd: Number.isFinite(usd) ? usd : null };
}

// Demo mode (no API keys): deterministic fake answers so the flow can be tested.
function mockCheck(domain) {
  const taken = domain.length % 3 === 0 || domain.startsWith('test');
  return { domain, available: !taken, premium: false, costUsd: domain.endsWith('.com') ? 11.08 : 9.73, mock: true };
}

/** Checks several domains. Returns [{domain, available, costUsd, priceIls}]. */
export async function checkDomains(domains) {
  let results;
  if (!porkbunConfigured()) {
    results = domains.map(mockCheck);
  } else if (domains.length === 1) {
    const data = await call(`/domain/checkDomain/${domains[0]}`);
    results = [parseResult(domains[0], data.response)];
  } else {
    const data = await call('/domain/checkDomain', { domains });
    results = domains.map((d) => parseResult(d, data.domains?.[d]));
  }
  return results.map((r) => ({ ...r, priceIls: r.costUsd != null ? priceIls(r.costUsd) : null }));
}

/** Given "pizza moshe" or "pizzamoshe.com", returns domains worth checking. */
export function candidates(nameOrDomain, baseSlug) {
  const s = String(nameOrDomain || '').trim().toLowerCase();
  if (/\.[a-z]{2,}$/.test(s)) return [s];
  const label = (s.replace(/[^a-z0-9-]/g, '') || baseSlug.replace(/-/g, '')).slice(0, 50);
  return SUGGEST_TLDS.map((t) => `${label}.${t}`);
}

/** Our server's public IPv4: SERVER_IP, or read from an sslip.io base domain (162-55-51-97.sslip.io). */
export function serverIp() {
  if (config.server?.ip) return config.server.ip;
  const m = /^(\d{1,3})-(\d{1,3})-(\d{1,3})-(\d{1,3})\.sslip\.io$/.exec(config.baseDomain || '');
  return m ? m.slice(1).join('.') : '';
}

const API_ACCESS_HELP = 'ב-Porkbun צריך לאפשר API לדומיין: Account → API Access → "Opt In All Domains" (או בדומיין עצמו: Details → API Access → On).';

/** Points domain + www at our server in Porkbun DNS (removes the parking records Porkbun adds). */
export async function pointDns(domain, ip = serverIp()) {
  if (!ip) throw new Error('חסרה כתובת ה-IP של השרת (SERVER_IP)');
  try {
    const { records = [] } = await call(`/dns/retrieve/${domain}`);
    for (const r of records) {
      const host = r.name === domain ? '' : r.name.replace(`.${domain}`, '');
      if (['', 'www', '*'].includes(host) && ['A', 'AAAA', 'ALIAS', 'CNAME'].includes(r.type)) await call(`/dns/delete/${domain}/${r.id}`);
    }
    for (const name of ['', 'www']) await call(`/dns/create/${domain}`, { type: 'A', name, content: ip, ttl: '600' });
  } catch (e) {
    if (/API_ACCESS|api access/i.test(e.message)) throw new Error(`${e.message}. ${API_ACCESS_HELP}`);
    throw e;
  }
}

/** Does the domain (and www) already resolve to our server? */
export async function dnsStatus(domain, ip = serverIp(), resolve4 = dnsPromises.resolve4) {
  const look = async (h) => { try { return await resolve4(h); } catch { return []; } };
  const [root, www] = await Promise.all([look(domain), look(`www.${domain}`)]);
  return { root: root.includes(ip), www: www.includes(ip), rootIps: root, wwwIps: www, ip };
}

/** What the owner must set at their registrar to connect a domain they already own. */
export function dnsInstructions(domain, ip = serverIp()) {
  return `בהגדרות ה-DNS של ${domain} אצל החברה שבה הוא רשום (לדוגמה Domain The Net, LiveDNS, GoDaddy, Namecheap):\n1. רשומת A, שם: @ (או ריק), ערך: ${ip}\n2. רשומת A, שם: www, ערך: ${ip}\n3. למחוק רשומות A / CNAME / ALIAS ישנות של @ ושל www.\nהשינוי נקלט בדרך כלל תוך כמה דקות עד שעה.`;
}

/**
 * Registers a domain (1 year) and points it at our server. Only called from the admin panel,
 * because it spends real money from the Porkbun balance.
 */
export async function registerDomain(domain, costUsd, { dryRun = false } = {}) {
  if (!porkbunConfigured()) throw new Error('Porkbun API keys are not set');
  const cost = Math.round(costUsd * 100);
  const res = await call(`/domain/create/${domain}`, { cost, agreeToTerms: 'yes', ...(dryRun && { dryRun: true }) });
  if (!dryRun) {
    try { await pointDns(domain); } catch (e) { res.dnsError = e.message; }
  }
  return res;
}
