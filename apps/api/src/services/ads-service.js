'use strict';

const { ROLES } = require('../../../../packages/auth/roles');
const { fail } = require('../../../../packages/contracts/errors');

const KINDS = ['banner', 'popup', 'inline'];
const CREATIVE_TYPES = ['image', 'video', 'text'];
const STATUSES = ['draft', 'active', 'paused', 'ended'];
const AREAS = ['app', 'parent', 'platform'];
const ROLE_KEYS = Object.values(ROLES);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function problems(fields) {
  fail('VALIDATION', fields);
}

// Audience shape: { areas[], roleKeys[], planKeys[], includeOrgIds[], excludeOrgIds[] }
// Missing or empty lists mean "everyone" for that dimension.
function validateAudience(raw) {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) problems([{ field: 'audience', message: 'Audience must be an object.' }]);
  const out = {};
  const list = (value, field, maxItems, check) => {
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value)) problems([{ field, message: field + ' must be a list.' }]);
    if (value.length > maxItems) problems([{ field, message: field + ' has too many entries.' }]);
    const cleaned = [];
    for (const item of value) {
      const text = String(item || '').trim();
      if (!text) continue;
      if (check && !check(text)) problems([{ field, message: 'Invalid value in ' + field + ': ' + text }]);
      if (!cleaned.includes(text)) cleaned.push(text);
    }
    return cleaned.length ? cleaned : undefined;
  };
  const areas = list(raw.areas, 'audience.areas', 3, (v) => AREAS.includes(v));
  if (areas) out.areas = areas;
  const roleKeys = list(raw.roleKeys, 'audience.roleKeys', 25, (v) => ROLE_KEYS.includes(v));
  if (roleKeys) out.roleKeys = roleKeys;
  const planKeys = list(raw.planKeys, 'audience.planKeys', 25, (v) => /^[a-z0-9_-]{1,40}$/i.test(v));
  if (planKeys) out.planKeys = planKeys;
  const includeOrgIds = list(raw.includeOrgIds, 'audience.includeOrgIds', 500, (v) => UUID_RE.test(v));
  if (includeOrgIds) out.includeOrgIds = includeOrgIds;
  const excludeOrgIds = list(raw.excludeOrgIds, 'audience.excludeOrgIds', 500, (v) => UUID_RE.test(v));
  if (excludeOrgIds) out.excludeOrgIds = excludeOrgIds;
  return out;
}

function audienceMatches(audience, viewer) {
  const aud = audience || {};
  const include = Array.isArray(aud.includeOrgIds) ? aud.includeOrgIds : [];
  const exclude = Array.isArray(aud.excludeOrgIds) ? aud.excludeOrgIds : [];
  if (viewer.organisationId && exclude.includes(viewer.organisationId)) return false;
  if (include.length && !include.includes(viewer.organisationId)) return false;
  if (Array.isArray(aud.areas) && aud.areas.length && !aud.areas.includes(viewer.area)) return false;
  if (Array.isArray(aud.roleKeys) && aud.roleKeys.length) {
    const roles = viewer.roleKeys || (viewer.roleKey ? [viewer.roleKey] : []);
    if (!roles.some((r) => aud.roleKeys.includes(r))) return false;
  }
  if (Array.isArray(aud.planKeys) && aud.planKeys.length && !aud.planKeys.includes(viewer.planKey)) return false;
  return true;
}

function isWithinSchedule(ad, now) {
  const t = now ? new Date(now).getTime() : Date.now();
  if (ad.starts_at && new Date(ad.starts_at).getTime() > t) return false;
  if (ad.ends_at && new Date(ad.ends_at).getTime() <= t) return false;
  return true;
}

function isServable(ad, viewer, now) {
  return Boolean(ad) && ad.status === 'active' && isWithinSchedule(ad, now) && audienceMatches(ad.audience, viewer);
}

function cleanUrl(value, field) {
  const text = String(value || '').trim();
  if (!text) return null;
  if (!/^(https?:\/\/|\/)/i.test(text)) problems([{ field, message: field + ' must be an http(s) URL or an absolute path.' }]);
  if (text.length > 2000) problems([{ field, message: field + ' is too long.' }]);
  return text;
}

function parseDate(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) problems([{ field, message: field + ' must be a valid date.' }]);
  return d.toISOString();
}

