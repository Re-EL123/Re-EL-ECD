'use strict';

const { recordAudit } = require('./audit-service');
const { createNotification } = require('./notification-service');

const CATEGORIES = new Set([
  'activity_spike', 'new_device', 'payment_destination_change', 'bot_like_signup',
  'failed_login_spike', 'sensitive_action_spike'
]);
const SEVERITIES = new Set(['low', 'medium', 'high', 'critical']);
const ACTIVITY_SCOPES = ['user', 'organisation', 'ip'];
const PAYMENT_DESTINATION_FIELDS = new Set([
  'mode', 'merchantId', 'merchantKey', 'clearCredentials', 'payoutAccountHolder',
  'payoutBankName', 'payoutBranchCode', 'payoutAccountNumber', 'payoutAccountType',
  'payoutAccountNumberLast4', 'payoutAccountSet'
]);
const COMMON_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com',
  'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 're-el.co.za'
]);
const BOT_NAMES = new Set([
  'test', 'testing', 'test centre', 'test center', 'test organisation', 'test organization',
  'test school', 'test nursery', 'test daycare', 'demo', 'fake', 'spam', 'bot', 'bot test',
  'asdf', 'asdf asdf', 'qwerty', 'qwerty qwerty', 'user', 'user name', 'name', 'name name',
  'john doe', 'jane doe', 'sample', 'example', 'xxx', 'xxx xxx', 'a', 'a a'
]);

function positiveNumber(value, fallback, { integer = false, min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const bounded = Math.max(min, Math.min(max, n));
  return integer ? Math.round(bounded) : bounded;
}

function scanConfig(options = {}) {
  return {
    windowMinutes: positiveNumber(options.windowMinutes ?? process.env.FRAUD_SCAN_WINDOW_MINUTES, 60,
      { integer: true, min: 5, max: 24 * 60 }),
    baselineDays: positiveNumber(options.baselineDays ?? process.env.FRAUD_BASELINE_DAYS, 14,
      { integer: true, min: 1, max: 90 }),
    minEvents: positiveNumber(options.minEvents ?? process.env.FRAUD_SPIKE_MIN_EVENTS, 50,
      { integer: true, min: 2, max: 1_000_000 }),
    factor: positiveNumber(options.factor ?? process.env.FRAUD_SPIKE_FACTOR, 3, { min: 1.1, max: 100 }),
    botSignupMinCount: positiveNumber(options.botSignupMinCount ?? process.env.FRAUD_BOT_SIGNUP_MIN_COUNT, 3,
      { integer: true, min: 2, max: 1000 }),
    botSignupWindowMinutes: positiveNumber(options.botSignupWindowMinutes ?? process.env.FRAUD_BOT_SIGNUP_WINDOW_MINUTES, 60,
      { integer: true, min: 5, max: 24 * 60 }),
    failedLoginMinCount: positiveNumber(options.failedLoginMinCount ?? process.env.FRAUD_FAILED_LOGIN_MIN_COUNT, 10,
      { integer: true, min: 2, max: 100000 }),
    paymentWindowMinutes: positiveNumber(options.paymentWindowMinutes ?? process.env.FRAUD_PAYMENT_WINDOW_MINUTES, 24 * 60,
      { integer: true, min: 5, max: 30 * 24 * 60 }),
    newDeviceWindowMinutes: positiveNumber(options.newDeviceWindowMinutes ?? options.windowMinutes ??
      process.env.FRAUD_NEW_DEVICE_WINDOW_MINUTES, 60, { integer: true, min: 5, max: 24 * 60 }),
    now: options.now ? new Date(options.now) : new Date()
  };
}

function timestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toIso(value) {
  const date = timestamp(value);
  return date ? date.toISOString() : null;
}

function jsonMeta(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return {}; }
}

function shortText(value, max = 300) {
  if (value == null) return null;
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max) || null;
}

function emailDomain(email) {
  const text = String(email || '').trim().toLowerCase();
  const at = text.lastIndexOf('@');
  if (at < 0) return null;
  return text.slice(at + 1).replace(/\.$/, '') || null;
}

