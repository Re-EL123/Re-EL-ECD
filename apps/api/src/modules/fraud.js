'use strict';

const { AppError } = require('../../../../packages/contracts/errors');
const { safeEqual } = require('../../../../packages/auth/password');
const { validate } = require('../../../../packages/contracts/validate');
const { parsePagination } = require('../utils/http');
const { recordAudit } = require('../services/audit-service');
const fraud = require('../services/fraud-monitoring-service');

function cronSecretOk(ctx) {
  const secret = String(process.env.CRON_SECRET || '').trim();
  const header = String((ctx.req.headers['authorization'] || ctx.req.headers['x-cron-secret'] || '')).trim();
  const presented = header.replace(/^Bearer\s+/i, '');
  if (!secret || !safeEqual(presented, secret)) throw new AppError('FORBIDDEN');
}

function register(router) {
  router.get('/platform/fraud-alerts', async (ctx) => {
    const { page, pageSize, offset } = parsePagination(ctx.query);
    const organisationId = ctx.query.organisationId || null;
    const status = ctx.query.status || null;
    const category = ctx.query.category || null;
    const filters = `($1::uuid IS NULL OR fa.organisation_id = $1::uuid)
        AND ($2::text IS NULL OR fa.status = $2)
        AND ($3::text IS NULL OR fa.category = $3)`;
    const params = [organisationId, status, category];
    const total = await ctx.db.one(`SELECT COUNT(*)::int AS total FROM fraud_alerts fa WHERE ${filters}`, params);
    const rows = await ctx.db.many(
      `SELECT fa.*, o.name AS organisation_name, u.display_name AS actor_name, u.email AS actor_email,
              ack.display_name AS acknowledged_by_name, resolver.display_name AS resolved_by_name,
              assigned.display_name AS assigned_to_name, assigned.email AS assigned_to_email
         FROM fraud_alerts fa
         LEFT JOIN organisations o ON o.id = fa.organisation_id
         LEFT JOIN users u ON u.id = fa.actor_user_id
         LEFT JOIN users ack ON ack.id = fa.acknowledged_by
         LEFT JOIN users resolver ON resolver.id = fa.resolved_by
         LEFT JOIN users assigned ON assigned.id = fa.assigned_to
        WHERE ${filters}
        ORDER BY fa.detected_at DESC, fa.id DESC LIMIT $4 OFFSET $5`, [...params, pageSize, offset]
    );
    ctx.meta.page = page;
    ctx.meta.pageSize = pageSize;
    ctx.meta.total = total.total;
    ctx.meta.totalPages = Math.max(1, Math.ceil(Number(total.total || 0) / pageSize));
    return rows;
  }, { platformOnly: true, permission: 'platform.audit.read' });

  router.patch('/platform/fraud-alerts/:id', async (ctx) => {
    const body = validate(ctx.body || {}, {
      status: { type: 'string', enum: ['open', 'acknowledged', 'investigating', 'resolved', 'false_positive'], optional: true },
      resolutionNotes: { type: 'string', max: 5000, optional: true },
      assignedTo: { type: 'string', uuid: true, optional: true }
    });
    const existing = await ctx.db.one('SELECT * FROM fraud_alerts WHERE id = $1', [ctx.params.id]);
    if (!existing) throw new AppError('NOT_FOUND');
    const status = body.status || existing.status;
    const resolutionNotes = body.resolutionNotes === undefined ? existing.resolution_notes : body.resolutionNotes;
    const isResolved = status === 'resolved' || status === 'false_positive';
    const wasResolved = existing.status === 'resolved' || existing.status === 'false_positive';
    const updated = await ctx.db.one(
      `UPDATE fraud_alerts SET
         status = $2,
         resolution_notes = $3,
         acknowledged_at = CASE WHEN $4::boolean THEN COALESCE(acknowledged_at, now()) ELSE acknowledged_at END,
         acknowledged_by = CASE WHEN $4::boolean THEN COALESCE(acknowledged_by, $5::uuid) ELSE acknowledged_by END,
         resolved_at = CASE WHEN $6::boolean THEN now() WHEN NOT $6::boolean THEN NULL ELSE resolved_at END,
         resolved_by = CASE WHEN $6::boolean THEN $5::uuid WHEN NOT $6::boolean THEN NULL ELSE resolved_by END,
         assigned_to = CASE WHEN $7::boolean THEN $8::uuid ELSE assigned_to END
       WHERE id = $1 RETURNING *`,
      [ctx.params.id, status, resolutionNotes, status !== 'open', ctx.user.id, isResolved,
        body.assignedTo !== undefined, body.assignedTo || null]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'fraud.alert_updated', resourceType: 'fraud_alert', resourceId: ctx.params.id,
      organisationId: existing.organisation_id, metadata: {
        fromStatus: existing.status, toStatus: status, resolutionNotesProvided: body.resolutionNotes !== undefined,
        wasResolved, assignedToProvided: body.assignedTo !== undefined, assignedTo: body.assignedTo || null
      }
    });
    // `assignedTo` is validated for forward compatibility. Ownership of a
    // review remains explicit in audit rather than silently changing another
    // user's queue. The current queue is shared across platform admins.
    return updated;
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  async function runScan(ctx, options = {}) { return fraud.runFraudScan(ctx.db, options); }

  router.post('/platform/fraud-scan', async (ctx) => runScan(ctx, ctx.body || {}),
    { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/automation/fraud-scan', async (ctx) => runScan(ctx, ctx.body || {}),
    { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/cron/fraud-scan', async (ctx) => {
    cronSecretOk(ctx);
    return runScan(ctx, {});
  }, { public: true, skipCsrf: true });

  // Vercel Cron sends GET. Keep the POST variant for CRON_SECRET-guarded
  // schedulers and tests. Both require the shared secret.
  router.get('/cron/fraud-scan', async (ctx) => {
    cronSecretOk(ctx);
    return runScan(ctx, {});
  }, { public: true, skipCsrf: true });
}

module.exports = { register };
