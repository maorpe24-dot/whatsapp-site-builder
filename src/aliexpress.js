import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

/**
 * AliExpress Open Platform, dropshipping: everything about a product by its number, the official way.
 * Needs an App Key and Secret (settings) and one sign-in by the owner. We only read products and shipping; no orders are placed.
 */
const GATE = 'https://api-sg.aliexpress.com';
const file = () => path.join(config.dataDir, 'aliexpress-token.json');
export const callbackUrl = () => `${config.publicUrl}/admin/trendsloop/aliexpress/callback`;
export const hasKeys = () => !!(config.aliexpress.appKey && config.aliexpress.secret);

/** HMAC-SHA256 over the sorted parameters; system calls put their path in front. */
export function sign(params, secret, apiPath = '') {
  const text = apiPath + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return crypto.createHmac('sha256', secret).update(text, 'utf8').digest('hex').toUpperCase();
}
async function send(url, params, apiPath, get) {
  const all = { ...params, app_key: String(config.aliexpress.appKey).trim(), timestamp: String(Date.now()), sign_method: 'sha256' };
  all.sign = sign(all, String(config.aliexpress.secret).trim(), apiPath);
  const res = await get(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: new URLSearchParams(all).toString(), signal: AbortSignal.timeout(30_000) });
  const d = await res.json().catch(() => null);
  const e = d?.error_response || (d?.code && String(d.code) !== '0' ? d : null);
  if (!d || e) throw Object.assign(new Error(`aliexpress ${e?.code || res.status}: ${e?.msg || e?.message || e?.sub_msg || ''}`), { code: String(e?.code || res.status) });
  return d;
}

// ---------- the owner's sign-in ----------
export const authUrl = () => `${GATE}/oauth/authorize?${new URLSearchParams({ response_type: 'code', force_auth: 'true', redirect_uri: callbackUrl(), client_id: String(config.aliexpress.appKey).trim() })}`;
const readToken = () => { try { const t = JSON.parse(fs.readFileSync(file(), 'utf8')); return t.key === String(config.aliexpress.appKey).trim() ? t : null; } catch { return null; } };
function keepToken(d) {
  if (!d.access_token) throw new Error('aliexpress: no token');
  const until = (sec, abs) => (Number(abs) > Date.now() ? Number(abs) : Date.now() + Number(sec || 0) * 1000);
  const t = { key: String(config.aliexpress.appKey).trim(), access: d.access_token, refresh: d.refresh_token || '', until: until(d.expires_in, d.expire_time), refreshUntil: until(d.refresh_expires_in, d.refresh_token_valid_time) };
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(t), { mode: 0o600 });
  return t;
}
export const connect = async (code, get = fetch) => keepToken(await send(`${GATE}/rest/auth/token/create`, { code }, '/auth/token/create', get));
export const connection = () => { const t = hasKeys() && readToken(); return t && Math.max(t.until, t.refresh ? t.refreshUntil : 0) > Date.now() ? { until: Math.max(t.until, t.refreshUntil) } : null; };
async function access(get) {
  const t = readToken();
  if (!t) throw Object.assign(new Error('aliexpress: not connected'), { code: 'login' });
  if (t.until - Date.now() > 12 * 3600e3) return t.access;
  if (t.refresh && t.refreshUntil > Date.now()) {
    try { return keepToken(await send(`${GATE}/rest/auth/token/refresh`, { refresh_token: t.refresh }, '/auth/token/refresh', get)).access; } catch (e) { console.error('aliexpress refresh', e.message); }
  }
  if (t.until > Date.now()) return t.access;
  throw Object.assign(new Error('aliexpress: sign-in expired'), { code: 'login' });
}
const call = async (method, params, get) => send(`${GATE}/sync`, { method, access_token: await access(get), ...params }, '', get);

// ---------- products ----------
/** Lists arrive as { x_d_t_o: [...] } or as a plain array. */
const list = (o) => (Array.isArray(o) ? o : o && typeof o === 'object' ? Object.values(o).find(Array.isArray) || [] : []);
const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return String(v ?? '').trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null; };

