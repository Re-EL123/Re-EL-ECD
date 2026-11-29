'use strict';

const { validate } = require('../../../../packages/contracts/validate');
const { AppError, fail } = require('../../../../packages/contracts/errors');
const { recordAudit } = require('../services/audit-service');
const { createNotification } = require('../services/notification-service');
const { sendTemplate } = require('../services/email-service');
const { parsePagination } = require('../utils/http');
const bulk = require('../services/bulk-service');
const { has } = require('./helpers');
const { EVENT_KINDS, VISIBILITIES, COLOURS, KIND_META, markerRules, markerDefaults } = require('./calendar-markers');

async function oneOn(client, sql, params) {
  const result = await client.query(sql, params || []);
  return result.rows[0] || null;
}

function dateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

async function markerBranchId(ctx, announcement, body) {
  const ids = Array.isArray(announcement.branch_ids) ? announcement.branch_ids : [];
  if (ids.length) return ids[0];
  if (announcement.branch_id) return announcement.branch_id;
  if (body && body.branchId) return body.branchId;
  const row = await ctx.db.one('SELECT id FROM branches WHERE organisation_id = $1 ORDER BY created_at LIMIT 1', [ctx.organisationId]);
  if (!row) fail('VALIDATION', [{ field: 'eventDate', message: 'Add a branch before marking an announcement on the calendar.' }]);
  return row.id;
}

async function syncAnnouncementEvent(ctx, client, announcement, overrides) {
  const run = client ? (sql, params) => oneOn(client, sql, params) : (sql, params) => ctx.db.one(sql, params);
  const body = Object.assign({}, announcement, overrides || {});
  const date = dateOnly(overrides && overrides.eventDate !== undefined ? overrides.eventDate : announcement.event_date);
  if (!date) return null;
  const kind = EVENT_KINDS.includes(body.event_kind) ? body.event_kind : 'announcement';
  const meta = KIND_META[kind] || KIND_META.announcement;
  const defaults = markerDefaults({
    eventKind: kind,
    visibility: body.event_visibility || meta.visibility,
    colour: body.event_colour || meta.colour,
    allDay: true
  });
  const branchId = await markerBranchId(ctx, announcement, body);
  const end = dateOnly((overrides && overrides.eventEndDate !== undefined ? overrides.eventEndDate : announcement.event_end_date)) || null;
  if (end && end < date) fail('VALIDATION', [{ field: 'eventEndDate', message: 'The end date must be on or after the event date.' }]);
  const photos = (Array.isArray(announcement.attachment_urls) ? announcement.attachment_urls : []).slice(0, 12);
  const existing = await run('SELECT id FROM scheduled_activities WHERE source_announcement_id = $1', [announcement.id]);
  if (existing) {
    return run(
      `UPDATE scheduled_activities SET title = $1, starts_at = $2, ends_on = $3, event_kind = $4,
        visibility = $5, colour = $6, all_day = true, notes = $7, photo_urls = $8::jsonb,
        learner_id = $10
       WHERE id = $9 RETURNING *`,
      [announcement.title, `${date}T00:00:00Z`, end, kind, defaults.visibility, defaults.colour,
       announcement.body, JSON.stringify(photos), existing.id, announcement.learner_id || null]
    );
  }
  return run(
    `INSERT INTO scheduled_activities (organisation_id, branch_id, title, starts_at, ends_on, event_kind,
       visibility, colour, all_day, notes, photo_urls, source_announcement_id, learner_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,$9,$10,$11,$12) RETURNING *`,
    [ctx.organisationId, branchId, announcement.title, `${date}T00:00:00Z`, end, kind,
     defaults.visibility, defaults.colour, announcement.body, JSON.stringify(photos), announcement.id,
     announcement.learner_id || null]
  );
}

async function conversationAccess(ctx, conversationId) {
  const conversation = await ctx.db.one(
    'SELECT * FROM conversations WHERE id = $1 AND organisation_id = $2', [conversationId, ctx.organisationId]
  );
  if (!conversation) throw new AppError('NOT_FOUND');
  const participant = await ctx.db.one(
    'SELECT * FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2 AND left_at IS NULL',
    [conversation.id, ctx.user.id]
  );
  if (!participant && !has(ctx, 'announcements.manage.daycare')) {
    // Staff with organisation-wide communication rights may observe, but not post, without participation.
    throw new AppError('FORBIDDEN');
  }
  return { conversation, participant };
}

