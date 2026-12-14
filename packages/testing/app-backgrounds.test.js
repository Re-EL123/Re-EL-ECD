'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('authenticated app loads a dedicated background layer after the design system', () => {
  const html = read('apps/web/app/index.html');
  const stylesIndex = html.indexOf('/assets/styles.css?v=');
  const backgroundsIndex = html.indexOf('/assets/app-backgrounds.css?v=');
  assert.ok(stylesIndex > -1);
  assert.ok(backgroundsIndex > stylesIndex);
  assert.match(html, /\/assets\/app-backgrounds\.css\?v=202611344/);
});

test('app backgrounds use the four recoloured brand SVGs in low-contrast layers', () => {
  const css = read('apps/web/assets/app-backgrounds.css');
  for (const name of ['brand-wave.svg', 'brand-blob-scatter.svg', 'brand-layered-waves.svg', 'brand-blob-scene.svg']) {
    assert.ok(css.includes('/assets/backgrounds/' + name), name);
  }
  for (const selector of ['.content', '.auth-panel', '.signup-page-bg::before', '.legal-layout', '.gate-screen', '.page-head']) {
    assert.ok(css.includes(selector), selector);
  }
  assert.match(css, /mix-blend-mode: multiply/);
  assert.match(css, /mask-image: radial-gradient/);
  assert.match(css, /background: url\('\/assets\/backgrounds\/brand-wave\.svg'\) top center \/ 900px 600px repeat/);
  assert.ok(!css.includes('background-image: linear-gradient('));
  assert.match(css, /\[data-theme="dark"\]/);
  assert.match(css, /@media \(max-width: 640px\)/);
});

test('SafeGate screen opts into the app background layer', () => {
  const gate = read('apps/web/src/views/gate.js');
  assert.match(gate, /class="section gate-screen"/);
  assert.ok(!gate.includes('padding:32px 20px'));
});

test('app background assets are precached', () => {
  const precache = JSON.parse(read('apps/web/precache.json'));
  assert.ok(precache.includes('/assets/app-backgrounds.css?v=202611344'));
  for (const name of ['brand-wave.svg', 'brand-blob-scatter.svg', 'brand-layered-waves.svg', 'brand-blob-scene.svg']) {
    assert.ok(precache.includes('/assets/backgrounds/' + name), name);
  }
});