// Validates and normalises a create/update payload. With `partial`, only
// fields present in the body are returned.
function validateAdInput(body, options) {
  const partial = Boolean(options && options.partial);
  const src = body || {};
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(src, k);

  if (!partial || has('title')) {
    const title = String(src.title || '').trim();
    if (title.length < 3 || title.length > 160) problems([{ field: 'title', message: 'Title must be between 3 and 160 characters.' }]);
    out.title = title;
  }
  if (!partial || has('kind')) {
    if (!KINDS.includes(src.kind)) problems([{ field: 'kind', message: 'Kind must be banner, popup or inline.' }]);
    out.kind = src.kind;
  }
  if (!partial || has('status')) {
    const status = src.status || 'draft';
    if (!STATUSES.includes(status)) problems([{ field: 'status', message: 'Status must be draft, active, paused or ended.' }]);
    out.status = status;
  }
  if (!partial || has('creativeType')) {
    const creativeType = src.creativeType || 'image';
    if (!CREATIVE_TYPES.includes(creativeType)) problems([{ field: 'creativeType', message: 'Creative type must be image, video or text.' }]);
    out.creativeType = creativeType;
  }
  if (!partial || has('imageUrl')) out.imageUrl = cleanUrl(src.imageUrl, 'imageUrl');
  if (!partial || has('videoUrl')) out.videoUrl = cleanUrl(src.videoUrl, 'videoUrl');
  if (!partial || has('linkUrl')) out.linkUrl = cleanUrl(src.linkUrl, 'linkUrl');
  if (!partial || has('headline')) {
    const headline = String(src.headline || '').trim();
    if (headline.length > 240) problems([{ field: 'headline', message: 'Headline is too long.' }]);
    out.headline = headline || null;
  }
  if (!partial || has('bodyText')) {
    const bodyText = String(src.bodyText || '').trim();
    if (bodyText.length > 4000) problems([{ field: 'bodyText', message: 'Body text is too long.' }]);
    out.bodyText = bodyText || null;
  }
  if (!partial || has('audience')) out.audience = validateAudience(src.audience);
  if (!partial || has('priority')) {
    const priority = Number(src.priority === undefined || src.priority === '' ? 50 : src.priority);
    if (!Number.isInteger(priority) || priority < 0 || priority > 100) problems([{ field: 'priority', message: 'Priority must be a whole number between 0 and 100.' }]);
    out.priority = priority;
  }
  if (!partial || has('startsAt')) out.startsAt = parseDate(src.startsAt, 'startsAt');
  if (!partial || has('endsAt')) out.endsAt = parseDate(src.endsAt, 'endsAt');
  if (!partial || has('frequencyCapPerDay')) {
    const cap = Number(src.frequencyCapPerDay === undefined || src.frequencyCapPerDay === '' ? 3 : src.frequencyCapPerDay);
    if (!Number.isInteger(cap) || cap < 1 || cap > 50) problems([{ field: 'frequencyCapPerDay', message: 'Frequency cap must be a whole number between 1 and 50.' }]);
    out.frequencyCapPerDay = cap;
  }
  if (!partial || has('maxImpressions')) {
    if (src.maxImpressions === undefined || src.maxImpressions === '' || src.maxImpressions === null) out.maxImpressions = null;
    else {
      const max = Number(src.maxImpressions);
      if (!Number.isInteger(max) || max < 1) problems([{ field: 'maxImpressions', message: 'Max impressions must be a positive whole number or empty.' }]);
      out.maxImpressions = max;
    }
  }
  if (!partial || has('closeable')) out.closeable = src.closeable === undefined ? true : (src.closeable === true || src.closeable === 'true' || src.closeable === 1 || src.closeable === '1');

  const created = Object.assign({}, partial ? options.current : null, out);
  if (created.startsAt && created.endsAt && new Date(created.endsAt) <= new Date(created.startsAt)) {
    problems([{ field: 'endsAt', message: 'End date must be after the start date.' }]);
  }
  const creativeType = created.creativeType;
  if (creativeType === 'image' && !created.imageUrl) problems([{ field: 'imageUrl', message: 'Image ads need an image URL.' }]);
  if (creativeType === 'video' && !created.videoUrl) problems([{ field: 'videoUrl', message: 'Video ads need a video URL.' }]);
  if (creativeType === 'text' && !created.headline && !created.bodyText) problems([{ field: 'headline', message: 'Text ads need a headline or body text.' }]);
  return out;
}

module.exports = {
  KINDS, CREATIVE_TYPES, STATUSES, AREAS, ROLE_KEYS,
  validateAudience, audienceMatches, isWithinSchedule, isServable, validateAdInput
};
