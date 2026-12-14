'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('public tenant images carry download deterrents', () => {
  const view = read('apps/web/src/views/public.js');
  const css = read('apps/web/assets/styles.css');
  assert.match(view, /public-brand-logo protect-image/);
  assert.match(view, /className \|\| 'site-image'\) \+ ' protect-image'/);
  assert.match(view, /draggable="false" oncontextmenu="return false"/);
  assert.match(view, /site-gallery-image protect-image/);
  assert.match(css, /\.protect-image \{ -webkit-user-drag: none; user-select: none/);
  assert.match(css, /html\[data-content-mode="public"\]/);
});

test('the app uses a watermark and keyboard/contextmenu deterrents', () => {
  const protection = read('apps/web/src/content-protection.js');
  const app = read('apps/web/src/app.js');
  const html = read('apps/web/app/index.html');
  const css = read('apps/web/assets/styles.css');

  assert.match(html, /src="\/?src\/content-protection\.js/);
  assert.match(protection, /contextmenu.*onContextMenu|addEventListener\('contextmenu'/);
  assert.match(protection, /addEventListener\('dragstart'/);
  assert.match(protection, /key === 'PrintScreen'/);
  assert.match(protection, /'3', '4', '5', 's', 'S'/);
  assert.match(protection, /dataset\.contentMode/);
  assert.match(protection, /data-watermark/);
  assert.match(app, /Reel\.protect\.init\(\)/);
  assert.match(app, /syncContentProtection\(\)/);
  assert.match(app, /memberships\.find\(\(entry\)/);
  assert.match(app, /setWatermark\(org \|\| 'Re-EL ECD'\)/);
  assert.doesNotMatch(app, /setWatermark\(\[user && user\.email/);
  assert.match(css, /html\[data-watermark\]::after/);
  assert.match(css, /pointer-events: none/);
});

test('the protection module is honest about what it can and cannot do', () => {
  const protection = read('apps/web/src/content-protection.js');
  const css = read('apps/web/assets/styles.css');
  assert.match(protection, /cannot stop[\s\S]*?operating-system screen capture/);
  assert.match(css, /Not a security boundary/);
});
