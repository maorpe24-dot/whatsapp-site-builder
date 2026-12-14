// Hebrew → Latin transliteration, good enough for readable subdomains.
const HE = {
  'א': 'a', 'ב': 'b', 'ג': 'g', 'ד': 'd', 'ה': 'h', 'ו': 'v', 'ז': 'z', 'ח': 'ch', 'ט': 't',
  'י': 'y', 'כ': 'k', 'ך': 'ch', 'ל': 'l', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n', 'ס': 's',
  'ע': 'a', 'פ': 'p', 'ף': 'f', 'צ': 'tz', 'ץ': 'tz', 'ק': 'k', 'ר': 'r', 'ש': 'sh', 'ת': 't',
};

const isHe = (c) => c in HE;

export function slugify(text) {
  const chars = [...String(text || '').toLowerCase()];
  const latin = chars.map((c, i) => {
    const prevHe = isHe(chars[i - 1] || ' ');
    const nextHe = isHe(chars[i + 1] || ' ');
    // Inside a word, vav/yod are usually vowels; a final he is usually "a".
    if (c === 'ו' && prevHe) return 'o';
    if (c === 'י' && prevHe) return 'i';
    if (c === 'ה' && prevHe && !nextHe) return 'a';
    return HE[c] ?? c;
  }).join('');
  return latin
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '') || 'biz';
}

export function uniqueSlug(text, isTaken) {
  const base = slugify(text);
  if (!isTaken(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const s = `${base}-${i}`;
    if (!isTaken(s)) return s;
  }
  return `${base}-${Date.now()}`;
}

/** Normalises what a user types ("www.Pizza-Moshe.com ") into a bare domain, or null. */
export function normalizeDomain(input) {
  let d = String(input || '').trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(d)) return null;
  return d;
}

// Addresses customers can't take: our own hosts, mail/DNS names and the homepage demo sites.
const RESERVED = new Set(['www', 'admin', 'api', 'app', 'mail', 'email', 'smtp', 'imap', 'pop', 'ftp', 'ns1', 'ns2', 'dns',
  'webmail', 'cpanel', 'siteup', 'help', 'support', 'status', 'blog', 'shop', 'store', 'login', 'edit', 'setup', 'static',
  'cdn', 'assets', 'img', 'home', 'test', 'dev', 'staging', 'webhook', 'caddy', 'billing', 'pay', 'payment', 'secure']);

/**
 * What the customer typed as a new site address ("pizza-moshe", "https://Pizza.siteup.co.il", or Hebrew
 * "פיצה משה") -> { slug } or { error } with a Hebrew reason. Uniqueness is checked by the caller.
 */
export function parseSlug(input, baseDomains = []) {
  let s = String(input || '').trim().toLowerCase().replace(/^["'“”״]+|["'“”״.!]+$/g, '');
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  for (const d of baseDomains) if (d && s.endsWith(`.${d}`)) s = s.slice(0, -d.length - 1);
  if (/[֐-׿]/.test(s)) s = slugify(s); // Hebrew -> Latin letters, like the address we built first
  else s = s.replace(/[\s_.]+/g, '-');
  if (!s) return { error: 'לא כתבת כתובת.' };
  if (/[^a-z0-9-]/.test(s)) return { error: 'בכתובת אפשר להשתמש רק באותיות באנגלית, מספרים ומקף (-).' };
  s = s.replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
  if (s.length < 3) return { error: 'הכתובת קצרה מדי. צריך לפחות 3 תווים.' };
  if (s.length > 40) return { error: 'הכתובת ארוכה מדי. עד 40 תווים.' };
  if (RESERVED.has(s) || s.startsWith('demo') || s.startsWith('xn--')) return { error: 'הכתובת הזו שמורה. נסה כתובת אחרת.' };
  return { slug: s };
}