function register(router) {
  router.get('/announcements', async (ctx) => {
    const { page, pageSize, offset } = parsePagination(ctx.query);
    const audience = ctx.query.audience || null;
    const status = ctx.query.status || null;
    const isManager = has(ctx, 'announcements.manage.daycare');
    const visibilityUnrestricted = isManager || Boolean(ctx.access && ctx.access.orgWide);
    const viewerBranches = isManager ? [] : (ctx.access ? Array.from(ctx.access.branchIds || []) : []);
    const params = [ctx.organisationId, audience, isManager ? status : 'published',
      ctx.query.branchId || null, visibilityUnrestricted, viewerBranches];
    const rows = await ctx.db.many(
      `SELECT a.*, b.name AS branch_name, u.display_name AS created_by_name,
              (SELECT sa.id FROM scheduled_activities sa WHERE sa.source_announcement_id = a.id LIMIT 1) AS calendar_event_id,
              (sa.id IS NOT NULL) AS has_calendar_event
       FROM announcements a
       LEFT JOIN branches b ON b.id = a.branch_id
       LEFT JOIN users u ON u.id = a.created_by
       LEFT JOIN scheduled_activities sa ON sa.source_announcement_id = a.id
       WHERE a.organisation_id = $1
         AND ($2::text IS NULL OR a.audience_type = $2 OR a.audience_type = 'all')
         AND ($3::text IS NULL OR a.status = $3)
         AND (a.branch_id IS NULL OR $4::uuid IS NULL OR a.branch_id = $4::uuid)
         AND (($5::boolean)
              OR (a.branch_ids = '{}'::uuid[] AND a.branch_id IS NULL)
              OR (a.branch_ids && $6::uuid[])
              OR (a.branch_ids = '{}'::uuid[] AND a.branch_id = ANY($6::uuid[])))
       ORDER BY a.created_at DESC LIMIT $7 OFFSET $8`,
      [...params, pageSize, offset]
    );
    ctx.meta.page = page;
    ctx.meta.pageSize = pageSize;
    return rows;
  }, { permission: ['announcements.read.daycare', 'announcements.manage.daycare'], permissionMode: 'any' });

  router.post('/announcements', async (ctx) => {
    const body = validate(ctx.body, {
      title: { type: 'string', min: 3, max: 200 },
      body: { type: 'string', min: 3, max: 10000 },
      branchId: { type: 'string', uuid: true, optional: true },
      branchIds: { type: 'array', of: 'uuid', max: 20, optional: true },
      audienceType: { type: 'string', enum: ['all', 'staff', 'parents', 'guardians', 'teachers'], optional: true },
      attachmentUrls: { type: 'array', of: 'string', max: 20, optional: true },
      publish: { type: 'boolean', optional: true },
      eventDate: { type: 'string', date: true, optional: true },
      eventEndDate: { type: 'string', date: true, optional: true },
      eventKind: { type: 'string', enum: EVENT_KINDS, optional: true },
      eventColour: { type: 'string', enum: COLOURS, optional: true },
      eventVisibility: { type: 'string', enum: VISIBILITIES, optional: true },
      learnerId: { type: 'string', uuid: true, optional: true }
    });
    if (body.eventDate && body.eventEndDate && body.eventEndDate < body.eventDate) {
      fail('VALIDATION', [{ field: 'eventEndDate', message: 'The end date must be on or after the event date.' }]);
    }
    const branchIds = body.branchIds && body.branchIds.length
      ? Array.from(new Set(body.branchIds))
      : (body.branchId ? [body.branchId] : []);
    if (branchIds.length) {
      const found = await ctx.db.one(
        'SELECT COUNT(*)::int AS total FROM branches WHERE organisation_id = $1 AND id = ANY($2::uuid[])',
        [ctx.organisationId, branchIds]
      );
      if (!found || found.total !== branchIds.length) {
        fail('VALIDATION', [{ field: 'branchIds', message: 'One or more branches are unknown.' }]);
      }
    }
    const publish = body.publish === true;
    const announcement = await ctx.db.one(
      `INSERT INTO announcements (organisation_id, branch_id, branch_ids, title, body, audience_type, status,
        published_at, attachment_urls, created_by, event_date, event_end_date, event_kind, event_colour, event_visibility, learner_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
      [ctx.organisationId, branchIds.length === 1 ? branchIds[0] : null, branchIds,
        body.title, body.body, body.audienceType || 'all',
        publish ? 'published' : 'draft', publish ? new Date().toISOString() : null,
        JSON.stringify(body.attachmentUrls || []), ctx.user.id,
        body.eventDate || null, body.eventEndDate || null, body.eventKind || 'announcement',
        body.eventColour || null, body.eventVisibility || 'parents', body.learnerId || null]
    );
    if (announcement.event_date) await syncAnnouncementEvent(ctx, null, announcement, { branchId: branchIds[0] || null });
    if (publish) await dispatchAnnouncement(ctx, announcement);
    await recordAudit(ctx.db, ctx, {
      action: publish ? 'announcement.published' : 'announcement.created',
      resourceType: 'announcement', resourceId: announcement.id,
      branchId: branchIds.length === 1 ? branchIds[0] : null,
      metadata: { branchIds }
    });
    ctx.status = 201;
    return announcement;
  }, { permission: 'announcements.manage.daycare' });

  router.patch('/announcements/:id', async (ctx) => {
    const body = validate(ctx.body, {
      title: { type: 'string', min: 3, max: 200, optional: true },
      body: { type: 'string', min: 3, max: 10000, optional: true },
      audienceType: { type: 'string', enum: ['all', 'staff', 'parents', 'guardians', 'teachers'], optional: true },
      attachmentUrls: { type: 'array', of: 'string', max: 20, optional: true },
      eventDate: { type: 'string', date: true, optional: true },
      eventEndDate: { type: 'string', date: true, optional: true },
      eventKind: { type: 'string', enum: EVENT_KINDS, optional: true },
      eventColour: { type: 'string', enum: COLOURS, optional: true },
      eventVisibility: { type: 'string', enum: VISIBILITIES, optional: true },
      learnerId: { type: 'string', uuid: true, optional: true }
    });
    const announcement = await ctx.db.one('SELECT * FROM announcements WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!announcement) throw new AppError('NOT_FOUND');
    if (announcement.status === 'published') fail('CONFLICT', null, 'Published announcements cannot be edited. Create a new announcement.');
    const finalDate = body.eventDate === null ? null : dateOnly(body.eventDate || announcement.event_date);
    const finalEnd = body.eventEndDate === null ? null : dateOnly(body.eventEndDate || announcement.event_end_date);
    if (finalDate && finalEnd && finalEnd < finalDate) {
      fail('VALIDATION', [{ field: 'eventEndDate', message: 'The end date must be on or after the event date.' }]);
    }
    const updated = await ctx.db.one(
      `UPDATE announcements SET title = COALESCE($1,title), body = COALESCE($2,body),
        audience_type = COALESCE($3,audience_type),
        attachment_urls = CASE WHEN $4::jsonb IS NULL THEN attachment_urls ELSE $4::jsonb END,
        event_date = $5, event_end_date = $6,
        event_kind = CASE WHEN $7::text IS NULL THEN event_kind ELSE $7 END,
        event_colour = CASE WHEN $8::text IS NULL THEN event_colour ELSE $8 END,
        event_visibility = COALESCE($9,event_visibility),
        learner_id = CASE WHEN $11::boolean THEN $12 ELSE learner_id END
       WHERE id = $10 RETURNING *`,
      [body.title || null, body.body || null, body.audienceType || null,
        body.attachmentUrls ? JSON.stringify(body.attachmentUrls) : null,
        finalDate, finalEnd, body.eventKind || null, body.eventColour || null,
        body.eventVisibility || null, announcement.id,
        Object.prototype.hasOwnProperty.call(body, 'learnerId'), body.learnerId || null]
    );
    const linked = await ctx.db.one('SELECT id FROM scheduled_activities WHERE source_announcement_id = $1', [updated.id]);
    if (!finalDate && linked) {
      await ctx.db.query('DELETE FROM scheduled_activities WHERE id = $1', [linked.id]);
    } else if (finalDate) {
      await syncAnnouncementEvent(ctx, null, updated, { eventDate: finalDate, eventEndDate: finalEnd });
    }
    return updated;
  }, { permission: 'announcements.manage.daycare' });

  router.post('/announcements/:id/publish', async (ctx) => {
    const announcement = await ctx.db.one('SELECT * FROM announcements WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!announcement) throw new AppError('NOT_FOUND');
    if (announcement.status === 'published') fail('CONFLICT', null, 'This announcement is already published.');
    await ctx.db.query("UPDATE announcements SET status = 'published', published_at = now() WHERE id = $1", [announcement.id]);
    if (dateOnly(announcement.event_date)) await syncAnnouncementEvent(ctx, null, announcement, {});
    await dispatchAnnouncement(ctx, announcement);
    await recordAudit(ctx.db, ctx, {
      action: 'announcement.published', resourceType: 'announcement', resourceId: announcement.id
    });
    return ctx.db.one('SELECT * FROM announcements WHERE id = $1', [announcement.id]);
  }, { permission: 'announcements.manage.daycare' });

  router.post('/announcements/:id/archive', async (ctx) => {
    const announcement = await ctx.db.one('SELECT * FROM announcements WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!announcement) throw new AppError('NOT_FOUND');
    await ctx.db.query("UPDATE announcements SET status = 'archived' WHERE id = $1", [announcement.id]);
    await recordAudit(ctx.db, ctx, {
      action: 'announcement.archived', resourceType: 'announcement', resourceId: announcement.id
    });
    return { success: true };
  }, { permission: 'announcements.manage.daycare' });

  router.post('/announcements/bulk', async (ctx) => {
    const body = bulk.parse(ctx.body, ['publish', 'archive']);
    return bulk.run(ctx, {
      ids: body.ids,
      action: body.action,
      resourceType: 'announcement',
      auditAction: body.action === 'publish' ? 'announcement.published' : 'announcement.archived',
      handler: async (id) => {
        const announcement = await ctx.db.one(
          'SELECT * FROM announcements WHERE id = $1 AND organisation_id = $2', [id, ctx.organisationId]
        );
        if (!announcement) return { ok: false, reason: 'not found' };
        if (body.action === 'publish') {
          if (announcement.status === 'published') return { ok: false, reason: 'already published' };
          await ctx.db.query(
            "UPDATE announcements SET status = 'published', published_at = now() WHERE id = $1", [id]
          );
          await dispatchAnnouncement(ctx, announcement);
          return { ok: true, branchId: announcement.branch_id };
        }
        if (announcement.status === 'archived') return { ok: false, reason: 'already archived' };
        await ctx.db.query("UPDATE announcements SET status = 'archived' WHERE id = $1", [id]);
        return { ok: true, branchId: announcement.branch_id };
      }
    });
  }, { permission: 'announcements.manage.daycare' });

  router.post('/announcements/:id/calendar-event', async (ctx) => {
    const body = validate(ctx.body || {}, {
      eventDate: { type: 'string', date: true, optional: true },
      eventEndDate: { type: 'string', date: true, optional: true }
    });
    const announcement = await ctx.db.one('SELECT * FROM announcements WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!announcement) throw new AppError('NOT_FOUND');
    const existing = await ctx.db.one('SELECT * FROM scheduled_activities WHERE source_announcement_id = $1', [announcement.id]);
    if (existing) return existing;
    const eventDate = dateOnly(body.eventDate || announcement.event_date);
    if (!eventDate) fail('VALIDATION', [{ field: 'eventDate', message: 'Choose a date for this announcement first.' }]);
    const updated = await ctx.db.one(
      'UPDATE announcements SET event_date = $1, event_end_date = $2 WHERE id = $3 RETURNING *',
      [eventDate, dateOnly(body.eventEndDate || announcement.event_end_date), announcement.id]
    );
    const event = await syncAnnouncementEvent(ctx, null, updated, { eventDate, eventEndDate: body.eventEndDate });
    await recordAudit(ctx.db, ctx, {
      action: 'announcement.added_to_calendar', resourceType: 'scheduled_activity',
      resourceId: event.id, metadata: { announcementId: announcement.id }
    });
    ctx.status = 201;
    return event;
  }, { permission: 'announcements.manage.daycare' });

  router.get('/conversations', async (ctx) => {
    const rows = await ctx.db.many(
      `SELECT c.*, l.first_name AS learner_first_name, l.last_name AS learner_last_name,
        (SELECT COUNT(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL) AS message_count,
        (SELECT m.body FROM messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
          ORDER BY m.created_at DESC LIMIT 1) AS last_message,
        (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
          ORDER BY m.created_at DESC LIMIT 1) AS last_message_at
       FROM conversations c
       JOIN conversation_participants p ON p.conversation_id = c.id AND p.user_id = $1 AND p.left_at IS NULL
       LEFT JOIN learners l ON l.id = c.related_learner_id
       WHERE c.organisation_id = $2
       ORDER BY COALESCE((SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id = c.id), c.created_at) DESC`,
      [ctx.user.id, ctx.organisationId]
    );
    return rows;
  }, { permission: ['messages.read.own', 'announcements.manage.daycare'], permissionMode: 'any' });

  router.post('/conversations', async (ctx) => {
    const body = validate(ctx.body, {
      subject: { type: 'string', max: 200, optional: true },
      participantUserIds: { type: 'array', of: 'uuid', max: 30, optional: true },
      learnerId: { type: 'string', uuid: true, optional: true },
      conversationType: { type: 'string', enum: ['direct', 'group', 'classroom'], optional: true },
      message: { type: 'string', max: 5000, optional: true }
    });
    const participantIds = Array.from(new Set([...(body.participantUserIds || []), ctx.user.id]));
    for (const userId of participantIds) {
      if (userId === ctx.user.id) continue;
      const member = await ctx.db.one(
        "SELECT id FROM memberships WHERE user_id = $1 AND organisation_id = $2 AND status = 'active'",
        [userId, ctx.organisationId]
      );
      if (!member) fail('VALIDATION', [{ field: 'participantUserIds', message: 'Every participant must be an active organisation member.' }]);
    }
    if (body.learnerId) {
      const learner = await ctx.db.one('SELECT id FROM learners WHERE id = $1 AND organisation_id = $2',
        [body.learnerId, ctx.organisationId]);
      if (!learner) fail('VALIDATION', [{ field: 'learnerId', message: 'Unknown learner.' }]);
    }
    const conversation = await ctx.db.withTransaction(async (client) => {
      const row = (await client.query(
        `INSERT INTO conversations (organisation_id, subject, conversation_type, related_learner_id, created_by)
         VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [ctx.organisationId, body.subject || null, body.conversationType || 'direct',
          body.learnerId || null, ctx.user.id]
      )).rows[0];
      for (const userId of participantIds) {
        await client.query(
          `INSERT INTO conversation_participants (conversation_id, user_id, participant_role)
           VALUES ($1,$2,$3)`,
          [row.id, userId, userId === ctx.user.id ? 'owner' : 'member']
        );
      }
      if (body.message) {
        await client.query(
          'INSERT INTO messages (conversation_id, sender_user_id, body) VALUES ($1,$2,$3)',
          [row.id, ctx.user.id, body.message]
        );
      }
      return row;
    });
    if (body.message) {
      await createNotification(ctx.db, ctx, {
        recipientUserIds: participantIds.filter((id) => id !== ctx.user.id), type: 'message_received',
        title: body.subject || 'New message', body: body.message.slice(0, 200),
        resourceType: 'conversation', resourceId: conversation.id
      });
    }
    await recordAudit(ctx.db, ctx, {
      action: 'communication.conversation_created', resourceType: 'conversation', resourceId: conversation.id
    });
    ctx.status = 201;
    return conversation;
  }, { permission: 'messages.send.own' });

  router.get('/conversations/:id', async (ctx) => {
    const { conversation } = await conversationAccess(ctx, ctx.params.id);
    const participants = await ctx.db.many(
      `SELECT p.*, u.display_name, u.email, u.avatar_url FROM conversation_participants p
       JOIN users u ON u.id = p.user_id WHERE p.conversation_id = $1 AND p.left_at IS NULL`,
      [conversation.id]
    );
    const messages = await ctx.db.many(
      `SELECT m.*, u.display_name AS sender_name, u.avatar_url AS sender_avatar
       FROM messages m JOIN users u ON u.id = m.sender_user_id
       WHERE m.conversation_id = $1 AND m.deleted_at IS NULL ORDER BY m.created_at`,
      [conversation.id]
    );
    await ctx.db.query(
      'UPDATE conversation_participants SET last_read_at = now() WHERE conversation_id = $1 AND user_id = $2',
      [conversation.id, ctx.user.id]
    );
    return { ...conversation, participants, messages };
  }, { permission: ['messages.read.own', 'announcements.manage.daycare'], permissionMode: 'any' });

  router.post('/conversations/:id/messages', async (ctx) => {
    const { conversation, participant } = await conversationAccess(ctx, ctx.params.id);
    if (!participant) throw new AppError('FORBIDDEN');
    if (conversation.status === 'closed') fail('CONFLICT', null, 'This conversation is closed.');
    const body = validate(ctx.body, { body: { type: 'string', min: 1, max: 5000 } });
    const message = await ctx.db.one(
      'INSERT INTO messages (conversation_id, sender_user_id, body) VALUES ($1,$2,$3) RETURNING *',
      [conversation.id, ctx.user.id, body.body]
    );
    const others = await ctx.db.many(
      'SELECT user_id FROM conversation_participants WHERE conversation_id = $1 AND user_id <> $2 AND left_at IS NULL',
      [conversation.id, ctx.user.id]
    );
    if (others.length) {
      await createNotification(ctx.db, ctx, {
        recipientUserIds: others.map((o) => o.user_id), type: 'message_received',
        title: conversation.subject || 'New message', body: body.body.slice(0, 200),
        resourceType: 'conversation', resourceId: conversation.id
      });
    }
    await recordAudit(ctx.db, ctx, {
      action: 'communication.message_sent', resourceType: 'conversation', resourceId: conversation.id
    });
    ctx.status = 201;
    return message;
  }, { permission: 'messages.send.own' });

  router.post('/conversations/:id/read', async (ctx) => {
    const { conversation } = await conversationAccess(ctx, ctx.params.id);
    await ctx.db.query(
      'UPDATE conversation_participants SET last_read_at = now() WHERE conversation_id = $1 AND user_id = $2',
      [conversation.id, ctx.user.id]
    );
    return { success: true };
  }, { permission: 'messages.read.own' });

  router.post('/conversations/:id/close', async (ctx) => {
    const { conversation } = await conversationAccess(ctx, ctx.params.id);
    await ctx.db.query("UPDATE conversations SET status = 'closed' WHERE id = $1", [conversation.id]);
    await recordAudit(ctx.db, ctx, {
      action: 'communication.conversation_closed', resourceType: 'conversation', resourceId: conversation.id
    });
    return { success: true };
  }, { permission: 'messages.send.own' });

  router.get('/communications/overview', async (ctx) => {
    const unread = await ctx.db.one(
      'SELECT COUNT(*)::int AS total FROM notifications WHERE recipient_user_id = $1 AND read_at IS NULL', [ctx.user.id]
    );
    const announcements = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM announcements
       WHERE organisation_id = $1 AND status = 'published' AND created_at > now() - interval '30 days'`,
      [ctx.organisationId]
    );
    const conversations = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM conversation_participants p
       JOIN conversations c ON c.id = p.conversation_id
       WHERE p.user_id = $1 AND p.left_at IS NULL AND c.status = 'open'`, [ctx.user.id]
    );
    const deliveries = await ctx.db.many(
      `SELECT nd.channel, nd.delivery_status, COUNT(*)::int AS total
       FROM notification_deliveries nd JOIN notifications n ON n.id = nd.notification_id
       WHERE n.recipient_user_id = $1 GROUP BY nd.channel, nd.delivery_status`, [ctx.user.id]
    );
    return { unread: unread.total, recentAnnouncements: announcements.total, openConversations: conversations.total, deliveries };
  }, { permission: ['messages.read.own', 'announcements.read.daycare'], permissionMode: 'any' });
}

