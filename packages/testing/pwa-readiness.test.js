'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('the app shell is registered as a PWA', () => {
  const html = read('apps/web/app/index.html');
  const boot = read('apps/web/src/boot.js');
  const manifest = JSON.parse(read('apps/web/manifest.webmanifest'));
  assert.match(html, /rel="manifest" href="\/?manifest\.webmanifest"/);
  assert.match(boot, /navigator\.serviceWorker\.register\('\/sw\.js'\)/);
  assert.equal(manifest.display, 'standalone');
});

test('the shell is precached for genuinely offline first loads', () => {
  const sw = read('apps/web/sw.js');
  const precache = JSON.parse(read('apps/web/precache.json'));
  assert.match(sw, /importScripts\('\/src\/offline-store\.js'\)/);
  assert.match(sw, /fetch\('\/precache\.json'/);
  assert.match(sw, /cache\.add\(url\)/);
  assert.ok(precache.length > 30);
  assert.ok(precache.includes('/index.html'));
  assert.ok(precache.some((url) => url.startsWith('/src/app.js?v=')));
  assert.ok(precache.some((url) => url.startsWith('/assets/styles.css?v=')));
});

test('offline data is opt-in, scoped and removable', () => {
  const store = read('apps/web/src/offline-store.js');
  const offline = read('apps/web/src/offline.js');
  const utils = read('apps/web/src/utils.js');
  const app = read('apps/web/src/app.js');
  const settings = read('apps/web/src/views/settings.js');
  const sw = read('apps/web/sw.js');

  assert.match(store, /const DB_NAME = 'reel-offline'/);
  assert.match(offline, /function scope\(\)/);
  assert.match(offline, /async function downloadPack\(id\)/);
  assert.match(offline, /async function wipe\(\)/);
  assert.match(utils, /Reel\.offline\.getCached\(path\)/);
  assert.match(app, /async toggleDataSaver\(\)/);
  assert.match(app, /async downloadOfflinePack\(id\)/);
  assert.match(app, /Reel\.offline\.wipe\(\)\.catch/);
  assert.match(settings, /Offline on this device/);
  assert.match(settings, /Data saver/);
  assert.match(sw, /dataSaver\(\)/);
  assert.match(sw, /data.type === 'dataSaver'/);
});

test('no offline pack queues money or permission-sensitive actions', () => {
  const offline = read('apps/web/src/offline.js');
  const paths = offline.match(/paths: \[[^\]]+\]/g) || [];
  assert.ok(paths.length >= 3);
  for (const path of paths) {
    assert.ok(!/pay|checkout|upgrade|invitation|billing/i.test(path), 'unsafe offline path: ' + path);
  }
});
