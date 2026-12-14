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
  assert.match(today, /scene-rain-layer/);
  assert.match(today, /scene-snow-layer/);
  assert.match(today, /scene-fog-layer/);
  assert.match(today, /scene-flash/);
  assert.match(today, /gusts/);
});

test('weather layers render per kind and intensity, reduced-motion safe', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /@keyframes wxRain/);
  assert.match(css, /@keyframes wxSnow/);
  assert.match(css, /@keyframes wxFog/);
  assert.match(css, /@keyframes wxFlash/);
  assert.match(css, /@keyframes wxSway/);
  assert.match(css, /data-weather="rain"\] \.scene-rain-layer/);
  assert.match(css, /data-weather="snow"\] \.scene-snow-layer/);
  assert.match(css, /data-weather="fog"\] \.scene-fog-layer/);
  assert.match(css, /data-weather="thunder"\] \.scene-flash/);
  assert.match(css, /data-intensity="3"\] \.scene-rain-layer \{ opacity: 1/);
  assert.match(css, /calc\(88s \/ var\(--wind-factor, 1\)\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.scene-rain-layer, \.scene-snow-layer/);
});
