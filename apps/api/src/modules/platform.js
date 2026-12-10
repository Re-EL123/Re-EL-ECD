'use strict';

const { validate } = require('../../../../packages/contracts/validate');
const { AppError, fail } = require('../../../../packages/contracts/errors');
const { hashPassword, randomToken, sha256, passwordIssues } = require('../../../../packages/auth/password');
const { ROLES } = require('../../../../packages/auth/roles');
const { recordAudit } = require('../services/audit-service');
const { invalidateAccess } = require('../services/access-service');
const { createNotification } = require('../services/notification-service');
const { sendTemplate, isConfigured: emailConfigured, fromAddress } = require('../services/email-service');
const payfast = require('../services/payfast-service');
const payfastFees = require('../services/payfast-fees');
const { createPaymentIntent } = require('../services/payment-intent-service');
const { recordManualPayment, dateString, runSubscriptionSweep } = require('../services/subscription-billing-service');
const { maskedAccount, savePaymentAccount } = require('../services/payment-accounts-service');
const { ensureSetupFee, recordManualSetupPayment, waiveSetupFee, summaryView: setupFeeSummaryView } = require('../services/setup-fee-service');
const { createImpersonationSession, impersonationCookie } = require('../services/session-service');
const secretbox = require('../services/secretbox');
const storage = require('../services/storage-service');
const branding = require('../services/branding-service');
const { provisionOrganisation } = require('../services/provision-service');
const { rateLimit } = require('../middleware/rate-limit');
const { parsePagination } = require('../utils/http');
const { debugTokensEnabled } = require('../utils/debug');

function roundMoney(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function assertPassword(value, context) {
  const issues = passwordIssues(value, context);
  if (issues.length) fail('VALIDATION', issues.map((issue) => ({ field: 'password', message: issue.message })));
}

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateValue, days) {
  const base = new Date(String(dateValue).slice(0, 10) + 'T00:00:00Z');
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

// Platform-wide SEO and analytics settings are public by design (they appear
// in page metadata), but still validated so an admin cannot inject markup.
function normalisePlatformSeo(value) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const str = (x, max) => typeof x === 'string' ? x.trim().slice(0, max) : '';
  const list = (x, max) => Array.isArray(x)
    ? x.map((item) => str(item, 200)).filter(Boolean).slice(0, max) : [];
  const siteUrl = str(v.siteUrl, 300);
  let image = str(v.image, 1000);
  // Uploaded media is stored as a site-relative proxy path; social crawlers
  // need an absolute URL in og:image and the structured data logo.
  if (image.startsWith('/')) {
    const base = siteUrl || String(process.env.APP_BASE_URL || process.env.FRONTEND_ORIGIN || 'https://ecd.re-el.co.za');
    image = base.replace(/\/+$/, '') + image;
  }
  return {
    title: str(v.title, 160),
    description: str(v.description, 500),
    keywords: list(v.keywords, 20),
    siteUrl,
    image,
    twitterHandle: str(v.twitterHandle, 60),
    sameAs: list(v.sameAs, 10)
  };
}
function normalisePlatformAnalytics(value) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const measurementId = typeof v.measurementId === 'string' ? v.measurementId.trim().toUpperCase() : '';
  const verification = typeof v.verification === 'string' ? v.verification.trim().slice(0, 200) : '';
  return {
    measurementId: /^G-[A-Z0-9]{6,}$/.test(measurementId) ? measurementId : '',
    verification: /^[A-Za-z0-9_-]+$/.test(verification) ? verification : ''
  };
}

