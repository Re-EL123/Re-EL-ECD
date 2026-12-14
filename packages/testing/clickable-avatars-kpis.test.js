'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('avatar helper renders links and person-sheet data', () => {
  const utils = read('apps/web/src/utils.js');
  assert.match(utils, /avatar-link/);
  assert.match(utils, /data-person-name=/);
  assert.match(utils, /data-person-sub=/);
  assert.match(utils, /itemHref/);
});

test('every avatar without a link opens a person card', () => {
  const feedback = read('apps/web/src/feedback.js');
  assert.match(feedback, /function openPerson\(el\)/);
  assert.match(feedback, /closest\('\.avatar\[data-person-name\]'\)/);
  assert.match(feedback, /el\.closest\('a\[href\], button, summary'\)/);
  assert.match(feedback, /View profile/);
});

test('KPI cards support links and are wired on Today, Platform, Staff, Admissions and Classrooms', () => {
  const utils = read('apps/web/src/utils.js');
  assert.match(utils, /stat-card-link/);
  assert.match(utils, /opts\.href \? '<span class="stat-go"/);
  assert.match(read('apps/web/src/views/today.js'), /label: 'Enrolled learners'[^}]*href: '#\/app\/learners'/);
  assert.match(read('apps/web/src/views/today.js'), /label: 'Outstanding fees'[^}]*href: '#\/app\/finance'/);
  assert.match(read('apps/web/src/views/platform.js'), /label: 'Organisations'[^}]*href: '#\/platform\/organisations'/);
  assert.match(read('apps/web/src/views/platform.js'), /label: 'Past-due subscriptions'[^}]*href: '#\/platform\/subscriptions'/);
  assert.match(read('apps/web/src/views/staff.js'), /label: 'Pending leave'[^}]*href: '#\/app\/leave'/);
  assert.match(read('apps/web/src/views/admissions.js'), /label: 'New enquiries'[^}]*href: '#\/app\/admissions\?tab=enquiries'/);
});

test('learner, staff, child and classroom avatars link to profiles', () => {
  assert.match(read('apps/web/src/views/today.js'), /href: '#\/app\/learners\/'/);
  assert.match(read('apps/web/src/views/attendance.js'), /href: '#\/app\/learners\/'/);
  assert.match(read('apps/web/src/views/parent.js'), /href: '#\/parent\/children\/'/);
  assert.match(read('apps/web/src/views/staff.js'), /href="#\/app\/staff\/'/);
  assert.match(read('apps/web/src/views/settings.js'), /hrefFor: \(child\) => '#\/app\/learners\/'/);
});

test('click physics squishes on press and springs back, reduced-motion safe', () => {
  const css = read('apps/web/assets/styles.css');
  const magnetic = read('apps/web/src/magnetic.js');
  assert.match(css, /\.btn:active \{ transform: scale\(\.96\); \}/);
  assert.match(css, /scale\(var\(--press, 1\)\)/);
  assert.match(css, /\.stat-card-link:active \{ transform: scale\(\.985\); \}/);
  assert.match(css, /\.avatar\[data-person-name\]:active \{ transform: scale\(\.9\); \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.stat-card-link:active/);
  assert.match(magnetic, /is-pressed/);
  assert.match(magnetic, /pointerdown/);
});

test('avatarGroup renders linked avatars in a VM', () => {
  const context = {
    window: {}, document: {}, console,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: {}, location: { hostname: 'localhost' }
  };
  context.window = context;
  context.window.Reel = {};
  vm.createContext(context);
  vm.runInContext(read('apps/web/src/utils.js'), context, { filename: 'utils.js' });
  const linked = context.Reel.avatar({ display_name: 'Ava Botha' }, 'Ava Botha', { href: '#/app/learners/l1', tip: 'Ava Botha · Bunnies' });
  assert.match(linked, /<a [^>]*href="#\/app\/learners\/l1"/);
  assert.match(linked, /avatar-link/);
  const sheet = context.Reel.avatar({ display_name: 'Sipho M' }, 'Sipho M', { tip: 'Sipho M · Teacher' });
  assert.match(sheet, /data-person-name="Sipho M"/);
  assert.match(sheet, /data-person-sub="Sipho M · Teacher"/);
  const card = context.Reel.statCard({ label: 'Learners', value: '12', icon: 'users', href: '#/app/learners' });
  assert.match(card, /<a [^>]*class="card stat-card stat-card-link/);
  assert.match(card, /href="#\/app\/learners"/);
});
