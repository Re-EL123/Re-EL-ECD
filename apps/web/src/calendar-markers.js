'use strict';

/* Shared vocabulary for calendar markers. Mirrors the API module of the same
   name so cards, chips and modals render the same colours and icons. */
(function () {
  const Reel = window.Reel = window.Reel || {};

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

  const PLAN_OPTIONS = [
    { value: 'announcement', label: 'Announcement or event' },
    { value: 'birthday', label: 'Child birthday' },
    { value: 'milestone', label: 'Milestone' },
    { value: 'celebration', label: 'Special classroom day' },
    { value: 'tuition', label: 'Tuition / payment due' },
    { value: 'enrolment', label: 'Enrolment / registration window' },
    { value: 'term', label: 'Term start or end' },
    { value: 'closure', label: 'Centre closure' },
    { value: 'holiday', label: 'Holiday / school break' },
    { value: 'circle_time', label: 'Circle time' }
  ];

  const COLOUR_OPTIONS = [
    { value: 'sky', label: 'Blue' }, { value: 'green', label: 'Green' },
    { value: 'gold', label: 'Gold' }, { value: 'sun', label: 'Yellow' },
    { value: 'rose', label: 'Pink' }, { value: 'plum', label: 'Purple' },
    { value: 'clay', label: 'Orange' }, { value: 'teal', label: 'Teal' },
    { value: 'slate', label: 'Grey' }, { value: 'danger', label: 'Red' }
  ];

  const VISIBILITY_OPTIONS = [
    { value: 'team', label: 'Team only' },
    { value: 'parents', label: 'Families' },
    { value: 'all', label: 'Everyone' }
  ];

  function meta(kind) { return KIND_META[kind] || KIND_META.activity; }
  function icon(kind) { return meta(kind).icon; }
  function label(kind) { return meta(kind).label; }

  /** A compact, colour-coded badge used by agendas, chips and parent cards. */
  function kindBadge(event) {
    const kind = (event && event.event_kind) || 'activity';
    const m = meta(kind);
    return '<span class="cal-kind-badge cal-kind-' + m.colour + '">' +
      (typeof Reel.icon === 'function' ? Reel.icon(m.icon) : '') +
      '<span>' + Reel.esc(m.label) + '</span></span>';
  }

  Reel.calendarKindMeta = KIND_META;
  Reel.calendarPlanOptions = PLAN_OPTIONS;
  Reel.calendarColourOptions = COLOUR_OPTIONS;
  Reel.calendarVisibilityOptions = VISIBILITY_OPTIONS;
  Reel.calendarKindMetaFor = meta;
  Reel.calendarKindIcon = icon;
  Reel.calendarKindLabel = label;
  Reel.calendarKindBadge = kindBadge;
})();
