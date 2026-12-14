'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function loadEngine() {
  const context = {
    window: {},
    document: {
      readyState: 'complete',
      addEventListener: () => {},
      querySelectorAll: () => [],
      body: {},
      createElementNS: () => ({ setAttribute() {}, appendChild() {}, animate: () => ({}) })
    },
    console,
    MutationObserver: class { observe() {} },
    performance: { now: () => 0 }
  };
  context.window = context;
  context.window.Reel = {};
  vm.createContext(context);
  vm.runInContext(read('apps/web/src/ecosystem.js'), context, { filename: 'ecosystem.js' });
  return context.Reel.ecosystem;
}

test('weather mapping: shelter in rain, shiver in snow, slow in fog, regrowth in rain', () => {
  const eco = loadEngine();
  const rain = eco.stateForWeather('rain', 3);
  assert.equal(rain.shelter, true);
  assert.ok(rain.regrowMul > 2);
  const thunder = eco.stateForWeather('thunder', 3);
  assert.equal(thunder.startle, true);
  assert.equal(eco.stateForWeather('thunder', 1).startle, false);
  const snow = eco.stateForWeather('snow', 2);
  assert.equal(snow.shiver, true);
  assert.ok(snow.speedMul < 1);
  const fog = eco.stateForWeather('fog', 1);
  assert.ok(fog.speedMul < 0.7 && fog.rangeMul < 1);
  const clear = eco.stateForWeather('clear', 0);
  assert.equal(clear.shelter, false);
  assert.equal(clear.shiver, false);
});

test('species behaviour: lion rests and never grazes (friendly), herbivores graze', () => {
  const eco = loadEngine();
  assert.equal(eco.species['an-lion'].graze, false);
  assert.ok(eco.species['an-lion'].rest > 0.4);
  assert.equal(eco.species['an-elephant'].graze, true);
  assert.equal(eco.species['an-zebra'].drink, true);
  assert.ok(eco.species['an-warthog'].speed > eco.species['an-elephant'].speed);
});

test('engine binds walkers and flora, reacts to pointer, respects reduced motion', () => {
  const src = read('apps/web/src/ecosystem.js');
  assert.match(src, /querySelectorAll\('\.wild-walk'\)/);
  assert.match(src, /querySelectorAll\('\.eco-flora \.plant-inner'\)/);
  assert.match(src, /scene\.classList\.add\('eco-live'\)/);
  assert.match(src, /eco-grazing/);
  assert.match(src, /eco-drinking/);
  assert.match(src, /eco-looking/);
  assert.match(src, /eco-yawning/);
  assert.match(src, /spawnRipple/);
  assert.match(src, /burst\('heart'/);
  assert.match(src, /addEventListener\('pointermove'/);
  assert.match(src, /addEventListener\('pointerdown'/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /new MutationObserver/);
  const shell = read('apps/web/app-shell.html');
  assert.match(shell, /src\/ecosystem\.js/);
});

test('ecosystem CSS: JS-driven walk, paused legs when still, graze/drink/yawn keyframes', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.day-scene\.eco-live \.wild-walk \{ animation: none; \}/);
  assert.match(css, /\.wild-walk\.eco-still \.leg[^{]*\{ animation-play-state: paused; \}/);
  assert.match(css, /@keyframes ecoGrazeNeck/);
  assert.match(css, /@keyframes ecoDrinkNeck/);
  assert.match(css, /@keyframes ecoYawn/);
  assert.match(css, /@keyframes ecoHop/);
  assert.match(css, /@keyframes ecoShiver/);
  assert.match(css, /\.plant-inner \{ transform-box: fill-box; transform-origin: 50% 100%;/);
  assert.match(css, /\.an-buffalo\.eco-headup \.an-drink/);
  assert.match(css, /\.bf-home \{ transition: transform/);
});
