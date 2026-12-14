'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('outbox blocks sensitive actions from ever being queued', () => {
  const sync = read('apps/web/src/sync.js');
  const utils = read('apps/web/src/utils.js');
  assert.match(sync, /\/auth\\\//);
  assert.match(sync, /\/gate\\\//);
  assert.match(sync, /payfast/);
  assert.match(sync, /\/data-exports/);
  assert.match(sync, /impersonation/);
  assert.match(sync, /uploads/);
  assert.match(sync, /FormData/);
  assert.match(utils, /Reel\.sync\.enqueue\(\{ method, path, body \}\)/);
  assert.match(utils, /Reel\.offline\.cacheResponse\(path, payload\.data\)/);
});

test('outbox replays in order with idempotency keys and keeps conflicts', () => {
  const sync = read('apps/web/src/sync.js');
  assert.match(sync, /'Idempotency-Key': record\.idempotencyKey/);
  assert.match(sync, /store\.removeOutbox\(record\.id\)/);
  assert.match(sync, /record\.status = 'conflict'/);
  assert.match(sync, /window\.addEventListener\('online'/);
  assert.match(sync, /listOutbox/);
});

test('session snapshot restores offline boot for at most 72 hours', () => {
  const sync = read('apps/web/src/sync.js');
  const app = read('apps/web/src/app.js');
  assert.match(sync, /OFFLINE_TTL = 72 \* 60 \* 60 \* 1000/);
  assert.match(sync, /readSessionSnapshot/);
  assert.match(app, /Reel\.sync\.readSessionSnapshot\(\)/);
  assert.match(app, /Reel\.sync\.saveSessionSnapshot\(payload, this\.activeOrganisationId\)/);
  assert.match(app, /Reel\.sync\.clearSessionSnapshot\(\)/);
  assert.match(app, /window\.addEventListener\('online', async \(\)/);
  assert.match(app, /onSyncStatus\(status\)/);
  assert.match(app, /async syncNow\(\)/);
});

test('server honours Idempotency-Key so lost responses cannot duplicate records', () => {
  const api = read('apps/api/src/app.js');
  assert.match(api, /req\.headers\['idempotency-key'\]/);
  assert.match(api, /FROM idempotency_keys WHERE organisation_id = \$1 AND key = \$2/);
  assert.match(api, /INSERT INTO idempotency_keys/);
  assert.match(api, /ON CONFLICT \(organisation_id, key\) DO NOTHING/);
});

test('offline packs cover the main daily workflows and wipe preserves the outbox', () => {
  const offline = read('apps/web/src/offline.js');
  for (const id of ["'today'", "'learners'", "'attendance'", "'curriculum'", "'assessments'", "'parents'", "'finance'", "'staff'"]) {
    assert.ok(offline.includes(id), id);
  }
  assert.match(offline, /async function cacheResponse\(path, data\)/);
  assert.match(offline, /Keep the outbox\. Removing queued writes would lose data\./);
});

test('outbox queues safe writes, blocks sensitive ones, and replays in order', async () => {
  const rows = new Map();
  const store = {
    putOutbox: async (record) => { rows.set(record.id, record); return record; },
    listOutbox: async (scope) => Array.from(rows.values()).filter((row) => !scope || row.scope === scope),
    removeOutbox: async (id) => { rows.delete(id); }
  };
  const sent = [];
  const context = {
    console,
    localStorage: { getItem: () => 'org-1', setItem: () => {}, removeItem: () => {} },
    navigator: { onLine: true },
    document: { cookie: '' },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    FormData: class {},
    ReelOfflineStore: store,
    ReelApp: { session: { user: { id: 'u1' } }, activeOrganisationId: 'org-1' },
    fetch: async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200 }; }
  };
  context.window = context;
  context.addEventListener = () => {};
  vm.createContext(context);
  vm.runInContext(read('apps/web/src/sync.js'), context, { filename: 'sync.js' });

  assert.equal(context.Reel.sync.queueable('POST', '/learner-attendance/mark'), true);
  assert.equal(context.Reel.sync.queueable('POST', '/gate/little-sprouts/signin'), false);
  assert.equal(context.Reel.sync.queueable('POST', '/billing/subscription/pay'), false);
  assert.equal(context.Reel.sync.queueable('POST', '/media/uploads'), false);
  assert.equal(context.Reel.sync.queueable('GET', '/learners'), false);

  const first = await context.Reel.sync.enqueue({ method: 'POST', path: '/learner-attendance/mark', body: { learnerId: 'l1' } });
  const second = await context.Reel.sync.enqueue({ method: 'PATCH', path: '/learners/l1', body: { name: 'A' } });
  assert.ok(first && second && first.id !== second.id);
  assert.equal(await context.Reel.sync.pendingCount(), 2);

  const result = await context.Reel.sync.replay();
  assert.equal(result.sent, 2);
  assert.equal(sent.length, 2);
  assert.ok(sent[0].url.includes('/learner-attendance/mark'));
  assert.ok(sent[1].url.includes('/learners/l1'));
  assert.ok(sent[0].init.headers['Idempotency-Key']);
  assert.equal(await context.Reel.sync.pendingCount(), 0);
});

test('offline behaviour is documented honestly', () => {
  const docs = read('docs/offline.md');
  assert.match(docs, /sync automatically when the connection returns/);
  assert.match(docs, /never queued/);
  assert.match(docs, /72 hours/);
  assert.match(docs, /conflict/);
  assert.ok(!docs.includes('No Background Sync yet'));
});
