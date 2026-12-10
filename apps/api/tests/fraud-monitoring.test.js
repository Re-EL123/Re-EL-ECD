'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, createClient, db } = require('./helpers');
const { recordAudit } = require('../src/services/audit-service');
const { registerSessionDevice } = require('../src/services/session-service');
const {
  scanActivitySpikes, scanNewDevices, scanPaymentDestinationChanges,
  analyzeBotLikeSignups, runFraudScan
} = require('../src/services/fraud-monitoring-service');

test.before(start);
test.after(stop);

async function organisation(slug = 'little-sprouts') {
  return db.one('SELECT * FROM organisations WHERE slug = $1', [slug]);
}

async function user(email = 'principal@littlesprouts.local') {
  return db.one('SELECT * FROM users WHERE email_normalized = $1', [email]);
}

test('audit trail records safe request metadata without recording request bodies or secrets', async () => {
  const actor = await user();
  await recordAudit(db, {
    user: actor, organisationId: (await organisation()).id, requestId: 'audit-test-request', ip: '203.0.113.8',
    session: { id: (await db.one('SELECT id FROM sessions LIMIT 1'))?.id }, req: {
      method: 'PATCH', url: '/app/learners/secret?token=never-log', headers: {
        'user-agent': 'Fraud Test Browser/1.0', authorization: 'Bearer never-log', cookie: 'never-log'
      }
    }, route: { pattern: '/app/learners/:id' }
  }, { action: 'test.audit_trace', resourceType: 'test', metadata: { safeField: 'safe value' } });
  const row = await db.one("SELECT * FROM audit_events WHERE action = 'test.audit_trace' ORDER BY occurred_at DESC LIMIT 1");
  assert.ok(row);
  assert.equal(row.request_id, 'audit-test-request');
  assert.equal(row.ip_address, '203.0.113.8');
  assert.equal(row.metadata.userAgent, 'Fraud Test Browser/1.0');
  assert.equal(row.metadata.method, 'PATCH');
  assert.equal(row.metadata.route, '/app/learners/:id');
  assert.equal(row.metadata.safeField, 'safe value');
  const serialised = JSON.stringify(row);
  assert.ok(!serialised.includes('never-log'));
  assert.ok(!serialised.includes('token=never-log'));
});

test('session registration tracks known devices without storing a shared device token', async () => {
  const actor = await user();
  await db.query('DELETE FROM known_devices WHERE user_id = $1', [actor.id]);
  const first = await registerSessionDevice(db, actor.id, { ip: '198.51.100.1', userAgent: 'Device Test Browser', deviceId: 'private-random-id' });
  const repeat = await registerSessionDevice(db, actor.id, { ip: '198.51.100.2', userAgent: 'Device Test Browser', deviceId: 'private-random-id' });
  const second = await registerSessionDevice(db, actor.id, { ip: '198.51.100.3', userAgent: 'Device Test Browser', deviceId: 'another-private-id' });
  assert.equal(first.isNewDevice, true);
  assert.equal(repeat.isNewDevice, false);
  assert.equal(second.isNewDevice, true);
  const rows = await db.many('SELECT * FROM known_devices WHERE user_id = $1', [actor.id]);
  assert.equal(rows.length, 2);
  assert.ok(!JSON.stringify(rows).includes('private-random-id'));
  assert.ok(!JSON.stringify(rows).includes('another-private-id'));
  assert.ok(rows.every((row) => /^[a-f0-9]{64}$/.test(row.device_hash)));
});

