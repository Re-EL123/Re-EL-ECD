'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('mobile player gives the title its own row', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /"meta meta meta meta queue read close"/);
  assert.match(css, /"prev play next seek loop time time"/);
  assert.match(css, /\.np-title \{ font-size: \.82rem; white-space: normal;/);
  assert.match(css, /-webkit-line-clamp: 2/);
});

test('very narrow phones keep a fitting layout', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /@media \(max-width: 400px\)/);
  assert.match(css, /"prev play next seek seek time time"/);
  assert.match(css, /\.rhyme-now-playing \[data-np="loop"\] \{ display: none; \}/);
  assert.match(css, /\.rhyme-reader \{ width: 100%; max-height: calc\(100dvh/);
});

test('queue panel sits above the two-row mobile bar', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.rhyme-queue-panel \{[^}]*bottom: calc\(124px \+ env\(safe-area-inset-bottom, 0px\)\)/);
});