const STAFF_ROLE_KEYS = ['organisation_owner', 'principal', 'daycare_administrator', 'daycare_manager',
  'curriculum_coordinator', 'teacher', 'assistant_teacher', 'support_staff', 'finance_officer',
  'admissions_officer', 'substitute_staff'];
const TEACHER_ROLE_KEYS = ['curriculum_coordinator', 'teacher', 'assistant_teacher', 'substitute_staff'];

function staffAudienceFilter(audienceType) {
  if (audienceType === 'staff') return STAFF_ROLE_KEYS;
  if (audienceType === 'teachers') return TEACHER_ROLE_KEYS;
  return null;
}

async function dispatchAnnouncement(ctx, announcement) {
  const audienceFilter = staffAudienceFilter(announcement.audience_type);
  const wantsParents = ['all', 'parents', 'guardians'].includes(announcement.audience_type);
  const wantedBranches = Array.isArray(announcement.branch_ids) ? announcement.branch_ids : [];
  let recipients;
  if (!wantedBranches.length) {
    if (audienceFilter) {
      recipients = await ctx.db.many(
        `SELECT DISTINCT m.user_id, u.email FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN membership_roles mr ON mr.membership_id = m.id
         JOIN roles r ON r.id = mr.role_id
         WHERE m.organisation_id = $1 AND m.status = 'active' AND r.role_key = ANY($2)`,
        [ctx.organisationId, audienceFilter]
      );
    } else {
      recipients = await ctx.db.many(
        `SELECT m.user_id, u.email FROM memberships m JOIN users u ON u.id = m.user_id
         WHERE m.organisation_id = $1 AND m.status = 'active'`,
        [ctx.organisationId]
      );
    }
  } else {
    // Branch-scoped: staff who serve those branches (plus org-wide staff) and
    // guardians of children enrolled in those branches.
    const staff = audienceFilter || announcement.audience_type === 'all' || announcement.audience_type === 'parents' || announcement.audience_type === 'guardians'
      ? await ctx.db.many(
        `SELECT DISTINCT m.user_id, u.email FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN membership_roles mr ON mr.membership_id = m.id
         JOIN roles r ON r.id = mr.role_id
         WHERE m.organisation_id = $1 AND m.status = 'active'
           AND ($2::text[] IS NULL OR r.role_key = ANY($2))
           AND (NOT EXISTS (SELECT 1 FROM branch_memberships bm WHERE bm.membership_id = m.id)
             OR EXISTS (SELECT 1 FROM branch_memberships bm
                        WHERE bm.membership_id = m.id AND bm.branch_id = ANY($3::uuid[])))`,
        [ctx.organisationId, audienceFilter, wantedBranches]
      )
      : [];
    // 'parents' and 'guardians' are scoped purely to guardians of branch children.
    const includeParents = announcement.audience_type !== 'staff' && announcement.audience_type !== 'teachers';
    const parents = includeParents
      ? await ctx.db.many(
        `SELECT DISTINCT m.user_id, u.email FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN guardians g ON g.user_id = m.user_id AND g.organisation_id = $1
         JOIN learner_guardians lg ON lg.guardian_id = g.id
         JOIN learners l ON l.id = lg.learner_id
         WHERE m.organisation_id = $1 AND m.status = 'active' AND l.branch_id = ANY($2::uuid[])`,
        [ctx.organisationId, wantedBranches]
      )
      : [];
    if (announcement.audience_type === 'parents' || announcement.audience_type === 'guardians') {
      recipients = parents;
    } else {
      const seen = new Map();
      for (const recipient of [...staff, ...parents]) seen.set(recipient.user_id, recipient);
      recipients = Array.from(seen.values());
    }
  }
  if (!recipients.length) return;
  await createNotification(ctx.db, ctx, {
    recipientUserIds: recipients.map((r) => r.user_id), type: 'announcement',
    title: announcement.title, body: announcement.body.slice(0, 500),
    resourceType: 'announcement', resourceId: announcement.id
  });
  for (const recipient of recipients) {
    await sendTemplate(ctx.db, 'announcement', {
      to: recipient.email,
      organisationId: ctx.organisationId,
      metadata: { announcementId: announcement.id },
      data: {
        organisationName: ctx.organisation.name,
        title: announcement.title,
        body: announcement.body,
        url: '/#/app/communications'
      }
    });
  }
}

module.exports = { register };
