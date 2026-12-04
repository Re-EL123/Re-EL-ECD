'use strict';

const { validate } = require('../../../../packages/contracts/validate');
const { AppError, fail } = require('../../../../packages/contracts/errors');
const { recordAudit } = require('../services/audit-service');
const { createNotification, notifyRole } = require('../services/notification-service');
const { sendTemplate } = require('../services/email-service');
const payfast = require('../services/payfast-service');
const { createPaymentIntent } = require('../services/payment-intent-service');
const { rateLimit } = require('../middleware/rate-limit');
const { parsePagination } = require('../utils/http');
const branding = require('../services/branding-service');
const bulk = require('../services/bulk-service');
const storage = require('../services/storage-service');
const { has, guardianLearnerIds, getLearner } = require('./helpers');

const FIELD_TYPES = ['text', 'textarea', 'email', 'phone', 'number', 'date', 'select', 'checkbox', 'checkboxes', 'radio', 'file', 'signature'];
// Uploads made while completing a form are owned by the form definition so
// staff can find every supporting document from the form's submission list.
const FORM_UPLOAD_OWNER = 'form_definition';

function normaliseFields(fields) {
  if (!Array.isArray(fields)) return [];
  const seen = new Set();
  return fields.map((field, index) => {
    if (!field || typeof field !== 'object') fail('VALIDATION', [{ field: 'schema', message: 'Each field must be an object.' }]);
    const key = String(field.key || `field_${index + 1}`).trim();
    if (!/^[a-z0-9_]+$/i.test(key)) fail('VALIDATION', [{ field: 'schema', message: `Invalid field key: ${key}` }]);
    if (seen.has(key)) fail('VALIDATION', [{ field: 'schema', message: `Duplicate field key: ${key}` }]);
    seen.add(key);
    const label = String(field.label || '').trim();
    if (!label) fail('VALIDATION', [{ field: 'schema', message: `Field ${key} requires a label.` }]);
    const type = FIELD_TYPES.includes(field.type) ? field.type : 'text';
    return {
      key, label, type,
      required: field.required === true,
      helpText: field.helpText ? String(field.helpText).slice(0, 500) : null,
      options: Array.isArray(field.options) ? field.options.map((o) => String(o).slice(0, 200)).slice(0, 50) : []
    };
  });
}

function validateSubmission(schema, data) {
  const errors = [];
  const clean = {};
  const fields = (schema && schema.fields) || [];
  for (const field of fields) {
    const value = data[field.key];
    const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
    if (empty) {
      if (field.required) errors.push({ field: field.key, message: `${field.label} is required.` });
      continue;
    }
    if (field.type === 'checkbox' && typeof value !== 'boolean' && value !== 'true' && value !== 'false') {
      errors.push({ field: field.key, message: `${field.label} must be true or false.` });
      continue;
    }
    if (field.type === 'checkboxes') {
      if (!Array.isArray(value)) {
        errors.push({ field: field.key, message: `${field.label} must be a list of choices.` });
        continue;
      }
      const chosen = value.map((entry) => String(entry));
      const invalid = field.options && field.options.length
        ? chosen.filter((entry) => !field.options.includes(entry))
        : [];
      if (invalid.length) {
        errors.push({ field: field.key, message: `${field.label} contains an invalid option.` });
        continue;
      }
      clean[field.key] = chosen.slice(0, 50);
      continue;
    }
    if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) {
      errors.push({ field: field.key, message: `${field.label} must be a valid email address.` });
      continue;
    }
    if (field.type === 'date' && Number.isNaN(Date.parse(value))) {
      errors.push({ field: field.key, message: `${field.label} must be a valid date.` });
      continue;
    }
    if (field.type === 'number' && !Number.isFinite(Number(value))) {
      errors.push({ field: field.key, message: `${field.label} must be a number.` });
      continue;
    }
    if (field.type === 'file' && !/^https?:\/\/\S+$/i.test(String(value))) {
      errors.push({ field: field.key, message: `${field.label} must be a link starting with http:// or https://.` });
      continue;
    }
    if (field.type === 'signature' && String(value).trim().length < 2) {
      errors.push({ field: field.key, message: `${field.label} must include the person’s full name.` });
      continue;
    }
    if (field.options && field.options.length && ['select', 'radio'].includes(field.type) && !field.options.includes(String(value))) {
      errors.push({ field: field.key, message: `${field.label} contains an invalid option.` });
      continue;
    }
    if (typeof value === 'string' && value.length > 5000) {
      errors.push({ field: field.key, message: `${field.label} is too long.` });
      continue;
    }
    // Store values in their natural type so reports, exports and the review
    // drawer do not have to guess whether "4" or "true" was a string.
    clean[field.key] = field.type === 'number' ? Number(value)
      : field.type === 'checkbox' ? (value === true || value === 'true')
        : value;
  }
  if (errors.length) throw new AppError('VALIDATION', errors);
  return clean;
}

/**
 * Reserve an upload for a form. The browser receives a presigned R2 URL and
 * uploads the bytes directly; only the resulting URL and metadata are stored.
 * Shared by staff, parent and public submissions so all three paths behave the
 * same way.
 */