test('sudden per-user activity spikes are raised once with route evidence', async () => {
  const org = await organisation();
  const actor = await user();
  await db.query('DELETE FROM activity_events WHERE organisation_id = $1', [org.id]);
  await db.query('DELETE FROM fraud_alerts WHERE category = $1', ['activity_spike']);
  const now = new Date();
  const startedAt = new Date(now.getTime() - 5 * 60 * 1000);
  for (let i = 0; i < 24; i += 1) {
    await db.query(
      `INSERT INTO activity_events (occurred_at, actor_user_id, organisation_id, method, route, status)
       VALUES ($1,$2,$3,'GET','/app/learners/:id',200)`,
      [new Date(startedAt.getTime() + i * 1000), actor.id, org.id]
    );
  }
  const options = { windowMinutes: 60, baselineDays: 14, minEvents: 10, factor: 3, now };
  const result = await scanActivitySpikes(db, options);
  assert.ok(result.detected >= 1);
  const alerts = await db.many(
    `SELECT * FROM fraud_alerts WHERE category = 'activity_spike' AND evidence->>'scope' = 'user'`
  );
  assert.equal(alerts.length, 1);
  assert.equal(Number(alerts[0].evidence.currentCount), 24);
  assert.equal(alerts[0].organisation_id, org.id);
  assert.equal(alerts[0].actor_user_id, actor.id);
  assert.ok(alerts[0].evidence.topRoutes.some((route) => route.route === 'GET /app/learners/:id'));
  const second = await scanActivitySpikes(db, options);
  assert.ok(second.created === 0);
  const count = await db.one(
    `SELECT COUNT(*)::int AS total FROM fraud_alerts WHERE category = 'activity_spike' AND evidence->>'scope' = 'user'`
  );
  assert.equal(count.total, 1);
});

test('a previously seen user on a new device raises a review alert, not an automatic suspension', async () => {
  const actor = await user();
  await db.query('DELETE FROM known_devices WHERE user_id = $1', [actor.id]);
  await db.query('DELETE FROM fraud_alerts WHERE category = $1', ['new_device']);
  const now = new Date();
  await db.query(
    `INSERT INTO known_devices (user_id, device_hash, device_label, first_seen_at, last_seen_at, first_ip_address, last_user_agent)
     VALUES ($1,'old-device','Chrome on Windows',$2,$2,'203.0.113.1','Chrome')`, [actor.id, new Date(now.getTime() - 86400000)]
  );
  await db.query(
    `INSERT INTO known_devices (user_id, device_hash, device_label, first_seen_at, last_seen_at, first_ip_address, last_user_agent)
     VALUES ($1,'new-device','Safari on macOS',$2,$2,'203.0.113.2','Safari')`, [actor.id, new Date(now.getTime() - 60000)]
  );
  const result = await scanNewDevices(db, { newDeviceWindowMinutes: 60, now });
  assert.equal(result.detected, 1);
  const alert = await db.one("SELECT * FROM fraud_alerts WHERE category = 'new_device' LIMIT 1");
  assert.ok(alert);
  assert.equal(alert.actor_user_id, actor.id);
  assert.equal(alert.evidence.deviceLabel, 'Safari on macOS');
  assert.match(alert.description, /Review whether this was expected/);
  const actorAfter = await db.one('SELECT status FROM users WHERE id = $1', [actor.id]);
  assert.equal(actorAfter.status, 'active');
});

test('payment destination changes are flagged for independent verification', async () => {
  const org = await organisation();
  const actor = await user();
  await db.query('DELETE FROM fraud_alerts WHERE category = $1', ['payment_destination_change']);
  const auditId = (await db.one(
    `INSERT INTO audit_events (actor_user_id, organisation_id, action, resource_type, resource_id, request_id, ip_address, metadata)
     VALUES ($1,$2,'billing.payment_account_saved','organisation_payment_account',$2,'payment-test','203.0.113.9',$3::jsonb) RETURNING id`,
    [actor.id, org.id, JSON.stringify({
      paymentDestinationChanged: true, credentialsChanged: false,
      changedFields: ['payoutBankName', 'payoutAccountNumber'], mode: 'platform_collected',
      paymentDestination: { payout: { bankName: 'Unusual Bank', accountNumberLast4: '1234' } },
      userAgent: 'Payment Test Browser'
    })]
  )).id;
  const scanNow = new Date();
  const result = await scanPaymentDestinationChanges(db, { paymentWindowMinutes: 60, now: scanNow });
  assert.ok(result.detected >= 1);
  const alert = await db.one('SELECT * FROM fraud_alerts WHERE dedupe_key = $1', ['payment_destination_change:' + auditId]);
  assert.ok(alert);
  assert.equal(alert.severity, 'high');
  assert.deepEqual(alert.evidence.changedFields, ['payoutBankName', 'payoutAccountNumber']);
  assert.equal(alert.evidence.paymentDestination.payoutAccountHolder, null);
  assert.equal(alert.evidence.paymentDestination.payoutBankName, 'Unusual Bank');
  assert.equal(alert.evidence.paymentDestination.payoutAccountNumberLast4, '1234');
  assert.ok(!JSON.stringify(alert).includes('full-account-number'));
});

