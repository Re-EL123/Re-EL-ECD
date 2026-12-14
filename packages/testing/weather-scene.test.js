'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('weather codes map to every scene kind with intensity', () => {
  const utils = read('apps/web/src/utils.js');
  assert.match(utils, /95: \['thunder', 2\]/);
  assert.match(utils, /65: \['rain', 3\]/);
  assert.match(utils, /75: \['snow', 3\]/);
  assert.match(utils, /48: \['fog', 2\]/);
  assert.match(utils, /55: \['drizzle', 3\]/);
  assert.match(utils, /3: \['cloudy', 3\]/);
  assert.match(utils, /0: \['clear', 0\]/);
  assert.match(utils, /wind_gusts_10m/);
  assert.match(utils, /precipitation/);
});

test('kindForCode grades intensity in a VM', () => {
  const context = {
    window: {}, document: {}, console,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: {}, location: { hostname: 'localhost' }
  };
  context.window = context;
  context.window.Reel = {};
  vm.createContext(context);
  vm.runInContext(read('apps/web/src/utils.js'), context, { filename: 'utils.js' });
  const kind = context.Reel.weather.kindForCode;
  const expectKind = (code, expectedKind, expectedIntensity) => {
    const got = kind(code);
    assert.equal(got.kind, expectedKind, 'code ' + code + ' kind');
    assert.equal(got.intensity, expectedIntensity, 'code ' + code + ' intensity');
  };
  expectKind(0, 'clear', 0);
  expectKind(2, 'cloudy', 2);
  expectKind(61, 'rain', 1);
  expectKind(65, 'rain', 3);
  expectKind(95, 'thunder', 2);
  expectKind(99, 'thunder', 3);
  expectKind(73, 'snow', 2);
  expectKind(45, 'fog', 1);
});

test('day scene carries weather kind, intensity and wind scaling', () => {
  const today = read('apps/web/src/views/today.js');
  assert.match(today, /data-weather="' \+ esc\(wxKind\)/);
  assert.match(today, /data-intensity="' \+ wxIntensity/);
  assert.match(today, /--wind-factor:/);
  assert.match(today, /--rain-dx:/);
  assert.match(today, /scene-rain-canvas/);
  assert.match(today, /scene-bolt-layer/);
  assert.match(today, /data-wind=/);
  assert.match(today, /scene-snow-layer/);
  assert.match(today, /scene-fog-layer/);
  assert.match(today, /scene-flash/);
  assert.match(today, /gusts/);
});

test('weather layers render per kind and intensity, reduced-motion safe', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.scene-rain-canvas, \.scene-snow-layer, \.scene-fog-layer, \.scene-flash, \.scene-bolt-layer \{[\s\S]*?display: none;/);
  assert.match(css, /\.scene-bolt-layer\.is-striking \{ display: block;/);
  assert.match(css, /\[data-weather="snow"\]\[data-intensity="1"\] \.scene-snow-layer/);
  assert.match(css, /\[data-weather="fog"\]\[data-intensity="2"\] \.scene-fog-layer/);
  assert.match(css, /@keyframes wxSnow/);
  assert.match(css, /@keyframes wxFog/);
  assert.match(css, /@keyframes wxFlash/);
  assert.match(css, /@keyframes wxSway/);
  assert.match(css, /data-weather="rain"\] \.scene-rain-canvas/);
  assert.match(css, /data-weather="snow"\] \.scene-snow-layer/);
  assert.match(css, /data-weather="fog"\] \.scene-fog-layer/);
  assert.match(css, /\.scene-flash\.is-flashing/);
  assert.match(css, /\.scene-flash\.is-distant/);
  assert.match(css, /@keyframes wxBolt/);
  assert.match(css, /calc\(88s \/ var\(--wind-factor, 1\)\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.scene-rain-canvas, \.scene-snow-layer/);
});

test('binder removes stale rain when weather is no longer rainy', () => {
  const src = read('apps/web/src/weather-scene.js');
  assert.match(src, /scene\.dataset\.wxkind === key/);
  assert.match(src, /kind \+ '\|' \+ intensity/);
  assert.match(src, /document\.createElement\('canvas'\)/);
  assert.match(src, /canvas\.remove\(\)/);
  assert.match(src, /nowKind/);
  assert.match(src, /attributeFilter: \['data-weather', 'data-intensity'\]/);
});

test('app binds the day scene on every render, not only via observer', () => {
  assert.match(read('apps/web/src/app.js'), /Reel\.weatherScene\.scan\(document\)/);
});

test('canvas rain profiles scale by kind and intensity in a VM', () => {
  const context = {
    window: {}, document: { readyState: 'complete', addEventListener: () => {}, body: null, querySelectorAll: () => [] },
    console, navigator: {}, location: { hostname: 'localhost' },
    MutationObserver: class { observe() {} },
    matchMedia: () => ({ matches: false })
  };
  context.window = context;
  context.window.Reel = {};
  context.addEventListener = () => {};
  vm.createContext(context);
  vm.runInContext(read('apps/web/src/weather-scene.js'), context, { filename: 'weather-scene.js' });
  const profile = context.Reel.weatherScene.rainProfile;
  assert.ok(profile('drizzle', 1).count < profile('rain', 1).count);
  assert.ok(profile('rain', 1).count < profile('rain', 2).count);
  assert.ok(profile('rain', 2).count < profile('rain', 3).count);
  assert.ok(profile('rain', 3).speed > profile('rain', 1).speed);
  assert.ok(profile('rain', 3).lenMax > profile('rain', 1).lenMax);
  assert.ok(profile('thunder', 3).count >= 300);
  const bolt = context.Reel.weatherScene.boltPath(400, 250, 200);
  assert.ok(bolt.main.split(' ').length >= 8);
  assert.ok(bolt.branches.length >= 1 && bolt.branches.length <= 3);
});
