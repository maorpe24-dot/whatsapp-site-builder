import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'lightbox-test-'));
const { renderSite } = await import('../src/generator.js');

const site = (siteType, theme) => ({
  business: { name: 'עסק', phone: '0501234567', area: 'עכו', siteType },
  content: { theme, headline: 'h', tagline: 't', cta: 'c', about: 'a', services: [], primaryColor: '#0a84ff', accentColor: '#30d158' },
  photos: ['a.jpg', 'b.jpg', 'c.jpg'],
});

test('every design gets the tap-to-enlarge photo viewer', () => {
  for (const type of ['showcase', 'store']) {
    for (let t = 1; t <= 7; t++) {
      const html = renderSite(site(type, t));
      assert.match(html, /<div class="lb" id="lb" role="dialog" aria-modal="true"/, `${type} ${t}`);
      assert.match(html, /\.lb \{ position: fixed/, `${type} ${t}`);
      assert.equal(html.match(/id="lb"/g).length, 1, `${type} ${t}`);
    }
  }
});
