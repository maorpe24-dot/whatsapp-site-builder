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