/** Cheapest delivery in USD, or null when it can't be sent there or the answer isn't clear. The field says "cent" but holds dollars; the printed price confirms it. */
async function shipping(id, sku, country, get) {
  const d = await call('aliexpress.ds.freight.query', { queryDeliveryReq: JSON.stringify({ quantity: '1', shipToCountry: country, productId: id, selectedSkuId: sku, language: 'en_US', locale: 'en_US', currency: 'USD' }) }, get);
  const r = d.aliexpress_ds_freight_query_response?.result || {};
  const fees = list(r.delivery_options).map((o) => {
    if (o.free_shipping === true || o.free_shipping === 'true') return 0;
    if (o.shipping_fee_currency && o.shipping_fee_currency !== 'USD') return null;
    const fee = num(o.shipping_fee_cent), shown = num(String(o.shipping_fee_format || '').replace(/[^\d.]/g, ''));
    return shown ?? fee;
  }).filter((f) => f !== null);
  return fees.length ? Math.min(...fees) : null;
}

/**
 * Everything we need to list the product. Costs are USD, shipping included, and high enough for both countries.
 * noShip: countries it can't be sent to (or where we couldn't tell).
 */
export async function getProduct(id, countries = ['IL', 'US'], get = fetch) {
  const seen = {};
  for (const c of countries) {
    try {
      const d = await call('aliexpress.ds.product.get', { product_id: id, ship_to_country: c, target_currency: 'USD', target_language: 'en' }, get);
      const r = d.aliexpress_ds_product_get_response?.result;
      if (r && list(r.ae_item_sku_info_dtos).length) seen[c] = r;
    } catch (e) { if (['login', 'IllegalAccessToken', 'InsufficientPermission', 'IncompleteSignature', 'InvalidAppKey'].includes(e.code)) throw e; console.error(`aliexpress ${id} ${c}`, e.message); }
  }
  const main = seen[countries.find((c) => seen[c])];
  if (!main) return null;
  const skus = new Map(), names = [], noShip = countries.filter((c) => !seen[c]);
  for (const [c, r] of Object.entries(seen)) {
    const skuOf = list(r.ae_item_sku_info_dtos).map((s) => {
      const props = list(s.ae_sku_property_dtos).filter((p) => !/^ships? from$/i.test(p.sku_property_name || ''));
      return { id: String(s.sku_id || s.id || ''), price: num(s.offer_sale_price) || num(s.sku_price), usd: !s.currency_code || s.currency_code === 'USD', stock: num(s.sku_available_stock ?? s.ipm_sku_stock) ?? (s.sku_stock === false || s.sku_stock === 'false' ? 0 : 1), props };
    }).filter((s) => s.price && s.usd && s.stock > 0);
    if (!skuOf.length) { noShip.push(c); continue; }
    const dear = skuOf.reduce((a, b) => (b.price > a.price ? b : a));
    const fee = await shipping(id, dear.id, c, get).catch((e) => { console.error(`aliexpress shipping ${id} ${c}`, e.message); return null; });
    if (fee === null) noShip.push(c);
    for (const s of skuOf) {
      for (const p of s.props) if (!names.includes(p.sku_property_name)) names.push(p.sku_property_name);
      const picks = Object.fromEntries(s.props.map((p) => [p.sku_property_name, String(p.property_value_definition_name || p.sku_property_value || '').trim()]));
      const key = JSON.stringify(names.map((n) => picks[n] || '')), cost = s.price + (fee || 0), old = skus.get(key);
      skus.set(key, { picks, cost: Math.max(cost, old?.cost || 0) });
    }
  }
  if (!skus.size) return { soldOut: true };
  const rows = [...skus.values()].map((s) => ({ picks: names.map((n) => s.picks[n] || '-'), cost: s.cost }));
  return {
    id, title: main.ae_item_base_info_dto?.subject || '', noShip: [...new Set(noShip)],
    photos: String(main.ae_multimedia_info_dto?.image_urls || '').split(';').map((u) => u.trim().replace(/^(http:)?\/\//, 'https://')).filter(Boolean),
    facts: list(main.ae_item_properties).map((a) => `${a.attr_name}: ${a.attr_value}`).filter((x) => !/undefined|brand|origin/i.test(x)).slice(0, 25),
    groups: names.map((n, i) => ({ name: n, values: [...new Set(rows.map((r) => r.picks[i]))] })), rows,
  };
}
