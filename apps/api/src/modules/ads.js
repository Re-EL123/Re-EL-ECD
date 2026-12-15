'use strict';

const { AppError, fail } = require('../../../../packages/contracts/errors');
const { validate } = require('../../../../packages/contracts/validate');
const { parsePagination } = require('../utils/http');
const { recordAudit } = require('../services/audit-service');
const ads = require('../services/ads-service');

const ADMIN = { platformOnly: true, permission: 'platform.ads.manage' };
// Delivery is for every signed-in area; any one of the common read
// permissions below proves a normal membership (gate-only collectors are
// deliberately excluded from ad surfaces).
const DELIVERY = {
  permissionMode: 'any',
  permission: [
    'organisation.read.daycare', 'media.read.daycare', 'curriculum.read.daycare',
    'attendance.read.assigned', 'staff.read.daycare', 'finance.read.daycare',
    'admissions.read.daycare', 'learners.read.assigned', 'parent.read.own',
    'platform.organisations.read'
  ]
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function adColumns(alias) {
  const a = alias ? alias + '.' : '';
  return `${a}id, ${a}title, ${a}kind, ${a}status, ${a}creative_type AS "creativeType",
    ${a}image_url AS "imageUrl", ${a}video_url AS "videoUrl", ${a}link_url AS "linkUrl",
    ${a}headline, ${a}body_text AS "bodyText", ${a}audience, ${a}priority,
    ${a}starts_at AS "startsAt", ${a}ends_at AS "endsAt",
    ${a}frequency_cap_per_day AS "frequencyCapPerDay", ${a}max_impressions AS "maxImpressions",
    ${a}closeable, ${a}created_by AS "createdBy", ${a}created_at AS "createdAt", ${a}updated_at AS "updatedAt"`;
}

async function withTotals(db, rows) {
  if (!rows.length) return rows;
  const ids = rows.map((r) => r.id);
  const totals = await db.many(
    `SELECT ad_id,
       COUNT(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
       COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks,
       COUNT(*) FILTER (WHERE event_type = 'dismiss')::int AS dismissals,
       COUNT(*) FILTER (WHERE event_type = 'video_play')::int AS "videoPlays",
       COUNT(*) FILTER (WHERE event_type = 'video_complete')::int AS "videoCompletes",
       COUNT(DISTINCT user_id) FILTER (WHERE event_type = 'impression')::int AS "uniqueUsers",
       COUNT(DISTINCT organisation_id) FILTER (WHERE event_type = 'impression')::int AS "uniqueOrgs"
     FROM ad_events WHERE ad_id = ANY($1::uuid[]) GROUP BY ad_id`, [ids]
  );
  const byId = {};
  totals.forEach((t) => { byId[t.ad_id] = t; });
  return rows.map((row) => {
    const t = byId[row.id] || {};
    const impressions = Number(t.impressions || 0);
    const clicks = Number(t.clicks || 0);
    return Object.assign({}, row, {
      impressions, clicks,
      dismissals: Number(t.dismissals || 0),
      videoPlays: Number(t.videoPlays || 0),
      videoCompletes: Number(t.videoCompletes || 0),
      uniqueUsers: Number(t.uniqueUsers || 0),
      uniqueOrgs: Number(t.uniqueOrgs || 0),
      ctr: impressions ? Math.round((clicks / impressions) * 1000) / 10 : 0
    });
  });
}

function viewerFor(ctx, requestedArea) {
  const roles = (ctx.access && ctx.access.roles) || [];
  const isPlatformOrg = Boolean(ctx.organisation && ctx.organisation.slug === 're-el-platform');
  let area = 'app';
  if (isPlatformOrg) area = 'platform';
  else if (requestedArea === 'parent' && roles.includes('parent_guardian')) area = 'parent';
  return {
    area,
    roleKeys: roles,
    roleKey: roles[0] || null,
    organisationId: ctx.organisationId || null
  };
}

function register(router) {
  // ---- Platform administration -------------------------------------------
  router.get('/platform/ads/stats/overview', async (ctx) => {
    const days = Math.max(1, Math.min(90, Number(ctx.query.days || 30) || 30));
    const totals = await ctx.db.one(
      `SELECT
         COUNT(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
         COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks,
         COUNT(*) FILTER (WHERE event_type = 'dismiss')::int AS dismissals,
         COUNT(*) FILTER (WHERE event_type = 'video_play')::int AS "videoPlays",
         COUNT(*) FILTER (WHERE event_type = 'video_complete')::int AS "videoCompletes",
         COUNT(DISTINCT user_id) FILTER (WHERE event_type = 'impression')::int AS "uniqueUsers",
         COUNT(DISTINCT ad_id) FILTER (WHERE event_type = 'impression')::int AS "adsInUse"
       FROM ad_events WHERE created_at >= now() - ($1::int * INTERVAL '1 day')`, [days]
    );
    const byKind = await ctx.db.many(
      `SELECT a.kind,
         COUNT(e.*) FILTER (WHERE e.event_type = 'impression')::int AS impressions,
         COUNT(e.*) FILTER (WHERE e.event_type = 'click')::int AS clicks
       FROM ads a LEFT JOIN ad_events e ON e.ad_id = a.id AND e.created_at >= now() - ($1::int * INTERVAL '1 day')
       GROUP BY a.kind ORDER BY a.kind`, [days]
    );
    const activeAds = await ctx.db.one(`SELECT COUNT(*)::int AS total FROM ads WHERE status = 'active'`);
    const impressions = Number(totals.impressions || 0);
    const clicks = Number(totals.clicks || 0);
    return {
      days, activeAds: activeAds.total, impressions, clicks,
      dismissals: Number(totals.dismissals || 0),
      videoPlays: Number(totals.videoPlays || 0),
      videoCompletes: Number(totals.videoCompletes || 0),
      uniqueUsers: Number(totals.uniqueUsers || 0),
      adsInUse: Number(totals.adsInUse || 0),
      ctr: impressions ? Math.round((clicks / impressions) * 1000) / 10 : 0,
      byKind
    };
  }, ADMIN);

  router.get('/platform/ads', async (ctx) => {
    const { page, pageSize, offset } = parsePagination(ctx.query);
    const status = ctx.query.status || null;
    const kind = ctx.query.kind || null;
    const q = ctx.query.q ? '%' + String(ctx.query.q).trim() + '%' : null;
    const filters = `($1::text IS NULL OR status = $1) AND ($2::text IS NULL OR kind = $2)
      AND ($3::text IS NULL OR title ILIKE $3)`;
    const params = [status, kind, q];
    const total = await ctx.db.one(`SELECT COUNT(*)::int AS total FROM ads WHERE ${filters}`, params);
    const rows = await ctx.db.many(
      `SELECT ${adColumns('')} FROM ads WHERE ${filters} ORDER BY priority DESC, created_at DESC LIMIT $4 OFFSET $5`,
      [...params, pageSize, offset]
    );
    ctx.meta.page = page;
    ctx.meta.pageSize = pageSize;
    ctx.meta.total = total.total;
    ctx.meta.totalPages = Math.max(1, Math.ceil(Number(total.total || 0) / pageSize));
    return withTotals(ctx.db, rows);
  }, ADMIN);

  router.post('/platform/ads', async (ctx) => {
    const input = ads.validateAdInput(ctx.body || {});
    const row = await ctx.db.one(
      `INSERT INTO ads (title, kind, status, creative_type, image_url, video_url, link_url, headline,
         body_text, audience, priority, starts_at, ends_at, frequency_cap_per_day, max_impressions, closeable, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17)
       RETURNING ${adColumns('')}`,
      [input.title, input.kind, input.status, input.creativeType, input.imageUrl, input.videoUrl, input.linkUrl,
        input.headline, input.bodyText, JSON.stringify(input.audience || {}), input.priority, input.startsAt,
        input.endsAt, input.frequencyCapPerDay, input.maxImpressions, input.closeable, ctx.user.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'ad.created', resourceType: 'ad', resourceId: row.id,
      metadata: { kind: row.kind, status: row.status, creativeType: row.creativeType, title: row.title }
    });
    return withTotals(ctx.db, [row]).then((rows) => rows[0]);
  }, ADMIN);

  router.get('/platform/ads/:id/stats', async (ctx) => {
    if (!UUID_RE.test(ctx.params.id)) throw new AppError('NOT_FOUND');
    const days = Math.max(1, Math.min(90, Number(ctx.query.days || 30) || 30));
    const ad = await ctx.db.one(`SELECT ${adColumns('')} FROM ads WHERE id = $1`, [ctx.params.id]);
    if (!ad) throw new AppError('NOT_FOUND');
    const totals = (await withTotals(ctx.db, [ad]))[0];
    const byDay = await ctx.db.many(
      `SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
         COUNT(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
         COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks,
         COUNT(*) FILTER (WHERE event_type = 'dismiss')::int AS dismissals
       FROM ad_events WHERE ad_id = $1 AND created_at >= now() - ($2::int * INTERVAL '1 day')
       GROUP BY 1 ORDER BY 1`, [ad.id, days]
    );
    const byRole = await ctx.db.many(
      `SELECT COALESCE(role_key, 'Unknown') AS role,
         COUNT(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
         COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks
       FROM ad_events WHERE ad_id = $1 GROUP BY 1 ORDER BY impressions DESC LIMIT 15`, [ad.id]
    );
    const byArea = await ctx.db.many(
      `SELECT COALESCE(area, 'app') AS area,
         COUNT(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
         COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks
       FROM ad_events WHERE ad_id = $1 GROUP BY 1 ORDER BY impressions DESC`, [ad.id]
    );
    const byOrg = await ctx.db.many(
      `SELECT o.id, o.name,
         COUNT(*) FILTER (WHERE e.event_type = 'impression')::int AS impressions,
         COUNT(*) FILTER (WHERE e.event_type = 'click')::int AS clicks
       FROM ad_events e JOIN organisations o ON o.id = e.organisation_id
       WHERE e.ad_id = $1 GROUP BY o.id, o.name ORDER BY impressions DESC LIMIT 15`, [ad.id]
    );
    return Object.assign({}, totals, { rangeDays: days, byDay, byRole, byArea, byOrg });
  }, ADMIN);

  router.patch('/platform/ads/:id', async (ctx) => {
    if (!UUID_RE.test(ctx.params.id)) throw new AppError('NOT_FOUND');
    const existing = await ctx.db.one(`SELECT * FROM ads WHERE id = $1`, [ctx.params.id]);
    if (!existing) throw new AppError('NOT_FOUND');
    const current = {
      creativeType: existing.creative_type, imageUrl: existing.image_url, videoUrl: existing.video_url,
      headline: existing.headline, bodyText: existing.body_text,
      startsAt: existing.starts_at ? new Date(existing.starts_at).toISOString() : null,
      endsAt: existing.ends_at ? new Date(existing.ends_at).toISOString() : null
    };
    const input = ads.validateAdInput(ctx.body || {}, { partial: true, current });
    const sets = [];
    const params = [ctx.params.id];
    const add = (column, value) => { params.push(value); sets.push(column + ' = $' + params.length); };
    if ('title' in input) add('title', input.title);
    if ('kind' in input) add('kind', input.kind);
    if ('status' in input) add('status', input.status);
    if ('creativeType' in input) add('creative_type', input.creativeType);
    if ('imageUrl' in input) add('image_url', input.imageUrl);
    if ('videoUrl' in input) add('video_url', input.videoUrl);
    if ('linkUrl' in input) add('link_url', input.linkUrl);
    if ('headline' in input) add('headline', input.headline);
    if ('bodyText' in input) add('body_text', input.bodyText);
    if ('audience' in input) { params.push(JSON.stringify(input.audience || {})); sets.push('audience = $' + params.length + '::jsonb'); }
    if ('priority' in input) add('priority', input.priority);
    if ('startsAt' in input) add('starts_at', input.startsAt);
    if ('endsAt' in input) add('ends_at', input.endsAt);
    if ('frequencyCapPerDay' in input) add('frequency_cap_per_day', input.frequencyCapPerDay);
    if ('maxImpressions' in input) add('max_impressions', input.maxImpressions);
    if ('closeable' in input) add('closeable', input.closeable);
    if (!sets.length) {
      const fresh = await ctx.db.one(`SELECT ${adColumns('')} FROM ads WHERE id = $1`, [ctx.params.id]);
      return withTotals(ctx.db, [fresh]).then((rows) => rows[0]);
    }
    sets.push('updated_at = now()');
    const row = await ctx.db.one(
      `UPDATE ads SET ${sets.join(', ')} WHERE id = $1 RETURNING ${adColumns('')}`, params
    );
    await recordAudit(ctx.db, ctx, {
      action: 'ad.updated', resourceType: 'ad', resourceId: row.id,
      metadata: { changedFields: Object.keys(input), status: row.status, kind: row.kind }
    });
    return withTotals(ctx.db, [row]).then((rows) => rows[0]);
  }, ADMIN);

  router.post('/platform/ads/:id/duplicate', async (ctx) => {
    if (!UUID_RE.test(ctx.params.id)) throw new AppError('NOT_FOUND');
    const source = await ctx.db.one(`SELECT * FROM ads WHERE id = $1`, [ctx.params.id]);
    if (!source) throw new AppError('NOT_FOUND');
    const row = await ctx.db.one(
      `INSERT INTO ads (title, kind, status, creative_type, image_url, video_url, link_url, headline,
         body_text, audience, priority, starts_at, ends_at, frequency_cap_per_day, max_impressions, closeable, created_by)
       VALUES ($1,$2,'draft',$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17)
       RETURNING ${adColumns('')}`,
      [String(source.title).slice(0, 150) + ' (copy)', source.kind, source.creative_type,
        source.image_url, source.video_url, source.link_url, source.headline, source.body_text,
        JSON.stringify(source.audience || {}), source.priority, source.starts_at, source.ends_at,
        source.frequency_cap_per_day, source.max_impressions, source.closeable, ctx.user.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'ad.duplicated', resourceType: 'ad', resourceId: row.id,
      metadata: { sourceAdId: source.id, kind: row.kind }
    });
    return withTotals(ctx.db, [row]).then((rows) => rows[0]);
  }, ADMIN);

  router.delete('/platform/ads/:id', async (ctx) => {
    if (!UUID_RE.test(ctx.params.id)) throw new AppError('NOT_FOUND');
    const existing = await ctx.db.one(`SELECT id, title, kind, status FROM ads WHERE id = $1`, [ctx.params.id]);
    if (!existing) throw new AppError('NOT_FOUND');
    await ctx.db.query(`DELETE FROM ads WHERE id = $1`, [ctx.params.id]);
    await recordAudit(ctx.db, ctx, {
      action: 'ad.deleted', resourceType: 'ad', resourceId: existing.id,
      metadata: { title: existing.title, kind: existing.kind, status: existing.status }
    });
    return { deleted: true, id: existing.id };
  }, ADMIN);

  // ---- Delivery (signed-in areas) -----------------------------------------
  router.get('/ads/serve', async (ctx) => {
    const kind = String(ctx.query.kind || 'banner');
    if (!ads.KINDS.includes(kind)) fail('VALIDATION', [{ field: 'kind', message: 'Kind must be banner, popup or inline.' }]);
    const viewer = viewerFor(ctx, String(ctx.query.area || 'app'));
    const sub = await ctx.db.one(
      `SELECT plan_key AS "planKey" FROM platform_subscriptions WHERE organisation_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [viewer.organisationId]
    ).catch(() => null);
    viewer.planKey = sub ? sub.planKey : null;
    const candidates = await ctx.db.many(
      `SELECT ${adColumns('a')},
         (SELECT COUNT(*)::int FROM ad_events e WHERE e.ad_id = a.id AND e.event_type = 'impression' AND e.created_at >= now() - INTERVAL '1 day') AS impressionsToday,
         (SELECT COUNT(*)::int FROM ad_events e WHERE e.ad_id = a.id AND e.event_type = 'impression') AS impressionsTotal,
         (SELECT COUNT(*)::int FROM ad_events e WHERE e.ad_id = a.id AND e.event_type = 'impression' AND e.user_id = $2 AND e.created_at >= now() - INTERVAL '1 day') AS userImpressionsToday
       FROM ads a
       WHERE a.status = 'active' AND a.kind = $1
       ORDER BY a.priority DESC, a.created_at DESC
       LIMIT 25`,
      [kind, ctx.user.id]
    );
    const eligibleAds = candidates.filter((ad) => {
      if (!ads.isWithinSchedule(ad, new Date())) return false;
      if (!ads.audienceMatches(ad.audience, viewer)) return false;
      if (Number(ad.userImpressionsToday || 0) >= Number(ad.frequencyCapPerDay || 3)) return false;
      if (ad.maxImpressions && Number(ad.impressionsTotal || 0) >= Number(ad.maxImpressions)) return false;
      return true;
    });
    eligibleAds.sort((x, y) => (Number(y.priority) - Number(x.priority)) || (Number(x.impressionsToday || 0) - Number(y.impressionsToday || 0)));
    const pick = eligibleAds[0] || null;
    if (!pick) return { ad: null };
    return {
      ad: {
        id: pick.id, kind: pick.kind, creativeType: pick.creativeType,
        imageUrl: pick.imageUrl, videoUrl: pick.videoUrl, linkUrl: pick.linkUrl,
        headline: pick.headline, bodyText: pick.bodyText, closeable: pick.closeable
      }
    };
  }, DELIVERY);

  router.post('/ads/:id/events', async (ctx) => {
    if (!UUID_RE.test(ctx.params.id)) throw new AppError('NOT_FOUND');
    const body = validate(ctx.body || {}, {
      eventType: { type: 'string', required: true, enum: ['impression', 'click', 'dismiss', 'video_play', 'video_complete'] },
      placement: { type: 'string', optional: true, enum: ['banner', 'popup', 'inline'] },
      device: { type: 'string', optional: true, enum: ['mobile', 'desktop', 'tablet'] }
    });
    const ad = await ctx.db.one(`SELECT id, kind, status FROM ads WHERE id = $1`, [ctx.params.id]);
    if (!ad) throw new AppError('NOT_FOUND');
    const viewer = viewerFor(ctx, String((ctx.body || {}).area || 'app'));
    await ctx.db.query(
      `INSERT INTO ad_events (ad_id, event_type, user_id, organisation_id, role_key, area, placement, device)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [ad.id, body.eventType, ctx.user.id, viewer.organisationId, viewer.roleKey,
        viewer.area, body.placement || ad.kind, body.device || null]
    );
    return { recorded: true };
  }, DELIVERY);
}

module.exports = { register };
