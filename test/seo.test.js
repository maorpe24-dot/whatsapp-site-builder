import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-seo-'));
process.env.MAIN_DOMAIN = 'siteup.co.il';
process.env.BRAND_NAME = 'SiteUp';

const { applySettings } = await import('../src/config.js');
applySettings({});
const { homeSeo, robotsTxt, sitemapXml, HOME_TITLE } = await import('../src/seo.js');
const { renderSite } = await import('../src/generator.js');

const site = (extra = {}) => ({
  slug: 'pizza', business: { name: 'פיצה משה', category: 'פיצרייה', area: 'עכו', phone: '050-1234567', siteType: 'showcase', ...extra },
  content: { theme: 1, headline: 'פיצה', tagline: 'הפיצה הכי טובה', about: 'פיצרייה משפחתית', primaryColor: '#c00', accentColor: '#0c0', sections: ['about', 'contact'] },
  photos: ['a.jpg', 'b.jpg'], updated_at: '2026-12-13 10:00:00',
});

test('homepage: one title, description, canonical, structured data and the FAQ section', () => {
  const home = fs.readFileSync(new URL('../assets/home/index.html', import.meta.url), 'utf8');
  const html = homeSeo(home);
  assert.equal(html.match(/<title>/g).length, 1);
  assert.match(html, new RegExp(`<title>${HOME_TITLE}</title>`));
  assert.equal(html.match(/name="description"/g).length, 1);
  assert.match(html, /<link rel="canonical" href="https:\/\/siteup\.co\.il\/">/);
  assert.match(html, /og:image" content="https:\/\/siteup\.co\.il\/home\/img\//);
  assert.match(html, /"@type":"FAQPage"/);
  assert.match(html, /<section id="faq"[\s\S]*<section id="contact"/);
  for (const m of html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m.replace(/<[^>]+>/g, ''));
});

test('robots.txt and sitemap.xml: private pages blocked, customer sites listed, demos left out', () => {
  assert.match(robotsTxt(), /Disallow: \/admin/);
  assert.match(robotsTxt(), /Sitemap: https:\/\/siteup\.co\.il\/sitemap\.xml/);
  const xml = sitemapXml([site(), { ...site({ demo: true }), slug: 'demo-x' }]);
  assert.match(xml, /<loc>https:\/\/siteup\.co\.il\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/pizza\.siteup\.co\.il\/<\/loc><lastmod>2026-12-13<\/lastmod>/);
  assert.doesNotMatch(xml, /demo-x/);
});

test('customer site: search title, canonical, LocalBusiness data, backlink; previews and demos not indexed', () => {
  const html = renderSite(site());
  assert.match(html, /<title>פיצה משה \| פיצרייה בעכו<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/pizza\.siteup\.co\.il\/">/);
  assert.match(html, /"@type":"LocalBusiness"/);
  assert.match(html, /"telephone":"\+972-501234567"/);
  assert.match(html, /נבנה עם <a href="https:\/\/siteup\.co\.il\/"/);
  assert.doesNotMatch(html, /noindex/);
  assert.match(renderSite(site(), { preview: true }), /noindex/);
  assert.match(renderSite(site({ demo: true })), /noindex/);
});