async function beginFormUpload(ctx, { organisationId, formId, uploadedBy, filename, contentType, size }) {
  const described = storage.describeUpload({ filename, contentType, size });
  if (!described.valid) fail('VALIDATION', [{ field: 'contentType', message: described.reason }]);
  if (Number.isFinite(Number(size)) && Number(size) > described.maxBytes) {
    fail('VALIDATION', [{
      field: 'size',
      message: `This file is too large. The limit is ${Math.round(described.maxBytes / (1024 * 1024))} MB.`
    }]);
  }
  // Only after the payload is known-good do we require configured storage —
  // a bad MIME type is always a 422, unconfigured storage is a 409.
  if (!storage.isConfigured()) {
    fail('CONFLICT', null, 'File storage is not configured yet.');
  }
  const key = storage.buildKey({
    organisationId,
    scope: 'general',
    filename,
    contentType: described.mime
  });
  const url = storage.proxyPath(key);
  const upload = storage.presignPut(key, { contentType: described.mime });
  const asset = await ctx.db.one(
    `INSERT INTO media_assets (organisation_id, uploaded_by, scope, owner_type, owner_id, original_filename,
       storage_key, url, mime_type, size_bytes, kind, status)
     VALUES ($1,$2,'general',$3,$4,$5,$6,$7,$8,$9,$10,'pending') RETURNING *`,
    [organisationId, uploadedBy || null, FORM_UPLOAD_OWNER, formId, filename, key, url,
      described.mime, Number.isFinite(Number(size)) ? Number(size) : null, described.kind]
  );
  return {
    asset,
    upload: { url: upload.url, method: upload.method, headers: upload.headers, expiresAt: upload.expiresAt }
  };
}

async function completeFormUpload(ctx, { organisationId, formId, assetId }) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(assetId || ''))) {
    throw new AppError('NOT_FOUND');
  }
  const asset = await ctx.db.one(
    `SELECT * FROM media_assets WHERE id = $1 AND organisation_id = $2 AND owner_type = $3 AND owner_id = $4`,
    [assetId, organisationId, FORM_UPLOAD_OWNER, formId]
  );
  if (!asset || asset.status === 'deleted') throw new AppError('NOT_FOUND');
  return ctx.db.one(
    "UPDATE media_assets SET status = 'ready', completed_at = now() WHERE id = $1 RETURNING *",
    [asset.id]
  );
}

/**
 * The public shape of a form's payment settings. Never expose merchant
 * credentials; only whether payment is possible right now.
 */
function paymentFor(form) {
  const enabled = form.payment_enabled === true && Number(form.payment_amount || 0) > 0;
  if (!enabled) return { enabled: false, required: false, amount: 0, currency: form.payment_currency || null, description: null, available: false };
  return {
    enabled: true,
    required: form.payment_required !== false,
    amount: Number(form.payment_amount),
    currency: form.payment_currency || 'ZAR',
    description: form.payment_description || null,
    available: payfast.isConfigured()
  };
}

