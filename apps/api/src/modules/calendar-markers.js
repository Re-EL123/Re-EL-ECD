'use strict';

/**
 * Shared vocabulary for the learning calendar. These values are used by the
 * communications, curriculum and parent modules so an announcement marked as
 * an event renders the same way everywhere.
 */

const EVENT_KINDS = [
  'activity', 'announcement', 'birthday', 'milestone', 'celebration',
  'tuition', 'enrolment', 'term', 'closure', 'holiday', 'circle_time'
];

const VISIBILITIES = ['team', 'parents', 'all'];
const COLOURS = ['sky', 'green', 'gold', 'sun', 'rose', 'plum', 'clay', 'teal', 'slate', 'danger'];

const KIND_META = {
  activity: { label: 'Activity', icon: 'calendar-check', colour: 'sky', visibility: 'all' },
  announcement: { label: 'Announcement', icon: 'megaphone', colour: 'plum', visibility: 'parents' },
  birthday: { label: 'Birthday', icon: 'cake', colour: 'rose', visibility: 'all' },
  milestone: { label: 'Milestone', icon: 'award', colour: 'gold', visibility: 'all' },
  celebration: { label: 'Classroom day', icon: 'party-popper', colour: 'sun', visibility: 'all' },
  tuition: { label: 'Tuition due', icon: 'receipt', colour: 'danger', visibility: 'parents' },
  enrolment: { label: 'Enrolment', icon: 'clipboard-check', colour: 'teal', visibility: 'parents' },
  term: { label: 'Term date', icon: 'calendar-range', colour: 'green', visibility: 'all' },
  closure: { label: 'Centre closure', icon: 'ban', colour: 'slate', visibility: 'all' },
  holiday: { label: 'Holiday', icon: 'sun', colour: 'gold', visibility: 'all' },
  circle_time: { label: 'Circle time', icon: 'smile', colour: 'sun', visibility: 'all' }
};

/** Validation rules reused by the calendar and announcement endpoints. */
const markerRules = () => ({
  eventKind: { type: 'string', enum: EVENT_KINDS, optional: true },
  visibility: { type: 'string', enum: VISIBILITIES, optional: true },
  colour: { type: 'string', enum: COLOURS, optional: true },
  allDay: { type: 'boolean', optional: true },
  endsOn: { type: 'string', date: true, optional: true },
  photoUrls: { type: 'array', of: 'string', max: 12, optional: true },
  learnerId: { type: 'string', uuid: true, optional: true }
});

/** Coerce unknown kinds and dates safely before writing a marker. */
function markerDefaults(body) {
  const kind = EVENT_KINDS.includes(body && body.eventKind) ? body.eventKind : 'activity';
  const meta = KIND_META[kind] || KIND_META.activity;
  return {
    eventKind: kind,
    visibility: VISIBILITIES.includes(body && body.visibility) ? body.visibility : meta.visibility,
    colour: COLOURS.includes(body && body.colour) ? body.colour : meta.colour,
    allDay: Boolean(body && body.allDay),
    endsOn: body && body.endsOn && /^\d{4}-\d{2}-\d{2}$/.test(body.endsOn) ? body.endsOn : null,
    photoUrls: Array.isArray(body && body.photoUrls) ? body.photoUrls.slice(0, 12) : [],
    learnerId: (body && body.learnerId) || null
  };
}

/** Only the small, known circle-time cues are persisted. */
function circleMetadata(body) {
  const raw = body && typeof body.circleTime === 'object' && !Array.isArray(body.circleTime) ? body.circleTime : {};
  const allowed = ['weather', 'season', 'count', 'pattern', 'colour', 'dayOfWeek', 'month'];
  const out = {};
  allowed.forEach((key) => {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') return;
    if (key === 'count') {
      const n = Number(raw[key]);
      out[key] = Number.isFinite(n) ? n : 0;
    } else {
      out[key] = String(raw[key]).slice(0, 40);
    }
  });
  return out;
}

module.exports = { EVENT_KINDS, VISIBILITIES, COLOURS, KIND_META, markerRules, markerDefaults, circleMetadata };
