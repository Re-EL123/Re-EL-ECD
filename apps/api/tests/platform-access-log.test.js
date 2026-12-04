'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, createClient, db } = require('./helpers');

test.before(start);
test.after(stop);

test('support access needs a case, is recorded for the centre, and is visible to it', async () => {
  const admin = createClient();
  await admin.login('platform@re-el-ecd.local');
  const users = (await admin.get('/platform/users?q=teacher@littlesprouts.local')).data || [];
  const target = users.find((user) => user.email === 'teacher@littlesprouts.local');
  assert.ok(target);

  const missing = await admin.post('/platform/users/' + target.id + '/impersonate', {});
  assert.equal(missing.status, 422);

  const principal = createClient();
  const principalSession = await principal.login('principal@littlesprouts.local');
  const orgId = principalSession.activeOrganisationId;
  const other = await admin.post('/platform/support-cases', {
    organisationId: orgId, subject: 'Access log verification', description: 'Verifying tenant-visible support access.'
  });
  assert.equal(other.status, 201, other.text);
  const body = { supportCaseId: other.data.id, reason: 'Checking the access log is visible to the centre.' };

  const started = await admin.post('/platform/users/' + target.id + '/impersonate', body);
  assert.equal(started.status, 200, started.text);
  await admin.post('/auth/impersonation/stop', {});

  const audit = await db.one(
    `SELECT organisation_id, metadata FROM audit_events
     WHERE action = 'platform.impersonation_started' AND resource_id = $1 ORDER BY occurred_at DESC LIMIT 1`, [target.id]
  );
  assert.equal(String(audit.organisation_id), String(orgId), 'start event must be recorded under the tenant');
  assert.equal(audit.metadata.supportCaseId, body.supportCaseId);
  assert.equal(audit.metadata.reason, body.reason);
  assert.ok(audit.metadata.expiresAt);

  const log = await principal.get('/platform-access');
  assert.equal(log.status, 200, log.text);
  const entries = log.data || [];
  assert.ok(entries.some((entry) => entry.action === 'platform.impersonation_started'));
  assert.ok(entries.some((entry) => entry.action === 'platform.impersonation_stopped'));
  assert.ok(entries.some((entry) => entry.supportCase && entry.supportCase.subject === 'Access log verification'));

  const notice = await db.one(
    "SELECT id FROM notifications WHERE notification_type = 'support_access' AND organisation_id = $1 ORDER BY created_at DESC LIMIT 1",
    [orgId]
  );
  assert.ok(notice, 'the centre owner must be notified in-app');
});

test('a support case from a different centre cannot justify access', async () => {
  const admin = createClient();
  await admin.login('platform@re-el-ecd.local');
  const users = (await admin.get('/platform/users?q=teacher@littlesprouts.local')).data || [];
  const target = users.find((user) => user.email === 'teacher@littlesprouts.local');
  const orgs = (await admin.get('/platform/organisations')).data;
  const list = orgs.organisations || orgs || [];
  const otherOrg = list.find((org) => org.id !== (list.find((o) => o.slug === 'little-sprouts') || {}).id);
  assert.ok(otherOrg);
  const supportCase = await admin.post('/platform/support-cases', {
    organisationId: otherOrg.id, subject: 'Wrong centre case', description: 'Should not authorise access.'
  });
  assert.equal(supportCase.status, 201);
  const denied = await admin.post('/platform/users/' + target.id + '/impersonate', {
    supportCaseId: supportCase.data.id, reason: 'This case belongs to another centre.'
  });
  assert.equal(denied.status, 422);
});
