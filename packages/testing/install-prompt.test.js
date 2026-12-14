'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('an accessible installation banner uses native prompts with per-device fallbacks', () => {
  const source = read('apps/web/src/install-prompt.js');
  const html = read('apps/web/app/index.html');

  assert.match(html, /src="\/?src\/install-prompt\.js\?v=/);
  assert.match(source, /addEventListener\('beforeinstallprompt'/);
  assert.match(source, /event\.preventDefault\(\)/);
  assert.match(source, /prompt\.prompt\(\)/);
  assert.match(source, /prompt\.userChoice/);
  assert.match(source, /choice\.outcome === 'accepted'/);
  assert.match(source, /addEventListener\('appinstalled'/);
  assert.match(source, /matchMedia\('\(display-mode: standalone\)'\)/);
  assert.match(source, /matchMedia\('\(display-mode: fullscreen\)'\)/);
  assert.match(source, /matchMedia\('\(display-mode: minimal-ui\)'\)/);
  assert.match(source, /var nav = window\.navigator \|\| \{\};[\s\S]*Boolean\(nav\.standalone\)/);
  assert.match(source, /setAttribute\('role', 'dialog'\)/);
  assert.match(source, /aria-labelledby/);
  assert.match(source, /aria-live/);
  assert.match(source, /keydown/);
});

test('iPhone Safari and iPad Safari receive accurate Home Screen steps', () => {
  const source = read('apps/web/src/install-prompt.js');
  assert.match(source, /iPhone|iPod/);
  assert.match(source, /iPad/);
  assert.match(source, /MacIntel/);
  assert.match(source, /navigator\.maxTouchPoints/);
  assert.match(source, /Tap the Share button\./);
  assert.match(source, /Scroll if needed and tap Add to Home Screen\./);
  assert.match(source, /Tap Add\. Return to your Home Screen and open Re-EL ECD\./);
  assert.match(source, /Add to Home Screen/);
});

test('Android Chrome receives menu instructions and native installation can take over', () => {
  const source = read('apps/web/src/install-prompt.js');
  assert.match(source, /android/i);
  assert.match(source, /Choose Install app or Add to Home screen\./);
  assert.match(source, /Confirm Install or Add\./);
  assert.match(source, /Open the browser menu with the three dots\./);
});

test('desktop Chrome and Edge receive native and manual installation instructions', () => {
  const source = read('apps/web/src/install-prompt.js');
  assert.match(source, /Chrome/);
  assert.match(source, /CriOS|crios/);
  assert.match(source, /Edg/);
  assert.match(source, /EdgiOS|edgios/);
  assert.match(source, /Edge/);
  assert.match(source, /Use the install icon in the address bar, or open the browser menu\./);
  assert.match(source, /Apps, then Install this site as an app/);
  assert.match(source, /Install Re-EL ECD or Install app/);
});

test('PWA installation metadata includes Android and iOS requirements plus 192 and 512 icons', () => {
  const html = read('apps/web/app/index.html');
  const manifest = JSON.parse(read('apps/web/manifest.webmanifest'));
  assert.match(html, /rel="apple-touch-icon" sizes="180x180"/);
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /name="mobile-web-app-capable" content="yes"/);
  assert.match(html, /name="apple-mobile-web-app-title" content="Re-EL ECD"/);
  assert.match(html, /viewport-fit=cover/);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.id, '/');
  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.type === 'image/png'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.type === 'image/png'));
});

test('progressive fallbacks cover unsupported browsers and older operating systems', () => {
  const source = read('apps/web/src/install-prompt.js');
  const docs = read('docs/offline.md');
  assert.match(source, /Older Safari versions may not support web app installation\./);
  assert.match(source, /If it is not listed, this browser or OS version cannot install web apps\./);
  assert.match(source, /Nothing here can force an operating system to offer installation\./);
  assert.match(source, /catch \(error\) \{ return null; \}/);
  assert.match(source, /scheduleFallback/);
  assert.match(source, /modeForDevice/);
  assert.match(source, /STORAGE_KEY/);
  assert.match(source, /REMIND_AFTER_MS/);
  assert.match(docs, /Older macOS or Safari versions/);
  assert.match(docs, /Browser and OS restrictions/);
});