function normalName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function botLikeName(...names) {
  return names.some((value) => {
    const normalised = normalName(value);
    if (!normalised) return false;
    if (BOT_NAMES.has(normalised)) return true;
    const compact = normalised.replace(/\s+/g, '');
    return /^(test|testing|demo|fake|spam|bot|asdf|qwerty|user|name|sample|example)\d*$/.test(compact);
  });
}

function eventOrganisationId(event) {
  return event.organisation_id || event.organisationId || null;
}

function eventActorId(event) {
  return event.actor_user_id || event.actorUserId || event.user_id || event.userId || null;
}

function eventIp(event) {
  return shortText(event.ip_address || event.ipAddress || event.ip, 64);
}

function eventUserAgent(event) {
  const meta = jsonMeta(event.metadata);
  return shortText(event.user_agent || event.userAgent || meta.userAgent, 500);
}

function eventOccurredAt(event) {
  return timestamp(event.occurred_at || event.occurredAt || event.created_at || event.createdAt);
}

function activityScopeKey(scope, event) {
  const organisationId = eventOrganisationId(event) || 'platform';
  if (scope === 'organisation') {
    if (!eventOrganisationId(event)) return null;
    return String(eventOrganisationId(event));
  }
  if (scope === 'ip') {
    const ip = eventIp(event);
    if (!ip) return null;
    return organisationId + ':' + ip;
  }
  const actorId = eventActorId(event);
  if (!actorId) return null;
  return organisationId + ':' + actorId;
}

function activityScopeSubject(scope, event, key) {
  if (scope === 'organisation') return eventOrganisationId(event);
  if (scope === 'ip') return eventIp(event);
  return eventActorId(event);
}

function analyzeActivitySpikes(events, options = {}) {
  const config = scanConfig(options);
  const scope = ACTIVITY_SCOPES.includes(options.scope) ? options.scope : 'user';
  const windowEnd = timestamp(options.now) || config.now;
  const windowStart = new Date(windowEnd.getTime() - config.windowMinutes * 60 * 1000);
  const baselineStart = new Date(windowStart.getTime() - config.baselineDays * 24 * 60 * 60 * 1000);
  const current = new Map();
  const baseline = new Map();
  const routes = new Map();
  const sampleEvents = new Map();

  for (const event of events || []) {
    const occurredAt = eventOccurredAt(event);
    if (!occurredAt) continue;
    const key = activityScopeKey(scope, event);
    if (!key) continue;
    if (occurredAt >= windowStart && occurredAt <= windowEnd) {
      current.set(key, (current.get(key) || 0) + 1);
      const routeCounts = routes.get(key) || new Map();
      const route = shortText(event.route || event.route_name || event.routeName || event.path || '/', 120) || '/';
      const method = shortText(event.method || event.method_name || 'GET', 12) || 'GET';
      const routeKey = method + ' ' + route;
      routeCounts.set(routeKey, (routeCounts.get(routeKey) || 0) + 1);
      routes.set(key, routeCounts);
      if (!sampleEvents.has(key)) sampleEvents.set(key, event);
    } else if (occurredAt >= baselineStart && occurredAt < windowStart) {
      baseline.set(key, (baseline.get(key) || 0) + 1);
    }
  }

  const baselineWindows = Math.max(1, (windowStart.getTime() - baselineStart.getTime()) / (config.windowMinutes * 60 * 1000));
  const alerts = [];
  for (const [key, currentCount] of current.entries()) {
    const baselineCount = baseline.get(key) || 0;
    const baselineAveragePerWindow = baselineCount / baselineWindows;
    const required = Math.max(config.minEvents, baselineAveragePerWindow * config.factor);
    if (currentCount < config.minEvents || currentCount < required) continue;
    const sample = sampleEvents.get(key) || {};
    const organisationId = eventOrganisationId(sample) || (scope === 'organisation' ? key : null);
    const subjectId = shortText(activityScopeSubject(scope, sample, key), 300);
    const topRoutes = Array.from((routes.get(key) || new Map()).entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5)
      .map(([route, count]) => ({ route, count }));
    const bucket = windowEnd.toISOString().slice(0, 13);
    const scopeLabel = scope === 'organisation' ? 'Organisation' : scope === 'ip' ? 'Address' : 'User';
    const subjectLabel = subjectId || key;
    const severity = currentCount >= required * 1.5 ? 'high' : 'medium';
    const evidence = {
      scope, subjectId, subjectLabel, currentCount, baselineAveragePerWindow,
      baselineCount, baselineWindows, windowMinutes: config.windowMinutes,
      factor: config.factor, minEvents: config.minEvents, requiredThreshold: required,
      topRoutes
    };
    alerts.push({
      category: 'activity_spike', severity,
      title: scopeLabel + ' activity spike',
      description: scopeLabel + ' ' + subjectLabel + ' made ' + currentCount + ' requests in ' +
        config.windowMinutes + ' minutes; the baseline is about ' + baselineAveragePerWindow.toFixed(2) +
        ' per window. Review the route breakdown before acting.',
      organisationId, actorUserId: scope === 'user' ? eventActorId(sample) : null,
      ipAddress: scope === 'ip' ? eventIp(sample) : null, userAgent: eventUserAgent(sample) || null,
      evidence, dedupeKey: 'activity_spike:' + scope + ':' + key + ':' + bucket
    });
  }
  return alerts;
}

