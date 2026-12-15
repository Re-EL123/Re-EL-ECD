'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function makeEl() {
  return {
    classList: { add() {}, remove() {}, contains: () => false },
    style: {}, hidden: true, innerHTML: '', children: [],
    setAttribute() {}, getAttribute: () => null,
    addEventListener() {}, appendChild(c) { this.children.push(c); },
    querySelector: () => makeEl(),
    querySelectorAll: () => []
  };
}

function loadConsent(options) {
  const opts = options || {};
  const storage = Object.assign({}, opts.storage || {});
  const timers = [];
  const appended = [];
  const analyticsCalls = [];
  const wiped = [];
  const context = {
    console,
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: (k) => { delete storage[k]; }
    },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    document: {
      readyState: 'complete',
      addEventListener: () => {},
      createElement: () => makeEl(),
      body: { appendChild: (el) => appended.push(el) }
    },
    Reel: {
      analytics: { setConsent: (v) => analyticsCalls.push(v) },
      offline: { wipe: () => wiped.push('wipe') }
    }
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('apps/web/src/cookie-consent.js'), context, { filename: 'cookie-consent.js' });
  const flush = () => { const pending = timers.splice(0); pending.forEach((fn) => fn()); };
  return { consent: context.ReelCookieConsent, flush, appended, storage, analyticsCalls, wiped };
}

test('no choice yet: banner shows, functional allowed by default (undecided)', () => {
  const env = loadConsent();
  assert.equal(env.consent.hasChoice(), false);
  assert.equal(env.consent.functionalAllowed(), true);
  env.flush();
  assert.equal(env.appended.length, 1);
  assert.equal(env.appended[0].hidden, false);
});

test('existing choice: banner does not reappear', () => {
  const env = loadConsent({
    storage: { 'reel.cookieConsent.v1': JSON.stringify({ v: 1, analytics: 'denied', functional: 'denied', ts: 1 }) }
  });
  assert.equal(env.consent.hasChoice(), true);
  assert.equal(env.consent.functionalAllowed(), false);
  assert.equal(env.consent.analyticsAllowed(), false);
  env.flush();
  assert.equal(env.appended.length, 0);
});

test('essential only: analytics denied, functional keys cleared, offline wiped', () => {
  const env = loadConsent({
    storage: {
      'reel.theme': 'dark', 'reel.density': 'compact',
      'reel.activeOrganisation': 'org-1', 'reel.sidebar': 'expanded', 'reel.voiceUri': 'x'
    }
  });
  env.consent.saveAndHide('denied', 'denied');
  assert.deepEqual(env.analyticsCalls, ['denied']);
  assert.equal(env.storage['reel.theme'], undefined);
  assert.equal(env.storage['reel.activeOrganisation'], undefined);
  assert.equal(env.wiped.length, 1);
  assert.equal(env.consent.functionalAllowed(), false);
  const saved = JSON.parse(env.storage['reel.cookieConsent.v1']);
  assert.equal(saved.analytics, 'denied');
  assert.equal(saved.functional, 'denied');
});

test('accept all: analytics granted, functional storage kept', () => {
  const env = loadConsent({ storage: { 'reel.theme': 'dark' } });
  env.consent.saveAndHide('granted', 'granted');
  assert.deepEqual(env.analyticsCalls, ['granted']);
  assert.equal(env.storage['reel.theme'], 'dark');
  assert.equal(env.wiped.length, 0);
  assert.equal(env.consent.analyticsAllowed(), true);
});

test('wiring: analytics banner yields, app gates preferences, both surfaces load the module', () => {
  const analytics = read('apps/web/src/analytics.js');
  assert.match(analytics, /if \(window\.ReelCookieConsent\) return;/);
  const app = read('apps/web/src/app.js');
  assert.ok((app.match(/ReelCookieConsent\.functionalAllowed\(\)/g) || []).length >= 5);
  const offline = read('apps/web/src/offline.js');
  assert.match(offline, /ReelCookieConsent\.functionalAllowed\(\)/);
  const shell = read('apps/web/app-shell.html');
  assert.match(shell, /src\/cookie-consent\.js/);
  const generator = read('scripts/generate-marketing-pages.mjs');
  assert.match(generator, /cookie-consent\.js/);
  assert.match(generator, /data-cookie-settings/);
  const pub = read('apps/web/src/views/public.js');
  assert.match(pub, /data-cookie-settings/);
  assert.doesNotMatch(pub, /from your browser or our consent banner/);
  assert.doesNotMatch(pub, /You can decline this in the consent banner\./);
});

test('banner markup offers Accept all, Essential only and Customise toggles', () => {
  const src = read('apps/web/src/cookie-consent.js');
  assert.match(src, /Accept all/);
  assert.match(src, /Essential only/);
  assert.match(src, /Customise/);
  assert.match(src, /prefRow\('analytics'/);
  assert.match(src, /prefRow\('functional'/);
  assert.match(src, /data-cookie-pref=\"\' \+ key \+ \'\"/);
  assert.match(src, /Always on/);
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.cookie-banner \{/);
  assert.match(css, /\.cookie-switch input:checked \+ \.cookie-switch-track/);
  const mkCss = read('apps/web/assets/marketing.css');
  assert.match(mkCss, /\.cookie-banner \{/);
});
