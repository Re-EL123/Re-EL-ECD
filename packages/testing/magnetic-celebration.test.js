'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('magnetic buttons are loaded in the app and marketing shells', () => {
  const app = read('apps/web/app/index.html');
  const marketing = read('apps/web/index.html');
  assert.match(app, /src="\/src\/magnetic\.js\?v=202611343"/);
  assert.match(marketing, /src="\/src\/magnetic\.js\?v=202611343"/);
});

test('magnetic pull is subtle, pointer-only and reduced-motion safe', () => {
  const source = read('apps/web/src/magnetic.js');
  assert.match(source, /addEventListener\('pointermove'/);
  assert.match(source, /pointerType !== 'mouse'/);
  assert.match(source, /prefers-reduced-motion: reduce/);
  assert.match(source, /btn-primary/);
  assert.match(source, /RADIUS = 130/);
  assert.match(source, /MAX_PULL = 9/);
  assert.match(source, /--mx/);
  assert.match(source, /--my/);
});

test('celebration feedback includes confetti, mascot and gentle milestone shake', () => {
  const feedback = read('apps/web/src/feedback.js');
  assert.match(feedback, /function confetti\(anchor, amount\)/);
  assert.match(feedback, /function mascot\(anchor\)/);
  assert.match(feedback, /function gentleShake\(\)/);
  assert.match(feedback, /function celebrate\(kind, anchor\)/);
  assert.match(feedback, /cue\(milestone \? 'complete' : 'success', anchor\)/);
  assert.match(feedback, /confetti\(anchor, milestone \? 36 : 22\)/);
  assert.match(feedback, /if \(milestone\) gentleShake\(\)/);
  assert.match(feedback, /confetti, mascot, gentleShake, celebrate/);
});

test('major completions trigger celebration without blocking the action', () => {
  const app = read('apps/web/src/app.js');
  assert.match(app, /complete\|publish\|approve\|enrol\|submit\|paid\|reconcile\|generate/);
  assert.match(app, /Reel\.feedback\.celebrate\(milestone \? 'milestone' : 'task', document\.activeElement\)/);
  assert.match(app, /opts\.celebrate !== false/);
});

test('celebration styles stay decorative and honour reduced motion', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.btn-primary, \.mk-button, \.magnetic \{/);
  assert.match(css, /translate3d\(var\(--mx, 0px\), var\(--my, 0px\), 0\) scale\(var\(--press, 1\)\)/);
  assert.match(css, /@keyframes reelConfetti/);
  assert.match(css, /@keyframes reelMascot/);
  assert.match(css, /@keyframes reelGentleShake/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.magnetic \{ transform: none !important/);
});