async function scanActivitySpikes(db, options = {}) {
  const config = scanConfig(options);
  const windowEnd = timestamp(options.now) || config.now;
  const windowStart = new Date(windowEnd.getTime() - config.windowMinutes * 60 * 1000);
  const baselineStart = new Date(windowStart.getTime() - config.baselineDays * 24 * 60 * 60 * 1000);
  const events = await db.many(
    `SELECT id, occurred_at, actor_user_id, organisation_id, session_id, method, route,
            status, ip_address, user_agent, impersonated_by
       FROM activity_events
      WHERE occurred_at >= $1 AND occurred_at <= $2
      ORDER BY occurred_at ASC`, [baselineStart, windowEnd]
  );
  const found = [];
  for (const scope of ACTIVITY_SCOPES) {
    const scopeAlerts = analyzeActivitySpikes(events, { ...options, scope, now: windowEnd });
    found.push(...scopeAlerts);
  }
  let created = 0;
  for (const alert of found) {
    const result = await raiseFraudAlert(db, alert);
    if (result.created) created += 1;
  }
  return { detected: found.length, created };
}

async function scanNewDevices(db, options = {}) {
  const config = scanConfig(options);
  const windowEnd = timestamp(options.now) || new Date();
  const windowStart = new Date(windowEnd.getTime() - config.newDeviceWindowMinutes * 60 * 1000);
  const rows = await db.many(
    `SELECT kd.*, u.email, u.display_name
       FROM known_devices kd JOIN users u ON u.id = kd.user_id
      WHERE kd.first_seen_at >= $1 AND kd.first_seen_at <= $2
      ORDER BY kd.first_seen_at ASC`, [windowStart, windowEnd]
  );
  let created = 0;
  let detected = 0;
  for (const row of rows) {
    const firstSeenAt = timestamp(row.first_seen_at);
    if (!firstSeenAt) continue;
    const prior = await db.one(
      `SELECT id FROM known_devices
        WHERE user_id = $1 AND device_hash <> $2 AND first_seen_at < $3 LIMIT 1`,
      [row.user_id, row.device_hash, firstSeenAt]
    );
    if (!prior) continue;
    detected += 1;
    const ipAddress = shortText(row.first_ip_address, 64);
    const userAgent = shortText(row.last_user_agent, 500);
    const result = await raiseFraudAlert(db, {
      category: 'new_device', severity: 'medium', title: 'New device signed in',
      description: (row.display_name || row.email || 'A user') + ' signed in from a new device' +
        (row.device_label ? ': ' + row.device_label : '') + '. Review whether this was expected.',
      actorUserId: row.user_id, ipAddress, userAgent,
      evidence: {
        userId: row.user_id, email: row.email || null, displayName: row.display_name || null,
        deviceLabel: row.device_label || null, firstSeenAt: toIso(row.first_seen_at),
        lastSeenAt: toIso(row.last_seen_at), ipAddress, userAgent, hasPreviousDevices: true
      },
      dedupeKey: 'new_device:' + row.user_id + ':' + row.device_hash
    });
    if (result.created) created += 1;
  }
  return { detected, created };
}

