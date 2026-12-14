'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('quick add button is a typed button bound natively in boot', () => {
  const shell = read('apps/web/app-shell.html');
  assert.match(shell, /id="topbar-quick-add"/);
  assert.match(shell, /type="button" id="topbar-quick-add"/);
  assert.doesNotMatch(shell, /topbar-quick-add[^>]*@click/);
  const app = read('apps/web/src/app.js');
  assert.match(app, /getElementById\('topbar-quick-add'\)/);
  assert.match(app, /quickBtn\.addEventListener\('click'/);
  assert.match(app, /toggleQuickAdd\(\) \{\s*this\.quickOpen = !this\.quickOpen;/);
});

test('topbar chrome is exempt from magnetic pull and press squish', () => {
  const magnetic = read('apps/web/src/magnetic.js');
  assert.match(magnetic, /closest\('\.topbar'\)/);
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.topbar \.btn-primary, \.topbar \.btn\.is-pressed,\s*\.topbar \.btn:hover:not\(:disabled\), \.topbar \.btn:active:not\(:disabled\) \{ transform: none; \}/);
});
