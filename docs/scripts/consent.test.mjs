// The cookie choice's own logic (lib/consent.ts), without a browser: what is
// kept, under which key, and what Google's Consent Mode is told. The card that
// calls it (components/consent.tsx) is covered by e2e/analytics.spec.ts. The
// site and the dashboard keep their own copy of this file; they must stay the
// same below the header comment.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as c from '../lib/consent.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');

/** A window with storage, events and a cookie jar; head records added scripts. */
function fakeBrowser() {
  const store = new Map();
  const events = new EventTarget();
  const scripts = [];
  let cookies = [];
  globalThis.window = Object.assign(events, {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    location: { hostname: 'docs.coderhelm.com' },
  });
  globalThis.document = {
    get cookie() {
      return cookies.join('; ');
    },
    set cookie(v) {
      const [pair] = v.split(';');
      const name = pair.split('=')[0].trim();
      cookies = cookies.filter((x) => !x.startsWith(`${name}=`));
      if (!/expires=Thu, 01 Jan 1970/.test(v)) cookies.push(pair.trim());
    },
    querySelector: (sel) => scripts.find((s) => sel.includes(s.dataset.ga)) ?? null,
    createElement: () => ({ dataset: {} }),
    head: { appendChild: (s) => scripts.push(s) },
  };
  return { store, scripts, setCookies: (list) => (cookies = list) };
}

let b;
beforeEach(() => {
  b = fakeBrowser();
});

const consentCalls = () => window.dataLayer.map((a) => Array.from(a)).filter((a) => a[0] === 'consent').map((a) => [a[1], a[2]]);

test('before a choice nothing is kept, no tag is loaded and no cookie is set', () => {
  assert.equal(c.readChoice(), null);
  assert.equal(window.dataLayer, undefined);
  assert.equal(document.cookie, '');
  assert.equal(b.scripts.length, 0);
});

test('a choice is kept under the same key and version, and announced', () => {
  assert.equal(c.CONSENT_KEY, 'coderhelm.cookie-consent');
  const seen = [];
  window.addEventListener(c.CHANGE_EVENT, (e) => seen.push(e.detail));
  c.saveChoice('denied');
  assert.equal(c.readChoice(), 'denied');
  const kept = JSON.parse(b.store.get(c.CONSENT_KEY));
  assert.equal(kept.v, 1);
  assert.equal(kept.analytics, 'denied');
  c.saveChoice('granted');
  assert.equal(c.readChoice(), 'granted');
  assert.deepEqual(seen, ['denied', 'granted']);
});

test('a kept value of another shape counts as no choice', () => {
  b.store.set(c.CONSENT_KEY, JSON.stringify({ v: 2, analytics: 'granted' }));
  assert.equal(c.readChoice(), null);
  b.store.set(c.CONSENT_KEY, 'not json');
  assert.equal(c.readChoice(), null);
});

test('Cookie settings links fire the open event the card listens for', () => {
  let opened = 0;
  window.addEventListener(c.OPEN_EVENT, () => opened++);
  c.openCookieSettings();
  assert.equal(opened, 1);
});

test('Consent Mode v2: every storage denied by default, then analytics alone granted, and the tag loaded once', () => {
  c.grantAnalytics('G-TEST000001');
  c.grantAnalytics('G-TEST000001');
  const calls = consentCalls();
  assert.deepEqual(calls[0], [
    'default',
    {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied',
      functionality_storage: 'denied',
      personalization_storage: 'denied',
      security_storage: 'denied',
    },
  ]);
  assert.deepEqual(calls[1], ['update', { analytics_storage: 'granted' }]);
  assert.equal(b.scripts.length, 1);
  assert.equal(b.scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=G-TEST000001');
});

test('a withdrawal stops the tag and removes its cookies, leaving others', () => {
  c.grantAnalytics('G-TEST000001');
  b.setCookies(['_ga=GA1.1.1', '_ga_TEST000001=GS1.1', 'theme=dark']);
  c.denyAnalytics('G-TEST000001');
  assert.equal(window['ga-disable-G-TEST000001'], true);
  assert.deepEqual(consentCalls().at(-1), ['update', { analytics_storage: 'denied' }]);
  assert.equal(document.cookie, 'theme=dark');
});

test('the site, the docs and the dashboard run the same consent logic', () => {
  const body = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/^(\/\/.*\n)+/, '');
  const docs = body('docs/lib/consent.ts');
  assert.equal(body('src/lib/consent.ts'), docs);
  assert.equal(body('dashboard/src/lib/consent.ts'), docs);
});
