'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const svc = require('../../apps/api/src/services/ads-service');

test('audience matching: areas, roles, plans, include/exclude organisations', () => {
  const viewer = { area: 'app', roleKeys: ['principal', 'teacher'], planKey: 'sapling', organisationId: 'org-1' };
  assert.equal(svc.audienceMatches({}, viewer), true);
  assert.equal(svc.audienceMatches({ areas: ['parent'] }, viewer), false);
  assert.equal(svc.audienceMatches({ areas: ['app', 'parent'] }, viewer), true);
  assert.equal(svc.audienceMatches({ roleKeys: ['parent_guardian'] }, viewer), false);
  assert.equal(svc.audienceMatches({ roleKeys: ['teacher'] }, viewer), true);
  assert.equal(svc.audienceMatches({ planKeys: ['seedling'] }, viewer), false);
  assert.equal(svc.audienceMatches({ planKeys: ['sapling', 'evergreen'] }, viewer), true);
  assert.equal(svc.audienceMatches({ includeOrgIds: ['org-2'] }, viewer), false);
  assert.equal(svc.audienceMatches({ includeOrgIds: ['org-1'] }, viewer), true);
  assert.equal(svc.audienceMatches({ includeOrgIds: ['org-1'], excludeOrgIds: ['org-1'] }, viewer), false);
});

test('servable only when active and inside the schedule window', () => {
  const now = new Date('2026-12-15T10:00:00Z');
  const viewer = { area: 'app', roleKeys: [], organisationId: null };
  assert.equal(svc.isServable({ status: 'draft', audience: {} }, viewer, now), false);
  assert.equal(svc.isServable({ status: 'active', audience: {}, starts_at: '2026-12-16T00:00:00Z' }, viewer, now), false);
  assert.equal(svc.isServable({ status: 'active', audience: {}, ends_at: '2026-12-15T10:00:00Z' }, viewer, now), false);
  assert.equal(svc.isServable({ status: 'active', audience: {}, starts_at: '2026-12-15T00:00:00Z', ends_at: '2026-12-20T00:00:00Z' }, viewer, now), true);
});

test('validation rejects broken creatives, bad audiences and inverted schedules', () => {
  const throwsMsg = (fn, pattern) => assert.throws(fn, (err) =>
    err.key === 'VALIDATION' && pattern.test(JSON.stringify(err.details || [])));
  throwsMsg(() => svc.validateAdInput({ title: 'Ok title', kind: 'banner', creativeType: 'image' }), /image URL/i);
  throwsMsg(() => svc.validateAdInput({ title: 'Ok title', kind: 'banner', creativeType: 'video' }), /video URL/i);
  throwsMsg(() => svc.validateAdInput({ title: 'Ok title', kind: 'popup', creativeType: 'text' }), /headline or body/i);
  throwsMsg(() => svc.validateAdInput({ title: 'Ok title', kind: 'banner', creativeType: 'image', imageUrl: 'https://x/y.png', audience: { roleKeys: ['nonsense_role'] } }), /Invalid value/);
  throwsMsg(() => svc.validateAdInput({ title: 'Ok title', kind: 'banner', creativeType: 'image', imageUrl: 'https://x/y.png', startsAt: '2026-12-20T00:00:00Z', endsAt: '2026-12-19T00:00:00Z' }), /after the start/i);
  throwsMsg(() => svc.validateAdInput({ title: 'No', kind: 'banner', creativeType: 'image', imageUrl: 'https://x/y.png' }), /Title/);
  const ok = svc.validateAdInput({ title: 'Good ad', kind: 'inline', creativeType: 'text', headline: 'Hello', audience: { areas: ['app'], roleKeys: ['principal'], planKeys: ['sapling'] } });
  assert.equal(ok.kind, 'inline');
  assert.deepEqual(ok.audience.roleKeys, ['principal']);
  assert.equal(ok.closeable, true);
});

test('api module registers admin CRUD, stats, delivery and tracking routes', () => {
  const mod = read('apps/api/src/modules/ads.js');
  for (const route of ['/platform/ads/stats/overview', '/platform/ads', '/platform/ads/:id/stats', '/platform/ads/:id/duplicate', '/ads/serve', '/ads/:id/events']) {
    assert.match(mod, new RegExp(route.replace(/\//g, '\\/')));
  }
  assert.ok(mod.indexOf('/platform/ads/stats/overview') < mod.indexOf('/platform/ads/:id/stats'), 'overview route must be registered before :id routes');
  assert.match(mod, /platform\.ads\.manage/);
  assert.match(mod, /recordAudit/);
  // CamelCase result aliases must be quoted or Postgres folds them lowercase.
  assert.match(mod, /AS "uniqueUsers"/);
  assert.match(mod, /AS "uniqueOrgs"/);
  assert.match(mod, /AS "videoPlays"/);
  const index = read('apps/api/src/modules/index.js');
  assert.match(index, /require\('\.\/ads'\)/);
  const permissions = read('packages/auth/permissions.js');
  assert.match(permissions, /'platform\.ads\.manage'/);
  const roles = read('packages/auth/roles.js');
  assert.match(roles, /'platform\.ads\.manage'/);
  assert.match(read('packages/database/migrations/071_ads.sql'), /CREATE TABLE ads/);
  assert.match(read('packages/database/migrations/071_ads.sql'), /CREATE TABLE ad_events/);
});

test('frontend delivery tracks impressions, clicks, dismissals and video engagement', () => {
  const src = read('apps/web/src/ads.js');
  assert.match(src, /IntersectionObserver/);
  assert.match(src, /'impression'/);
  assert.match(src, /'click'/);
  assert.match(src, /'dismiss'/);
  assert.match(src, /'video_play'/);
  assert.match(src, /'video_complete'/);
  assert.match(src, /reel-ad-slot/);
  assert.match(src, /reel-ad-inline/);
  const app = read('apps/web/src/app.js');
  assert.match(app, /Reel\.ads\.onArea\(this\.area\)/);
  assert.match(app, /route\('\/platform\/ads'/);
  const view = read('apps/web/src/views/platform.js');
  assert.match(view, /V\.platformAds/);
  assert.match(view, /ReelAdsAdmin/);
  assert.match(view, /showStats/);
  assert.match(view, /openConfirm/);
});
