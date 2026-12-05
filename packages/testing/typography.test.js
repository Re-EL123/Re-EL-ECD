'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function walk(dir, out = []) {
  for (const name of fs.readdirSync(path.join(root, dir))) {
    const rel = path.join(dir, name);
    const stat = fs.statSync(path.join(root, rel));
    if (stat.isDirectory()) { if (!['node_modules', 'vendor'].includes(name)) walk(rel, out); }
    else if (/\.(js|cjs|mjs|html|sql|md|css)$/.test(name)) out.push(rel);
  }
  return out;
}

test('no em dashes remain in shipped source or documentation', () => {
  const files = [
    ...walk('apps/web/src'), ...walk('apps/api/src'), ...walk('apps/api/tests'),
    ...walk('packages/testing'), ...walk('packages/database/migrations'), ...walk('docs'),
    'apps/web/index.html'
  ];
  const offenders = files.filter((file) => read(file).includes('\u2014'));
  assert.deepEqual(offenders, []);
});

test('stored legal copy is cleaned and the consent banner no longer covers side navigation', () => {
  const migration = read('packages/database/migrations/069_remove_em_dashes.sql');
  const css = read('apps/web/assets/styles.css');
  const publicView = read('apps/web/src/views/public.js');
  assert.match(migration, /regexp_replace\(title/);
  assert.match(migration, /regexp_replace\(sections::text/);
  assert.match(css, /\.analytics-banner \{[\s\S]*?right: 16px/);
  assert.match(publicView, /LEGAL_UPDATED = '5 December 2026'/);
});
