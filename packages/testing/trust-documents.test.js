'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('security, anti-scam and sub-processor pages are published', () => {
  const app = read('apps/web/src/app.js');
  const view = read('apps/web/src/views/public.js');
  const service = read('apps/api/src/services/document-service.js');
  const migration = read('packages/database/migrations/067_trust_documents.sql');
  const sitemap = read('apps/web/sitemap.xml');

  for (const slug of ['security', 'subprocessors']) {
    assert.ok(app.includes("route('/legal/" + slug + "'"));
    assert.ok(view.includes("V.legal" + (slug === 'security' ? 'Security' : 'Subprocessors')));
    assert.ok(service.includes("legal('" + slug + "'"));
    assert.ok(migration.includes("('" + slug + "'"));
  }
  assert.match(view, /never ask for your password/);
  assert.match(view, /personal bank account/);
  assert.match(view, /report it to \*\*support@re-el\.co\.za|support@re-el\.co\.za/);
  assert.match(view, /time-limited .View as. access/);
  assert.match(view, /Last updated: 4 December 2026/);
  assert.match(view, /30 days’ notice of a new sub-processor/);
  assert.match(view, /Legal review status/);
  assert.match(sitemap, /#\/legal\/security<\/loc>/);
  assert.match(sitemap, /#\/legal\/subprocessors<\/loc>/);
});

test('impersonation is gated by a support case and visible to the centre', () => {
  const api = read('apps/api/src/modules/platform.js');
  const app = read('apps/web/src/app.js');
  const settings = read('apps/web/src/views/settings.js');
  const notification = read('apps/api/src/services/notification-service.js');
  const email = read('apps/api/src/services/email-service.js');
  const organisation = read('apps/api/src/modules/organisation.js');

  assert.match(api, /supportCaseId: \{ type: 'string', uuid: true \}/);
  assert.match(api, /reason: \{ type: 'string', min: 5/);
  assert.match(api, /supportCase\.access_granted_until/);
  assert.match(api, /organisationId: targetOrg\.id/);
  assert.match(api, /type: 'support_access'/);
  assert.match(app, /async impersonateUser\(userId\)/);
  assert.match(app, /async startImpersonation\(userId, body\)/);
  assert.match(settings, /key: 'accesslog', label: 'Platform access'/);
  assert.match(settings, /renderPlatformAccess\(ctx, page\)/);
  assert.match(settings, /Support session started/);
  assert.match(organisation, /router\.get\('\/platform-access'/);
  assert.match(notification, /support_access: '\/app\/settings\?tab=accesslog'/);
  assert.match(email, /supportAccessNotice\(data\)/);
});

test('parents get a plain-language access summary and photo withdrawal retracts images', () => {
  const parentApi = read('apps/api/src/modules/parent.js');
  const parentView = read('apps/web/src/views/parent.js');
  const forms = read('apps/api/src/modules/forms.js');

  assert.match(parentApi, /accessSummary = \{/);
  assert.match(parentApi, /guardians: sharedGuardians/);
  assert.match(parentApi, /categories: \[/);
  assert.match(parentView, /renderWhoCanSee\(/);
  assert.match(parentView, /Who can see your child’s information/);
  assert.match(forms, /photo\|image\|media/i);
  assert.match(forms, /shared_with_guardians = false/);
  assert.match(forms, /photo_urls = '\[\]'::jsonb/);
});

test('signup records legal acceptance and the console can show it', () => {
  const api = read('apps/api/src/modules/platform.js');
  const app = read('apps/web/src/app.js');
  const view = read('apps/web/src/views/public.js');
  const settings = read('apps/web/src/views/settings.js');
  const organisation = read('apps/api/src/modules/organisation.js');
  const migration = read('packages/database/migrations/068_legal_acceptances.sql');

  assert.match(api, /acceptDpa: \{ type: 'boolean' \}/);
  assert.match(api, /legal_acceptances/);
  assert.match(app, /acceptDpa: agreed === true/);
  assert.match(view, /Operator \/ Data Processing Agreement<\/a>, and I confirm/);
  assert.match(organisation, /router\.get\('\/legal\/acceptance'/);
  assert.match(organisation, /router\.post\('\/legal\/acceptance'/);
  assert.match(settings, /Legal acceptance/);
  assert.match(app, /async acceptLegal\(documentSlug\)/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS legal_acceptances/);
});