function safePaymentDestination(meta) {
  const destination = meta.paymentDestination || meta.payment_destination || {};
  const payout = meta.payout || destination.payout || {};
  return {
    mode: shortText(meta.mode || meta.paymentMode || destination.mode, 40),
    payoutAccountHolder: shortText(payout.accountHolder || payout.payoutAccountHolder, 120),
    payoutBankName: shortText(payout.bankName || payout.payoutBankName, 120),
    payoutBranchCode: shortText(payout.branchCode || payout.payoutBranchCode, 30),
    payoutAccountType: shortText(payout.accountType || payout.payoutAccountType, 30),
    payoutAccountNumberLast4: shortText(payout.accountNumberLast4 || payout.payoutAccountNumberLast4 || meta.payoutAccountNumberLast4, 4),
    merchantIdConfigured: meta.merchantIdConfigured === true || Boolean(meta.merchantId || destination.merchantId)
  };
}

async function scanPaymentDestinationChanges(db, options = {}) {
  const config = scanConfig(options);
  const windowEnd = timestamp(options.now) || new Date();
  const windowStart = new Date(windowEnd.getTime() - config.paymentWindowMinutes * 60 * 1000);
  const rows = await db.many(
    `SELECT * FROM audit_events
      WHERE action = 'billing.payment_account_saved' AND occurred_at >= $1 AND occurred_at <= $2
      ORDER BY occurred_at ASC`, [windowStart, windowEnd]
  );
  let created = 0;
  let detected = 0;
  for (const row of rows) {
    const meta = jsonMeta(row.metadata);
    if (meta.paymentDestinationChanged !== true && meta.credentialsChanged !== true) continue;
    const changedFields = Array.isArray(meta.changedFields)
      ? meta.changedFields.filter((field) => typeof field === 'string').slice(0, 30) : [];
    const destinationFields = changedFields.filter((field) => PAYMENT_DESTINATION_FIELDS.has(field));
    if (!destinationFields.length && !changedFields.includes('passphrase')) continue;
    detected += 1;
    const isDestination = destinationFields.length > 0;
    const severity = changedFields.some((field) => [
      'merchantId', 'merchantKey', 'clearCredentials', 'payoutAccountNumber', 'payoutBranchCode',
      'payoutBankName', 'payoutAccountHolder', 'mode'
    ].includes(field)) ? 'high' : 'medium';
    const result = await raiseFraudAlert(db, {
      category: 'payment_destination_change', severity,
      title: isDestination ? 'Payment destination changed' : 'Payment credentials changed',
      description: 'A payment account setting was changed. Verify the request with an independently contacted ' +
        'trusted contact before relying on new payment instructions.',
      organisationId: eventOrganisationId(row), actorUserId: eventActorId(row),
      ipAddress: eventIp(row), userAgent: eventUserAgent(row),
      evidence: {
        changedFields, destinationFields, occurredAt: toIso(row.occurred_at),
        paymentDestination: safePaymentDestination(meta), requestId: row.request_id || null
      },
      dedupeKey: 'payment_destination_change:' + (row.id || row.request_id || String(row.occurred_at) + ':' + String(eventActorId(row)))
    });
    if (result.created) created += 1;
  }
  return { detected, created };
}

