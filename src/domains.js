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

/**
 * Registers a domain and points it at our server. Only called from the admin panel,
 * because it spends real money from the Porkbun balance.
 */
export async function registerDomain(domain, costUsd, { dryRun = false } = {}) {
  if (!porkbunConfigured()) throw new Error('Porkbun API keys are not set');
  const cost = Math.round(costUsd * 100);
  const res = await call(`/domain/create/${domain}`, { cost, agreeToTerms: 'yes', dryRun });
  if (!dryRun && process.env.SERVER_IP) {
    for (const name of ['', 'www']) {
      await call(`/dns/create/${domain}`, { type: 'A', name, content: process.env.SERVER_IP, ttl: '600' }).catch((e) => console.error(e.message));
    }
  }
  return res;
}
