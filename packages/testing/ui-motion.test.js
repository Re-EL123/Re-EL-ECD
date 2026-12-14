'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('progress UI is loaded in the authenticated app', () => {
  const app = read('apps/web/app/index.html');
  assert.match(app, /src="\/src\/progress\.js\?v=202611336"/);
});

test('determinate progress reports value and time remaining', () => {
  const source = read('apps/web/src/progress.js');
  assert.match(source, /role="progressbar"/);
  assert.match(source, /aria-valuenow/);
  assert.match(source, /formatEta/);
  assert.match(source, /progress-fill'\)\.style\.width/);
  assert.match(source, /R\.progress = \{ start, update, stage, finish, fail \}/);
});

test('uploads and exports expose real determinate progress', () => {
  const utils = read('apps/web/src/utils.js');
  const app = read('apps/web/src/app.js');
  assert.match(utils, /function putWithProgress/);
  assert.match(utils, /xhr\.upload\.onprogress/);
  assert.match(utils, /Reel\.progress\.start\(\{ label: 'Uploading/);
  assert.match(utils, /Reel\.progress\.finish\(progressId/);
  assert.match(app, /Reel\.progress\.start\(\{ label: 'Preparing centre export'/);
  assert.match(app, /Reel\.progress\.stage\(progressId, 'Packaging ZIP', 72\)/);
});

test('skeletons match dashboard, table and text layouts', () => {
  const app = read('apps/web/src/app.js');
  const css = read('apps/web/assets/styles.css');
  assert.match(app, /skel-chart/);
  assert.match(app, /skel-table/);
  assert.match(app, /skel-avatar/);
  assert.match(app, /isTable/);
  assert.match(css, /\.skel-chart \{ height: 230px/);
  assert.match(css, /\.skel-row \{ display: grid/);
  assert.match(css, /@keyframes shimmer/);
});

test('rolling number counters preserve layout on live updates', () => {
  const anim = read('apps/web/src/anim.js');
  const app = read('apps/web/src/app.js');
  const css = read('apps/web/assets/styles.css');
  assert.match(anim, /function rollNumber\(el, nextText\)/);
  assert.match(anim, /roll-digit-track/);
  assert.match(anim, /countUp, rollNumber/);
  assert.match(app, /NUMBER_SELECTOR = '\.stat-value, \.kpi-mini-value, \.kpi-value'/);
  assert.match(app, /tagNumberNodes\(numberRoot\)/);
  assert.match(app, /rollChangedNumbers\(numberRoot, this\._previousNumbers/);
  assert.match(css, /\.roll-digit-track\.is-rolling \{ transform: translateY\(-1em\); \}/);
});

test('charts draw progressively and show hover crosshairs', () => {
  const app = read('apps/web/src/app.js');
  assert.match(app, /const reelCrosshairPlugin = \{/);
  assert.match(app, /afterDatasetsDraw\(chart, args, opts\)/);
  assert.match(app, /ctx\.setLineDash\(\[4, 5\]\)/);
  assert.match(app, /plugins: isRing \? \[\] : \[reelCrosshairPlugin\]/);
  assert.match(app, /interaction: \{ mode: 'index', intersect: false \}/);
  assert.match(app, /spec\.type === 'line'\s+\?[\s\S]*chartArea\.left/);
  assert.match(app, /chartArea\.bottom/);
  assert.match(app, /tooltip: \{[\s\S]*animation: \{ duration: 180 \}/);
});