function analyzeBotLikeSignups(signups, options = {}) {
  const minCount = positiveNumber(options.minCount ?? options.botSignupMinCount, 3, { integer: true, min: 2 });
  const windowMinutes = positiveNumber(options.windowMinutes ?? options.botSignupWindowMinutes, 60, { integer: true, min: 5 });
  const windowEnd = timestamp(options.now) || new Date();
  const windowStart = new Date(windowEnd.getTime() - windowMinutes * 60 * 1000);
  const recent = (signups || []).filter((row) => {
    const occurredAt = eventOccurredAt(row);
    return occurredAt && occurredAt >= windowStart && occurredAt <= windowEnd;
  });
  const groups = new Map();

  function add(type, value, row, keyValue = null) {
    const normalised = String(value || '').trim().toLowerCase();
    if (!normalised) return;
    const key = type + ':' + (keyValue || normalised);
    if (!groups.has(key)) groups.set(key, { type, value: keyValue || normalised, rows: [] });
    groups.get(key).rows.push(row);
  }

  for (const row of recent) {
    const meta = jsonMeta(row.metadata);
    const source = row.source || meta.source || 'self-signup';
    if (source && source !== 'self-signup') continue;
    const ip = eventIp(row);
    const userAgent = eventUserAgent(row);
    const domain = (row.emailDomain || row.email_domain || meta.emailDomain || emailDomain(row.email || row.ownerEmail)) || null;
    const organisationName = shortText(row.organisationName || row.organisation_name || meta.organisationName || row.name, 200);
    const ownerName = shortText(row.ownerName || row.owner_name || meta.ownerName || row.display_name, 120);
    if (ip) add('same_ip', ip, row, ip);
    if (ip && userAgent) add('same_ip_user_agent', ip + ' ' + userAgent, row, ip + ' ' + userAgent);
    if (domain && !COMMON_EMAIL_DOMAINS.has(domain)) add('same_email_domain', domain, row, domain);
    if (botLikeName(organisationName, ownerName)) add('bot_like_name', organisationName || ownerName || 'bot-like name', row);
  }

  const alerts = [];
  const bucket = windowEnd.toISOString().slice(0, 13);
  for (const group of groups.values()) {
    if (group.rows.length < minCount) continue;
    const rows = group.rows.slice(0, 50);
    const organisationIds = Array.from(new Set(rows.map((row) => eventOrganisationId(row)).filter(Boolean))).slice(0, 30);
    const organisationId = organisationIds[0] || null;
    const first = rows[0] || {};
    const evidence = {
      groupType: group.type, groupValue: shortText(group.value, 300), count: group.rows.length,
      windowMinutes, minCount, organisationIds, sampleRoute: '/public/signup',
      commonProvider: group.type === 'same_email_domain' ? COMMON_EMAIL_DOMAINS.has(group.value) : false
    };
    alerts.push({
      category: 'bot_like_signup', severity: group.rows.length >= minCount * 2 ? 'high' : 'medium',
      title: 'Bot-like signups need review',
      description: group.rows.length + ' recently provisioned centres share ' + group.type.replace(/_/g, ' ') +
        '. Review whether they are legitimate; no automatic suspension has been applied.',
      organisationId, actorUserId: eventActorId(first) || first.owner_user_id || null,
      ipAddress: eventIp(first), userAgent: eventUserAgent(first),
      evidence, dedupeKey: 'bot_like_signup:' + group.type + ':' + group.value + ':' + bucket
    });
  }
  return alerts;
}

async function scanBotLikeSignups(db, options = {}) {
  const config = scanConfig(options);
  const windowEnd = timestamp(options.now) || new Date();
  const windowStart = new Date(windowEnd.getTime() - config.botSignupWindowMinutes * 60 * 1000);
  const auditRows = await db.many(
    `SELECT * FROM audit_events
      WHERE action = 'public.signup' AND occurred_at >= $1 AND occurred_at <= $2
      ORDER BY occurred_at ASC`, [windowStart, windowEnd]
  );
  const honeypotRows = await db.many(
    `SELECT * FROM audit_events
      WHERE action = 'public.signup_rejected' AND occurred_at >= $1 AND occurred_at <= $2
      ORDER BY occurred_at ASC`, [windowStart, windowEnd]
  ).catch(() => []);
  const signups = auditRows.map((row) => {
    const meta = jsonMeta(row.metadata);
    return { ...row, ...meta, ipAddress: row.ip_address, userAgent: meta.userAgent, occurredAt: row.occurred_at };
  });
  const found = analyzeBotLikeSignups(signups, {
    minCount: config.botSignupMinCount, windowMinutes: config.botSignupWindowMinutes, now: windowEnd
  });
  for (const row of honeypotRows) {
    const meta = jsonMeta(row.metadata);
    if (meta.reason !== 'honeypot') continue;
    found.push({
      category: 'bot_like_signup', severity: 'high', title: 'Bot-like signup rejected',
      description: 'A signup attempt filled a hidden verification field. No centre was provisioned.',
      organisationId: eventOrganisationId(row), ipAddress: eventIp(row), userAgent: eventUserAgent(row),
      evidence: { reason: 'honeypot', occurredAt: toIso(row.occurred_at), requestId: row.request_id || null },
      dedupeKey: 'bot_like_signup:honeypot:' + (row.id || row.request_id || row.occurred_at)
    });
  }
  let created = 0;
  for (const alert of found) {
    const result = await raiseFraudAlert(db, alert);
    if (result.created) created += 1;
  }
  return { detected: found.length, created };
}

