/**
 * The subscription plans a customer can pay for: monthly (the default) or a full year in advance
 * (12 months for the price of 10). The plan is kept on the customer (users.plan, empty = monthly).
 */
import { config } from './config.js';

const num = (v, def) => Number(v === '' || v == null ? def : v) || 0;

export const PLANS = {
  basic: { id: 'basic', name: 'מנוי חודשי', per: 'לחודש', months: 1, period: 'month', amount: () => num(config.pricing.monthly, 39) },
  yearly: { id: 'yearly', name: 'מנוי שנתי', per: 'לשנה', months: 12, period: 'year', amount: () => num(config.pricing.yearly, 390) },
};

/**
 * One-time add-on: we open the customer's Google Business Profile and give them a link to ask for reviews.
 * users.google: empty / 'wanted' (picked in the bot) / 'paid' / 'done' (review link sent).
 */
export const googlePrice = () => num(config.pricing.google, 290);

export const planOf = (u) => PLANS[u?.plan] || PLANS.basic;
/** The yearly plan is offered unless its price is set to 0 in the settings. */
export const yearlyOffered = () => PLANS.yearly.amount() > 0 && PLANS.basic.amount() > 0;
/** How many months of the monthly plan the yearly one saves ("חודשיים מתנה" = 2). */
export const monthsFree = () => Math.max(0, Math.floor(12 - PLANS.yearly.amount() / PLANS.basic.amount()));
export const freeText = () => ({ 0: '', 1: 'חודש מתנה', 2: 'חודשיים מתנה' }[monthsFree()] ?? `${monthsFree()} חודשים מתנה`);