function payerEmailFrom(body, clean) {
  if (body.email) return body.email;
  if (clean && clean.email) return String(clean.email);
  if (clean && clean.guardian_email) return String(clean.guardian_email);
  if (clean) {
    const found = Object.entries(clean).find(([key, value]) =>
      /email/i.test(key) && typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
    if (found) return found[1];
  }
  return null;
}

async function submissionFor(ctx, formId, versionId, data, extra) {
  const submission = await ctx.db.one(
    `INSERT INTO form_submissions (organisation_id, form_definition_id, form_version_id, submitted_by_user_id,
      related_learner_id, submission_data, status, submitter_email)
     VALUES ($1,$2,$3,$4,$5,$6,'received',$7) RETURNING *`,
    [extra.organisationId, formId, versionId, extra.userId || null, extra.learnerId || null,
      JSON.stringify(data), extra.email || null]
  );
  return submission;
}

function register(router) {
  router.get('/forms', async (ctx) => {
    const forms = await ctx.db.many(
      `SELECT f.*, v.version_number, v.schema_json,
        (SELECT COUNT(*)::int FROM form_submissions s WHERE s.form_definition_id = f.id) AS submission_count,
        (SELECT COUNT(*)::int FROM form_submissions s WHERE s.form_definition_id = f.id AND s.status = 'received') AS pending_count
       FROM form_definitions f
       LEFT JOIN form_versions v ON v.id = f.current_version_id
       WHERE f.organisation_id = $1 AND f.status <> 'archived'
       ORDER BY f.name`, [ctx.organisationId]
    );
    return forms;
  }, { permission: ['forms.read.daycare', 'forms.submissions.review.daycare'], permissionMode: 'any' });

  router.post('/forms', async (ctx) => {
    const body = validate(ctx.body, {
      name: { type: 'string', min: 2, max: 200 },
      slug: { type: 'string', min: 2, max: 120, regex: /^[a-z0-9-]+$/ },
      formType: { type: 'string', max: 40, optional: true },
      description: { type: 'string', max: 2000, optional: true },
      isPublic: { type: 'boolean', optional: true },
      displayOnWebsite: { type: 'boolean', optional: true },
      paymentEnabled: { type: 'boolean', optional: true },
      paymentRequired: { type: 'boolean', optional: true },
      paymentAmount: { type: 'number', min: 0, max: 1000000, optional: true },
      paymentCurrency: { type: 'string', min: 3, max: 3, optional: true },
      paymentDescription: { type: 'string', max: 255, optional: true },
      fields: { type: 'array', max: 60, optional: true }
    });
    if (body.paymentEnabled === true && !(Number(body.paymentAmount) > 0)) {
      fail('VALIDATION', [{ field: 'paymentAmount', message: 'Set an amount greater than zero to take payments.' }]);
    }
    const existing = await ctx.db.one('SELECT id FROM form_definitions WHERE organisation_id = $1 AND slug = $2',
      [ctx.organisationId, body.slug]);
    if (existing) fail('CONFLICT', null, 'A form with that slug already exists.');
    const fields = normaliseFields(body.fields || []);
    const result = await ctx.db.withTransaction(async (client) => {
      const form = (await client.query(
        `INSERT INTO form_definitions (organisation_id, name, slug, form_type, description, is_public, created_by,
           display_on_website, payment_enabled, payment_required, payment_amount, payment_currency, payment_description)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [ctx.organisationId, body.name, body.slug, body.formType || 'general', body.description || null,
          body.isPublic === true, ctx.user.id,
          body.displayOnWebsite !== false,
          body.paymentEnabled === true,
          body.paymentRequired !== false,
          body.paymentEnabled === true ? Number(body.paymentAmount) : null,
          body.paymentCurrency ? body.paymentCurrency.toUpperCase() : null,
          body.paymentDescription || null]
      )).rows[0];
      const version = (await client.query(
        `INSERT INTO form_versions (form_definition_id, version_number, schema_json)
         VALUES ($1,1,$2) RETURNING *`,
        [form.id, JSON.stringify({ fields })]
      )).rows[0];
      await client.query('UPDATE form_definitions SET current_version_id = $1 WHERE id = $2', [version.id, form.id]);
      return { form, version };
    });
    await recordAudit(ctx.db, ctx, {
      action: 'form.created', resourceType: 'form_definition', resourceId: result.form.id
    });
    ctx.status = 201;
    return { ...result.form, current_version_id: result.version.id, version_number: 1, schema_json: result.version.schema_json };
  }, { permission: 'forms.manage.daycare' });

  router.get('/forms/:id', async (ctx) => {
    const form = await ctx.db.one('SELECT * FROM form_definitions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!form) throw new AppError('NOT_FOUND');
    const versions = await ctx.db.many(
      'SELECT * FROM form_versions WHERE form_definition_id = $1 ORDER BY version_number DESC', [form.id]
    );
    const current = versions.find((v) => v.id === form.current_version_id) || versions[0] || null;
    return { ...form, versions, current, latest: versions[0] || null };
  }, { permission: ['forms.read.daycare', 'forms.manage.daycare'], permissionMode: 'any' });

  router.patch('/forms/:id', async (ctx) => {
    const body = validate(ctx.body, {
      name: { type: 'string', min: 2, max: 200, optional: true },
      description: { type: 'string', max: 2000, optional: true },
      formType: { type: 'string', max: 40, optional: true },
      isPublic: { type: 'boolean', optional: true },
      displayOnWebsite: { type: 'boolean', optional: true },
      paymentEnabled: { type: 'boolean', optional: true },
      paymentRequired: { type: 'boolean', optional: true },
      paymentAmount: { type: 'number', min: 0, max: 1000000, optional: true },
      paymentCurrency: { type: 'string', min: 3, max: 3, optional: true },
      paymentDescription: { type: 'string', max: 255, optional: true }
    });
    const form = await ctx.db.one('SELECT * FROM form_definitions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!form) throw new AppError('NOT_FOUND');
    const paymentEnabled = body.paymentEnabled === undefined ? form.payment_enabled : body.paymentEnabled === true;
    const paymentAmount = body.paymentAmount === undefined ? form.payment_amount : body.paymentAmount;
    if (paymentEnabled && !(Number(paymentAmount) > 0)) {
      fail('VALIDATION', [{ field: 'paymentAmount', message: 'Set an amount greater than zero to take payments.' }]);
    }
    const updated = await ctx.db.one(
      `UPDATE form_definitions SET
         name = COALESCE($1,name), description = COALESCE($2,description), form_type = COALESCE($3,form_type),
         is_public = COALESCE($4,is_public), display_on_website = COALESCE($5,display_on_website),
         payment_enabled = $6, payment_required = COALESCE($7,payment_required),
         payment_amount = $8, payment_currency = COALESCE($9,payment_currency),
         payment_description = COALESCE($10,payment_description), updated_at = now()
       WHERE id = $11 RETURNING *`,
      [body.name === undefined ? null : body.name, body.description === undefined ? null : body.description,
        body.formType === undefined ? null : body.formType,
        body.isPublic === undefined ? null : body.isPublic,
        body.displayOnWebsite === undefined ? null : body.displayOnWebsite,
        paymentEnabled,
        body.paymentRequired === undefined ? null : body.paymentRequired,
        paymentEnabled ? Number(paymentAmount) : null,
        body.paymentCurrency ? body.paymentCurrency.toUpperCase() : null,
        body.paymentDescription === undefined ? null : body.paymentDescription,
        form.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'form.updated', resourceType: 'form_definition', resourceId: form.id,
      metadata: { paymentEnabled, displayOnWebsite: updated.display_on_website }
    });
    return updated;
  }, { permission: 'forms.manage.daycare' });

  router.post('/forms/:id/versions', async (ctx) => {
    const body = validate(ctx.body, {
      fields: { type: 'array', max: 60 },
      publish: { type: 'boolean', optional: true }
    });
    const form = await ctx.db.one('SELECT * FROM form_definitions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!form) throw new AppError('NOT_FOUND');
    const fields = normaliseFields(body.fields);
    const latest = await ctx.db.one(
      'SELECT MAX(version_number)::int AS version FROM form_versions WHERE form_definition_id = $1', [form.id]
    );
    const result = await ctx.db.withTransaction(async (client) => {
      const version = (await client.query(
        `INSERT INTO form_versions (form_definition_id, version_number, schema_json)
         VALUES ($1,$2,$3) RETURNING *`,
        [form.id, (latest.version || 0) + 1, JSON.stringify({ fields })]
      )).rows[0];
      if (body.publish === true) {
        await client.query('UPDATE form_versions SET published_at = now(), published_by = $1 WHERE id = $2',
          [ctx.user.id, version.id]);
        await client.query(
          "UPDATE form_definitions SET status = 'published', current_version_id = $1, updated_at = now() WHERE id = $2",
          [version.id, form.id]
        );
      }
      return version;
    });
    await recordAudit(ctx.db, ctx, {
      action: 'form.version_created', resourceType: 'form_definition', resourceId: form.id,
      metadata: { version: result.version_number, published: body.publish === true }
    });
    ctx.status = 201;
    return result;
  }, { permission: 'forms.manage.daycare' });

  router.post('/forms/:id/publish', async (ctx) => {
    const body = validate(ctx.body, {
      versionId: { type: 'string', uuid: true, optional: true },
      isPublic: { type: 'boolean', optional: true }
    });
    const form = await ctx.db.one('SELECT * FROM form_definitions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!form) throw new AppError('NOT_FOUND');
    let versionId = body.versionId;
    if (!versionId) {
      // Publish the newest version so fields a member of staff just saved
      // (for example a draft they expect to go live) are what actually goes
      // live, rather than silently re-publishing the older current version.
      const latest = await ctx.db.one(
        'SELECT id FROM form_versions WHERE form_definition_id = $1 ORDER BY version_number DESC LIMIT 1', [form.id]
      );
      if (!latest) fail('CONFLICT', null, 'Create a form version before publishing.');
      versionId = latest.id;
    }
    await ctx.db.withTransaction(async (client) => {
      await client.query(
        'UPDATE form_versions SET published_at = now(), published_by = $1 WHERE id = $2', [ctx.user.id, versionId]
      );
      await client.query(
        "UPDATE form_definitions SET status = 'published', current_version_id = $1, is_public = COALESCE($2,is_public) WHERE id = $3",
        [versionId, body.isPublic === undefined ? null : body.isPublic, form.id]
      );
    });
    await recordAudit(ctx.db, ctx, {
      action: 'form.published', resourceType: 'form_definition', resourceId: form.id, metadata: { versionId }
    });
    return ctx.db.one('SELECT * FROM form_definitions WHERE id = $1', [form.id]);
  }, { permission: 'forms.manage.daycare' });

  router.post('/forms/:id/archive', async (ctx) => {
    const form = await ctx.db.one('SELECT * FROM form_definitions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!form) throw new AppError('NOT_FOUND');
    await ctx.db.query("UPDATE form_definitions SET status = 'archived' WHERE id = $1", [form.id]);
    await recordAudit(ctx.db, ctx, { action: 'form.archived', resourceType: 'form_definition', resourceId: form.id });
    return { success: true };
  }, { permission: 'forms.manage.daycare' });

  router.post('/forms/bulk', async (ctx) => {
    const body = bulk.parse(ctx.body, ['publish', 'archive']);
    return bulk.run(ctx, {
      ids: body.ids,
      action: body.action,
      resourceType: 'form_definition',
      auditAction: body.action === 'publish' ? 'form.published' : 'form.archived',
      handler: async (id) => {
        const form = await ctx.db.one(
          'SELECT * FROM form_definitions WHERE id = $1 AND organisation_id = $2', [id, ctx.organisationId]
        );
        if (!form) return { ok: false, reason: 'not found' };
        if (body.action === 'archive') {
          if (form.status === 'archived') return { ok: false, reason: 'already archived' };
          await ctx.db.query("UPDATE form_definitions SET status = 'archived' WHERE id = $1", [form.id]);
          return { ok: true, metadata: { status: 'archived' } };
        }
        // Publish the newest version so field edits made as drafts go live
        // with them; only an explicit versionId overrides this.
        let versionId = form.current_version_id;
        if (!versionId) {
          const latest = await ctx.db.one(
            'SELECT id FROM form_versions WHERE form_definition_id = $1 ORDER BY version_number DESC LIMIT 1', [form.id]
          );
          if (!latest) return { ok: false, reason: 'no version to publish' };
          versionId = latest.id;
        }
        if (form.status === 'published') {
          const latest = await ctx.db.one(
            'SELECT id FROM form_versions WHERE form_definition_id = $1 ORDER BY version_number DESC LIMIT 1', [form.id]
          );
          if (!latest) return { ok: false, reason: 'no version to publish' };
          if (form.current_version_id === latest.id) return { ok: false, reason: 'already published' };
          versionId = latest.id;
        }
        await ctx.db.withTransaction(async (client) => {
          await client.query(
            'UPDATE form_versions SET published_at = now(), published_by = $1 WHERE id = $2', [ctx.user.id, versionId]
          );
          await client.query(
            "UPDATE form_definitions SET status = 'published', current_version_id = $1 WHERE id = $2",
            [versionId, form.id]
          );
        });
        return { ok: true, metadata: { versionId } };
      }
    });
  }, { permission: 'forms.manage.daycare' });

  // Uploads for staff and signed-in parents. The same endpoints serve both:
  // a parent only needs parent.forms.submit.own, while staff use their form
  // permissions, and R2 credentials never leave the API.
  router.post('/forms/:id/uploads', async (ctx) => {
    const body = validate(ctx.body, {
      filename: { type: 'string', min: 1, max: 255 },
      contentType: { type: 'string', max: 120 },
      size: { type: 'number', min: 1, max: 200 * 1024 * 1024, optional: true }
    });
    const form = await ctx.db.one('SELECT id FROM form_definitions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!form) throw new AppError('NOT_FOUND');
    ctx.status = 201;
    return beginFormUpload(ctx, {
      organisationId: ctx.organisationId,
      formId: form.id,
      uploadedBy: ctx.user && ctx.user.id,
      filename: body.filename,
      contentType: body.contentType,
      size: body.size
    });
  }, {
    permission: ['parent.forms.submit.own', 'forms.read.daycare', 'forms.manage.daycare'],
    permissionMode: 'any'
  });

  router.post('/forms/:id/uploads/:assetId/complete', async (ctx) => {
    const form = await ctx.db.one('SELECT id FROM form_definitions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!form) throw new AppError('NOT_FOUND');
    return completeFormUpload(ctx, {
      organisationId: ctx.organisationId,
      formId: form.id,
      assetId: ctx.params.assetId
    });
  }, {
    permission: ['parent.forms.submit.own', 'forms.read.daycare', 'forms.manage.daycare'],
    permissionMode: 'any'
  });

  router.get('/forms/:id/submissions', async (ctx) => {
    const form = await ctx.db.one('SELECT * FROM form_definitions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!form) throw new AppError('NOT_FOUND');
    const { page, pageSize, offset } = parsePagination(ctx.query);
    const status = ctx.query.status || null;
    const total = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM form_submissions
       WHERE form_definition_id = $1 AND ($2::text IS NULL OR status = $2)`, [form.id, status]
    );
    const rows = await ctx.db.many(
      `SELECT s.*, l.first_name, l.last_name FROM form_submissions s
       LEFT JOIN learners l ON l.id = s.related_learner_id
       WHERE s.form_definition_id = $1 AND ($2::text IS NULL OR s.status = $2)
       ORDER BY s.submitted_at DESC LIMIT $3 OFFSET $4`, [form.id, status, pageSize, offset]
    );
    ctx.meta.page = page;
    ctx.meta.pageSize = pageSize;
    ctx.meta.total = total.total;
    return rows;
  }, { permission: 'forms.submissions.review.daycare' });

  router.post('/forms/:id/submit', async (ctx) => {
    const body = validate(ctx.body, {
      data: { type: 'object' },
      learnerId: { type: 'string', uuid: true, optional: true }
    });
    const form = await ctx.db.one(
      "SELECT * FROM form_definitions WHERE id = $1 AND organisation_id = $2 AND status = 'published'",
      [ctx.params.id, ctx.organisationId]
    );
    if (!form) throw new AppError('NOT_FOUND');
    const version = await ctx.db.one('SELECT * FROM form_versions WHERE id = $1', [form.current_version_id]);
    if (!version) fail('CONFLICT', null, 'This form has no published version.');
    let learnerId = body.learnerId || null;
    if (learnerId) {
      const allowed = await guardianLearnerIds(ctx, learnerId);
      if (allowed.length) await getLearner(ctx, learnerId, { parent: true });
      else await getLearner(ctx, learnerId);
    }
    const clean = validateSubmission(version.schema_json, body.data);
    const submission = await submissionFor(ctx, form.id, version.id, clean, {
      organisationId: ctx.organisationId, userId: ctx.user.id, learnerId, email: ctx.user.email
    });
    await recordAudit(ctx.db, ctx, {
      action: 'form.submitted', resourceType: 'form_submission', resourceId: submission.id,
      metadata: { formId: form.id, learnerId }
    });
    ctx.status = 201;
    return submission;
  }, { permission: ['parent.forms.submit.own', 'forms.read.daycare', 'guardians.manage.daycare'], permissionMode: 'any' });

  router.post('/forms/submissions/:id/review', async (ctx) => {
    const body = validate(ctx.body, {
      decision: { type: 'string', enum: ['under_review', 'approved', 'rejected', 'archived'] },
      notes: { type: 'string', max: 2000, optional: true }
    });
    const submission = await ctx.db.one('SELECT * FROM form_submissions WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!submission) throw new AppError('NOT_FOUND');
    await ctx.db.query(
      `UPDATE form_submissions SET status = $1, reviewed_by = $2, reviewed_at = now(), review_notes = $3 WHERE id = $4`,
      [body.decision, ctx.user.id, body.notes || null, submission.id]
    );
    if (submission.submitted_by_user_id) {
      await createNotification(ctx.db, ctx, {
        recipientUserIds: [submission.submitted_by_user_id], type: 'form_reviewed',
        title: `Form submission ${body.decision.replace('_', ' ')}`,
        body: body.notes || 'A form submission you sent has been reviewed.',
        resourceType: 'form_submission', resourceId: submission.id
      });
    }
    const submitter = submission.submitted_by_user_id
      ? await ctx.db.one('SELECT email, display_name FROM users WHERE id = $1', [submission.submitted_by_user_id])
      : null;
    const submitterEmail = (submitter && submitter.email) || submission.submitter_email;
    if (submitterEmail) {
      const formRow = await ctx.db.one('SELECT name FROM form_definitions WHERE id = $1', [submission.form_definition_id]);
      await sendTemplate(ctx.db, 'formReviewed', {
        to: submitterEmail,
        organisationId: ctx.organisationId,
        metadata: { submissionId: submission.id, decision: body.decision },
        data: {
          recipientName: submitter ? submitter.display_name : null,
          reviewerName: ctx.user.display_name,
          formName: formRow ? formRow.name : 'Your form submission',
          status: body.decision,
          note: body.notes
        }
      });
    }
    await recordAudit(ctx.db, ctx, {
      action: `form.submission_${body.decision}`, resourceType: 'form_submission', resourceId: submission.id
    });
    return ctx.db.one('SELECT * FROM form_submissions WHERE id = $1', [submission.id]);
  }, { permission: 'forms.submissions.review.daycare' });

  // --- Public forms -------------------------------------------------------

  router.get('/public/forms/:orgSlug/:formSlug', async (ctx) => {
    const org = await ctx.db.one("SELECT id, name, slug, logo_url, primary_colour, secondary_colour, accent_colour, theme_tokens FROM organisations WHERE slug = $1 AND status IN ('active','onboarding')", [ctx.params.orgSlug]);
    if (!org) throw new AppError('NOT_FOUND');
    const form = await ctx.db.one(
      `SELECT f.id, f.name, f.description, f.form_type, f.payment_enabled, f.payment_required,
         f.payment_amount, f.payment_currency, f.payment_description, v.schema_json
       FROM form_definitions f
       JOIN form_versions v ON v.id = f.current_version_id
       WHERE f.organisation_id = $1 AND f.slug = $2 AND f.status = 'published' AND f.is_public = true`,
      [org.id, ctx.params.formSlug]
    );
    if (!form) throw new AppError('NOT_FOUND');
    return {
      organisation: { id: org.id, name: org.name, slug: org.slug, logoUrl: org.logo_url },
      branding: branding.themeFromOrganisation(org),
      form: {
        id: form.id,
        name: form.name,
        description: form.description,
        formType: form.form_type,
        schema_json: form.schema_json,
        payment: paymentFor(form)
      }
    };
  }, { public: true });

  router.post('/public/forms/:orgSlug/:formSlug/submit', async (ctx) => {
    const limit = rateLimit(`public-form:${ctx.ip}`, 10, 10 * 60 * 1000);
    if (!limit.allowed) throw new AppError('RATE_LIMITED');
    const org = await ctx.db.one("SELECT id, name, slug FROM organisations WHERE slug = $1 AND status IN ('active','onboarding')", [ctx.params.orgSlug]);
    if (!org) throw new AppError('NOT_FOUND');
    const form = await ctx.db.one(
      `SELECT f.*, v.schema_json, v.id AS version_id FROM form_definitions f
       JOIN form_versions v ON v.id = f.current_version_id
       WHERE f.organisation_id = $1 AND f.slug = $2 AND f.status = 'published' AND f.is_public = true`,
      [org.id, ctx.params.formSlug]
    );
    if (!form) throw new AppError('NOT_FOUND');
    const body = validate(ctx.body, {
      data: { type: 'object' },
      email: { type: 'string', email: true, optional: true },
      payerName: { type: 'string', max: 200, optional: true },
      website: { type: 'string', max: 200, optional: true }
    });
    const spam = Boolean(body.website && body.website.trim());
    const clean = validateSubmission(form.schema_json, body.data);
    const payment = paymentFor(form);
    const payerEmail = body.email || payerEmailFrom(body, clean);
    const submission = await submissionFor(ctx, form.id, form.version_id, clean, {
      organisationId: org.id, email: payerEmail
    });
    if (spam) {
      await ctx.db.query("UPDATE form_submissions SET status = 'archived' WHERE id = $1", [submission.id]);
      return { received: true, submissionId: null };
    }

    // A paid form is submitted first and paid second. The intent carries the
    // submission id so the ITN can mark exactly this submission as paid even
    // if the payer never returns to the browser tab.
    let checkout = null;
    if (payment.enabled && payment.available) {
      const nameParts = String(body.payerName || '').trim().split(/\s+/).filter(Boolean);
      const intentResult = await createPaymentIntent(ctx.db, {
        organisation: org,
        amount: payment.amount,
        currency: payment.currency,
        createdBy: null,
        req: ctx.req,
        scope: 'public',
        purpose: 'form_payment',
        payer: payerEmail ? {
          email: payerEmail,
          first_name: nameParts[0] || 'Parent',
          last_name: nameParts.slice(1).join(' ') || 'Guardian'
        } : null,
        itemName: form.name,
        itemDescription: payment.description || form.description || form.name,
        metadata: { formId: form.id, submissionId: submission.id, payerEmail: payerEmail || null },
        returnUrl: payfast.frontendBaseUrl() + '/#/site/' + encodeURIComponent(org.slug) +
          '/forms?payment=return&ref=' + encodeURIComponent(submission.id),
        cancelUrl: payfast.frontendBaseUrl() + '/#/site/' + encodeURIComponent(org.slug) +
          '/forms?payment=cancelled&ref=' + encodeURIComponent(submission.id)
      });
      checkout = intentResult.checkout;
      await ctx.db.query(
        "UPDATE form_submissions SET payment_status = 'pending', payment_intent_id = $1 WHERE id = $2",
        [intentResult.intent.id, submission.id]
      );
    } else if (payment.enabled) {
      await ctx.db.query("UPDATE form_submissions SET payment_status = 'unavailable' WHERE id = $1", [submission.id]);
    }

    await recordAudit(ctx.db, ctx, {
      action: 'form.public_submission', resourceType: 'form_submission', resourceId: submission.id,
      organisationId: org.id
    });
    await notifyRole(ctx.db, ctx, ['principal', 'daycare_administrator', 'admissions_officer'], {
      organisationId: org.id, type: 'form_submission', title: 'New form submission',
      body: `${form.name} was submitted through the public website.`,
      resourceType: 'form_submission', resourceId: submission.id
    });
    const reviewers = await ctx.db.many(
      `SELECT DISTINCT u.email FROM memberships m
       JOIN users u ON u.id = m.user_id
       JOIN membership_roles mr ON mr.membership_id = m.id
       JOIN roles r ON r.id = mr.role_id
       WHERE m.organisation_id = $1 AND m.status = 'active'
         AND r.role_key IN ('principal','daycare_administrator','admissions_officer')`,
      [org.id]
    );
    for (const reviewer of reviewers) {
      await sendTemplate(ctx.db, 'formSubmission', {
        to: reviewer.email,
        organisationId: org.id,
        metadata: { submissionId: submission.id, formId: form.id },
        data: { formName: form.name, submittedBy: payerEmail || 'A website visitor' }
      });
    }
    return {
      received: true,
      submissionId: submission.id,
      payment: payment.enabled
        ? { required: payment.required, amount: payment.amount, currency: payment.currency, available: payment.available, checkout }
        : null
    };
  }, { public: true });

  // Public uploads are deliberately separate from the media module: visitors
  // have no session, so the organisation and form are resolved from the URL
  // and the upload is rate limited like the public submission itself.
  router.post('/public/forms/:orgSlug/:formSlug/uploads', async (ctx) => {
    const limit = rateLimit(`public-form-upload:${ctx.ip}`, 30, 10 * 60 * 1000);
    if (!limit.allowed) throw new AppError('RATE_LIMITED');
    const body = validate(ctx.body, {
      filename: { type: 'string', min: 1, max: 255 },
      contentType: { type: 'string', max: 120 },
      size: { type: 'number', min: 1, max: 200 * 1024 * 1024, optional: true }
    });
    const org = await ctx.db.one(
      "SELECT id FROM organisations WHERE slug = $1 AND status IN ('active','onboarding')",
      [ctx.params.orgSlug]
    );
    if (!org) throw new AppError('NOT_FOUND');
    const form = await ctx.db.one(
      `SELECT f.id FROM form_definitions f
       JOIN form_versions v ON v.id = f.current_version_id
       WHERE f.organisation_id = $1 AND f.slug = $2 AND f.status = 'published' AND f.is_public = true`,
      [org.id, ctx.params.formSlug]
    );
    if (!form) throw new AppError('NOT_FOUND');
    ctx.status = 201;
    return beginFormUpload(ctx, {
      organisationId: org.id,
      formId: form.id,
      uploadedBy: null,
      filename: body.filename,
      contentType: body.contentType,
      size: body.size
    });
  }, { public: true });

  router.post('/public/forms/:orgSlug/:formSlug/uploads/:assetId/complete', async (ctx) => {
    const limit = rateLimit(`public-form-upload:${ctx.ip}`, 30, 10 * 60 * 1000);
    if (!limit.allowed) throw new AppError('RATE_LIMITED');
    const org = await ctx.db.one(
      "SELECT id FROM organisations WHERE slug = $1 AND status IN ('active','onboarding')",
      [ctx.params.orgSlug]
    );
    if (!org) throw new AppError('NOT_FOUND');
    const form = await ctx.db.one(
      `SELECT f.id FROM form_definitions f
       JOIN form_versions v ON v.id = f.current_version_id
       WHERE f.organisation_id = $1 AND f.slug = $2 AND f.status = 'published' AND f.is_public = true`,
      [org.id, ctx.params.formSlug]
    );
    if (!form) throw new AppError('NOT_FOUND');
    return completeFormUpload(ctx, {
      organisationId: org.id,
      formId: form.id,
      assetId: ctx.params.assetId
    });
  }, { public: true });

  // --- Consent ------------------------------------------------------------

  router.get('/consent', async (ctx) => {
    const learnerId = ctx.query.learnerId || null;
    const status = ctx.query.status || null;
    return ctx.db.many(
      `SELECT c.*, l.first_name, l.last_name, g.first_name || ' ' || g.last_name AS guardian_name
       FROM consent_records c
       LEFT JOIN learners l ON l.id = c.learner_id
       LEFT JOIN guardians g ON g.id = c.guardian_id
       WHERE c.organisation_id = $1 AND ($2::uuid IS NULL OR c.learner_id = $2::uuid)
         AND ($3::text IS NULL OR c.status = $3)
       ORDER BY c.created_at DESC`, [ctx.organisationId, learnerId, status]
    );
  }, { permission: 'consent.read.daycare' });

  router.post('/consent', async (ctx) => {
    const body = validate(ctx.body, {
      learnerId: { type: 'string', uuid: true, optional: true },
      guardianId: { type: 'string', uuid: true, optional: true },
      consentType: { type: 'string', min: 2, max: 80 },
      purpose: { type: 'string', min: 5, max: 2000 },
      formVersionId: { type: 'string', uuid: true, optional: true },
      status: { type: 'string', enum: ['granted', 'withdrawn', 'pending'], optional: true }
    });
    if (body.learnerId) await getLearner(ctx, body.learnerId);
    if (body.guardianId) {
      const guardian = await ctx.db.one('SELECT id FROM guardians WHERE id = $1 AND organisation_id = $2',
        [body.guardianId, ctx.organisationId]);
      if (!guardian) fail('VALIDATION', [{ field: 'guardianId', message: 'Unknown guardian.' }]);
    }
    const status = body.status || 'pending';
    const record = await ctx.db.one(
      `INSERT INTO consent_records (organisation_id, learner_id, guardian_id, consent_type, purpose, form_version_id,
        status, granted_at, withdrawn_at, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [ctx.organisationId, body.learnerId || null, body.guardianId || null, body.consentType, body.purpose,
        body.formVersionId || null, status, status === 'granted' ? new Date().toISOString() : null,
        status === 'withdrawn' ? new Date().toISOString() : null, ctx.user.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: `consent.${status}`, resourceType: 'consent_record', resourceId: record.id,
      metadata: { consentType: body.consentType }
    });
    ctx.status = 201;
    return record;
  }, { permission: 'consent.manage.daycare' });

  router.post('/consent/:id/withdraw', async (ctx) => {
    const body = validate(ctx.body, { reason: { type: 'string', max: 1000, optional: true } });
    const record = await ctx.db.one('SELECT * FROM consent_records WHERE id = $1 AND organisation_id = $2',
      [ctx.params.id, ctx.organisationId]);
    if (!record) throw new AppError('NOT_FOUND');
    // A parent may only withdraw consent for a child linked to them — never
    // any consent record in the organisation. Staff with consent.manage.daycare
    // may act org-wide.
    if (!has(ctx, 'consent.manage.daycare')) {
      const linked = record.learner_id ? await guardianLearnerIds(ctx, record.learner_id) : [];
      if (!linked.length) throw new AppError('FORBIDDEN');
    }
    if (record.status === 'withdrawn') fail('CONFLICT', null, 'This consent has already been withdrawn.');
    await ctx.db.query(
      "UPDATE consent_records SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [record.id]
    );
    // Withdrawal must be meaningful: stop sharing already published photos.
    const retracted = { dailyReports: 0, observations: 0 };
    if (record.learner_id && /photo|image|media/i.test(String(record.consent_type || ''))) {
      const reports = await ctx.db.query(
        'UPDATE daily_reports SET shared_with_guardians = false WHERE learner_id = $1 AND shared_with_guardians = true',
        [record.learner_id]
      );
      const observations = await ctx.db.query(
        `UPDATE learner_observations SET photo_urls = '[]'::jsonb
         WHERE learner_id = $1 AND jsonb_array_length(photo_urls) > 0`, [record.learner_id]
      );
      retracted.dailyReports = reports.rowCount || 0;
      retracted.observations = observations.rowCount || 0;
    }
    await recordAudit(ctx.db, ctx, {
      action: 'consent.withdrawn', resourceType: 'consent_record', resourceId: record.id,
      metadata: { reason: body.reason || null, retracted }
    });
    return ctx.db.one('SELECT * FROM consent_records WHERE id = $1', [record.id]);
  }, { permission: ['consent.manage.daycare', 'parent.forms.submit.own'], permissionMode: 'any' });
}

module.exports = { register, validateSubmission };