async function scanFailedLogins(db, options = {}) {
  const config = scanConfig(options);
  const windowEnd = timestamp(options.now) || new Date();
  const windowStart = new Date(windowEnd.getTime() - config.windowMinutes * 60 * 1000);
  const rows = await db.many(
    `SELECT * FROM audit_events
      WHERE action = 'auth.login_failed' AND occurred_at >= $1 AND occurred_at <= $2
      ORDER BY occurred_at ASC`, [windowStart, windowEnd]
  );
  const groups = new Map();
  for (const row of rows) {
    const ip = eventIp(row) || 'unknown';
    const organisationId = eventOrganisationId(row) || 'platform';
    const key = organisationId + ':' + ip;
    if (!groups.has(key)) groups.set(key, { rows: [], ip, organisationId: eventOrganisationId(row) });
    groups.get(key).rows.push(row);
  }
  let created = 0;
  let detected = 0;
  const bucket = windowEnd.toISOString().slice(0, 13);
  for (const group of groups.values()) {
    if (group.rows.length < config.failedLoginMinCount) continue;
    detected += 1;
    const first = group.rows[0];
    const result = await raiseFraudAlert(db, {
      category: 'failed_login_spike', severity: group.rows.length >= config.failedLoginMinCount * 2 ? 'high' : 'medium',
      title: 'Failed sign-in spike', description: group.rows.length + ' failed sign-in attempts in ' +
        config.windowMinutes + ' minutes. Check whether credential stuffing or scanning is underway.',
      organisationId: group.organisationId, actorUserId: eventActorId(first), ipAddress: group.ip === 'unknown' ? null : group.ip,
      userAgent: eventUserAgent(first), evidence: { count: group.rows.length, windowMinutes: config.windowMinutes, minCount: config.failedLoginMinCount },
      dedupeKey: 'failed_login_spike:' + group.organisationId + ':' + group.ip + ':' + bucket
    });
    if (result.created) created += 1;
  }
  return { detected, created };
}

async function notifyPlatformAdmins(db, alertRow) {
  try {
    const platform = await db.one("SELECT id FROM organisations WHERE slug = 're-el-platform' ORDER BY created_at LIMIT 1");
    if (!platform) return;
    const users = await db.many(
      `SELECT DISTINCT m.user_id FROM memberships m
         JOIN membership_roles mr ON mr.membership_id = m.id
         JOIN roles r ON r.id = mr.role_id
        WHERE m.organisation_id = $1 AND m.status = 'active'
          AND mr.status = 'active' AND (mr.expires_at IS NULL OR mr.expires_at > now())
          AND r.role_key = 'platform_super_admin'`, [platform.id]
    );
    if (!users.length) return;
    await createNotification(db, { organisationId: platform.id }, {
      recipientUserIds: users.map((user) => user.user_id), type: 'general',
      title: alertRow.title, body: shortText(alertRow.description, 500) || '',
      resourceType: 'fraud_alert', resourceId: alertRow.id, organisationId: platform.id,
      url: '#/platform/fraud-alerts'
    });
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') console.error('[fraud] notification failed', error.message);
  }
}