test('installation banner is responsive, safe-area aware and reduced-motion safe', () => {
  const styles = read('apps/web/assets/styles.css');
  assert.match(styles, /\.install-banner \{/);
  assert.match(styles, /env\(safe-area-inset-bottom/);
  assert.match(styles, /@media \(max-width: 560px\)[\s\S]*\.install-banner/);
  assert.match(styles, /@media \(max-width: 360px\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.install-banner \{ animation: none; \}/);
  assert.match(styles, /\.install-banner\[hidden\] \{ display: none !important; \}/);
});

function loadPrompt(options) {
  const opts = options || {};
  const storage = Object.assign({}, opts.storage || {});
  const timers = [];
  const appended = [];
  const makeEl = () => ({
    classList: { add() {}, remove() {}, contains: () => false },
    style: {}, hidden: true, innerHTML: '',
    setAttribute() {}, addEventListener() {}, appendChild() {}
  });
  const context = {
    console,
    navigator: {
      userAgent: opts.ua || 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      platform: 'Linux x86_64', maxTouchPoints: 0, standalone: Boolean(opts.standalone)
    },
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: (k) => { delete storage[k]; }
    },
    matchMedia: (q) => ({ matches: Boolean(opts.standalone) && q.includes('standalone') }),
    addEventListener: () => {},
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    document: {
      readyState: 'complete',
      addEventListener: () => {},
      createElement: () => makeEl(),
      querySelector: () => null,
      documentElement: { classList: { add() {}, remove() {} } },
      body: { appendChild: (el) => appended.push(el) }
    }
  };
  context.window = context;
  if (opts.session) context.ReelApp = { session: { user: { id: 'u1' } } };
  vm.createContext(context);
  vm.runInContext(read('apps/web/src/install-prompt.js'), context, { filename: 'install-prompt.js' });
  const flush = () => { for (let i = 0; i < 5 && timers.length; i += 1) { const pending = timers.splice(0); pending.forEach((fn) => fn()); } };
  return { prompt: context.ReelInstallPrompt, flush, appended, storage };
}

test('banner stays hidden before signup and without a session', () => {
  const env = loadPrompt();
  env.flush();
  assert.equal(env.appended.length, 0);
  assert.equal(env.prompt.eligible(), false);
});

test('banner appears right after signup when not installed', () => {
  const env = loadPrompt();
  env.prompt.noteSignup();
  env.flush();
  assert.equal(env.appended.length, 1);
  assert.equal(env.appended[0].hidden, false);
  assert.ok(Number(env.storage['reel.installPrompt.signedUpAt']) > 0);
});

test('banner never appears once installed (standalone launch remembers it)', () => {
  const env = loadPrompt({ standalone: true, session: true });
  assert.equal(env.storage['reel.installPrompt.installed'], '1');
  env.prompt.noteSignup();
  env.flush();
  assert.equal(env.appended.length, 0);
});

test('signed-up returning user with a session sees it; snoozed user does not until signup', () => {
  const future = String(Date.now() + 60 * 1000);
  const snoozed = loadPrompt({
    session: true,
    storage: { 'reel.installPrompt.signedUpAt': String(Date.now() - 1000), 'reel.installPrompt.dismissedUntil': future }
  });
  snoozed.flush();
  assert.equal(snoozed.appended.length, 0);
  snoozed.prompt.noteSignup();
  snoozed.flush();
  assert.equal(snoozed.appended.length, 1);

  const returning = loadPrompt({
    session: true,
    storage: { 'reel.installPrompt.signedUpAt': String(Date.now() - 1000) }
  });
  returning.flush();
  assert.equal(returning.appended.length, 1);

  // A signup recorded in an earlier visit does not bring the banner back
  // on the signed-out login screen: a live session (or a fresh signup) is
  // required.
  const signedOut = loadPrompt({
    storage: { 'reel.installPrompt.signedUpAt': String(Date.now() - 1000) }
  });
  signedOut.flush();
  assert.equal(signedOut.appended.length, 0);
  assert.equal(signedOut.prompt.eligible(), false);
});

test('app hooks the banner to signup success and session restore', () => {
  const app = read('apps/web/src/app.js');
  assert.match(app, /ReelInstallPrompt\.noteSignup\(\)/);
  assert.match(app, /ReelInstallPrompt\.maybeShow\(\)/);
  const source = read('apps/web/src/install-prompt.js');
  assert.match(source, /if \(eligible\(\)\) show\('native'\);/);
  assert.match(source, /function eligible\(\)/);
});
