'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('animals are inlined with articulated limbs, not floating silhouettes', () => {
  const today = read('apps/web/src/views/today.js');
  assert.doesNotMatch(today, /use href="#an-/);
  for (const species of ['an-elephant', 'an-giraffe', 'an-zebra', 'an-springbok', 'an-lion', 'an-buffalo', 'an-rhino', 'an-warthog', 'an-ostrich']) {
    assert.match(today, new RegExp('class="animal ' + species + '"'));
  }
  // Four separately-drawn legs per animal, in diagonal gait phases.
  const legs = today.match(/class="leg leg-/g) || [];
  assert.equal(legs.length, 34);
  assert.match(today, /class="an-neck"/);
  assert.match(today, /class="an-trunk"/);
  assert.match(today, /class="an-earf"/);
  assert.match(today, /class="tail-sway"/);
  assert.match(today, /an-shadow" cx="0" cy="19"/);
});

test('each species carries its own colours and markings', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.an-giraffe \{ --body:#d9a03e;[^}]*--dark:#7c4d1c;/);
  assert.match(css, /\.an-zebra \{ --body:#f3eee1;[^}]*--dark:#2f2a22;/);
  assert.match(css, /\.an-elephant \{[^}]*--inner:#b98d84;/);
  assert.match(css, /\.an-lion \{[^}]*--mane:#77461d;/);
  const today = read('apps/web/src/views/today.js');
  assert.match(today, /af-stripe/); // zebra stripes
  assert.match(today, /af-tusk/); // elephant ivory
  assert.match(today, /af-horn/); // springbok horns
  assert.match(today, /af-mane/); // lion mane
});

test('limb animation is hip-origin swing with diagonal phase, reduced-motion safe', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /@keyframes legSwing/);
  assert.match(css, /\.leg \{ transform-box: fill-box; transform-origin: 50% 3%;/);
  assert.match(css, /\.leg-b \{ animation-delay: calc\(var\(--gait-dur/);
  assert.match(css, /@keyframes grazeNeck/);
  assert.match(css, /@keyframes pronk/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.leg, \.an-neck/s);
});

test('waterhole ecosystem: lake, residents and small life are all present', () => {
  const today = read('apps/web/src/views/today.js');
  assert.match(today, /class="scene-lake"/);
  assert.match(today, /id="lakeGrad"/);
  assert.match(today, /url\(#lakeGrad\)|lake-water/);
  for (const cls of ['an-hippo', 'an-croc', 'an-flamingo', 'an-duck', 'an-turtle', 'an-kingfisher', 'an-frog']) {
    assert.match(today, new RegExp('animal ' + cls + '[ "]'));
  }
  assert.match(today, /class="ripple-ring"/);
  assert.match(today, /class="dragonfly|dart-a/);
  assert.match(today, /class="butterfly bf-/);
  assert.match(today, /class="eagle-glide"/);
  assert.match(today, /class="weaver"/);
  assert.match(today, /cattail/);
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.lake-water \{ fill: url\(#lakeGrad\); \}/);
  assert.match(css, /@keyframes rippleOut/);
  assert.match(css, /@keyframes drinkBob/);
  assert.match(css, /@keyframes headDip/);
  assert.match(css, /@keyframes dabble/);
  assert.match(css, /\.an-warthog \.tail-sway \{ transform-origin: 55% 96%; \}/);
});

test('recent animals carry oversized identifying features readable at scene scale', () => {
  const today = read('apps/web/src/views/today.js');
  const css = read('apps/web/assets/styles.css');
  // Buffalo: thick crescent horns + pale boss + grey muzzle, bigger presence.
  assert.match(css, /\.af-hornl \{ fill: none; stroke: #e6dcc4; stroke-width: 3\.4;/);
  assert.match(today, /af-muzzle/);
  assert.match(today, /translate\(505 187\) scale\(1\.28\)/);
  // Rhino: two horns, funnel ear with light inner.
  assert.equal((today.match(/af-hornw/g) || []).length, 2);
  assert.match(today, /translate\(150 122\) scale\(0\.98\)/);
  // Warthog: snout disc, taller mane, grand tusks.
  assert.match(today, /af-snout/);
  assert.match(css, /\.an-warthog \.af-tusk \{ stroke-width: 2\.4; \}/);
  // Ostrich: filled head, white-tipped wing feathers, knobbly knees.
  assert.match(today, /af-headskin/);
  assert.match(today, /af-feather/);
  assert.match(today, /af-neckl2/);
  // Hippo smile + croc teeth and scutes.
  assert.match(today, /af-teeth/);
  assert.match(css, /\.af-headskin \{ fill: var\(--neck/);
  // Silhouette outlines for the newest species.
  assert.match(css, /\.an-buffalo \.af-body, \.an-rhino \.af-body[^}]*stroke: rgba\(28,22,16,\.30\); stroke-width: \.9;/);
});
