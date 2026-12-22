import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sitebot-home-'));
const { homeWithHowItWorks } = await import('../src/demos.js');
const home = fs.readFileSync(new URL('../assets/home/index.html', import.meta.url), 'utf8');

test('homepage gets the "how it works" video right after the about section, once', () => {
  const html = homeWithHowItWorks(home);
  assert.equal(html.match(/id="how"/g).length, 1);
  assert.ok(html.indexOf('id="about"') < html.indexOf('id="how"') && html.indexOf('id="how"') < html.indexOf('id="services"'));
  assert.match(html, /<video id="howVid" src="\/home\/img\/how-it-works\.mp4"/);
  assert.match(html, /<a href="#how">איך זה עובד<\/a>/);
  assert.equal(homeWithHowItWorks(html), html);
  for (const f of ['how-it-works.mp4', 'how-it-works.jpg']) assert.ok(fs.existsSync(new URL(`../assets/home/img/${f}`, import.meta.url)), f);
});

test('launch offer: spots left = 10 minus customers whose payment was confirmed (not the owner)', async () => {
  const { launchSpots, homeWithLaunchOffer } = await import('../src/launch.js');
  const { config } = await import('../src/config.js');
  const costs = await import('../src/costs.js');
  (await import('../src/db.js')).openDb(':memory:');
  config.admin.whatsapp = '972500000000';
  assert.deepEqual(launchSpots(), { total: 10, taken: 0, left: 10 });
  costs.recordCustomerIncome('972501111111', 'א');
  costs.recordCustomerIncome('972501111111', 'א'); // same customer twice counts once
  costs.recordCustomerIncome('972502222222', 'ב');
  costs.recordCustomerIncome('972500000000', 'owner test');
  assert.deepEqual(launchSpots(), { total: 10, taken: 2, left: 8 });

  // Fewer than 3 paying customers: the offer shows without the counter.
  const early = homeWithLaunchOffer(home);
  assert.match(early, /class="launch"/);
  assert.doesNotMatch(early, /נשארו|class="launch-meter"/);
  costs.recordCustomerIncome('972503333333', 'ג');

  const html = homeWithLaunchOffer(home);
  assert.match(html, /נשארו 7 מתוך 10 מקומות/);
  assert.match(html, /הקמת אתר ב-<b>300 ₪<\/b> <s>500 ₪<\/s>/);
  assert.ok(html.indexOf('class="launch"') < html.indexOf('<div class="ctas">'));
  assert.equal(html.match(/id="stickyWa"/g).length, 1);
  assert.match(html, /class="sticky-wa"[\s\S]*href="https:\/\/wa\.me\/972552669264\?text=/);
  assert.equal(homeWithLaunchOffer(html), html);

  // No spots left (or offer turned off): no counter, the sticky button stays.
  const full = homeWithLaunchOffer(home, { total: 10, taken: 10, left: 0 });
  assert.doesNotMatch(full, /class="launch"|נשארו/);
  assert.match(full, /id="stickyWa"/);
  config.promo.spots = '0';
  assert.equal(launchSpots().left, 0);
  config.promo.spots = '10';
});

test('live hero: the bot-chat demo + one big WhatsApp button at the top, "how it works" folded in, once', async () => {
  const { homeWithLiveHero } = await import('../src/hero.js');
  const { homeWithLaunchOffer } = await import('../src/launch.js');
  const html = homeWithLiveHero(homeWithHowItWorks(home));
  assert.equal(html.match(/<header class="hero/g).length, 1);
  assert.match(html, /<header class="hero live" id="how">/);
  assert.equal(html.match(/how-it-works\.mp4/g).length, 1); // the reel is in the hero, not shown twice
  assert.doesNotMatch(html, /<section id="how"|id="promo"/);
  assert.ok(html.indexOf('id="liveDemo"') < html.indexOf('class="btn-wa"') && html.indexOf('class="btn-wa"') < html.indexOf('<main'));
  assert.match(html, /class="btn-wa" href="https:\/\/wa\.me\/972552669264\?text=/);
  assert.match(html, /<div class="facts">[\s\S]*055-2669264[\s\S]*<\/header>/);
  assert.equal(homeWithLiveHero(html), html);
  // The launch offer goes under the button (the button stays near the top on phones), sticky bar still added.
  const withOffer = homeWithLaunchOffer(html, { total: 10, taken: 3, left: 7 });
  assert.ok(withOffer.indexOf('class="btn-wa"') < withOffer.indexOf('class="launch"'));
  assert.doesNotMatch(withOffer, /<!--launch-->/);
  assert.match(withOffer, /id="stickyWa"/);
});
