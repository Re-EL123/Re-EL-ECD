'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, createClient, db } = require('./helpers');

test.before(start);
test.after(stop);

test('legal acceptance is recorded per organisation and document', async () => {
  const client = createClient();
  const session = await client.login('principal@littlesprouts.local');
  const accepted = await client.get('/legal/acceptance');
  assert.equal(accepted.status, 200, accepted.text);
  assert.ok(Array.isArray(accepted.data));

  const posted = await client.post('/legal/acceptance', { documentSlug: 'security', version: 1 });
  assert.equal(posted.status, 200, posted.text);
  const after = await client.get('/legal/acceptance');
  assert.ok(after.data.some((row) => row.document_slug === 'security' && row.version === 1));
  const row = await db.one(
    'SELECT accepted_by FROM legal_acceptances WHERE organisation_id = $1 AND document_slug = $2 AND version = 1',
    [session.activeOrganisationId, 'security']
  );
  assert.ok(row.accepted_by);

  const denied = await createClient().post('/legal/acceptance', { documentSlug: 'security', version: 1 });
  assert.equal(denied.status, 401);
});

test('parent child profile includes a plain-language access summary', async () => {
  const parent = createClient();
  await parent.login('parent@littlesprouts.local');
  const children = await parent.get('/parent/children');
  assert.ok((children.data || []).length);
  const detail = await parent.get('/parent/children/' + children.data[0].id);
  assert.equal(detail.status, 200, detail.text);
  const summary = detail.data.accessSummary;
  assert.ok(summary);
  assert.ok(summary.centre);
  assert.ok(Array.isArray(summary.categories) && summary.categories.length >= 3);
  assert.ok(Array.isArray(summary.guardians) && summary.guardians.length >= 1);
  assert.equal(summary.audited, true);
});

test('withdrawing photo consent retracts already published photos', async () => {
  const parent = createClient();
  await parent.login('parent@littlesprouts.local');
  const mine = await parent.get('/parent/children');
  const learner = await db.one('SELECT id FROM learners WHERE id = $1', [mine.data[0].id]);
  const org = await db.one('SELECT organisation_id FROM learners WHERE id = $1', [learner.id]);
  const consent = await db.one(
    `INSERT INTO consent_records (organisation_id, learner_id, consent_type, purpose, status)
     VALUES ($1,$2,'photographs','Photos and videos','granted') RETURNING *`, [org.organisation_id, learner.id]
  );
  await db.query('UPDATE daily_reports SET shared_with_guardians = true WHERE learner_id = $1', [learner.id]);
  await db.query("UPDATE learner_observations SET photo_urls = '[\"https://example.test/photo.jpg\"]'::jsonb WHERE learner_id = $1", [learner.id]);

  const result = await parent.post('/consent/' + consent.id + '/withdraw', { reason: 'No longer comfortable with photos' });
  assert.equal(result.status, 200, result.text);

  const reports = await db.one('SELECT COUNT(*)::int AS n FROM daily_reports WHERE learner_id = $1 AND shared_with_guardians = true', [learner.id]);
  assert.equal(reports.n, 0);
  const observations = await db.one("SELECT COUNT(*)::int AS n FROM learner_observations WHERE learner_id = $1 AND jsonb_array_length(photo_urls) > 0", [learner.id]);
  assert.equal(observations.n, 0);
  const audit = await db.one(
    "SELECT metadata FROM audit_events WHERE action = 'consent.withdrawn' AND resource_id = $1 ORDER BY occurred_at DESC LIMIT 1", [consent.id]
  );
  assert.ok(audit.metadata.retracted);
});
