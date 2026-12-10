'use strict';

function safeText(value, max = 500) {
  return value == null ? null : String(value).slice(0, max);
}

function routeName(ctx) {
  if (ctx && ctx.route && ctx.route.pattern) return String(ctx.route.pattern).slice(0, 255);
  return '(unmatched)';
}

function requestMeta(ctx) {
  // Synthetic system events (scans, backups, provisioning) have no incoming
  // HTTP request. Leave their request fields empty rather than inventing a
  // request method or an "unmatched" route.
  if (!ctx || !ctx.req || typeof ctx.req !== 'object') {
    return { userAgent: null, method: null, route: null };
  }
  const req = ctx.req;
  const headers = req.headers || {};
  return {
    userAgent: safeText(headers['user-agent'], 500),
    method: safeText(req.method || 'GET', 12),
    route: routeName(ctx)
  };
}

async function recordActivity(db, ctx, details = {}) {
  if (!db) return;
  const meta = requestMeta(ctx || {});
  try {
    await db.query(
      `INSERT INTO activity_events (
        actor_user_id, organisation_id, session_id, request_id, method, route,
        status, ip_address, user_agent, impersonated_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        ctx && ctx.user ? ctx.user.id : null,
        ctx && ctx.organisationId ? ctx.organisationId : null,
        ctx && ctx.session ? ctx.session.id : null,
        ctx ? safeText(ctx.requestId, 100) : null,
        safeText(details.method || meta.method || 'GET', 12),
        safeText(details.route || meta.route || '/', 255),
        Number.isInteger(details.status) ? details.status : 200,
        ctx ? safeText(ctx.ip, 64) : null,
        safeText(details.userAgent || meta.userAgent, 500),
        ctx && ctx.impersonatedBy ? ctx.impersonatedBy : null
      ]
    );
  } catch (error) {
    // Observability must not take down the request being observed. Failures are
    // themselves operationally important, so make them visible in server logs.
    if (process.env.NODE_ENV !== 'test') {
      console.error('[activity] failed to record event', { route: meta.route, message: error.message });
    }
  }
}

module.exports = { recordActivity, requestMeta, routeName, safeText };
