'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('avatarGroup helper renders overlap, tones and a +N chip', () => {
  const src = read('apps/web/src/utils.js');
  assert.match(src, /function avatarGroupHtml\(items, opts\)/);
  assert.match(src, /Reel\.avatarGroup = avatarGroupHtml/);
  assert.match(src, /avatar-tone-/);
  assert.match(src, /avatar-more/);
  assert.match(src, /role="group"/);
});

test('avatar group hover spreads and lifts, reduced-motion safe', () => {
  const css = read('apps/web/assets/styles.css');
  assert.match(css, /\.avatar-group:hover \.avatar-group-item \+ \.avatar-group-item/);
  assert.match(css, /\.avatar-group-item:hover \.avatar \{ transform: translateY\(-3px\) scale\(1\.1\)/);
  assert.match(css, /\.avatar-group:focus-within/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.avatar-group-item:hover \.avatar/);
  assert.match(css, /\.guide-others:hover \.guide-other-avatar/);
});

test('avatar groups are used in classrooms, conversations and parent collectors', () => {
  assert.match(read('apps/web/src/views/settings.js'), /R\.avatarGroup\(children, \{ max: 6/);
  assert.match(read('apps/web/src/views/communications.js'), /R\.avatarGroup\(thread\.participants/);
  assert.match(read('apps/web/src/views/parent.js'), /R\.avatarGroup\(page\.collectors/);
});

test('avatarGroup renders names, tones and overflow in a VM', () => {
  const context = {
    window: {}, document: {}, console,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: {}, location: { hostname: 'localhost' }
  };
  context.window = context;
  context.window.Reel = {};
  vm.createContext(context);
  const src = read('apps/web/src/utils.js');
  // utils.js needs more browser APIs at load; fall back to evaluating only helpers if full load fails.
  let rendered = '';
  try {
    vm.runInContext(src, context, { filename: 'utils.js' });
    rendered = context.Reel.avatarGroup([
      { first_name: 'Ava', last_name: 'Botha' },
      { display_name: 'Sipho M', avatar_url: '/x.png' },
      { name: 'Zanele K' },
      { name: 'Pieter V' },
      { name: 'Lerato N' },
      { name: 'Fatima A' },
      { name: 'Extra One' }
    ], { max: 3, label: 'Test group' });
  } catch (error) {
    assert.fail('utils load failed in VM: ' + error.message);
  }
  assert.match(rendered, /avatar-group/);
  assert.match(rendered, /aria-label="Test group"/);
  assert.match(rendered, /avatar-tone-1/);
  assert.match(rendered, /AB/);
  assert.match(rendered, /avatar-more/);
  assert.match(rendered, />\+4</);
});