async function raiseFraudAlert(db, alert) {
  if (!CATEGORIES.has(alert.category)) throw new Error('Unknown fraud alert category.');
  const severity = SEVERITIES.has(alert.severity) ? alert.severity : 'medium';
  const evidence = alert.evidence && typeof alert.evidence === 'object' ? alert.evidence : {};
  const title = shortText(alert.title || 'Security alert', 200) || 'Security alert';
  const description = String(alert.description || '').slice(0, 5000);
  const dedupeKey = String(alert.dedupeKey || '').slice(0, 300);
  if (!dedupeKey) throw new Error('Fraud alerts require a deduplication key.');
  const existing = await db.one('SELECT * FROM fraud_alerts WHERE dedupe_key = $1', [dedupeKey]);
  if (existing) {
    await db.query(
      `UPDATE fraud_alerts SET last_seen_at = now(), evidence = $2::jsonb,
         title = $3, description = $4, severity = $5 WHERE id = $1`,
      [existing.id, JSON.stringify(evidence), title, description, severity]
    );
    return { alert: { ...existing, title, description, severity, evidence, last_seen_at: new Date().toISOString() }, created: false };
  }

  const row = await db.one(
    `INSERT INTO fraud_alerts (
      category, severity, organisation_id, actor_user_id, ip_address, user_agent,
      title, description, evidence, dedupe_key
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) RETURNING *`,
    [alert.category, severity, alert.organisationId || null, alert.actorUserId || null,
      shortText(alert.ipAddress, 64), shortText(alert.userAgent, 500), title, description, JSON.stringify(evidence), dedupeKey]
  );
  await recordAudit(db, { requestId: 'fraud-' + row.id, ip: alert.ipAddress || null, user: null }, {
    action: 'fraud.alert_raised', resourceType: 'fraud_alert', resourceId: row.id,
    organisationId: alert.organisationId || null,
    metadata: { category: alert.category, severity, title, dedupeKey }
  });
  await notifyPlatformAdmins(db, row);
  return { alert: row, created: true };
}

async function runFraudScan(db, options = {}) {
  const config = scanConfig(options);
  const startedAt = new Date().toISOString();
  const errors = [];
  const scans = {};
  const steps = [
    ['activitySpikes', () => scanActivitySpikes(db, { ...options, now: config.now })],
    ['newDevices', () => scanNewDevices(db, { ...options, now: config.now })],
    ['paymentDestinationChanges', () => scanPaymentDestinationChanges(db, { ...options, now: config.now })],
    ['botLikeSignups', () => scanBotLikeSignups(db, { ...options, now: config.now })],
    ['failedLogins', () => scanFailedLogins(db, { ...options, now: config.now })]
  ];
  for (const [name, run] of steps) {
    try { scans[name] = await run(); } catch (error) {
      scans[name] = { detected: 0, created: 0, error: error.message };
      errors.push({ scan: name, message: error.message });
      if (process.env.NODE_ENV !== 'test') console.error('[fraud] scan failed', { scan: name, message: error.message });
    }
  }
  const alertsRaised = Object.values(scans).reduce((sum, scan) => sum + Number((scan && scan.created) || 0), 0);
  const completedAt = new Date().toISOString();
  await recordAudit(db, { requestId: 'fraud-scan-' + startedAt, ip: null, user: null }, {
    action: 'fraud.scan_completed', resourceType: 'fraud_scan', metadata: { alertsRaised, errors: errors.length, startedAt, completedAt }
  });
  return {
    ok: errors.length === 0, startedAt, completedAt, alertsRaised, scans, errors,
    windowMinutes: config.windowMinutes, baselineDays: config.baselineDays
  };
}

module.exports = {
  runFraudScan, scanActivitySpikes, scanNewDevices, scanPaymentDestinationChanges,
  scanBotLikeSignups, scanFailedLogins, raiseFraudAlert, analyzeActivitySpikes,
  analyzeBotLikeSignups, scanConfig, emailDomain, botLikeName, PAYMENT_DESTINATION_FIELDS,
  CATEGORIES
};