function register(router) {
  router.get('/public/platform', async (ctx) => {
    const organisation = await ctx.db.one(
      "SELECT * FROM organisations WHERE slug = 're-el-platform' ORDER BY created_at LIMIT 1"
    );
    const rawPlans = await ctx.db.many(
      `SELECT name, plan_key, description, monthly_price, currency, max_learners, max_staff,
              max_storage_bytes, features
       FROM subscription_plans WHERE status = 'active' ORDER BY monthly_price, name`
    );
    // Show the same fee-inclusive amount a tenant will actually be charged.
    const recoverFees = payfast.isConfigured() && payfastFees.recoveryEnabledForSubscriptions();
    const feeProfile = process.env.PAYFAST_RECOVERY_PROFILE || 'standard_card';
    const feeMethod = payfastFees.METHODS[payfastFees.resolveMethodKey(feeProfile)];
    const quote = (base) => {
      const q = payfastFees.estimate(base, feeProfile);
      return { base: q.base, fee: recoverFees ? q.fee : 0, total: recoverFees ? q.gross : q.base };
    };
    const plans = rawPlans.map((plan) => {
      const monthlyBase = Math.round(Number(plan.monthly_price || 0) * 100) / 100;
      const annualBase = Math.round(monthlyBase * 12 * 100) / 100;
      return {
        ...plan,
        checkout: {
          monthly: quote(monthlyBase),
          annual: quote(annualBase),
          feeLabel: feeMethod ? feeMethod.label : 'Card payments'
        }
      };
    });
    const bannerSettings = await ctx.db.one(
      `SELECT settings FROM organisation_settings os JOIN organisations o ON o.id = os.organisation_id
       WHERE o.slug = 're-el-platform'`
    );
    const banner = (bannerSettings && bannerSettings.settings && bannerSettings.settings.banner) || null;
    const platformSettings = (bannerSettings && bannerSettings.settings) || {};
    return {
      organisation: {
        name: organisation ? organisation.name : 'Re-EL ECD',
        slug: organisation ? organisation.slug : 're-el-platform',
        logoUrl: organisation ? organisation.logo_url : null,
        currency: organisation ? organisation.currency : 'ZAR'
      },
      branding: branding.themeFromOrganisation(organisation || {}),
      plans,
      allowTenantSignup: platformSettings.allowTenantSignup === true,
      banner: banner && banner.enabled && banner.message ? { message: banner.message, tone: banner.tone || 'info' } : null,
      seo: normalisePlatformSeo(platformSettings.seo),
      analytics: normalisePlatformAnalytics(platformSettings.analytics)
    };
  }, { public: true });

  router.post('/public/signup', async (ctx) => {
    const rawSignup = (ctx.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body)) ? ctx.body : {};
    const honeypot = String(rawSignup.website || rawSignup.honeypot || '').trim();
    if (honeypot) {
      const rawEmail = String(rawSignup.ownerEmail || '').toLowerCase();
      await recordAudit(ctx.db, ctx, {
        action: 'public.signup_rejected', resourceType: 'signup', metadata: {
          reason: 'honeypot', source: 'self-signup',
          emailDomain: rawEmail.includes('@') ? (rawEmail.split('@').pop() || null) : null
        }
      });
      fail('VALIDATION', [{ field: 'website', message: 'We could not verify this submission.' }], 'We could not verify this submission.');
    }
    const platformOrg = await ctx.db.one(
      "SELECT id FROM organisations WHERE slug = 're-el-platform' ORDER BY created_at LIMIT 1"
    );
    let signupEnabled = false;
    if (platformOrg) {
      const settingsRow = await ctx.db.one('SELECT settings FROM organisation_settings WHERE organisation_id = $1', [platformOrg.id]);
      signupEnabled = Boolean(settingsRow && settingsRow.settings && settingsRow.settings.allowTenantSignup === true);
    }
    if (!signupEnabled) {
      fail('FORBIDDEN', null, 'Self-signup is not enabled. Contact Re-EL ECD to create your centre account.');
    }
    const limit = rateLimit(`signup:${ctx.ip}`, 5, 60 * 60 * 1000);
    if (!limit.allowed) throw new AppError('RATE_LIMITED');
    const body = validate(ctx.body, {
      centreName: { type: 'string', min: 2, max: 200 },
      ownerName: { type: 'string', min: 2, max: 120 },
      ownerEmail: { type: 'string', email: true, max: 255 },
      password: { type: 'string', min: 10, max: 200 },
      acceptDpa: { type: 'boolean' },
      planKey: { type: 'string', max: 40, optional: true },
      timezone: { type: 'string', max: 64, optional: true },
      includeSetup: { type: 'boolean', optional: true },
      website: { type: 'string', max: 255, optional: true }
    });
    const email = body.ownerEmail.toLowerCase();
    const existingUser = await ctx.db.one('SELECT id FROM users WHERE email_normalized = $1', [email]);
    if (existingUser) {
      fail('CONFLICT', null, 'An account with this email already exists. Sign in instead.');
    }
    // A centre must always start on a real plan. If no plan was chosen, use
    // the least expensive active plan so the 30-day trial, the plan limits
    // and the first invoice all exist from day one.
    let planKey = body.planKey || null;
    let chosenPlan = null;
    if (planKey) {
      chosenPlan = await ctx.db.one(
        'SELECT id, plan_key, name, monthly_price, currency FROM subscription_plans WHERE plan_key = $1 AND status = $2',
        [planKey, 'active']
      );
      if (!chosenPlan) fail('VALIDATION', [{ field: 'planKey', message: 'That plan is not available.' }]);
    } else {
      chosenPlan = await ctx.db.one(
        "SELECT id, plan_key, name, monthly_price, currency FROM subscription_plans WHERE status = 'active' ORDER BY monthly_price ASC, name ASC LIMIT 1"
      );
      if (!chosenPlan) {
        fail('CONFLICT', null, 'No plans are available for signup right now. Please contact Re-EL ECD.');
      }
      planKey = chosenPlan.plan_key;
    }
    // Derive a unique slug from the centre name.
    let base = body.centreName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'centre';
    let slug = base;
    for (let attempt = 2; attempt <= 20; attempt += 1) {
      const taken = await ctx.db.one('SELECT id FROM organisations WHERE slug = $1', [slug]);
      if (!taken) break;
      slug = (base + '-' + attempt).slice(0, 60);
      if (attempt === 20) fail('CONFLICT', null, 'We could not find a free web address for that centre name. Try a more specific name.');
    }
    assertPassword(body.password, { email });
    const passwordHash = await hashPassword(body.password);
    const includeSetup = body.includeSetup === true;
    const result = await provisionOrganisation(ctx.db, {
      name: body.centreName,
      slug,
      ownerName: body.ownerName,
      ownerEmail: email,
      passwordHash,
      planKey,
      timezone: body.timezone || null,
      includeSetup,
      requireEmailVerification: true,
      source: 'self-signup'
    }, null);

    for (const slug of ['terms', 'data-processing-agreement']) {
      await ctx.db.query(
        `INSERT INTO legal_acceptances (organisation_id, document_slug, version, accepted_by, ip_address)
         VALUES ($1,$2,1,$3,$4) ON CONFLICT (organisation_id, document_slug, version) DO NOTHING`,
        [result.organisation.id, slug, result.owner.id, ctx.ip || null]
      );
    }

    // Verification token: hashed at rest, single use, valid for 48 hours.
    const verifyToken = randomToken(24);
    await ctx.db.query(
      `INSERT INTO email_verifications (user_id, token_hash, expires_at)
       VALUES ($1,$2,now() + interval '48 hours')`,
      [result.owner.id, sha256(verifyToken)]
    );
    await sendTemplate(ctx.db, 'verifyEmail', {
      to: email,
      organisationId: result.organisation.id,
      metadata: { organisationId: result.organisation.id, userId: result.owner.id },
      data: { ownerName: body.ownerName, organisationName: result.organisation.name, token: verifyToken }
    });
    if (debugTokensEnabled()) ctx.meta.verifyToken = verifyToken;
    await sendTemplate(ctx.db, 'signupWelcome', {
      to: email,
      organisationId: result.organisation.id,
      metadata: { organisationId: result.organisation.id, ownerUserId: result.owner.id },
      data: { ownerName: body.ownerName, organisationName: result.organisation.name }
    });
    await recordAudit(ctx.db, ctx, {
      action: 'public.signup', resourceType: 'organisation', resourceId: result.organisation.id,
      organisationId: result.organisation.id,
      metadata: {
        source: 'self-signup', organisationName: result.organisation.name, ownerName: body.ownerName,
        emailDomain: email.split('@').pop() || null, planKey, includeSetup
      }
    });
    ctx.status = 201;
    return {
      organisation: { name: result.organisation.name, slug: result.organisation.slug, status: result.organisation.status },
      trialDays: 30,
      planKey: chosenPlan.plan_key,
      planName: chosenPlan.name,
      setupFee: { included: includeSetup, amount: 700, currency: chosenPlan.currency || 'ZAR' }
    };
  }, { public: true });

  router.get('/platform/overview', async (ctx) => {
    const orgs = await ctx.db.one(
      `SELECT COUNT(*)::int AS total,
              SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END)::int AS active,
              SUM(CASE WHEN status = 'onboarding' THEN 1 ELSE 0 END)::int AS onboarding,
              SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END)::int AS suspended
       FROM organisations WHERE slug <> 're-el-platform'`
    );
    const users = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM users WHERE status = 'active'`
    );
    const learners = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM learners WHERE status = 'enrolled'`
    );
    const revenue = await ctx.db.one(
      `SELECT COALESCE(SUM(sp.monthly_price), 0)::float AS mrr
       FROM platform_subscriptions ps JOIN subscription_plans sp ON sp.id = ps.plan_id
       WHERE ps.status IN ('active','past_due')`
    );
    const failedPayments = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM payments WHERE status = 'failed'`
    );
    // God's-eye revenue view: fees collected through the platform account
    // in the last 30 days, what tenants are still owed, and how many plans lapsed.
    const fees = await ctx.db.one(
      `SELECT COALESCE(SUM(amount), 0)::float AS collected
       FROM payments
       WHERE received_at > now() - interval '30 days' AND status IN ('confirmed','reconciled')`
    );
    const platformOutstanding = await ctx.db.one(
      `WITH collected AS (
         SELECT COALESCE(SUM(amount), 0) AS gross FROM payment_intents
         WHERE status = 'paid'
           AND purpose IN ('invoice','statement','application_fee','form_payment')
           AND (metadata->>'settlement') IS DISTINCT FROM 'own_payfast'
       ),
       settled AS (
         SELECT COALESCE(SUM(net_amount), 0) AS net, COALESCE(SUM(fee_amount), 0) AS fee
         FROM platform_payouts WHERE status = 'paid'
       )
       SELECT GREATEST(collected.gross - settled.net - settled.fee, 0)::float AS outstanding FROM collected, settled`
    );
    const pastDue = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM platform_subscriptions ps
       JOIN organisations o ON o.id = ps.organisation_id
       WHERE ps.status = 'past_due' AND o.slug <> 're-el-platform'`
    );
    const security = await ctx.db.many(
      `SELECT action, COUNT(*)::int AS total FROM audit_events
       WHERE action LIKE 'auth.%' OR action LIKE 'access.%'
       GROUP BY action ORDER BY total DESC LIMIT 6`
    );
    const recentEvents = await ctx.db.many(
      `SELECT ae.*, u.display_name AS actor_name, o.name AS organisation_name
       FROM audit_events ae LEFT JOIN users u ON u.id = ae.actor_user_id
       LEFT JOIN organisations o ON o.id = ae.organisation_id
       ORDER BY ae.occurred_at DESC LIMIT 12`
    );
    return {
      organisations: orgs.total,
      organisationStatus: {
        total: orgs.total,
        active: orgs.active || 0,
        onboarding: orgs.onboarding || 0,
        suspended: orgs.suspended || 0
      },
      activeUsers: users.total,
      activeLearners: learners.total,
      subscriptionRevenue: revenue.mrr,
      failedPaymentEvents: failedPayments.total,
      feesCollectedLast30Days: fees.collected,
      platformOutstanding: platformOutstanding.outstanding,
      pastDueSubscriptions: pastDue.total,
      securityEvents: security.reduce((sum, row) => sum + row.total, 0),
      securityBreakdown: security,
      recentEvents
    };
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.get('/platform/organisations', async (ctx) => {
    const { page, pageSize, offset } = parsePagination(ctx.query);
    const search = ctx.query.q ? `%${ctx.query.q}%` : null;
    const status = ctx.query.status || null;
    const total = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM organisations
       WHERE slug <> 're-el-platform' AND ($1::text IS NULL OR name ILIKE $1 OR slug ILIKE $1)
         AND ($2::text IS NULL OR status = $2)`,
      [search, status]
    );
    const rows = await ctx.db.many(
      `SELECT o.*, sp.name AS plan_name, sp.monthly_price,
        (SELECT COUNT(*)::int FROM learners l WHERE l.organisation_id = o.id AND l.status = 'enrolled') AS learner_count,
        (SELECT COUNT(*)::int FROM staff_profiles s WHERE s.organisation_id = o.id AND s.employment_status = 'active') AS staff_count,
        (SELECT COUNT(*)::int FROM branches b WHERE b.organisation_id = o.id) AS branch_count
       FROM organisations o
       LEFT JOIN LATERAL (
         SELECT ps.plan_id
         FROM platform_subscriptions ps
         WHERE ps.organisation_id = o.id
         ORDER BY CASE ps.status WHEN 'active' THEN 0 WHEN 'trial' THEN 1 WHEN 'past_due' THEN 2 ELSE 3 END,
                  ps.created_at DESC
         LIMIT 1
       ) ps ON true
       LEFT JOIN subscription_plans sp ON sp.id = ps.plan_id
       WHERE o.slug <> 're-el-platform'
         AND ($1::text IS NULL OR o.name ILIKE $1 OR o.slug ILIKE $1)
         AND ($2::text IS NULL OR o.status = $2)
       ORDER BY o.created_at DESC LIMIT $3 OFFSET $4`,
      [search, status, pageSize, offset]
    );
    ctx.meta.page = page;
    ctx.meta.pageSize = pageSize;
    ctx.meta.total = total.total;
    ctx.meta.totalPages = Math.max(1, Math.ceil(total.total / pageSize));
    return rows;
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.post('/platform/organisations/bulk', async (ctx) => {
    const body = validate(ctx.body, {
      ids: { type: 'array', of: 'uuid', max: 200 },
      action: { type: 'string', enum: ['suspend', 'restore', 'assign_plan'] },
      planId: { type: 'string', uuid: true, optional: true },
      billingPeriod: { type: 'string', enum: ['monthly', 'annual'], optional: true },
      reason: { type: 'string', min: 5, max: 500, optional: true }
    });
    if (!body.ids.length) fail('VALIDATION', [{ field: 'ids', message: 'Select at least one organisation.' }]);
    if (body.action === 'suspend' && !body.reason) {
      fail('VALIDATION', [{ field: 'reason', message: 'A suspension reason is required.' }]);
    }
    let plan = null;
    if (body.action === 'assign_plan') {
      if (!body.planId) fail('VALIDATION', [{ field: 'planId', message: 'Choose a plan to assign.' }]);
      plan = await ctx.db.one('SELECT * FROM subscription_plans WHERE id = $1', [body.planId]);
      if (!plan) fail('VALIDATION', [{ field: 'planId', message: 'Unknown plan.' }]);
      if (plan.status === 'archived') fail('VALIDATION', [{ field: 'planId', message: 'That plan is archived. Choose an active plan.' }]);
    }
    const updated = [];
    const skipped = [];
    for (const id of body.ids) {
      const organisation = await ctx.db.one("SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [id]);
      if (!organisation) { skipped.push({ id, reason: 'not found' }); continue; }
      if (body.action === 'suspend') {
        if (organisation.status === 'suspended') { skipped.push({ id, reason: 'already suspended' }); continue; }
        await ctx.db.query(
          `UPDATE organisations SET status = 'suspended', suspended_reason = $1, suspended_at = now(), updated_at = now()
           WHERE id = $2`, [body.reason, id]
        );
        await ctx.db.query(
          'UPDATE sessions SET revoked_at = now() WHERE user_id IN (SELECT user_id FROM memberships WHERE organisation_id = $1)',
          [id]
        );
      } else if (body.action === 'assign_plan') {
        await ctx.db.withTransaction(async (client) => {
          await client.query(
            `UPDATE platform_subscriptions SET status = 'cancelled'
             WHERE organisation_id = $1 AND status IN ('trial','active','past_due')`, [id]
          );
          await client.query(
            `INSERT INTO platform_subscriptions
               (organisation_id, plan_id, status, billing_period, current_period_start, current_period_end)
             VALUES ($1,$2,'active',$3,CURRENT_DATE,CURRENT_DATE + 30)`,
            [id, plan.id, body.billingPeriod || 'monthly']
          );
          await client.query(
            "UPDATE organisations SET subscription_status = 'active', updated_at = now() WHERE id = $1", [id]
          );
        });
      } else {
        if (organisation.status !== 'suspended') { skipped.push({ id, reason: 'not suspended' }); continue; }
        await ctx.db.query(
          `UPDATE organisations SET status = 'active', suspended_reason = NULL, suspended_at = NULL, updated_at = now()
           WHERE id = $1`, [id]
        );
      }
      await recordAudit(ctx.db, ctx, {
        action: body.action === 'suspend' ? 'platform.organisation_suspended'
          : body.action === 'assign_plan' ? 'platform.subscription_assigned' : 'platform.organisation_restored',
        resourceType: 'organisation', resourceId: id, organisationId: id,
        metadata: { bulk: true, reason: body.reason || null, planKey: plan ? plan.plan_key : null }
      });
      updated.push(id);
    }
    return { action: body.action, updated: updated.length, skipped };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  // --- Platform-wide user administration --------------------------------

  router.get('/platform/users', async (ctx) => {
    const { page, pageSize, offset } = parsePagination(ctx.query);
    const search = ctx.query.q ? `%${ctx.query.q}%` : null;
    const status = ctx.query.status || null;
    const organisationId = ctx.query.organisationId || null;
    const total = await ctx.db.one(
      `SELECT COUNT(DISTINCT u.id)::int AS total FROM users u
       LEFT JOIN memberships m ON m.user_id = u.id
       WHERE ($1::text IS NULL OR u.display_name ILIKE $1 OR u.email ILIKE $1)
         AND ($2::text IS NULL OR u.status = $2)
         AND ($3::uuid IS NULL OR m.organisation_id = $3::uuid)`,
      [search, status, organisationId]
    );
    const rows = await ctx.db.many(
      `SELECT u.id, u.email, u.display_name, u.avatar_url, u.status, u.last_login_at, u.created_at,
              u.mfa_enabled,
              (SELECT COUNT(*)::int FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL
                AND s.expires_at > now()) AS active_sessions
       FROM users u
       WHERE ($1::text IS NULL OR u.display_name ILIKE $1 OR u.email ILIKE $1)
         AND ($2::text IS NULL OR u.status = $2)
         AND ($3::uuid IS NULL OR EXISTS (
           SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.organisation_id = $3::uuid))
       ORDER BY u.created_at DESC LIMIT $4 OFFSET $5`,
      [search, status, organisationId, pageSize, offset]
    );
    for (const row of rows) {
      row.memberships = await ctx.db.many(
        `SELECT m.id, m.status, o.id AS organisation_id, o.name AS organisation_name, o.slug AS organisation_slug,
                COALESCE((SELECT array_agg(r.role_key ORDER BY r.role_key)
                  FROM membership_roles mr JOIN roles r ON r.id = mr.role_id
                  WHERE mr.membership_id = m.id AND mr.status = 'active'), '{}') AS roles
         FROM memberships m JOIN organisations o ON o.id = m.organisation_id
         WHERE m.user_id = $1 ORDER BY o.name`,
        [row.id]
      );
    }
    ctx.meta.page = page;
    ctx.meta.pageSize = pageSize;
    ctx.meta.total = total.total;
    ctx.meta.totalPages = Math.max(1, Math.ceil(total.total / pageSize));
    return rows;
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  async function platformUser(ctx, id) {
    const user = await ctx.db.one('SELECT * FROM users WHERE id = $1', [id]);
    if (!user) throw new AppError('NOT_FOUND');
    return user;
  }

  // Never return password hashes, TOTP secrets or recovery codes to the console.
  function safeUser(user) {
    return {
      id: user.id, email: user.email, display_name: user.display_name, phone: user.phone,
      avatar_url: user.avatar_url, status: user.status, mfa_enabled: user.mfa_enabled,
      email_verified_at: user.email_verified_at, last_login_at: user.last_login_at,
      failed_login_count: user.failed_login_count, locked_until: user.locked_until,
      created_at: user.created_at, updated_at: user.updated_at
    };
  }

  async function sendEmailVerification(ctx, user) {
    const token = randomToken(24);
    await ctx.db.query(
      `INSERT INTO email_verifications (user_id, token_hash, expires_at)
       VALUES ($1,$2,now() + interval '48 hours')`, [user.id, sha256(token)]
    );
    await sendTemplate(ctx.db, 'verifyEmail', {
      to: user.email, metadata: { userId: user.id, source: 'platform_user_edit' },
      data: { ownerName: user.display_name, token }
    });
  }

  async function setUserStatus(ctx, user, status) {
    if (user.id === ctx.user.id && status !== 'active') {
      fail('CONFLICT', null, 'You cannot suspend or disable your own account.');
    }
    await ctx.db.query('UPDATE users SET status = $1, updated_at = now() WHERE id = $2', [status, user.id]);
    if (status !== 'active') {
      await ctx.db.query(
        'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [user.id]
      );
    }
    invalidateAccess(user.id, null);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.user_status_changed', resourceType: 'user', resourceId: user.id,
      metadata: { status, previousStatus: user.status }
    });
    return safeUser(Object.assign({}, user, { status }));
  }

  router.post('/platform/users/:id/status', async (ctx) => {
    const body = validate(ctx.body, {
      status: { type: 'string', enum: ['active', 'suspended', 'disabled', 'invited'] }
    });
    const user = await platformUser(ctx, ctx.params.id);
    return setUserStatus(ctx, user, body.status);
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/platform/users/:id/revoke-sessions', async (ctx) => {
    const user = await platformUser(ctx, ctx.params.id);
    const result = await ctx.db.query(
      'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [user.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.user_sessions_revoked', resourceType: 'user', resourceId: user.id,
      metadata: { sessions: result.rowCount }
    });
    return { success: true, revoked: result.rowCount || 0 };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.get('/platform/users/:id', async (ctx) => {
    const user = await platformUser(ctx, ctx.params.id);
    const [memberships, roles, organisations, branches] = await Promise.all([
      ctx.db.many(
        `SELECT m.id, m.status, o.id AS organisation_id, o.name AS organisation_name, o.slug AS organisation_slug,
                COALESCE((SELECT jsonb_agg(jsonb_build_object('id', mr.id, 'key', r.role_key, 'name', r.name,
                  'branchId', mr.branch_id, 'expiresAt', mr.expires_at) ORDER BY r.role_key)
                  FROM membership_roles mr JOIN roles r ON r.id = mr.role_id
                  WHERE mr.membership_id = m.id AND mr.status = 'active'), '[]'::jsonb) AS roles
         FROM memberships m JOIN organisations o ON o.id = m.organisation_id
         WHERE m.user_id = $1 ORDER BY o.name`, [user.id]
      ),
      ctx.db.many('SELECT id, role_key, name, scope_type, description FROM roles ORDER BY scope_type, name'),
      ctx.db.many("SELECT id, name, slug FROM organisations WHERE slug <> 're-el-platform' ORDER BY name"),
      ctx.db.many('SELECT id, organisation_id, name FROM branches ORDER BY name')
    ]);
    return { user: safeUser(user), memberships, roles, organisations, branches };
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.patch('/platform/users/:id', async (ctx) => {
    const body = validate(ctx.body || {}, {
      displayName: { type: 'string', min: 2, max: 255, optional: true },
      email: { type: 'string', email: true, max: 255, optional: true },
      phone: { type: 'string', max: 50, optional: true },
      avatarUrl: { type: 'string', max: 2000, optional: true },
      status: { type: 'string', enum: ['active', 'suspended', 'disabled', 'invited'], optional: true },
      disableMfa: { type: 'boolean', optional: true },
      unlock: { type: 'boolean', optional: true }
    });
    const user = await platformUser(ctx, ctx.params.id);
    const changes = {};
    if (body.displayName !== undefined && body.displayName !== user.display_name) changes.display_name = body.displayName;
    let emailChanged = false;
    if (body.email !== undefined) {
      const email = String(body.email).trim().toLowerCase();
      if (email !== user.email) {
        const taken = await ctx.db.one('SELECT id FROM users WHERE email_normalized = $1 AND id <> $2', [email, user.id]);
        if (taken) fail('CONFLICT', null, 'That email address is already in use.');
        changes.email = email;
        changes.email_normalized = email;
        emailChanged = true;
      }
    }
    if (body.phone !== undefined) changes.phone = String(body.phone || '').trim() || null;
    if (body.avatarUrl !== undefined) changes.avatar_url = String(body.avatarUrl || '').trim() || null;
    if (body.status !== undefined && body.status !== user.status) {
      if (user.id === ctx.user.id && body.status !== 'active') {
        fail('CONFLICT', null, 'You cannot suspend or disable your own account.');
      }
      changes.status = body.status;
    }
    if (body.disableMfa === true && user.mfa_enabled) {
      changes.mfa_enabled = false;
      changes.totp_secret_enc = null;
      changes.mfa_recovery_hashes = JSON.stringify([]);
    }
    if (body.unlock === true) {
      changes.failed_login_count = 0;
      changes.locked_until = null;
    }
    if (!Object.keys(changes).length) return safeUser(user);

    const sets = Object.keys(changes).map((key, index) => `${key} = $${index + 1}`).concat('updated_at = now()');
    await ctx.db.query(`UPDATE users SET ${sets.join(', ')} WHERE id = $${Object.keys(changes).length + 1}`,
      Object.values(changes).concat(user.id));
    if (emailChanged) {
      await ctx.db.query('UPDATE email_verifications SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
      await ctx.db.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
      await sendEmailVerification(ctx, Object.assign({}, user, { email: changes.email }));
    }
    if (changes.status && changes.status !== 'active') {
      await ctx.db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [user.id]);
    }
    invalidateAccess(user.id, null);
    const updated = await platformUser(ctx, user.id);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.user_updated', resourceType: 'user', resourceId: user.id,
      metadata: { fields: Object.keys(changes), previousStatus: user.status }
    });
    return safeUser(updated);
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/platform/users/:id/reset-password', async (ctx) => {
    const user = await platformUser(ctx, ctx.params.id);
    if (!user.email) fail('CONFLICT', null, 'This user has no email address to send a reset link to.');
    await ctx.db.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
    const token = randomToken(24);
    await ctx.db.query(
      'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2,now() + interval \'1 hour\')',
      [user.id, sha256(token)]
    );
    await sendTemplate(ctx.db, 'passwordReset', {
      to: user.email, metadata: { userId: user.id, source: 'platform_admin' },
      data: { displayName: user.display_name, token }
    });
    await recordAudit(ctx.db, ctx, {
      action: 'platform.user_password_reset_sent', resourceType: 'user', resourceId: user.id
    });
    return { success: true, sentTo: user.email.replace(/^(.).*@/, '$1***@') };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/platform/users/:id/memberships', async (ctx) => {
    const body = validate(ctx.body || {}, {
      organisationId: { type: 'string', uuid: true },
      roleKey: { type: 'string', min: 2, max: 100 },
      branchId: { type: 'string', uuid: true, optional: true }
    });
    const user = await platformUser(ctx, ctx.params.id);
    const role = await ctx.db.one('SELECT id, scope_type FROM roles WHERE role_key = $1', [body.roleKey]);
    if (!role) fail('VALIDATION', [{ field: 'roleKey', message: 'Unknown role.' }]);
    const org = await ctx.db.one('SELECT id FROM organisations WHERE id = $1', [body.organisationId]);
    if (!org) fail('VALIDATION', [{ field: 'organisationId', message: 'Unknown organisation.' }]);
    if (role.scope_type === 'platform' && body.organisationId !== (ctx.organisationId)) {
      fail('VALIDATION', [{ field: 'roleKey', message: 'Platform roles can only be granted in the platform organisation.' }]);
    }
    if (role.scope_type !== 'platform' && String(body.organisationId) === String(ctx.organisationId)) {
      fail('VALIDATION', [{ field: 'roleKey', message: 'Centre roles cannot be granted in the platform organisation.' }]);
    }
    let membership = await ctx.db.one('SELECT id FROM memberships WHERE user_id = $1 AND organisation_id = $2', [user.id, body.organisationId]);
    if (!membership) {
      membership = await ctx.db.one(
        "INSERT INTO memberships (user_id, organisation_id, status, joined_at) VALUES ($1,$2,'active',now()) RETURNING id",
        [user.id, body.organisationId]
      );
    }
    await ctx.db.query(
      `INSERT INTO membership_roles (membership_id, role_id, branch_id, granted_by, status)
       VALUES ($1,$2,$3,$4,'active')
       ON CONFLICT DO NOTHING`,
      [membership.id, role.id, body.branchId || null, ctx.user.id]
    );
    if (body.branchId) {
      await ctx.db.query(
        'INSERT INTO branch_memberships (membership_id, branch_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [membership.id, body.branchId]
      );
    }
    invalidateAccess(user.id, null);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.user_role_granted', resourceType: 'user', resourceId: user.id,
      metadata: { organisationId: body.organisationId, roleKey: body.roleKey, branchId: body.branchId || null }
    });
    return { success: true, membershipId: membership.id };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.delete('/platform/users/:id/memberships/:membershipId', async (ctx) => {
    const user = await platformUser(ctx, ctx.params.id);
    const membership = await ctx.db.one('SELECT * FROM memberships WHERE id = $1 AND user_id = $2', [ctx.params.membershipId, user.id]);
    if (!membership) throw new AppError('NOT_FOUND');
    await ctx.db.query("UPDATE membership_roles SET status = 'revoked' WHERE membership_id = $1 AND status = 'active'", [membership.id]);
    await ctx.db.query("UPDATE memberships SET status = 'revoked' WHERE id = $1", [membership.id]);
    invalidateAccess(user.id, null);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.user_membership_revoked', resourceType: 'user', resourceId: user.id,
      metadata: { membershipId: membership.id, organisationId: membership.organisation_id }
    });
    return { success: true };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.delete('/platform/users/:id/memberships/:membershipId/roles/:roleId', async (ctx) => {
    const user = await platformUser(ctx, ctx.params.id);
    const grant = await ctx.db.one(
      `SELECT mr.id, r.role_key FROM membership_roles mr
       JOIN roles r ON r.id = mr.role_id
       JOIN memberships m ON m.id = mr.membership_id
       WHERE mr.id = $1 AND m.user_id = $2 AND m.id = $3 AND mr.status = 'active'`,
      [ctx.params.roleId, user.id, ctx.params.membershipId]
    );
    if (!grant) throw new AppError('NOT_FOUND');
    if (grant.role_key === 'organisation_owner') {
      const owners = await ctx.db.one(
        `SELECT COUNT(*)::int AS total FROM membership_roles mr
         JOIN roles r ON r.id = mr.role_id WHERE mr.membership_id = $1 AND r.role_key = 'organisation_owner' AND mr.status = 'active'`,
        [ctx.params.membershipId]
      );
      if (owners.total <= 1) fail('CONFLICT', null, 'A centre must keep at least one owner.');
    }
    await ctx.db.query("UPDATE membership_roles SET status = 'revoked' WHERE id = $1", [grant.id]);
    invalidateAccess(user.id, null);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.user_role_revoked', resourceType: 'user', resourceId: user.id,
      metadata: { roleKey: grant.role_key, membershipId: ctx.params.membershipId }
    });
    return { success: true };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/platform/users/bulk', async (ctx) => {
    const body = validate(ctx.body, {
      ids: { type: 'array', of: 'uuid', max: 200 },
      action: { type: 'string', enum: ['activate', 'suspend', 'disable', 'revoke_sessions'] }
    });
    if (!body.ids.length) fail('VALIDATION', [{ field: 'ids', message: 'Select at least one user.' }]);
    const statusFor = { activate: 'active', suspend: 'suspended', disable: 'disabled' };
    const updated = [];
    const skipped = [];
    for (const id of Array.from(new Set(body.ids))) {
      const user = await ctx.db.one('SELECT * FROM users WHERE id = $1', [id]);
      if (!user) { skipped.push({ id, reason: 'not found' }); continue; }
      if (body.action === 'revoke_sessions') {
        const result = await ctx.db.query(
          'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [user.id]
        );
        await recordAudit(ctx.db, ctx, {
          action: 'platform.user_sessions_revoked', resourceType: 'user', resourceId: user.id,
          metadata: { sessions: result.rowCount, bulk: true }
        });
        updated.push(id);
        continue;
      }
      const status = statusFor[body.action];
      if (user.id === ctx.user.id && status !== 'active') {
        skipped.push({ id, reason: 'cannot change your own account' });
        continue;
      }
      if (user.status === status) { skipped.push({ id, reason: 'already ' + status }); continue; }
      await setUserStatus(ctx, user, status);
      updated.push(id);
    }
    return { action: body.action, updated: updated.length, skipped };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/platform/broadcast', async (ctx) => {
    const body = validate(ctx.body, {
      organisationIds: { type: 'array', of: 'uuid', max: 200, optional: true },
      title: { type: 'string', min: 3, max: 200 },
      message: { type: 'string', min: 3, max: 5000 },
      email: { type: 'boolean', optional: true }
    });
    const organisations = body.organisationIds && body.organisationIds.length
      ? await ctx.db.many(
        "SELECT * FROM organisations WHERE id = ANY($1::uuid[]) AND slug <> 're-el-platform' AND status = 'active'",
        [body.organisationIds]
      )
      : await ctx.db.many(
        "SELECT * FROM organisations WHERE slug <> 're-el-platform' AND status = 'active' ORDER BY name"
      );
    if (!organisations.length) fail('VALIDATION', [{ field: 'organisationIds', message: 'No active organisations matched.' }]);
    const sendEmail = body.email !== false;
    const results = [];
    for (const organisation of organisations) {
      const recipients = await ctx.db.many(
        `SELECT DISTINCT m.user_id, u.email, u.display_name FROM memberships m
         JOIN users u ON u.id = m.user_id
         WHERE m.organisation_id = $1 AND m.status = 'active' AND u.status = 'active'`,
        [organisation.id]
      );
      if (!recipients.length) {
        results.push({ organisationId: organisation.id, recipients: 0, emails: 0 });
        continue;
      }
      await createNotification(ctx.db, { organisationId: organisation.id }, {
        recipientUserIds: recipients.map((r) => r.user_id),
        type: 'platform_broadcast',
        title: body.title,
        body: body.message.slice(0, 500),
        resourceType: 'platform_broadcast',
        organisationId: organisation.id
      });
      let emails = 0;
      if (sendEmail && emailConfigured()) {
        for (const recipient of recipients) {
          await sendTemplate(ctx.db, 'announcement', {
            to: recipient.email,
            organisationId: organisation.id,
            metadata: { platformBroadcast: true },
            data: {
              organisationName: organisation.name,
              title: body.title,
              body: body.message,
              url: '/#/app/today'
            }
          });
          emails += 1;
        }
      }
      results.push({ organisationId: organisation.id, recipients: recipients.length, emails });
    }
    const totalRecipients = results.reduce((sum, row) => sum + row.recipients, 0);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.broadcast_sent', resourceType: 'platform_broadcast', resourceId: null,
      metadata: {
        title: body.title,
        organisations: results.length,
        recipients: totalRecipients,
        email: sendEmail
      }
    });
    return {
      organisations: results.length,
      recipients: totalRecipients,
      emails: results.reduce((sum, row) => sum + row.emails, 0),
      results
    };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.get('/platform/organisations/:id', async (ctx) => {
    const organisation = await ctx.db.one('SELECT * FROM organisations WHERE id = $1', [ctx.params.id]);
    if (!organisation) throw new AppError('NOT_FOUND');
    const [branches, subscription, counts, settings, setupFee] = await Promise.all([
      ctx.db.many('SELECT * FROM branches WHERE organisation_id = $1 ORDER BY name', [organisation.id]),
      ctx.db.one(
        `SELECT ps.*, sp.name AS plan_name, sp.monthly_price FROM platform_subscriptions ps
         LEFT JOIN subscription_plans sp ON sp.id = ps.plan_id WHERE ps.organisation_id = $1
         ORDER BY ps.created_at DESC LIMIT 1`, [organisation.id]
      ),
      ctx.db.one(
        `SELECT (SELECT COUNT(*)::int FROM learners WHERE organisation_id = $1) AS learners,
                (SELECT COUNT(*)::int FROM staff_profiles WHERE organisation_id = $1) AS staff,
                (SELECT COUNT(*)::int FROM branches WHERE organisation_id = $1) AS branches`,
        [organisation.id]
      ),
      ctx.db.one('SELECT settings FROM organisation_settings WHERE organisation_id = $1', [organisation.id]),
      ensureSetupFee(ctx.db, organisation)
    ]);
    return { ...organisation, branches, subscription, counts, settings: settings ? settings.settings : {}, setupFee: setupFeeSummaryView(setupFee) };
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.post('/platform/organisations', async (ctx) => {
    const body = validate(ctx.body, {
      name: { type: 'string', min: 2, max: 200 },
      slug: { type: 'string', min: 2, max: 100, regex: /^[a-z0-9-]+$/ },
      legalName: { type: 'string', max: 200, optional: true },
      registrationNumber: { type: 'string', max: 100, optional: true },
      ownerName: { type: 'string', min: 2, max: 120 },
      ownerEmail: { type: 'string', email: true },
      branchName: { type: 'string', min: 2, max: 120, optional: true },
      currency: { type: 'string', min: 3, max: 3, optional: true },
      timezone: { type: 'string', max: 64, optional: true },
      planKey: { type: 'string', max: 40, optional: true },
      temporaryPassword: { type: 'string', min: 10, max: 200, optional: true },
      includeSetup: { type: 'boolean', optional: true }
    });
    const existing = await ctx.db.one('SELECT id FROM organisations WHERE slug = $1', [body.slug]);
    if (existing) fail('CONFLICT', null, 'That organisation slug is already in use.');
    const ownerExisting = await ctx.db.one('SELECT * FROM users WHERE email_normalized = $1', [body.ownerEmail.toLowerCase()]);
    if (ownerExisting) {
      const membership = await ctx.db.one('SELECT id FROM memberships WHERE user_id = $1 AND organisation_id IN (SELECT id FROM organisations WHERE slug = $2)',
        [ownerExisting.id, body.slug]);
      if (membership) fail('CONFLICT', null, 'The owner already belongs to this organisation.');
    }
    const password = body.temporaryPassword || `Reel-${randomToken(6)}`;
    if (body.temporaryPassword) assertPassword(password, { email: body.ownerEmail });
    const passwordHash = await hashPassword(password);
    const result = await provisionOrganisation(ctx.db, {
      name: body.name,
      slug: body.slug,
      legalName: body.legalName,
      registrationNumber: body.registrationNumber,
      ownerName: body.ownerName,
      ownerEmail: body.ownerEmail,
      passwordHash,
      branchName: body.branchName,
      currency: body.currency,
      timezone: body.timezone,
      planKey: body.planKey,
      owner: ownerExisting || null,
      source: 'admin'
    }, ctx.user.id);
    if (!ownerExisting && !body.temporaryPassword) {
      const token = randomToken(24);
      await ctx.db.query(
        `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2,now() + interval '1 hour')`,
        [result.owner.id, sha256(token)]
      );
      await sendTemplate(ctx.db, 'welcome', {
        to: body.ownerEmail,
        organisationId: result.organisation.id,
        metadata: { organisationId: result.organisation.id, ownerUserId: result.owner.id },
        data: { ownerName: body.ownerName, organisationName: result.organisation.name, token }
      });
    }
    if (debugTokensEnabled()) ctx.meta.temporaryPassword = password;
    ctx.status = 201;
    return result.organisation;
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.patch('/platform/organisations/:id', async (ctx) => {
    const body = validate(ctx.body, {
      name: { type: 'string', min: 2, max: 200, optional: true },
      legalName: { type: 'string', max: 200, optional: true },
      registrationNumber: { type: 'string', max: 100, optional: true },
      subscriptionStatus: { type: 'string', enum: ['trial', 'active', 'past_due', 'cancelled'], optional: true },
      timezone: { type: 'string', max: 64, optional: true },
      currency: { type: 'string', min: 3, max: 3, optional: true }
    });
    const organisation = await ctx.db.one('SELECT * FROM organisations WHERE id = $1', [ctx.params.id]);
    if (!organisation) throw new AppError('NOT_FOUND');
    await ctx.db.query(
      `UPDATE organisations SET name = COALESCE($1,name), legal_name = COALESCE($2,legal_name),
        registration_number = COALESCE($3,registration_number), subscription_status = COALESCE($4,subscription_status),
        timezone = COALESCE($5,timezone), currency = COALESCE($6,currency), updated_at = now() WHERE id = $7`,
      [body.name || null, body.legalName || null, body.registrationNumber || null, body.subscriptionStatus || null,
        body.timezone || null, body.currency || null, organisation.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.organisation_updated', resourceType: 'organisation', resourceId: organisation.id,
      organisationId: organisation.id, metadata: { fields: Object.keys(body) }
    });
    return ctx.db.one('SELECT * FROM organisations WHERE id = $1', [organisation.id]);
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/platform/organisations/:id/suspend', async (ctx) => {
    const body = validate(ctx.body, { reason: { type: 'string', min: 5, max: 500 } });
    const organisation = await ctx.db.one('SELECT * FROM organisations WHERE id = $1', [ctx.params.id]);
    if (!organisation) throw new AppError('NOT_FOUND');
    if (organisation.status === 'suspended') fail('CONFLICT', null, 'This organisation is already suspended.');
    await ctx.db.query(
      `UPDATE organisations SET status = 'suspended', suspended_reason = $1, suspended_at = now(), updated_at = now()
       WHERE id = $2`, [body.reason, organisation.id]
    );
    await ctx.db.query("UPDATE sessions SET revoked_at = now() WHERE user_id IN (SELECT user_id FROM memberships WHERE organisation_id = $1)",
      [organisation.id]);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.organisation_suspended', resourceType: 'organisation', resourceId: organisation.id,
      organisationId: organisation.id, metadata: { reason: body.reason }
    });
    return { success: true, status: 'suspended' };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.post('/platform/organisations/:id/restore', async (ctx) => {
    const organisation = await ctx.db.one('SELECT * FROM organisations WHERE id = $1', [ctx.params.id]);
    if (!organisation) throw new AppError('NOT_FOUND');
    await ctx.db.query(
      `UPDATE organisations SET status = 'active', suspended_reason = NULL, suspended_at = NULL, updated_at = now()
       WHERE id = $1`, [organisation.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.organisation_restored', resourceType: 'organisation', resourceId: organisation.id,
      organisationId: organisation.id
    });
    return { success: true, status: 'active' };
  }, { platformOnly: true, permission: 'platform.organisations.manage' });

  router.get('/platform/audit-events', async (ctx) => {
    const { page, pageSize, offset } = parsePagination(ctx.query);
    const orgId = ctx.query.organisationId || null;
    const action = ctx.query.action ? `%${ctx.query.action}%` : null;
    const total = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM audit_events
       WHERE ($1::uuid IS NULL OR organisation_id = $1::uuid)
         AND ($2::text IS NULL OR action ILIKE $2)`,
      [orgId, action]
    );
    const rows = await ctx.db.many(
      `SELECT ae.*, u.display_name AS actor_name, u.email AS actor_email, o.name AS organisation_name
       FROM audit_events ae
       LEFT JOIN users u ON u.id = ae.actor_user_id
       LEFT JOIN organisations o ON o.id = ae.organisation_id
       WHERE ($1::uuid IS NULL OR ae.organisation_id = $1::uuid)
         AND ($2::text IS NULL OR ae.action ILIKE $2)
       ORDER BY ae.occurred_at DESC LIMIT $3 OFFSET $4`,
      [orgId, action, pageSize, offset]
    );
    ctx.meta.page = page;
    ctx.meta.pageSize = pageSize;
    ctx.meta.total = total.total;
    ctx.meta.totalPages = Math.max(1, Math.ceil(total.total / pageSize));
    return rows;
  }, { platformOnly: true, permission: 'platform.audit.read' });

  router.get('/platform/health', async (ctx) => {
    const started = Date.now();
    let database = 'ok';
    let latency = null;
    try {
      await ctx.db.query('SELECT 1 AS ok');
      latency = Date.now() - started;
    } catch {
      database = 'unavailable';
    }
    const errorEvents = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM audit_events WHERE action LIKE '%failed%' AND occurred_at > now() - interval '24 hours'`
    );
    return {
      status: database === 'ok' ? 'healthy' : 'degraded',
      database,
      latencyMs: latency,
      uptimeSeconds: Math.floor(process.uptime()),
      version: process.env.APP_VERSION || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      failedActions24h: errorEvents.total,
      email: { provider: 'resend', configured: emailConfigured(), from: fromAddress() },
      payments: { payfast: { configured: payfast.isConfigured(), sandbox: payfast.isSandbox() } },
      storage: {
        provider: 'cloudflare-r2',
        configured: storage.isConfigured(),
        bucket: process.env.R2_BUCKET || null,
        publicBase: Boolean(process.env.R2_PUBLIC_BASE_URL),
        accessKeyLooksLikeAccountId: Boolean(process.env.R2_ACCOUNT_ID)
          && process.env.R2_ACCESS_KEY_ID === process.env.R2_ACCOUNT_ID
      },
      checkedAt: new Date().toISOString()
    };
  }, { platformOnly: true, permission: 'platform.health.read' });

  router.post('/platform/storage/check', async (ctx) => {
    const result = await storage.check();
    await recordAudit(ctx.db, ctx, {
      action: 'platform.storage_checked',
      resourceType: 'platform',
      resourceId: ctx.organisationId,
      metadata: {
        ok: result.ok,
        diagnosis: result.diagnosis ? result.diagnosis.code : null,
        steps: result.steps.map((step) => ({ step: step.step, ok: step.ok, status: step.status || null }))
      }
    });
    return result;
  }, { platformOnly: true, permission: 'platform.settings.manage' });

  router.get('/platform/subscriptions', async (ctx) => {
    // Lazy status flip: a period that ended without a payment becomes past_due.
    await ctx.db.query(
      `UPDATE platform_subscriptions SET status = 'past_due'
       WHERE status IN ('trial','active') AND current_period_end < CURRENT_DATE
         AND organisation_id IN (SELECT id FROM organisations WHERE slug <> 're-el-platform')`
    );
    // One shared scope (organisation + plan + date range) drives every section
    // of the console: subscriptions, invoices, activity, risk and revenue.
    const scopeOrg = ctx.query.orgId || null;
    const scopePlan = ctx.query.planId || null;
    const from = ctx.query.from || null;
    const to = ctx.query.to || null;
    const plans = await ctx.db.many(
      `SELECT sp.*,
              (SELECT COUNT(*)::int FROM platform_subscriptions ps
                JOIN organisations o ON o.id = ps.organisation_id
                WHERE ps.plan_id = sp.id AND ps.status IN ('trial','active','past_due')
                  AND o.slug <> 're-el-platform'
                  AND ($1::uuid IS NULL OR ps.organisation_id = $1)
                  AND ($2::date IS NULL OR ps.current_period_end >= $2)
                  AND ($3::date IS NULL OR ps.current_period_end <= $3)) AS tenant_count
       FROM subscription_plans sp ORDER BY sp.monthly_price, sp.name`,
      [scopeOrg, from, to]
    );
    const subscriptions = await ctx.db.many(
      `SELECT ps.*, o.name AS organisation_name, o.status AS organisation_status,
              o.currency AS organisation_currency, o.slug AS organisation_slug,
              sp.name AS plan_name, sp.monthly_price, sp.plan_key, sp.currency AS plan_currency,
              (SELECT COUNT(*)::int FROM learners l WHERE l.organisation_id = o.id) AS learner_count,
              (SELECT COUNT(*)::int FROM staff_profiles st WHERE st.organisation_id = o.id) AS staff_count,
              (SELECT COUNT(*)::int FROM branches b WHERE b.organisation_id = o.id) AS branch_count,
              (SELECT COALESCE(SUM(size_bytes), 0)::bigint FROM media_assets
                WHERE organisation_id = o.id AND status = 'ready') AS storage_bytes,
              sp.max_storage_bytes
       FROM platform_subscriptions ps
       JOIN organisations o ON o.id = ps.organisation_id
       LEFT JOIN subscription_plans sp ON sp.id = ps.plan_id
       WHERE o.slug <> 're-el-platform'
         AND ($1::uuid IS NULL OR ps.organisation_id = $1)
         AND ($2::uuid IS NULL OR ps.plan_id = $2)
         AND ($3::date IS NULL OR ps.current_period_end >= $3)
         AND ($4::date IS NULL OR ps.current_period_end <= $4)
       ORDER BY ps.created_at DESC`,
      [scopeOrg, scopePlan, from, to]
    );
    // Never sum across currencies: plans can be priced in ZAR, USD, EUR or GBP.
    const currencyMap = new Map();
    subscriptions.filter((row) => row.status === 'active').forEach((row) => {
      const code = String(row.plan_currency || row.organisation_currency || 'ZAR').toUpperCase();
      const entry = currencyMap.get(code) || { currency: code, amount: 0, tenants: 0 };
      entry.amount += Number(row.monthly_price || 0);
      entry.tenants += 1;
      currencyMap.set(code, entry);
    });
    const mrrByCurrency = Array.from(currencyMap.values())
      .map((entry) => ({ ...entry, amount: Math.round(entry.amount * 100) / 100 }))
      .sort((a, b) => b.amount - a.amount);
    const singleCurrency = mrrByCurrency.length === 1 ? mrrByCurrency[0] : null;

    const scopeInvoice = `o.slug <> 're-el-platform'
         AND ($1::uuid IS NULL OR i.organisation_id = $1)
         AND ($2::date IS NULL OR i.created_at::date >= $2)
         AND ($3::date IS NULL OR i.created_at::date <= $3)`;
    const invoiceParams = [scopeOrg, from, to];
    const invoiceCount = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM platform_subscription_invoices i
       JOIN organisations o ON o.id = i.organisation_id WHERE ${scopeInvoice}`, invoiceParams
    ).catch(() => ({ total: 0 }));
    const invoices = await ctx.db.many(
      `SELECT i.*, o.name AS organisation_name, o.currency AS organisation_currency,
              u.display_name AS paid_by_name, v.display_name AS voided_by_name, r.display_name AS refunded_by_name
       FROM platform_subscription_invoices i
       JOIN organisations o ON o.id = i.organisation_id
       LEFT JOIN users u ON u.id = i.paid_by
       LEFT JOIN users v ON v.id = i.voided_by
       LEFT JOIN users r ON r.id = i.refunded_by
       WHERE ${scopeInvoice} ORDER BY i.created_at DESC LIMIT 200`,
      invoiceParams
    ).catch(() => []);

    const setupFees = await ctx.db.many(
      `SELECT sf.*, o.name AS organisation_name FROM platform_setup_fees sf
       JOIN organisations o ON o.id = sf.organisation_id
       WHERE o.slug <> 're-el-platform' AND ($1::uuid IS NULL OR sf.organisation_id = $1)
       ORDER BY sf.created_at DESC`, [scopeOrg]
    ).catch(() => []);

    const scopeActivity = `(a.action LIKE 'platform.subscription%' OR a.action LIKE 'platform.setup_fee%')
         AND ($1::uuid IS NULL OR a.organisation_id = $1)
         AND ($2::date IS NULL OR a.occurred_at::date >= $2)
         AND ($3::date IS NULL OR a.occurred_at::date <= $3)`;
    const activityCount = await ctx.db.one(
      `SELECT COUNT(*)::int AS total FROM audit_events a WHERE ${scopeActivity}`, [scopeOrg, from, to]
    ).catch(() => ({ total: 0 }));
    const activity = await ctx.db.many(
      `SELECT a.id, a.action, a.resource_type, a.resource_id, a.organisation_id, a.metadata,
              a.occurred_at, u.display_name AS actor_name
       FROM audit_events a LEFT JOIN users u ON u.id = a.actor_user_id
       WHERE ${scopeActivity} ORDER BY a.occurred_at DESC LIMIT 200`,
      [scopeOrg, from, to]
    ).catch(() => []);
    return {
      plans, subscriptions, mrr: singleCurrency ? singleCurrency.amount : 0,
      mrrByCurrency, singleCurrency: Boolean(singleCurrency),
      invoices, invoiceCount: invoiceCount.total,
      activity, activityCount: activityCount.total,
      setupFees: setupFees.map((fee) => setupFeeSummaryView(fee)),
      scope: { organisationId: scopeOrg, planId: scopePlan, from, to }
    };
  }, { platformOnly: true, permission: 'platform.subscriptions.read' });

  // Subscription lifecycle actions used from the platform subscriptions console.
  async function subscriptionFor(ctx) {
    const row = await ctx.db.one(
      `SELECT ps.*, o.name AS organisation_name, o.slug AS organisation_slug
       FROM platform_subscriptions ps JOIN organisations o ON o.id = ps.organisation_id
       WHERE ps.id = $1 AND o.slug <> 're-el-platform'`, [ctx.params.id]
    );
    if (!row) throw new AppError('NOT_FOUND');
    return row;
  }

  router.post('/platform/subscriptions/:id/cancel', async (ctx) => {
    const subscription = await subscriptionFor(ctx);
    await ctx.db.withTransaction(async (client) => {
      await client.query("UPDATE platform_subscriptions SET status = 'cancelled' WHERE id = $1", [subscription.id]);
      await client.query("UPDATE organisations SET subscription_status = 'cancelled', updated_at = now() WHERE id = $1", [subscription.organisation_id]);
    });
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_cancelled', resourceType: 'platform_subscription',
      resourceId: subscription.id, organisationId: subscription.organisation_id
    });
    return { success: true };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.post('/platform/subscriptions/:id/period', async (ctx) => {
    const body = validate(ctx.body, {
      currentPeriodStart: { type: 'string', date: true, optional: true },
      currentPeriodEnd: { type: 'string', date: true, optional: true },
      extendDays: { type: 'number', min: 1, max: 3650, optional: true }
    });
    const subscription = await subscriptionFor(ctx);
    let start = body.currentPeriodStart || null;
    let end = body.currentPeriodEnd || null;
    if (body.extendDays) {
      const base = end && end > new Date().toISOString().slice(0, 10)
        ? end : (new Date().toISOString().slice(0, 10));
      const next = new Date(base + 'T00:00:00Z');
      next.setUTCDate(next.getUTCDate() + Number(body.extendDays));
      end = next.toISOString().slice(0, 10);
      start = start || base;
    }
    if (!start && !end) fail('VALIDATION', [{ field: 'extendDays', message: 'Choose new dates or a number of days to extend.' }]);
    await ctx.db.query(
      `UPDATE platform_subscriptions SET current_period_start = COALESCE($2::date, current_period_start),
         current_period_end = COALESCE($3::date, current_period_end) WHERE id = $1`,
      [subscription.id, start, end]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_period_changed', resourceType: 'platform_subscription',
      resourceId: subscription.id, organisationId: subscription.organisation_id,
      metadata: { start, end, extendDays: body.extendDays || null }
    });
    return { success: true };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.post('/platform/subscriptions/:id/waive', async (ctx) => {
    const subscription = await subscriptionFor(ctx);
    const body = validate(ctx.body || {}, { reason: { type: 'string', max: 200, optional: true } });
    const invoice = await ctx.db.one(
      `SELECT * FROM platform_subscription_invoices WHERE subscription_id = $1 AND status = 'issued'
       ORDER BY period_start DESC LIMIT 1`, [subscription.id]
    );
    const annual = subscription.billing_period === 'annual';
    const days = annual ? 365 : 30;
    const today = new Date().toISOString().slice(0, 10);
    const base = subscription.current_period_end && subscription.current_period_end > today
      ? subscription.current_period_end : today;
    const next = new Date(base + 'T00:00:00Z');
    next.setUTCDate(next.getUTCDate() + days);
    await ctx.db.withTransaction(async (client) => {
      if (invoice) {
        await client.query("UPDATE platform_subscription_invoices SET status = 'void' WHERE id = $1", [invoice.id]);
      }
      await client.query(
        `UPDATE platform_subscriptions SET status = 'active', current_period_start = $2, current_period_end = $3 WHERE id = $1`,
        [subscription.id, base, next.toISOString().slice(0, 10)]
      );
      await client.query("UPDATE organisations SET subscription_status = 'active', updated_at = now() WHERE id = $1", [subscription.organisation_id]);
    });
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_waived', resourceType: 'platform_subscription',
      resourceId: subscription.id, organisationId: subscription.organisation_id,
      metadata: { reason: body.reason || null, invoiceId: invoice ? invoice.id : null }
    });
    return { success: true };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  async function invoiceFor(ctx) {
    const invoice = await ctx.db.one(
      `SELECT i.*, o.name AS organisation_name, o.slug AS organisation_slug
       FROM platform_subscription_invoices i JOIN organisations o ON o.id = i.organisation_id
       WHERE i.id = $1 AND o.slug <> 're-el-platform'`, [ctx.params.id]
    );
    if (!invoice) throw new AppError('NOT_FOUND');
    return invoice;
  }

  router.post('/platform/subscription-invoices/:id/void', async (ctx) => {
    const invoice = await invoiceFor(ctx);
    if (invoice.status !== 'issued') fail('CONFLICT', null, 'Only an issued invoice can be voided.');
    await ctx.db.query(
      "UPDATE platform_subscription_invoices SET status = 'void', voided_by = $2, voided_at = now() WHERE id = $1",
      [invoice.id, ctx.user.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_invoice_voided', resourceType: 'platform_subscription_invoice',
      resourceId: invoice.id, organisationId: invoice.organisation_id,
      metadata: { invoiceNumber: invoice.invoice_number }
    });
    return { success: true };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.post('/platform/subscription-invoices/:id/mark-paid', async (ctx) => {
    const invoice = await invoiceFor(ctx);
    if (invoice.status === 'void') fail('CONFLICT', null, 'A voided invoice cannot be marked paid.');
    await ctx.db.query(
      "UPDATE platform_subscription_invoices SET status = 'paid', paid_at = now(), paid_by = $2 WHERE id = $1",
      [invoice.id, ctx.user.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_invoice_marked_paid', resourceType: 'platform_subscription_invoice',
      resourceId: invoice.id, organisationId: invoice.organisation_id,
      metadata: { invoiceNumber: invoice.invoice_number }
    });
    return { success: true };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.post('/platform/subscription-invoices/:id/refund', async (ctx) => {
    const invoice = await invoiceFor(ctx);
    const body = validate(ctx.body || {}, {
      reference: { type: 'string', max: 100, optional: true },
      notes: { type: 'string', max: 500, optional: true }
    });
    await ctx.db.query(
      `UPDATE platform_subscription_invoices
       SET status = 'void', refunded_by = $2, refunded_at = now(), voided_by = $2, voided_at = now()
       WHERE id = $1`, [invoice.id, ctx.user.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_refund_recorded', resourceType: 'platform_subscription_invoice',
      resourceId: invoice.id, organisationId: invoice.organisation_id,
      metadata: { invoiceNumber: invoice.invoice_number, amount: invoice.amount, reference: body.reference || null, notes: body.notes || null }
    });
    return { success: true };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });


  router.get('/platform/plans', async (ctx) => {
    return ctx.db.many(
      `SELECT sp.*,
              (SELECT COUNT(*)::int FROM platform_subscriptions ps
                WHERE ps.plan_id = sp.id AND ps.status IN ('trial','active','past_due')) AS tenant_count
       FROM subscription_plans sp
       ORDER BY CASE WHEN sp.status = 'active' THEN 0 ELSE 1 END, sp.monthly_price, sp.name`
    );
  }, { platformOnly: true, permission: 'platform.subscriptions.read' });

  router.post('/platform/plans', async (ctx) => {
    const body = validate(ctx.body, {
      name: { type: 'string', min: 2, max: 120 },
      planKey: { type: 'string', min: 2, max: 60, regex: /^[a-z0-9][a-z0-9-]*$/ },
      description: { type: 'string', max: 500, optional: true },
      monthlyPrice: { type: 'number', min: 0, max: 1000000, default: 0 },
      currency: { type: 'string', min: 3, max: 3, default: 'ZAR' },
      maxLearners: { type: 'integer', min: 0, max: 100000, default: 50 },
      maxStaff: { type: 'integer', min: 0, max: 10000, default: 10 },
      maxStorageGb: { type: 'number', min: 0, max: 100000, default: 0 },
      features: { type: 'array', of: 'string', max: 40, optional: true }
    });
    const existing = await ctx.db.one('SELECT id FROM subscription_plans WHERE plan_key = $1', [body.planKey]);
    if (existing) fail('CONFLICT', null, 'That plan key is already in use.');
    const plan = await ctx.db.one(
      `INSERT INTO subscription_plans
         (name, plan_key, description, monthly_price, currency, max_learners, max_staff, max_storage_bytes, features, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active') RETURNING *`,
      [body.name, body.planKey, body.description || null, body.monthlyPrice, body.currency.toUpperCase(),
        body.maxLearners, body.maxStaff, Math.round(Number(body.maxStorageGb || 0) * 1024 * 1024 * 1024),
        JSON.stringify(body.features || [])]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.plan_created', resourceType: 'subscription_plan', resourceId: plan.id,
      metadata: { planKey: plan.plan_key, monthlyPrice: plan.monthly_price }
    });
    ctx.status = 201;
    return plan;
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.patch('/platform/plans/:id', async (ctx) => {
    const body = validate(ctx.body, {
      name: { type: 'string', min: 2, max: 120, optional: true },
      planKey: { type: 'string', min: 2, max: 60, regex: /^[a-z0-9][a-z0-9-]*$/, optional: true },
      description: { type: 'string', max: 500, optional: true },
      monthlyPrice: { type: 'number', min: 0, max: 1000000, optional: true },
      currency: { type: 'string', min: 3, max: 3, optional: true },
      maxLearners: { type: 'integer', min: 0, max: 100000, optional: true },
      maxStaff: { type: 'integer', min: 0, max: 10000, optional: true },
      maxStorageGb: { type: 'number', min: 0, max: 100000, optional: true },
      features: { type: 'array', of: 'string', max: 40, optional: true },
      status: { type: 'string', enum: ['active', 'archived'], optional: true }
    });
    const plan = await ctx.db.one('SELECT * FROM subscription_plans WHERE id = $1', [ctx.params.id]);
    if (!plan) throw new AppError('NOT_FOUND');
    if (body.planKey && body.planKey !== plan.plan_key) {
      const clash = await ctx.db.one('SELECT id FROM subscription_plans WHERE plan_key = $1 AND id <> $2', [body.planKey, plan.id]);
      if (clash) fail('CONFLICT', null, 'That plan key is already in use.');
    }
    const sets = [];
    const params = [];
    const set = (column, value) => { params.push(value); sets.push(`${column} = $${params.length}`); };
    if ('name' in body) set('name', body.name);
    if ('planKey' in body) set('plan_key', body.planKey);
    if ('description' in body) set('description', body.description);
    if ('monthlyPrice' in body) set('monthly_price', body.monthlyPrice);
    if ('currency' in body) set('currency', String(body.currency).toUpperCase());
    if ('maxLearners' in body) set('max_learners', body.maxLearners);
    if ('maxStaff' in body) set('max_staff', body.maxStaff);
    if ('maxStorageGb' in body) set('max_storage_bytes', Math.round(Number(body.maxStorageGb) * 1024 * 1024 * 1024));
    if ('features' in body) set('features', JSON.stringify(body.features || []));
    if ('status' in body) {
      set('status', body.status);
      set('archived_at', body.status === 'archived' ? new Date().toISOString() : null);
    }
    if (!sets.length) fail('VALIDATION', [{ field: '_', message: 'Nothing to update.' }]);
    params.push(plan.id);
    const updated = await ctx.db.one(
      `UPDATE subscription_plans SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length} RETURNING *`,
      params
    );
    await recordAudit(ctx.db, ctx, {
      action: body.status === 'archived' ? 'platform.plan_archived'
        : body.status === 'active' ? 'platform.plan_restored' : 'platform.plan_updated',
      resourceType: 'subscription_plan', resourceId: plan.id,
      metadata: { fields: Object.keys(body) }
    });
    return updated;
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.post('/platform/organisations/:id/subscription', async (ctx) => {
    const body = validate(ctx.body, {
      planId: { type: 'string', uuid: true },
      status: { type: 'string', enum: ['trial', 'active', 'past_due', 'cancelled'], default: 'active' },
      billingPeriod: { type: 'string', enum: ['monthly', 'annual'], default: 'monthly' },
      currentPeriodStart: { type: 'string', date: true, optional: true },
      currentPeriodEnd: { type: 'string', date: true, optional: true }
    });
    const organisation = await ctx.db.one("SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [ctx.params.id]);
    if (!organisation) throw new AppError('NOT_FOUND');
    const plan = await ctx.db.one('SELECT * FROM subscription_plans WHERE id = $1', [body.planId]);
    if (!plan) fail('VALIDATION', [{ field: 'planId', message: 'Unknown plan.' }]);
    if (plan.status === 'archived' && body.status !== 'cancelled') {
      fail('VALIDATION', [{ field: 'planId', message: 'That plan is archived. Choose an active plan.' }],
        'That plan is archived. Choose an active plan.');
    }
    const subscription = await ctx.db.withTransaction(async (client) => {
      await client.query(
        `UPDATE platform_subscriptions SET status = 'cancelled'
         WHERE organisation_id = $1 AND status IN ('trial','active','past_due')`, [organisation.id]
      );
      const row = (await client.query(
        `INSERT INTO platform_subscriptions
           (organisation_id, plan_id, status, billing_period, current_period_start, current_period_end)
         VALUES ($1,$2,$3,$4, COALESCE($5::date, CURRENT_DATE), COALESCE($6::date, CURRENT_DATE + 30))
         RETURNING *`,
        [organisation.id, plan.id, body.status, body.billingPeriod,
          body.currentPeriodStart || null, body.currentPeriodEnd || null]
      )).rows[0];
      await client.query(
        'UPDATE organisations SET subscription_status = $1, updated_at = now() WHERE id = $2',
        [body.status, organisation.id]
      );
      return row;
    });
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_assigned', resourceType: 'platform_subscription', resourceId: subscription.id,
      organisationId: organisation.id,
      metadata: { planKey: plan.plan_key, status: body.status, billingPeriod: body.billingPeriod }
    });
    ctx.status = 201;
    return { ...subscription, plan_name: plan.name, monthly_price: plan.monthly_price };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });


  /**
   * Bill the organisation's plan through PayFast. The platform operator shares
   * the returned checkout with the owner, and the ITN extends the subscription
   * period, so billing never depends on the browser returning.
   */
  router.post('/platform/organisations/:id/subscription/checkout', async (ctx) => {
    if (!payfast.isConfigured()) {
      fail('CONFLICT', null, 'Online payments are not configured. Set PAYFAST_MERCHANT_ID and PAYFAST_MERCHANT_KEY.');
    }
    const body = validate(ctx.body || {}, {
      billingPeriod: { type: 'string', enum: ['monthly', 'annual'], default: 'monthly' }
    });
    const organisation = await ctx.db.one("SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [ctx.params.id]);
    if (!organisation) throw new AppError('NOT_FOUND');
    const subscription = await ctx.db.one(
      `SELECT ps.*, sp.name AS plan_name, sp.monthly_price, sp.currency AS plan_currency
       FROM platform_subscriptions ps JOIN subscription_plans sp ON sp.id = ps.plan_id
       WHERE ps.organisation_id = $1 AND ps.status IN ('trial','active','past_due')
       ORDER BY ps.created_at DESC LIMIT 1`,
      [organisation.id]
    );
    if (!subscription) fail('CONFLICT', null, 'This organisation has no active plan to bill.');
    const monthly = Number(subscription.monthly_price || 0);
    if (!(monthly > 0)) fail('CONFLICT', null, 'That plan has no monthly price to charge.');
    const annual = body.billingPeriod === 'annual';
    const amount = annual ? Math.round(monthly * 12 * 100) / 100 : monthly;
    const currency = subscription.plan_currency || organisation.currency || 'ZAR';

    const owner = await ctx.db.one(
      `SELECT u.email, u.display_name FROM memberships m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN membership_roles mr ON mr.membership_id = m.id AND mr.status = 'active'
       LEFT JOIN roles r ON r.id = mr.role_id
       WHERE m.organisation_id = $1 AND m.status = 'active'
       ORDER BY (r.role_key = 'organisation_owner') DESC NULLS LAST, m.created_at LIMIT 1`,
      [organisation.id]
    );
    const payer = owner
      ? { email: owner.email, first_name: owner.display_name || organisation.name, last_name: '' }
      : null;

    const { intent, checkout } = await createPaymentIntent(ctx.db, {
      organisation,
      amount,
      currency,
      purpose: 'platform_subscription',
      metadata: {
        subscriptionId: subscription.id,
        organisationId: organisation.id,
        payerEmail: payer ? payer.email : null,
        planName: subscription.plan_name,
        billingPeriod: body.billingPeriod
      },
      payer,
      createdBy: ctx.user.id,
      req: ctx.req,
      scope: 'staff',
      itemName: 'Re-EL ECD, ' + subscription.plan_name + ' (' + body.billingPeriod + ')',
      itemDescription: organisation.name
    });

    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_checkout_created', resourceType: 'platform_subscription',
      resourceId: subscription.id, organisationId: organisation.id,
      metadata: { intentId: intent.id, amount, reference: intent.reference, billingPeriod: body.billingPeriod }
    });
    return { intent, checkout, amount, currency };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  // --- Tenant fee settlements -------------------------------------------
  //
  // Organisations on platform collection hold fees that belong to them: the
  // platform collected the money and must pay it out by EFT. These endpoints
  // compute the balance per organisation and record each payout.

  async function settlementFor(db, organisationId) {
    const collected = await db.one(
      `SELECT COALESCE(SUM(amount), 0) AS gross, MIN(completed_at) AS first_collected_at
       FROM payment_intents
       WHERE organisation_id = $1 AND status = 'paid'
         AND purpose IN ('invoice','statement','application_fee','form_payment')
         AND (metadata->>'settlement') IS DISTINCT FROM 'own_payfast'`,
      [organisationId]
    );
    const settled = await db.one(
      `SELECT COALESCE(SUM(net_amount), 0) AS net, COALESCE(SUM(fee_amount), 0) AS fee,
              MAX(paid_at) AS last_payout_at, MAX(period_end) AS last_period_end
       FROM platform_payouts WHERE organisation_id = $1 AND status = 'paid'`,
      [organisationId]
    );
    const gross = Number(collected.gross || 0);
    const net = Number(settled.net || 0);
    const fee = Number(settled.fee || 0);
    return {
      collectedGross: roundMoney(gross),
      settledNet: roundMoney(net),
      feesPaid: roundMoney(fee),
      outstanding: roundMoney(Math.max(0, gross - net - fee)),
      firstCollectedAt: collected.first_collected_at || null,
      lastPayoutAt: settled.last_payout_at || null,
      lastPeriodEnd: settled.last_period_end ? dateString(settled.last_period_end) : null
    };
  }

  router.get('/platform/settlements', async (ctx) => {
    const orgs = await ctx.db.many(
      `SELECT o.id, o.name, o.slug, o.status, o.currency,
              pha.mode, pha.status AS account_status, pha.fee_percent, pha.merchant_id,
              pha.payout_account_holder, pha.payout_bank_name, pha.payout_branch_code,
              pha.payout_account_type, pha.payout_account_number_encrypted
       FROM organisations o
       LEFT JOIN organisation_payment_accounts pha ON pha.organisation_id = o.id
       WHERE o.slug <> 're-el-platform'
       ORDER BY o.name`
    );
    const rows = [];
    let totalOutstanding = 0;
    for (const org of orgs) {
      const settlement = await settlementFor(ctx.db, org.id);
      if (settlement.collectedGross <= 0 && settlement.settledNet <= 0) continue;
      const accountMode = org.mode || 'platform_collected';
      totalOutstanding += settlement.outstanding;
      rows.push({
        organisationId: org.id,
        organisationName: org.name,
        organisationSlug: org.slug,
        organisationStatus: org.status,
        mode: accountMode,
        accountStatus: org.account_status || (org.mode ? 'active' : 'not_configured'),
        feePercent: Number(org.fee_percent || 0),
        currency: org.currency || 'ZAR',
        collectedGross: settlement.collectedGross,
        settledNet: settlement.settledNet,
        feesPaid: settlement.feesPaid,
        outstanding: settlement.outstanding,
        firstCollectedAt: settlement.firstCollectedAt,
        lastPayoutAt: settlement.lastPayoutAt,
        payout: {
          accountHolder: org.payout_account_holder || null,
          bankName: org.payout_bank_name || null,
          branchCode: org.payout_branch_code || null,
          accountType: org.payout_account_type || null,
          accountNumberLast4: org.payout_account_number_encrypted
            ? secretbox.decrypt(org.payout_account_number_encrypted).slice(-4) : null
        }
      });
    }
    rows.sort((left, right) => right.outstanding - left.outstanding);
    return { rows, totalOutstanding: roundMoney(totalOutstanding) };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.get('/platform/settlements/payouts', async (ctx) => {
    const organisationId = ctx.query.organisationId || null;
    const rows = await ctx.db.many(
      `SELECT p.*, o.name AS organisation_name, o.slug AS organisation_slug
       FROM platform_payouts p JOIN organisations o ON o.id = p.organisation_id
       WHERE ($1::uuid IS NULL OR p.organisation_id = $1::uuid)
       ORDER BY p.paid_at DESC LIMIT 100`,
      [organisationId]
    );
    return rows;
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.post('/platform/settlements/payout', async (ctx) => {
    const body = validate(ctx.body, {
      organisationId: { type: 'string', uuid: true },
      grossAmount: { type: 'number', min: 0.01, max: 1000000000, optional: true },
      reference: { type: 'string', max: 120, optional: true },
      notes: { type: 'string', max: 500, optional: true }
    });
    const organisation = await ctx.db.one(
      "SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [body.organisationId]
    );
    if (!organisation) throw new AppError('NOT_FOUND');
    const account = await ctx.db.one(
      'SELECT * FROM organisation_payment_accounts WHERE organisation_id = $1', [organisation.id]
    );
    const settlement = await settlementFor(ctx.db, organisation.id);
    const outstanding = settlement.outstanding;
    const gross = body.grossAmount === undefined ? outstanding : roundMoney(body.grossAmount);
    if (!(gross > 0)) fail('CONFLICT', null, 'There is nothing outstanding to pay this organisation.');
    if (gross - outstanding > 0.009) {
      fail('VALIDATION', [{ field: 'grossAmount', message: 'Only ' + outstanding.toFixed(2) + ' is outstanding for this organisation.' }]);
    }
    const feePercent = Number((account && account.fee_percent) || 0);
    const fee = roundMoney(gross * feePercent / 100);
    const net = roundMoney(gross - fee);
    const today = todayDate();
    const periodStart = settlement.lastPeriodEnd
      ? addDays(settlement.lastPeriodEnd, 1)
      : (settlement.firstCollectedAt ? dateString(settlement.firstCollectedAt) : today);
    const saved = await ctx.db.one(
      `INSERT INTO platform_payouts
         (organisation_id, period_start, period_end, gross_amount, fee_amount, net_amount, currency, reference, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [organisation.id, periodStart, today, gross, fee, net, organisation.currency || 'ZAR',
        body.reference || null, body.notes || null, ctx.user.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.settlement_paid', resourceType: 'platform_payout', resourceId: saved.id,
      organisationId: organisation.id,
      metadata: { gross, fee, net, feePercent, reference: body.reference || null }
    });
    ctx.status = 201;
    return saved;
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.post('/platform/settlements/payouts/:id/void', async (ctx) => {
    const payout = await ctx.db.one('SELECT * FROM platform_payouts WHERE id = $1', [ctx.params.id]);
    if (!payout) throw new AppError('NOT_FOUND');
    if (payout.status === 'void') return payout;
    const updated = await ctx.db.one(
      "UPDATE platform_payouts SET status = 'void' WHERE id = $1 RETURNING *", [payout.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.settlement_voided', resourceType: 'platform_payout', resourceId: payout.id,
      organisationId: payout.organisation_id,
      metadata: { gross: Number(payout.gross_amount), net: Number(payout.net_amount) }
    });
    return updated;
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  // --- Platform administration of a tenant's payment account ----------------

  router.get('/platform/organisations/:id/payment-account', async (ctx) => {
    const organisation = await ctx.db.one(
      "SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [ctx.params.id]
    );
    if (!organisation) throw new AppError('NOT_FOUND');
    const account = await ctx.db.one(
      'SELECT * FROM organisation_payment_accounts WHERE organisation_id = $1', [organisation.id]
    );
    return maskedAccount(account);
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.put('/platform/organisations/:id/payment-account', async (ctx) => {
    const organisation = await ctx.db.one(
      "SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [ctx.params.id]
    );
    if (!organisation) throw new AppError('NOT_FOUND');
    const body = validate(ctx.body, {
      mode: { type: 'string', enum: ['own_payfast', 'platform_collected'], optional: true },
      merchantId: { type: 'string', min: 2, max: 60, optional: true },
      merchantKey: { type: 'string', min: 4, max: 200, optional: true },
      passphrase: { type: 'string', max: 200, optional: true },
      clearCredentials: { type: 'boolean', optional: true },
      feePercent: { type: 'number', min: 0, max: 50, optional: true },
      payoutAccountHolder: { type: 'string', max: 120, optional: true },
      payoutBankName: { type: 'string', max: 120, optional: true },
      payoutBranchCode: { type: 'string', min: 4, max: 20, optional: true },
      payoutAccountNumber: { type: 'string', min: 4, max: 40, optional: true },
      payoutAccountType: { type: 'string', enum: ['cheque', 'savings', 'transmission', 'bond'], optional: true }
    });
    const { account, mode, clearedCredentials, payoutAccountSet } = await savePaymentAccount(
      ctx.db, organisation.id, body, { allowFeePercent: true }
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.payment_account_saved', resourceType: 'organisation_payment_account',
      resourceId: organisation.id, organisationId: organisation.id,
      metadata: { mode, ownPayfast: mode === 'own_payfast', clearedCredentials, payoutAccountSet,
        feePercent: body.feePercent !== undefined ? body.feePercent : undefined }
    });
    return maskedAccount(account);
  }, { platformOnly: true, permission: 'platform.organisations.manage' });


  router.get('/platform/organisations/:id/setup-fee', async (ctx) => {
    const organisation = await ctx.db.one(
      "SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [ctx.params.id]
    );
    if (!organisation) throw new AppError('NOT_FOUND');
    const setupFee = await ensureSetupFee(ctx.db, organisation);
    return setupFeeSummaryView(setupFee);
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.post('/platform/organisations/:id/setup-fee/manual-payment', async (ctx) => {
    const organisation = await ctx.db.one(
      "SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [ctx.params.id]
    );
    if (!organisation) throw new AppError('NOT_FOUND');
    const body = validate(ctx.body || {}, {
      amount: { type: 'number', min: 0.01, max: 100000000, optional: true },
      reference: { type: 'string', max: 60, optional: true },
      notes: { type: 'string', max: 500, optional: true }
    });
    const result = await recordManualSetupPayment(ctx.db, organisation.id, body);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.setup_fee_manual_payment', resourceType: 'platform_setup_fee',
      resourceId: result.setupFee.id, organisationId: organisation.id,
      metadata: { amount: result.amount, reference: body.reference || null, notes: body.notes || null }
    });
    return { setupFee: setupFeeSummaryView(result.setupFee), amount: result.amount };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  router.post('/platform/organisations/:id/setup-fee/waive', async (ctx) => {
    const organisation = await ctx.db.one(
      "SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [ctx.params.id]
    );
    if (!organisation) throw new AppError('NOT_FOUND');
    const body = validate(ctx.body || {}, {
      reason: { type: 'string', max: 200, optional: true },
      notes: { type: 'string', max: 500, optional: true }
    });
    const result = await waiveSetupFee(ctx.db, organisation.id, body);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.setup_fee_waived', resourceType: 'platform_setup_fee',
      resourceId: result.setupFee.id, organisationId: organisation.id,
      metadata: { reason: body.reason || null }
    });
    return { setupFee: setupFeeSummaryView(result.setupFee) };
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  // Manual payment of a subscription (for example an EFT from the tenant).
  router.post('/platform/organisations/:id/subscription/manual-payment', async (ctx) => {
    const organisation = await ctx.db.one(
      "SELECT * FROM organisations WHERE id = $1 AND slug <> 're-el-platform'", [ctx.params.id]
    );
    if (!organisation) throw new AppError('NOT_FOUND');
    const body = validate(ctx.body || {}, {
      amount: { type: 'number', min: 0.01, max: 100000000, optional: true },
      reference: { type: 'string', max: 60, optional: true },
      notes: { type: 'string', max: 500, optional: true }
    });
    const result = await recordManualPayment(ctx.db, organisation.id, body);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_manual_payment', resourceType: 'platform_subscription',
      resourceId: result.subscription.id, organisationId: organisation.id,
      metadata: { amount: result.amount, reference: body.reference || null, notes: body.notes || null }
    });
    // Best-effort receipt to the owner; a missing email must not fail the payment.
    const owner = await ctx.db.one(
      `SELECT u.email, u.display_name FROM memberships m JOIN users u ON u.id = m.user_id
       LEFT JOIN membership_roles mr ON mr.membership_id = m.id AND mr.status = 'active'
       LEFT JOIN roles r ON r.id = mr.role_id
       WHERE m.organisation_id = $1 AND m.status = 'active'
       ORDER BY (r.role_key = 'organisation_owner') DESC NULLS LAST, m.created_at LIMIT 1`,
      [organisation.id]
    );
    if (owner && owner.email) {
      await sendTemplate(ctx.db, 'paymentReceipt', {
        to: owner.email,
        organisationId: organisation.id,
        metadata: { subscriptionId: result.subscription.id, invoiceId: result.invoice ? result.invoice.id : null },
        data: {
          organisationName: organisation.name,
          invoiceNumber: result.invoice ? result.invoice.invoice_number : null,
          amount: result.amount,
          currency: organisation.currency || 'ZAR',
          method: 'EFT (bank transfer)',
          reference: body.reference || null,
          paidAt: new Date().toLocaleString('en-ZA')
        }
      });
    }
    return result;
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  // --- God's-eye search and power actions --------------------------------

  router.get('/platform/search', async (ctx) => {
    const q = String(ctx.query.q || '').trim();
    if (q.length < 2) return { organisations: [], users: [], branches: [], learners: [] };
    const term = `%${q}%`;
    const like = (column) => `${column} ILIKE $1`;
    const [organisations, users, branches, learners] = await Promise.all([
      ctx.db.many(
        `SELECT id, name, slug, status FROM organisations
         WHERE slug <> 're-el-platform' AND (${like('name')} OR ${like('slug')})
         ORDER BY name LIMIT 8`,
        [term]
      ),
      ctx.db.many(
        `SELECT u.id, u.email, u.display_name, u.status,
                (SELECT COUNT(*)::int FROM memberships m WHERE m.user_id = u.id AND m.status = 'active') AS membership_count
         FROM users u
         WHERE ${like('u.display_name')} OR ${like('u.email')}
         ORDER BY u.display_name LIMIT 8`,
        [term]
      ),
      ctx.db.many(
        `SELECT b.id, b.name, o.name AS organisation_name
         FROM branches b JOIN organisations o ON o.id = b.organisation_id
         WHERE ${like('b.name')} OR ${like('o.name')}
         ORDER BY b.name LIMIT 8`,
        [term]
      ),
      ctx.db.many(
        `SELECT l.id, l.first_name, l.last_name, l.learner_reference, l.status, o.name AS organisation_name
         FROM learners l JOIN organisations o ON o.id = l.organisation_id
         WHERE ${like('l.first_name')} OR ${like('l.last_name')}
            OR (${like("l.first_name || ' ' || l.last_name")})
            OR ${like('l.learner_reference')}
         ORDER BY l.last_name, l.first_name LIMIT 8`,
        [term]
      )
    ]);
    return { organisations, users, branches, learners };
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.post('/platform/subscriptions/sweep', async (ctx) => {
    const result = await runSubscriptionSweep(ctx.db);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.subscription_sweep', resourceType: 'platform_subscription', resourceId: null,
      metadata: result
    });
    return result;
  }, { platformOnly: true, permission: 'platform.subscriptions.manage' });

  // Impersonate an active, non-platform user for a short window. The platform
  // administrator's own session is untouched; the impersonation session is
  // revoked by the administrator (or expires after 30 minutes).
  router.post('/platform/users/:id/impersonate', async (ctx) => {
    const body = validate(ctx.body || {}, {
      supportCaseId: { type: 'string', uuid: true },
      reason: { type: 'string', min: 5, max: 500 }
    });
    const target = await ctx.db.one('SELECT * FROM users WHERE id = $1', [ctx.params.id]);
    if (!target) throw new AppError('NOT_FOUND');
    if (target.status !== 'active') {
      fail('CONFLICT', null, 'Only active users can be impersonated.');
    }
    if (target.id === ctx.user.id) {
      fail('CONFLICT', null, 'You cannot impersonate yourself.');
    }
    const targetIsPlatformAdmin = await ctx.db.one(
      `SELECT m.id FROM memberships m JOIN organisations o ON o.id = m.organisation_id
       WHERE m.user_id = $1 AND o.slug = 're-el-platform' AND m.status = 'active'`,
      [target.id]
    );
    if (targetIsPlatformAdmin) {
      fail('CONFLICT', null, 'Platform administrators cannot be impersonated.');
    }
    const supportCase = await ctx.db.one(
      "SELECT * FROM support_cases WHERE id = $1 AND status IN ('open','in_progress')", [body.supportCaseId]
    );
    if (!supportCase) fail('VALIDATION', [{ field: 'supportCaseId', message: 'Select an open support case.' }]);
    if (supportCase.access_granted_until && new Date(supportCase.access_granted_until) < new Date()) {
      fail('CONFLICT', null, 'Access consent for this support case has expired.');
    }
    const targetOrg = await ctx.db.one(
      `SELECT o.id, o.name FROM memberships m JOIN organisations o ON o.id = m.organisation_id
       WHERE m.user_id = $1 AND m.status = 'active' AND o.slug <> 're-el-platform' ORDER BY m.created_at LIMIT 1`,
      [target.id]
    );
    if (!targetOrg || String(supportCase.organisation_id) !== String(targetOrg.id)) {
      fail('VALIDATION', [{ field: 'supportCaseId', message: 'The support case must belong to the centre being accessed.' }]);
    }
    const created = await createImpersonationSession(ctx.db, target.id, ctx.user.id, {
      ip: ctx.ip, userAgent: ctx.req.headers['user-agent'] || null
    });
    const crossSite = process.env.CROSS_SITE_COOKIES === 'true';
    const existing = ctx.res.getHeader('Set-Cookie');
    ctx.res.setHeader('Set-Cookie', [
      ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
      impersonationCookie(created.token, created.session.expires_at, crossSite)
    ]);
    await recordAudit(ctx.db, ctx, {
      action: 'platform.impersonation_started', resourceType: 'user', resourceId: target.id,
      organisationId: targetOrg.id,
      metadata: { targetEmail: target.email, impersonatedBy: ctx.user.id,
        adminEmail: ctx.user.email, supportCaseId: body.supportCaseId, reason: body.reason,
        expiresAt: created.session.expires_at }
    });
    // Tell the centre what is happening, trust depends on visibility.
    const owners = await ctx.db.many(
      `SELECT DISTINCT u.id, u.email, u.display_name FROM memberships m
       JOIN users u ON u.id = m.user_id
       JOIN membership_roles mr ON mr.membership_id = m.id
       JOIN roles r ON r.id = mr.role_id
       WHERE m.organisation_id = $1 AND m.status = 'active' AND mr.status = 'active'
         AND r.role_key IN ('organisation_owner','principal')`, [targetOrg.id]
    );
    if (owners.length) {
      await createNotification(ctx.db, { organisationId: targetOrg.id }, {
        recipientUserIds: owners.map((owner) => owner.id),
        type: 'support_access', title: 'Re-EL support access',
        body: ctx.user.display_name + ' opened a time-limited support session for case ' +
          body.supportCaseId + '. Reason: ' + body.reason,
        organisationId: targetOrg.id, resourceType: 'support_case', resourceId: body.supportCaseId,
        url: '/app/settings?tab=accesslog'
      });
      for (const owner of owners) {
        await sendTemplate(ctx.db, 'supportAccessNotice', {
          to: owner.email, organisationId: targetOrg.id,
          metadata: { supportCaseId: body.supportCaseId, organisationId: targetOrg.id },
          data: { name: owner.display_name, admin: ctx.user.display_name || ctx.user.email,
            reason: body.reason, caseId: body.supportCaseId,
            expiresAt: created.session.expires_at, centre: targetOrg.name }
        });
      }
    }
    return {
      impersonating: true,
      user: {
        id: target.id,
        email: target.email,
        displayName: target.display_name
      },
      csrfToken: created.csrf,
      expiresAt: created.session.expires_at
    };
  }, { platformOnly: true, permission: 'platform.impersonate.manage' });

  router.get('/platform/features', async (ctx) => {
    return ctx.db.many('SELECT * FROM feature_flags ORDER BY flag_key');
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.patch('/platform/features/:key', async (ctx) => {
    const body = validate(ctx.body, { enabled: { type: 'boolean' } });
    const flag = await ctx.db.one('SELECT * FROM feature_flags WHERE flag_key = $1', [ctx.params.key]);
    if (!flag) throw new AppError('NOT_FOUND');
    await ctx.db.query('UPDATE feature_flags SET enabled = $1, updated_at = now() WHERE id = $2', [body.enabled, flag.id]);
    await recordAudit(ctx.db, ctx, { action: 'platform.feature_updated', resourceType: 'feature_flag', resourceId: flag.id, metadata: { enabled: body.enabled } });
    return { ...flag, enabled: body.enabled };
  }, { platformOnly: true, permission: 'platform.features.manage' });

  router.get('/platform/settings', async (ctx) => {
    const organisation = await ctx.db.one(
      'SELECT * FROM organisations WHERE id = $1', [ctx.organisationId]
    );
    const settings = await ctx.db.one(
      'SELECT settings FROM organisation_settings WHERE organisation_id = $1', [ctx.organisationId]
    );
    return {
      organisation,
      theme: branding.themeFromOrganisation(organisation),
      settings: settings ? settings.settings : {},
      platformOrganisationId: ctx.organisationId
    };
  }, { platformOnly: true, permission: 'platform.organisations.read' });

  router.patch('/platform/settings', async (ctx) => {
    const body = validate(ctx.body, {
      name: { type: 'string', min: 2, max: 200, optional: true },
      legalName: { type: 'string', max: 200, optional: true },
      registrationNumber: { type: 'string', max: 100, optional: true },
      logoUrl: { type: 'string', max: 1000, optional: true },
      primaryColour: { type: 'string', max: 9, optional: true, regex: /^#[0-9a-fA-F]{6}$/ },
      secondaryColour: { type: 'string', max: 9, optional: true, regex: /^#[0-9a-fA-F]{6}$/ },
      accentColour: { type: 'string', max: 9, optional: true, regex: /^#[0-9a-fA-F]{6}$/ },
      themeTokens: { type: 'object', optional: true },
      timezone: { type: 'string', max: 64, optional: true },
      currency: { type: 'string', min: 3, max: 3, optional: true },
      locale: { type: 'string', max: 10, optional: true },
      settings: { type: 'object', optional: true },
      banner: { type: 'object', optional: true },
      seo: { type: 'object', optional: true },
      analytics: { type: 'object', optional: true }
    });
    if (body.banner !== undefined) {
      const banner = body.banner;
      if (typeof banner !== 'object' || Array.isArray(banner)) {
        fail('VALIDATION', [{ field: 'banner', message: 'The banner must be an object.' }]);
      }
      const tone = ['info', 'warning', 'danger', 'success'].includes(String(banner.tone)) ? String(banner.tone) : 'info';
      const message = String(banner.message || '').slice(0, 300);
      if (banner.enabled === true && !message.trim()) {
        fail('VALIDATION', [{ field: 'banner.message', message: 'Write the banner message before enabling it.' }]);
      }
      body.settings = { ...(body.settings || {}), banner: {
        enabled: banner.enabled === true,
        message,
        tone
      } };
      delete body.banner;
    }
    if (body.seo !== undefined) {
      body.settings = { ...(body.settings || {}), seo: normalisePlatformSeo(body.seo) };
      delete body.seo;
    }
    if (body.analytics !== undefined) {
      body.settings = { ...(body.settings || {}), analytics: normalisePlatformAnalytics(body.analytics) };
      delete body.analytics;
    }
    const tokens = body.themeTokens ? branding.normalizeTokens(body.themeTokens) : null;
    if (body.themeTokens && !Object.keys(tokens).length) {
      fail('VALIDATION', [{ field: 'themeTokens', message: 'Provide at least one six-digit hex colour.' }]);
    }
    if (tokens) tokens.onPrimary = branding.onColour(tokens.primary || body.primaryColour || '#0B534A');
    await ctx.db.query(
      `UPDATE organisations SET name = COALESCE($1,name), legal_name = COALESCE($2,legal_name),
        registration_number = COALESCE($3,registration_number), logo_url = COALESCE($4,logo_url),
        primary_colour = COALESCE($5,primary_colour), secondary_colour = COALESCE($6,secondary_colour),
        accent_colour = COALESCE($7,accent_colour), theme_tokens = COALESCE($8::jsonb,theme_tokens),
        timezone = COALESCE($9,timezone), currency = COALESCE($10,currency), locale = COALESCE($11,locale),
        updated_at = now()
       WHERE id = $12`,
      [body.name || null, body.legalName || null, body.registrationNumber || null, body.logoUrl || null,
        body.primaryColour || null, body.secondaryColour || null, body.accentColour || null,
        tokens ? JSON.stringify(tokens) : null,
        body.timezone || null, body.currency || null, body.locale || null, ctx.organisationId]
    );
    if (body.settings) {
      const existing = await ctx.db.one(
        'SELECT settings FROM organisation_settings WHERE organisation_id = $1', [ctx.organisationId]
      );
      const merged = { ...(existing ? existing.settings : {}), ...body.settings };
      if (existing) {
        await ctx.db.query(
          'UPDATE organisation_settings SET settings = $1, updated_at = now() WHERE organisation_id = $2',
          [JSON.stringify(merged), ctx.organisationId]
        );
      } else {
        await ctx.db.query(
          'INSERT INTO organisation_settings (organisation_id, settings) VALUES ($1,$2)',
          [ctx.organisationId, JSON.stringify(merged)]
        );
      }
    }
    await recordAudit(ctx.db, ctx, {
      action: 'platform.settings_updated', resourceType: 'organisation', resourceId: ctx.organisationId,
      metadata: { keys: Object.keys(body).filter((key) => body[key] !== undefined) }
    });
    const organisation = await ctx.db.one('SELECT * FROM organisations WHERE id = $1', [ctx.organisationId]);
    const settings = await ctx.db.one(
      'SELECT settings FROM organisation_settings WHERE organisation_id = $1', [ctx.organisationId]
    );
    return {
      organisation,
      theme: branding.themeFromOrganisation(organisation),
      settings: settings ? settings.settings : {}
    };
  }, { platformOnly: true, permission: 'platform.settings.manage' });

  router.get('/platform/support-cases', async (ctx) => {
    return ctx.db.many(
      `SELECT sc.*, o.name AS organisation_name, u.display_name AS opened_by_name
       FROM support_cases sc JOIN organisations o ON o.id = sc.organisation_id
       LEFT JOIN users u ON u.id = sc.opened_by ORDER BY sc.created_at DESC`
    );
  }, { platformOnly: true, permission: 'platform.support.manage' });

  router.post('/platform/support-cases', async (ctx) => {
    const body = validate(ctx.body, {
      organisationId: { type: 'string', uuid: true },
      subject: { type: 'string', min: 3, max: 200 },
      description: { type: 'string', min: 3, max: 4000 },
      accessGrantedUntil: { type: 'string', datetime: true, optional: true }
    });
    const org = await ctx.db.one('SELECT id FROM organisations WHERE id = $1', [body.organisationId]);
    if (!org) throw new AppError('NOT_FOUND');
    const row = await ctx.db.one(
      `INSERT INTO support_cases (organisation_id, opened_by, subject, description, access_granted_until)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [body.organisationId, ctx.user.id, body.subject, body.description, body.accessGrantedUntil || null]
    );
    await recordAudit(ctx.db, ctx, {
      action: 'platform.support_case_opened', resourceType: 'support_case', resourceId: row.id,
      organisationId: body.organisationId
    });
    ctx.status = 201;
    return row;
  }, { platformOnly: true, permission: 'platform.support.manage' });

  router.patch('/platform/support-cases/:id', async (ctx) => {
    const body = validate(ctx.body, {
      status: { type: 'string', enum: ['open', 'in_progress', 'resolved', 'closed'], optional: true },
      subject: { type: 'string', min: 3, max: 200, optional: true },
      description: { type: 'string', max: 4000, optional: true },
      accessGrantedUntil: { type: 'string', datetime: true, optional: true }
    });
    const existing = await ctx.db.one('SELECT * FROM support_cases WHERE id = $1', [ctx.params.id]);
    if (!existing) throw new AppError('NOT_FOUND');
    const updated = await ctx.db.one(
      `UPDATE support_cases SET
         status = COALESCE($1,status), subject = COALESCE($2,subject), description = COALESCE($3,description),
         access_granted_until = $4, updated_at = now()
       WHERE id = $5 RETURNING *`,
      [body.status || null, body.subject || null, body.description === undefined ? null : body.description,
        body.accessGrantedUntil === undefined ? existing.access_granted_until : body.accessGrantedUntil,
        existing.id]
    );
    await recordAudit(ctx.db, ctx, {
      action: body.status && body.status !== existing.status ? 'platform.support_case_' + body.status
        : 'platform.support_case_updated',
      resourceType: 'support_case', resourceId: existing.id, organisationId: existing.organisation_id,
      metadata: { fields: Object.keys(body) }
    });
    return updated;
  }, { platformOnly: true, permission: 'platform.support.manage' });
}

module.exports = { register };