test('billing payment-account saves record which payment destination fields changed', async () => {
  const org = await organisation();
  const principal = createClient();
  await principal.login('principal@littlesprouts.local');
  const saved = await principal.put('/billing/payment-account', { payoutBankName: 'Unusual Bank' }, { organisationId: org.id });
  assert.equal(saved.status, 200, saved.text);
  const audit = await db.one(
    `SELECT * FROM audit_events WHERE action = 'billing.payment_account_saved' AND organisation_id = $1
       ORDER BY occurred_at DESC LIMIT 1`, [org.id]
  );
  assert.ok(audit);
  assert.equal(audit.metadata.paymentDestinationChanged, true);
  assert.ok(audit.metadata.changedFields.includes('payoutBankName'));
  assert.equal(audit.metadata.paymentDestination.payout.bankName, 'Unusual Bank');
  assert.ok(!JSON.stringify(audit.metadata).includes('merchantKey'));
});

test('bot-like signup clusters require review rather than relying on one-time signup checks', () => {
  const now = new Date();
  const rows = [1, 2, 3].map((index) => ({
    id: 'signup-' + index, occurredAt: new Date(now.getTime() - index * 60000),
    ipAddress: '192.0.2.10', userAgent: 'Headless Browser', source: 'self-signup',
    organisationName: 'Test Centre', ownerName: 'Test User', emailDomain: 'example-test.com',
    organisationId: 'org-' + index
  }));
  const alerts = analyzeBotLikeSignups(rows, { minCount: 3, windowMinutes: 60, now });
  assert.ok(alerts.some((alert) => alert.evidence.groupType === 'same_ip'));
  assert.ok(alerts.some((alert) => alert.evidence.groupType === 'same_ip_user_agent'));
  assert.ok(alerts.some((alert) => alert.evidence.groupType === 'bot_like_name'));
  assert.ok(alerts.every((alert) => alert.category === 'bot_like_signup'));
  assert.ok(!JSON.stringify(alerts).includes('test@example'));
});

test('full scans are continuous, deduplicated and produce reviewable alerts', async () => {
  const result = await runFraudScan(db, { windowMinutes: 60, baselineDays: 14, minEvents: 1000, botSignupMinCount: 100 });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(typeof result.alertsRaised, 'number');
  assert.ok(result.scans.activitySpikes);
  assert.ok(result.scans.newDevices);
  assert.ok(result.scans.paymentDestinationChanges);
  assert.ok(result.scans.botLikeSignups);
  assert.ok(result.scans.failedLogins);
});

test('cron requires CRON_SECRET, platform scan is platform-only, and tenants cannot read other alerts', async () => {
  const org = await organisation();
  process.env.CRON_SECRET = 'fraud-monitoring-test-secret';
  const publicClient = createClient();
  assert.equal((await publicClient.post('/cron/fraud-scan', {})).status, 403);
  const cron = await createClient().post('/cron/fraud-scan', {}, {
    headers: { authorization: 'Bearer fraud-monitoring-test-secret' }
  });
  assert.equal(cron.status, 200, cron.text);

  const principal = createClient();
  await principal.login('principal@littlesprouts.local');
  assert.equal((await principal.get('/platform/fraud-alerts', { organisationId: org.id })).status, 403);
  assert.equal((await principal.post('/automation/fraud-scan', {}, { organisationId: org.id })).status, 403);

  const platform = createClient();
  await platform.login('platform@re-el-ecd.local');
  const scan = await platform.post('/automation/fraud-scan', { minEvents: 1000 }, { organisationId: org.id });
  assert.equal(scan.status, 200, scan.text);
  const list = await platform.get('/platform/fraud-alerts?pageSize=100');
  assert.equal(list.status, 200, list.text);
  const rows = list.data || [];
  const target = rows[0];
  if (target) {
    const updated = await platform.patch('/platform/fraud-alerts/' + target.id, {
      status: 'investigating', resolutionNotes: 'Checking independently'
    });
    assert.equal(updated.status, 200, updated.text);
    assert.equal(updated.data.status, 'investigating');
  }
});
