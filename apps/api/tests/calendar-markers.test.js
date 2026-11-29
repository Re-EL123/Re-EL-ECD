'use strict';

/**
 * Calendar markers: announcements can carry a date and become calendar
 * events; other day types (closures, circle time) stay distinct and only
 * family-visible markers reach the parent portal.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, createClient } = require('./helpers');

test.before(start);
test.after(stop);

async function login(email) {
  const client = createClient();
  const session = await client.login(email);
  return { client, organisationId: session.activeOrganisationId };
}

function inDays(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

test('an announcement with a date creates a linked calendar marker', async () => {
  const { client, organisationId } = await login('principal@littlesprouts.local');
  const date = inDays(3);
  const created = await client.post('/announcements', {
    title: 'Spring concert evening',
    body: 'Families are invited to the concert in the hall.',
    publish: true,
    eventDate: date,
    eventKind: 'announcement',
    eventVisibility: 'all'
  }, { organisationId });
  assert.equal(created.status, 201, JSON.stringify(created.error));

  try {
    const rows = await client.get('/curriculum/calendar?from=' + date + '&to=' + date, { organisationId });
    assert.equal(rows.status, 200, JSON.stringify(rows.error));
    const marker = rows.data.find((e) => e.title === 'Spring concert evening');
    assert.ok(marker, 'the announcement appears on the calendar');
    assert.equal(marker.event_kind, 'announcement');
    assert.equal(marker.all_day, true);
    assert.equal(marker.visibility, 'all');
    assert.equal(String(marker.starts_at).slice(0, 10), date);

    const announcements = await client.get('/announcements?status=published', { organisationId });
    const row = announcements.data.find((a) => a.id === created.data.id);
    assert.equal(row.has_calendar_event, true);
    assert.equal(row.event_date ? String(row.event_date).slice(0, 10) : '', date);
  } finally {
    const rows = await client.get('/curriculum/calendar?from=' + date + '&to=' + date, { organisationId });
    const marker = rows.data.find((e) => e.title === 'Spring concert evening');
    if (marker) await client.delete('/curriculum/calendar/events/' + marker.id, { organisationId });
    await client.post('/announcements/' + created.data.id + '/archive', {}, { organisationId });
  }
});

test('a notice can be added to the calendar later', async () => {
  const { client, organisationId } = await login('principal@littlesprouts.local');
  const date = inDays(5);
  const created = await client.post('/announcements', {
    title: 'Library books arrive', body: 'New books are ready for the children.', publish: false
  }, { organisationId });
  assert.equal(created.status, 201, JSON.stringify(created.error));
  let added = null;

  try {
    added = await client.post('/announcements/' + created.data.id + '/calendar-event', {
      eventDate: date, eventEndDate: inDays(6)
    }, { organisationId });
    assert.equal(added.status, 201, JSON.stringify(added.error));
    assert.equal(added.data.event_kind, 'announcement');
    assert.equal(String(added.data.ends_on).slice(0, 10), inDays(6));
    const again = await client.post('/announcements/' + created.data.id + '/calendar-event', {}, { organisationId });
    assert.equal(again.data.id, added.data.id, 'adding twice is idempotent');
  } finally {
    await client.delete('/curriculum/calendar/events/' + added.data.id, { organisationId }).catch(() => null);
  }
});

test('closures, birthdays and circle-time cues keep their own type and colour', async () => {
  const { client, organisationId } = await login('principal@littlesprouts.local');
  const branches = await client.get('/branches', { organisationId });
  const learners = await client.get('/learners?pageSize=5', { organisationId });
  const child = learners.data.find((l) => l.classroom_id) || learners.data[0];
  const date = inDays(7);
  const end = inDays(9);
  const closure = await client.post('/curriculum/calendar/events', {
    branchId: branches.data[0].id,
    title: 'Centre closed for renovations',
    startsAt: date + 'T00:00:00Z',
    eventKind: 'closure', visibility: 'all', colour: 'slate',
    allDay: true, endsOn: end, notes: 'Reopen on Monday.'
  }, { organisationId });
  assert.equal(closure.status, 201, JSON.stringify(closure.error));
  const circle = await client.post('/curriculum/calendar/events', {
    branchId: branches.data[0].id,
    classroomId: child.classroom_id || null,
    title: 'Circle time: rainy Tuesday',
    startsAt: date + 'T08:00:00Z',
    eventKind: 'circle_time', visibility: 'all', colour: 'sun',
    circleTime: { weather: 'Rainy', season: 'Summer', count: 5, pattern: 'Clap stomp', colour: 'blue', dayOfWeek: 'Tuesday', month: 'November' }
  }, { organisationId });
  assert.equal(circle.status, 201, JSON.stringify(circle.error));

  try {
    const rows = await client.get('/curriculum/calendar?from=' + date + '&to=' + end, { organisationId });
    const foundClosure = rows.data.find((e) => e.id === closure.data.id);
    const foundCircle = rows.data.find((e) => e.id === circle.data.id);
    assert.equal(foundClosure.event_kind, 'closure');
    assert.equal(foundClosure.colour, 'slate');
    assert.equal(String(foundClosure.ends_on).slice(0, 10), end);
    assert.equal(foundCircle.event_kind, 'circle_time');
    assert.equal(foundCircle.metadata.weather, 'Rainy');
    assert.equal(foundCircle.metadata.count, 5);
  } finally {
    await client.delete('/curriculum/calendar/events/' + closure.data.id, { organisationId });
    await client.delete('/curriculum/calendar/events/' + circle.data.id, { organisationId });
  }
});

test('only family-visible markers appear on the parent calendar', async () => {
  const { client: principal, organisationId } = await login('principal@littlesprouts.local');
  const parent = createClient();
  const session = await parent.login('parent@littlesprouts.local');
  const children = await parent.get('/parent/children', { organisationId: session.activeOrganisationId });
  const child = children.data[0];
  assert.ok(child, 'the demo parent has a child');
  const branches = await principal.get('/branches', { organisationId });
  const date = inDays(4);

  const visible = await principal.post('/curriculum/calendar/events', {
    branchId: branches.data[0].id, title: 'Payment due: November fees',
    startsAt: date + 'T00:00:00Z', eventKind: 'tuition', visibility: 'parents',
    allDay: true, colour: 'danger'
  }, { organisationId });
  const hidden = await principal.post('/curriculum/calendar/events', {
    branchId: branches.data[0].id, title: 'Staff planning day',
    startsAt: date + 'T00:00:00Z', eventKind: 'activity', visibility: 'team',
    allDay: true
  }, { organisationId });
  assert.equal(visible.status, 201, JSON.stringify(visible.error));
  assert.equal(hidden.status, 201, JSON.stringify(hidden.error));

  try {
    const calendar = await parent.get('/parent/children/' + child.id + '/calendar?from=' + date + '&to=' + date,
      { organisationId: session.activeOrganisationId });
    assert.equal(calendar.status, 200, JSON.stringify(calendar.error));
    assert.ok(calendar.data.some((e) => e.event_kind === 'tuition'), 'tuition marker is visible');
    assert.ok(!calendar.data.some((e) => e.title === 'Staff planning day'), 'staff-only marker is hidden');
  } finally {
    await principal.delete('/curriculum/calendar/events/' + visible.data.id, { organisationId });
    await principal.delete('/curriculum/calendar/events/' + hidden.data.id, { organisationId });
  }
});
