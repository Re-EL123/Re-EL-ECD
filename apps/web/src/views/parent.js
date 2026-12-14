'use strict';

/* Parent portal: a family's view of their children, progress, money and messages. */
(function () {
  const R = window.Reel;
  const V = R.views;

  function childLabel(child) {
    return (child.firstName || '') + ' ' + (child.lastName || '');
  }

  function selectedChild(ctx, children) {
    const id = ctx.filters.childId;
    return (children || []).find((c) => c.id === id) || (children || [])[0] || null;
  }

  const PLAIN_DOMAINS = [
    ['physical', 'Moving, climbing & playing hard'],
    ['cognitive', 'Thinking, counting & figuring out'],
    ['language', 'Talking, stories & new words'],
    ['social', 'Playing with friends & big feelings'],
    ['creative', 'Drawing, painting, music & imagination'],
    ['knowledge', 'Exploring the world around them'],
    ['life', 'Managing themselves & caring for others'],
    ['personal', 'Managing themselves & caring for others'],
    ['outdoor', 'Exploring the world outside'],
    ['health', 'Sleep, food & feeling well'],
    ['identity', 'Who I am & where I belong'],
    ['belonging', 'Who I am & where I belong'],
    ['well', 'Sleep, food & feeling well'],
    ['play', 'Playing with friends & big feelings'],
    ['creat', 'Drawing, painting, music & imagination']
  ];
  function plainDomain(name) {
    const needle = String(name || '').toLowerCase();
    for (const pair of PLAIN_DOMAINS) if (needle.includes(pair[0])) return pair[1];
    return name || 'Learning';
  }

  function reactionRow(page, type, id) {
    const key = type + ':' + id;
    const all = (page.reactions && page.reactions.counts) || {};
    const mine = (page.reactions && page.reactions.mine) || {};
    const counts = all[key] || { heart: 0, thumb: 0, more: 0 };
    const my = mine[key];
    const btn = (reaction, emoji) => '<button type="button" class="btn btn-sm ' + (my === reaction ? 'btn-primary' : 'btn-ghost')
      + '" style="gap:6px;padding:6px 10px" @click="react(\'' + type + '\',\'' + R.attr(id) + '\',\'' + reaction + '\')">' + emoji + ' <span>' + R.number(counts[reaction] || 0) + '</span></button>';
    return '<div class="row" style="gap:6px;margin-top:10px">' +
      btn('heart', '❤️') + btn('thumb', '👍') + btn('more', '💬') +
      '<span class="muted small" style="align-self:center">' + (my ? 'You reacted, tap again to undo' : 'Show the centre you saw this') + '</span>' +
      '</div>';
  }

  function markRead(items, path) {
    (items || []).filter((item) => item && !item.parent_viewed_at)
      .forEach((item) => { R.api('POST', path + '/' + item.id + '/read').catch(() => {}); });
  }

  V.parentOverview = {
    async load(ctx) {
      const payload = await R.api('GET', '/parent/overview').then((p) => p.data).catch(() => ({}));
      let pushSubscribed = false;
      try {
        if (window.Reel.push && window.Reel.push.isSupported()) {
          pushSubscribed = Boolean(await window.Reel.push.currentSubscription());
        }
      } catch (error) { pushSubscribed = false; }
      const approvals = await R.api('GET', '/parent/collection-approvals').then((p) => p.data).catch(() => ({ approvals: [] }));
      return Object.assign({ pushSubscribed, approvals: approvals.approvals || [] }, payload || {});
    },

    render(ctx, params, page) {
      const children = page.children || [];
      const announcements = page.announcements || [];
      const forms = page.forms || [];
      const name = (ctx.session.user.displayName || '').split(' ')[0];
      const approvalsBanner = (page.approvals || []).length
        ? '<div class="alert alert-sun" style="margin-bottom:16px;align-items:center">' + R.icon('smartphone') + '<div style="flex:1"><strong>A collector is waiting at the gate</strong><div class="muted small">' + (page.approvals || []).map((a) => R.esc(a.collector_name) + ' is collecting ' + R.esc(a.child_first_name)).join(' · ') + '</div></div>' +
          '<a class="btn btn-primary btn-sm" href="#/parent/attendance">' + R.icon('shield-check') + ' Answer now</a></div>'
        : '';
      const pushBanner = (window.Reel.push && window.Reel.push.isSupported() && !page.pushSubscribed)
        ? '<div class="alert alert-info" style="margin-bottom:16px;align-items:center">' + R.icon('bell-ring') + '<div style="flex:1"><strong>Never miss a report.</strong><div class="muted small">Enable notifications on this device and we will ping you the moment a report, observation or announcement lands.</div></div>' +
          '<button class="btn btn-primary btn-sm" @click="pushToggle()">Enable</button></div>'
        : '';
      return R.pageHead('Hello, ' + name, 'Everything about your family, in one calm place.',
        '<a class="btn btn-secondary btn-sm" href="#/parent/messages">' + R.icon('message-circle') + ' Messages</a>' +
        '<a class="btn btn-primary btn-sm" href="#/parent/attendance">' + R.icon('calendar-plus') + ' Report absence</a>') +
        pushBanner +
        approvalsBanner +
        '<div class="grid grid-4 section">' +
        R.statCard({ label: 'Children', value: R.number(children.length), icon: 'users', foot: 'In our care' }) +
        R.statCard({ label: 'Unread', value: R.number(page.unread), icon: 'bell', tone: Number(page.unread) ? 'sun' : 'green', foot: 'Notifications for you' }) +
        (children.some((c) => c.canViewFinance)
          ? R.statCard({ label: 'Outstanding', value: R.money(children.reduce((sum, c) => sum + Number(c.outstandingBalance || 0), 0)), icon: 'wallet', tone: children.some((c) => Number(c.outstandingBalance) > 0) ? 'clay' : 'green', foot: 'Across your children' })
          : '') +
        R.statCard({ label: 'Forms to complete', value: R.number(forms.length), icon: 'clipboard-list', tone: 'plum', foot: 'Published by the centre' }) +
        '</div>' +
        '<div class="split section"><div class="stack">' +
        children.map((c) => R.card(childLabel(c),
          '<div class="row" style="margin-bottom:10px">' +
          R.badge(c.status) +
          (c.classroom ? '<span class="badge badge-sky">' + R.esc(c.classroom.name) + '</span>' : '') +
          '<span class="muted small">' + R.esc(R.ageYears(c.dateOfBirth)) + ' old</span></div>' +
          '<div class="detail-list">' +
          R.detailItem('Today', c.attendanceToday ? R.titleCase(c.attendanceToday.attendance_status) : 'Not marked yet') +
          R.detailItem('Checked in', c.attendanceToday && c.attendanceToday.check_in_at ? R.time(c.attendanceToday.check_in_at) : ', ') +
          (c.canViewFinance ? R.detailItem('Balance', R.money(c.outstandingBalance)) : '') +
          R.detailItem('Latest observation', c.latestObservation ? R.date(c.latestObservation.observation_date) : 'None yet') +
          '</div>',
          '<a class="btn btn-sm btn-ghost" href="#/parent/children/' + R.attr(c.id) + '" title="Open this child">Open</a>')).join('') +
        (children.length ? '' : R.emptyState('No children linked', 'Ask the centre to link your account to your child.', '', 'users')) +
        '</div><div class="stack">' +
        R.card('Latest news', announcements.length ? '<div class="stack">' + announcements.map((a) => '<div><div class="strong" style="font-size:0.9rem">' + R.esc(a.title) + '</div><div class="muted small">' + R.relative(a.published_at) + '</div><p class="muted small" style="white-space:pre-wrap;margin-top:4px">' + R.esc(R.truncate(a.body, 160)) + '</p></div>').join('') + '</div>' : '<p class="muted small">No announcements right now.</p>', '<a class="btn btn-sm btn-ghost" href="#/parent/activities">All updates ' + R.icon('arrow-right') + '</a>') +
        R.card('Forms waiting for you', forms.length ? '<div class="stack">' + forms.map((f) => '<div class="row" style="justify-content:space-between"><span>' + R.esc(f.name) + '</span><a class="btn btn-sm btn-secondary" href="#/parent/forms">Open</a></div>').join('') + '</div>' : '<p class="muted small">Nothing to complete.</p>') +
        '</div></div>';
    }
  };

  V.parentChildren = {
    async load() {
      const children = await R.api('GET', '/parent/children').then((p) => p.data).catch(() => []);
      return { children: children || [] };
    },

    render(ctx, params, page) {
      const children = page.children || [];
      return R.pageHead('My children', 'Profiles, classrooms and the people who care for them.') +
        '<div class="grid grid-3 section">' + children.map((c) => R.card(childLabel(c),
          '<div class="row" style="margin-bottom:8px">' + R.badge(c.status) +
          (c.canReceiveReports ? '<span class="badge badge-green">Reports shared</span>' : '<span class="badge badge-muted">Reports not shared</span>') + '</div>' +
          '<div class="detail-list">' +
          R.detailItem('Reference', '<span class="mono">' + R.esc(c.learnerReference) + '</span>') +
          R.detailItem('Age', R.esc(R.ageYears(c.dateOfBirth))) +
          R.detailItem('Relationship', R.esc(c.relationship || 'None')) +
          '</div>',
          '<a class="btn btn-sm btn-primary" href="#/parent/children/' + R.attr(c.id) + '" title="Open this child">Open</a>')).join('') + '</div>' +
        (children.length ? '' : R.emptyState('No children linked', 'Contact the centre if a child is missing.', '', 'users'));
    }
  };

  V.parentChild = {
    async load(ctx, params) {
      const child = await R.api('GET', '/parent/children/' + encodeURIComponent(params.id))
        .then((p) => p.data).catch(() => null);
      const weekFrom = new Date();
      const weekTo = new Date(Date.now() + 6 * 86400000);
      const settled = await Promise.allSettled([
        R.api('GET', '/parent/children/' + encodeURIComponent(params.id) + '/progress').then((p) => p.data),
        R.api('GET', '/parent/children/' + encodeURIComponent(params.id) + '/portfolio').then((p) => p.data),
        R.api('GET', '/parent/children/' + encodeURIComponent(params.id) + '/assessments').then((p) => p.data),
        R.api('GET', '/parent/children/' + encodeURIComponent(params.id) + '/daily-reports').then((p) => p.data),
        R.api('GET', '/parent/children/' + encodeURIComponent(params.id) + '/calendar?from=' + weekFrom.toISOString().slice(0, 10) + '&to=' + weekTo.toISOString().slice(0, 10)).then((p) => p.data),
        R.api('GET', '/parent/reactions').then((p) => p.data).catch(() => ({ mine: {}, counts: {} }))
      ]);
      const progress = settled[0].status === 'fulfilled' ? settled[0].value : null;
      const reports = settled[3].status === 'fulfilled' ? settled[3].value : [];
      if (progress && progress.observations) markRead(progress.observations, '/parent/observations');
      markRead(reports, '/parent/reports');
      return {
        child,
        progress,
        portfolio: settled[1].status === 'fulfilled' ? settled[1].value : [],
        assessments: settled[2].status === 'fulfilled' ? settled[2].value : [],
        reports,
        calendar: settled[4].status === 'fulfilled' ? settled[4].value : [],
        reactions: settled[5].status === 'fulfilled' ? settled[5].value : { mine: {}, counts: {} }
      };
    },

    render(ctx, params, page) {
      const child = page.child;
      if (!child) return R.emptyState('Child not found', 'This profile is not available to your account.', '<a class="btn btn-secondary" href="#/parent/children">Back to my children</a>', 'user-x');
      const learner = child.learner || {};
      const classroom = child.classroom || {};
      const branch = child.branch || {};
      const relationship = child.relationship || {};
      const attendance = child.attendance || [];
      const tab = ctx.tab || 'overview';
      return R.pageHead(childLabel(learner), 'Profile, progress and the everyday record for your child.',
        '<a class="btn btn-secondary btn-sm" href="#/parent/attendance">' + R.icon('calendar-plus') + ' Report absence</a>' +
        '<a class="btn btn-primary btn-sm" href="#/parent/messages">' + R.icon('message-circle') + ' Message the centre</a>') +
        '<div class="grid grid-4 section">' +
        R.statCard({ label: 'Classroom', value: classroom.name || 'Not assigned', icon: 'door-open', foot: R.esc(branch.name || '') }) +
        R.statCard({ label: 'Age', value: R.ageYears(learner.dateOfBirth), icon: 'cake', tone: 'sky', foot: 'Born ' + R.date(learner.dateOfBirth) }) +
        R.statCard({ label: 'Attendance', value: R.number(attendance.filter((a) => ['present', 'late', 'collected'].includes(a.attendance_status)).length), icon: 'calendar-check', tone: 'green', foot: 'Days recorded in the last 14' }) +
        (relationship && relationship.can_receive_financial_information
          ? R.statCard({ label: 'Balance', value: R.money(child.outstandingBalance), icon: 'wallet', tone: Number(child.outstandingBalance) ? 'clay' : 'green', foot: 'Outstanding fees' })
          : '') +
        '</div>' +
        R.tabs([{ key: 'overview', label: 'Overview' }, { key: 'progress', label: 'Development' }, { key: 'portfolio', label: 'Portfolio' }, { key: 'reports', label: 'Daily reports' }], tab) +
        (tab === 'progress' ? this.renderProgress(page) : tab === 'portfolio' ? this.renderPortfolio(page) : tab === 'reports' ? this.renderReports(page) : this.renderOverview(child, relationship, page.calendar));
    },

    renderOverview(child, relationship, calendar) {
      const learner = child.learner || {};
      const branch = child.branch || {};
      const attendance = child.attendance || [];
      const medical = child.medical || [];
      const events = calendar || [];
      return '<div class="split"><div class="stack">' +
        R.card('Attendance record', R.table({ rows: attendance, compact: true, columns: [
          { label: 'Date', render: (a) => R.date(a.attendance_date) },
          { label: 'Status', render: (a) => R.badge(a.attendance_status) },
          { label: 'In', render: (a) => a.check_in_at ? R.time(a.check_in_at) : ', ' },
          { label: 'Out', render: (a) => a.check_out_at ? R.time(a.check_out_at) : ', ' },
          { label: 'Reason', render: (a) => R.esc(a.absence_reason || '') }
        ], emptyTitle: 'No attendance yet', emptyMessage: 'Attendance appears once the centre marks the register.' })) +
        R.card('This week at the centre', events.length ? '<div class="stack">' + events.map((event) =>
          '<div class="row" style="gap:12px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--border-subtle)">' +
            '<div style="min-width:88px"><div class="strong">' + R.date(event.starts_at) + '</div><div class="muted small">' + (event.all_day ? 'All day' : R.time(event.starts_at)) + '</div></div>' +
            '<div style="flex:1;min-width:0"><div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">' + (Reel.calendarKindBadge ? Reel.calendarKindBadge(event) : '') + '<div class="strong">' + R.esc(event.title) + '</div></div>' +
              (event.ends_on && event.ends_on !== String(event.starts_at).slice(0, 10) ? '<div class="muted small">Until ' + R.esc(R.date(event.ends_on + 'T00:00:00')) + '</div>' : '') +
              '<div class="muted small">' + R.esc(event.lesson_plan_title || event.activity_title || (event.learner_first_name ? 'For ' + event.learner_first_name : 'Centre notice')) + '</div>' +
              (event.metadata && event.metadata.weather ? '<div class="muted small">Weather: ' + R.esc(event.metadata.weather) + '</div>' : '') +
              (R.mediaList(event.photo_urls).length ? '<div class="cal-marker-photos">' + R.mediaList(event.photo_urls).slice(0, 3).map((url) => '<img src="' + R.attr(url) + '" alt="' + R.attr(event.title) + '" loading="lazy" />').join('') + '</div>' : '') +
              (event.participation_summary ? '<div class="muted small" style="margin-top:3px">' + R.esc(R.truncate(event.participation_summary, 160)) + '</div>' : '') + '</div>' +
            (event.participation_status ? '<span class="badge badge-green">' + R.esc(R.titleCase(event.participation_status)) + '</span>' : '<span class="badge badge-muted">Not yet observed</span>') +
          '</div>').join('') + '</div>' : '<p class="muted small">No activities scheduled this week yet.</p>', '') +
        R.card('Medical notes shared with you', medical.length ? '<div class="stack">' + medical.map((m) => '<div class="detail-item"><div class="d-label">' + R.esc(R.titleCase(m.record_type)) + '</div><div style="white-space:pre-wrap">' + R.esc(m.details) + '</div></div>').join('') + '</div>' : '<p class="muted small">No medical notes have been shared.</p>') +
        '</div><div class="stack">' +
        R.card('Your relationship', '<div class="detail-list">' +
          R.detailItem('Relationship', R.esc(relationship.type || 'None')) +
          R.detailItem('Can collect', R.esc(relationship.canCollect ? 'Yes' : 'No')) +
          R.detailItem('Receives reports', R.esc(relationship.canReceiveReports ? 'Yes' : 'No')) +
          R.detailItem('Receives financial information', R.esc(relationship.canReceiveFinancialInformation ? 'Yes' : 'No')) +
          '</div>') +
        R.card('The centre', '<div class="detail-list">' +
          R.detailItem('Branch', R.esc(branch.name || 'None')) +
          R.detailItem('Address', R.esc(branch.address || 'None')) +
          R.detailItem('Email', R.esc(branch.contact_email || 'None')) +
          R.detailItem('Phone', R.esc(branch.contact_phone || 'None')) +
          '</div>') +
        this.renderWhoCanSee(child.accessSummary || {}) +
        R.card('Enrolment', '<div class="detail-list">' +
          R.detailItem('Reference', '<span class="mono">' + R.esc(learner.learnerReference || 'None') + '</span>') +
          R.detailItem('Status', R.badge(learner.status || 'None')) +
          R.detailItem('Enrolled', R.date(learner.enrolmentDate)) +
          '</div>') +
        '</div></div>';
    },

    renderProgress(page) {
      const progress = page.progress;
      if (!progress) return R.emptyState('Progress not shared', 'The centre has not enabled progress reports for your account.', '', 'lock');
      const domains = progress.domains || [];
      const assessments = page.assessments || [];
      return '<div class="grid grid-2 section">' + domains.map((d) => {
        const pct = d.total ? Math.round((d.observed / d.total) * 100) : 0;
        const seenObjectives = (d.objectives || []).filter((o) => o.observed);
        const nextObjective = (d.objectives || []).find((o) => !o.observed);
        return R.card(plainDomain(d.name),
          '<div class="metric-bar"><span>Moments we’ve seen</span><div class="bar"><span style="width:' + pct + '%"></span></div><span class="val">' + d.observed + '/' + d.total + '</span></div>' +
          (nextObjective
            ? '<div class="alert alert-info" style="margin-top:12px;align-items:center;font-size:0.86rem">' + R.icon('sparkles') + '<div style="flex:1"><span class="muted small">We’re watching for next</span><div class="strong">' + R.esc(nextObjective.description) + '</div></div></div>'
            : '<div class="alert alert-success" style="margin-top:12px;align-items:center;font-size:0.86rem">' + R.icon('check-circle-2') + '<div style="flex:1"><strong>Walking confidently in this domain</strong><div class="muted small">Everything we hoped to see, we’ve seen.</div></div></div>') +
          (seenObjectives.length
            ? '<div class="stack" style="margin-top:12px"><div class="muted small" style="margin-bottom:4px">Seen in the classroom, small wins we noticed:</div>' + seenObjectives.slice(0, 6).map((o) =>
                '<div class="row" style="justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border-subtle);gap:10px">' +
                '<span style="font-size:0.84rem">' + R.esc(o.description) + '</span>' +
                '<span class="badge badge-green" style="white-space:nowrap">Seen ' + R.date((o.lastObservation && o.lastObservation.observation_date) || new Date()) + '</span></div>').join('') + '</div>'
            : '<p class="muted small" style="margin-top:12px">Fresh eyes on this one, expect our first moments soon.</p>'));
      }).join('') + '</div>' +
        '<div class="section"></div>' + R.card('Recent observations', (progress.observations || []).length ? '<div class="stack">' + (progress.observations || []).slice(0, 10).map((o) =>
          '<div class="row" style="gap:12px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--border-subtle)">' +
            '<div style="min-width:92px"><div class="strong">' + R.date(o.observation_date) + '</div><div class="muted small">' + R.esc(plainDomain(o.domain_name)) + '</div></div>' +
            '<div style="flex:1;min-width:0">' +
              '<p style="white-space:pre-wrap;margin:0 0 8px">' + R.esc(o.observation_text) + '</p>' +
              (R.mediaList(o.photo_urls).length ? '<div class="media-grid">' + R.mediaList(o.photo_urls).map((url) => '<div class="media-card">' + R.mediaHtml(url, R.kindForUrl(url), { alt: 'Observation photo' }) + '</div>').join('') + '</div>' : '') +
              reactionRow(page, 'observation', o.id) +
            '</div>' +
          '</div>').join('') + '</div>' : '<p class="muted small">No observations published yet.</p>') +
        '<div class="section"></div>' + R.card('Published assessments', R.table({ rows: assessments, columns: [
          { label: 'Period', render: (a) => R.esc(a.period_name || 'None') },
          { label: 'Domain', render: (a) => R.esc(a.domain_name || 'All domains') },
          { label: 'Summary', render: (a) => R.esc(R.truncate(a.summary || '', 120)) },
          { label: 'Published', render: (a) => R.date(a.published_at) }
        ], emptyTitle: 'No assessments published', emptyMessage: 'Assessment summaries appear here once teachers publish them.' })) +
        '<p class="muted small" style="margin-top:10px">' + R.esc(progress.note || '') + '</p>';
    },

    renderPortfolio(page) {
      const items = page.portfolio || [];
      return '<div class="grid grid-3 section">' + items.map((item) => R.card(item.title,
        '<div class="row" style="margin-bottom:8px"><span class="badge badge-sky">' + R.esc(R.titleCase(item.media_type || 'note')) + '</span>' +
        '<span class="muted small">' + R.relative(item.created_at) + '</span></div>' +
        (item.media_url ? '<div style="margin-bottom:8px">' + R.mediaHtml(item.media_url, R.kindForUrl(item.media_url), { alt: item.title }) + '</div>' : '') +
        '<p class="muted small">' + R.esc(item.description || '') + '</p>')).join('') + '</div>' +
        (items.length ? '' : R.emptyState('Portfolio is empty', 'Photos, artwork and moments shared by the teachers will appear here.', '', 'image'));
    },

    renderReports(page) {
      const reports = page.reports || [];
      return '<div class="stack section">' + reports.map((r) => R.card(R.date(r.report_date),
        '<div class="row" style="margin-bottom:8px">' + (r.mood ? '<span class="badge badge-sun">' + R.esc(R.titleCase(r.mood)) + '</span>' : '') + '</div>' +
        '<div class="detail-list">' +
        R.detailItem('Meals', R.esc(r.meals || 'None')) +
        R.detailItem('Naps', R.esc(r.naps || 'None')) +
        R.detailItem('Toileting', R.esc(r.toileting || 'None')) +
        '</div>' +
        (r.activities_summary ? '<p class="muted small" style="margin-top:10px"><strong>Activities:</strong> ' + R.esc(r.activities_summary) + '</p>' : '') +
        (r.notes ? '<p class="muted small" style="white-space:pre-wrap"><strong>Notes:</strong> ' + R.esc(r.notes) + '</p>' : '') +
        (R.mediaList(r.photo_urls).length ? '<div class="media-grid" style="margin-top:10px">' +
          R.mediaList(r.photo_urls).map((url) => '<div class="media-card">' + R.mediaHtml(url, R.kindForUrl(url), { alt: 'Daily report photo' }) + '</div>').join('') + '</div>' : '') +
        reactionRow(page, 'daily_report', r.id))).join('') + '</div>' +
        (reports.length ? '' : R.emptyState('No daily reports yet', 'Daily reports appear once a teacher shares one.', '', 'notebook-pen'));
    },

    renderWhoCanSee(summary) {
      const guardians = (summary.guardians || []).map((g) =>
        '<div class="kpi-row"><span class="kpi-label">' + R.esc([g.first_name, g.last_name].filter(Boolean).join(' ') || 'Guardian') +
        (g.relationship_type ? ' (' + R.esc(g.relationship_type) + ')' : '') + '</span>' +
        '<span class="kpi-value">' + (g.can_receive_reports ? 'Reports' : '') +
        (g.can_receive_financial_information ? ' · Fees' : '') +
        (g.can_collect ? ' · Can collect' : '') + '</span></div>').join('');
      return R.card('Who can see your child’s information',
        '<div class="detail-list">' +
          R.detailItem('Centre', R.esc(summary.centre || 'Your centre')) +
          (summary.branch ? R.detailItem('Branch', R.esc(summary.branch)) : '') +
          '</div>' +
        '<p class="muted small" style="margin-top:10px">The centre and its authorised staff manage your child’s records. These people and categories apply:</p>' +
        '<div class="kpi-list">' + (guardians || '<div class="muted small">No linked guardians listed.</div>') + '</div>' +
        '<ul class="muted small" style="padding-left:18px;margin:10px 0">' +
          (summary.categories || []).map((line) => '<li>' + R.esc(line) + '</li>').join('') +
        '</ul>' +
        '<p class="muted small">' + R.esc(summary.note || 'You can withdraw consent at any time.') + '</p>' +
        (summary.audited ? '<p class="muted small"><i data-lucide="shield-check"></i> Access to records is logged.</p>' : '') +
        '<a class="btn btn-sm btn-ghost" href="#/parent/settings">' + R.icon('settings') + ' Manage consent</a>');
    }
  };

  V.parentActivities = {
    async load(ctx) {
      const children = await R.api('GET', '/parent/children').then((p) => p.data).catch(() => []);
      const reports = [];
      const portfolio = [];
      const observations = [];
      const announcements = await R.api('GET', '/parent/announcements').then((p) => p.data).catch(() => []);
      const reactions = await R.api('GET', '/parent/reactions').then((p) => p.data).catch(() => ({ mine: {}, counts: {} }));
      for (const child of children || []) {
        const [r, p, o] = await Promise.allSettled([
          R.api('GET', '/parent/children/' + encodeURIComponent(child.id) + '/daily-reports').then((x) => x.data),
          R.api('GET', '/parent/children/' + encodeURIComponent(child.id) + '/portfolio').then((x) => x.data),
          R.api('GET', '/parent/children/' + encodeURIComponent(child.id) + '/observations').then((x) => x.data)
        ]);
        if (r.status === 'fulfilled') (r.value || []).forEach((row) => reports.push(Object.assign({ childName: childLabel(child) }, row)));
        if (p.status === 'fulfilled') (p.value || []).forEach((row) => portfolio.push(Object.assign({ childName: childLabel(child) }, row)));
        if (o.status === 'fulfilled') (o.value || []).forEach((row) => observations.push(Object.assign({ childName: childLabel(child) }, row)));
      }
      return { reports, portfolio, observations, announcements: announcements || [], children: children || [], reactions };
    },

    render(ctx, params, page) {
      const reports = (page.reports || []).sort((a, b) => String(b.report_date).localeCompare(String(a.report_date)));
      const portfolio = page.portfolio || [];
      const observations = (page.observations || []).slice().sort((a, b) => String(b.observation_date).localeCompare(String(a.observation_date)));
      const announcements = page.announcements || [];
      return R.pageHead('Activity feed', 'The small moments and the important notices, newest first.') +
        '<div class="split section"><div class="stack">' +
        R.card('Classroom moments', observations.length ? '<div class="timeline">' + observations.slice(0, 12).map((o) =>
          '<div class="timeline-item"><div class="t-time">' + R.date(o.observation_date) + ' · ' + R.esc(o.childName) + '</div>' +
          '<div class="t-title">' + R.esc(o.context || 'A moment captured') + '</div>' +
          '<div class="t-body">' + R.esc(R.truncate(o.observation_text || '', 180)) + '</div>' +
          (o.photo_urls && o.photo_urls.length ? '<div class="media-grid" style="margin-top:6px">' + o.photo_urls.slice(0, 2).map((url) => '<div class="media-card">' + R.mediaHtml(url, R.kindForUrl(url), { alt: o.context }) + '</div>').join('') + '</div>' : '') +
          reactionRow(page, 'observation', o.id) + '</div>').join('') + '</div>' :
          '<p class="muted small">No classroom moments shared yet.</p>') +
        R.card('Daily reports', reports.length ? '<div class="timeline">' + reports.slice(0, 12).map((r) =>
          '<div class="timeline-item"><div class="t-time">' + R.date(r.report_date) + ' · ' + R.esc(r.childName) + '</div>' +
          '<div class="t-title">' + R.esc(r.mood ? R.titleCase(r.mood) : 'Daily report') + '</div>' +
          '<div class="t-body">' + R.esc(R.truncate(r.activities_summary || r.notes || '', 140)) + '</div>' +
          reactionRow(page, 'daily_report', r.id) + '</div>').join('') + '</div>' :
          '<p class="muted small">No daily reports yet.</p>') +
        R.card('Portfolio moments', portfolio.length ? '<div class="grid grid-2">' + portfolio.slice(0, 6).map((item) =>
          '<div class="detail-item"><div class="d-label">' + R.esc(item.childName) + ' · ' + R.relative(item.created_at) + '</div>' +
          (item.media_url ? '<div style="margin:6px 0">' + R.mediaHtml(item.media_url, R.kindForUrl(item.media_url), { alt: item.title }) + '</div>' : '') +
          '<div class="d-value">' + R.esc(item.title) + '</div><div class="muted small">' + R.esc(item.description || '') + '</div></div>').join('') + '</div>' :
          '<p class="muted small">No portfolio items yet.</p>') +
        '</div><div class="stack">' +
        R.card('Announcements', announcements.length ? '<div class="stack">' + announcements.map((a) => '<div><div class="strong" style="font-size:0.9rem">' + R.esc(a.title) + '</div><div class="muted small">' + R.relative(a.published_at) + '</div><p class="muted small" style="white-space:pre-wrap;margin-top:4px">' + R.esc(R.truncate(a.body, 180)) + '</p>' +
          (R.mediaList(a.attachment_urls).length ? '<div class="media-grid" style="margin-top:8px">' + R.mediaList(a.attachment_urls).map((url) => '<div class="media-card">' + R.mediaHtml(url, R.kindForUrl(url), { alt: a.title }) + '</div>').join('') + '</div>' : '') + '</div>').join('') + '</div>' : '<p class="muted small">Nothing published.</p>') +
        '</div></div>';
    }
  };

  V.parentProgress = {
    async load(ctx) {
      const children = await R.api('GET', '/parent/children').then((p) => p.data).catch(() => []);
      const child = selectedChild(ctx, children);
      const progress = child
        ? await R.api('GET', '/parent/children/' + encodeURIComponent(child.id) + '/progress').then((p) => p.data).catch(() => null)
        : null;
      if (progress && progress.observations) markRead(progress.observations, '/parent/observations');
      const assessments = child
        ? await R.api('GET', '/parent/children/' + encodeURIComponent(child.id) + '/assessments').then((p) => p.data).catch(() => [])
        : [];
      return { children: children || [], child, progress, assessments: assessments || [] };
    },

    render(ctx, params, page) {
      const children = page.children || [];
      if (!children.length) return R.pageHead('Development', 'How your child is growing.') + R.emptyState('No children linked', 'Ask the centre to link your account.', '', 'users');
      const child = page.child;
      const progress = page.progress;
      const domains = (progress && progress.domains) || [];
      return R.pageHead('Development', 'Observations recorded by teachers, shown without judgement.',
        (page.child ? '<button class="btn btn-primary btn-sm" @click="downloadParentProgress(\'' + R.attr(page.child.id) + '\')">' + R.icon('file-down') + ' Download PDF</button>' : '') +
        R.selectFilter(ctx, 'childId', children.map((c) => ({ value: c.id, label: childLabel(c) })), 'Choose a child')) +
        (progress ? '<div class="grid grid-2 section">' + domains.map((d) => {
          const pct = d.total ? Math.round((d.observed / d.total) * 100) : 0;
          const seenObjectives = (d.objectives || []).filter((o) => o.observed);
          const nextObjective = (d.objectives || []).find((o) => !o.observed);
          return R.card(plainDomain(d.name),
            '<div class="metric-bar"><span>Moments we’ve seen</span><div class="bar"><span style="width:' + pct + '%"></span></div><span class="val">' + d.observed + '/' + d.total + '</span></div>' +
            (nextObjective
              ? '<div class="alert alert-info" style="margin-top:10px;align-items:center;font-size:0.86rem">' + R.icon('sparkles') + '<div style="flex:1"><span class="muted small">We’re watching for next</span><div class="strong">' + R.esc(nextObjective.description) + '</div></div></div>'
              : '<div class="alert alert-success" style="margin-top:10px;align-items:center;font-size:0.86rem">' + R.icon('check-circle-2') + '<div style="flex:1"><strong>Walking confidently</strong><div class="muted small">Everything we hoped to see, we’ve seen.</div></div></div>') +
            (seenObjectives.length
              ? '<div class="stack" style="margin-top:10px">' + seenObjectives.slice(0, 6).map((o) =>
                  '<div class="row" style="justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border-subtle);gap:10px">' +
                  '<span style="font-size:0.84rem">' + R.esc(o.description) + '</span>' +
                  '<span class="badge badge-green" style="white-space:nowrap">Seen ' + R.number(o.observationCount) + '×</span></div>').join('') + '</div>'
              : '<p class="muted small" style="margin-top:10px">Fresh eyes on this one, expect our first moments soon.</p>'));
        }).join('') + '</div>' : R.emptyState('Progress not shared', 'The centre has not enabled progress reports for your account.', '', 'lock')) +
        '<div class="section"></div>' + R.card('Published assessments', R.table({ rows: page.assessments || [], columns: [
          { label: 'Period', render: (a) => R.esc(a.period_name || 'None') },
          { label: 'Domain', render: (a) => R.esc(a.domain_name || 'All domains') },
          { label: 'Summary', render: (a) => R.esc(R.truncate(a.summary || '', 120)) },
          { label: 'Published', render: (a) => R.date(a.published_at) }
        ], emptyTitle: 'No assessments yet', emptyMessage: 'Summaries appear after a teacher publishes them.' })) +
        (progress && progress.note ? '<p class="muted small" style="margin-top:10px">' + R.esc(progress.note) + '</p>' : '');
    }
  };

  V.parentAttendance = {
    async load(ctx) {
      const children = await R.api('GET', '/parent/children').then((p) => p.data).catch(() => []);
      const child = selectedChild(ctx, children);
      const query = new URLSearchParams();
      if (ctx.filters.from) query.set('from', ctx.filters.from);
      if (ctx.filters.to) query.set('to', ctx.filters.to);
      const childId = child ? child.id : null;
      const attendance = childId
        ? await R.api('GET', '/parent/children/' + encodeURIComponent(childId) + '/attendance' + (query.toString() ? '?' + query : ''))
          .then((p) => p.data).catch(() => null)
        : null;
      const [approvals, collectors, collections] = childId
        ? await Promise.all([
            R.api('GET', '/parent/collection-approvals').then((p) => p.data).catch(() => ({ approvals: [] })),
            R.api('GET', '/parent/children/' + encodeURIComponent(childId) + '/collectors').then((p) => p.data).catch(() => []),
            R.api('GET', '/parent/children/' + encodeURIComponent(childId) + '/collections').then((p) => p.data).catch(() => [])
          ])
        : [{ approvals: [] }, [], []];
      return { children: children || [], child, attendance, approvals, collectors, collections };
    },

    render(ctx, params, page) {
      const children = page.children || [];
      if (!children.length) return R.pageHead('Attendance', 'Your child\'s days at the centre.') + R.emptyState('No children linked', 'Ask the centre to link your account.', '', 'users');
      const child = page.child;
      const attendance = page.attendance || { rows: [], summary: {} };
      const summary = attendance.summary || {};
      return R.pageHead('Attendance', 'Every day marked, with the reason when your child was away.',
        '<button class="btn btn-primary btn-sm" @click="openNamedModal(\'absence\')">' + R.icon('calendar-plus') + ' Report absence</button>') +
        R.filterBar(
          R.selectFilter(ctx, 'childId', children.map((c) => ({ value: c.id, label: childLabel(c) })), 'Choose a child') +
          '<label class="small muted">From</label><input class="input" type="date" value="' + R.attr(ctx.filters.from || '') + '" @change="setFilter(\'from\',$event.target.value)">' +
          '<label class="small muted">To</label><input class="input" type="date" value="' + R.attr(ctx.filters.to || '') + '" @change="setFilter(\'to\',$event.target.value)">') +
        (page.approvals && (page.approvals.approvals || []).length
          ? '<div class="alert alert-sun" style="margin:16px 0;align-items:center">' + R.icon('smartphone') + '<div style="flex:1"><strong>Someone is waiting for your approval at the gate</strong><div class="muted small">' +
              (page.approvals.approvals || []).map((a) => R.esc(a.collector_name) + ' is collecting ' + R.esc(a.child_first_name)).join(' · ') + '</div></div>' +
              (page.approvals.approvals || []).map((a) =>
                '<div class="btn-group" style="flex-shrink:0">' +
                  '<button class="btn btn-sm btn-secondary" @click="respondCollectionApproval(\'' + R.attr(a.id) + '\',\'declined\')">Decline</button>' +
                  '<button class="btn btn-sm btn-primary" @click="respondCollectionApproval(\'' + R.attr(a.id) + '\',\'approved\')">Approve</button>' +
                '</div>').join('') + '</div>'
          : '') +
        '<div class="grid grid-4 section">' +
        R.statCard({ label: 'Days marked', value: R.number(summary.marked), icon: 'calendar-check', foot: 'In this range' }) +
        R.statCard({ label: 'Present', value: R.number(summary.present), icon: 'user-check', tone: 'green', foot: 'Including late arrivals' }) +
        R.statCard({ label: 'Absent', value: R.number(summary.absent), icon: 'user-x', tone: Number(summary.absent) ? 'clay' : 'green', foot: 'Unexplained absences' }) +
        R.statCard({ label: 'Attendance rate', value: R.percent(summary.rate), icon: 'percent', tone: 'sky', foot: 'Present ÷ marked' }) +
        '</div>' +
        R.table({ rows: attendance.rows || [], columns: [
          { label: 'Date', render: (a) => '<span class="cell-strong">' + R.date(a.attendance_date) + '</span>' },
          { label: 'Status', render: (a) => R.badge(a.attendance_status) },
          { label: 'In by', render: (a) => a.check_in_at ? (a.brought_by_name ? R.esc(a.brought_by_name) + (a.brought_by_unverified ? ' <span class="badge badge-sun" style="white-space:nowrap">unverified</span>' : '') : '<span class="muted small">, </span>') : ', ' },
          { label: 'Checked in', render: (a) => a.check_in_at ? R.time(a.check_in_at) : ', ' },
          { label: 'Checked out', render: (a) => a.check_out_at ? R.time(a.check_out_at) : ', ' },
          { label: 'Reason', render: (a) => R.esc(a.absence_reason || 'None') }
        ], emptyTitle: 'No attendance in this range', emptyMessage: 'Try a wider date range.' }) +
        R.card('Who may collect ' + R.esc((page.child && page.child.firstName) || 'your child'),
          '<div class="stack">' +
            '<p class="muted small" style="margin:0 0 4px">At the gate they scan the centre QR, type their first name and the code you share with them. The centre releases only people on this list.</p>' +
            ((page.collectors || []).length ? '<div class="row" style="gap:10px;margin:0 0 10px">' + R.avatarGroup(page.collectors || [], { max: 6, square: true, label: 'Approved collectors' }) + '<span class="muted small">' + R.number((page.collectors || []).length) + ' approved</span></div>' : '') +
            (page.collectors || []).map((c) =>
              '<div class="row" style="gap:12px;align-items:center;padding:10px;border:1px solid var(--border-subtle);border-radius:14px">' +
                R.avatar(c, c.name, { size: 52, square: true, tip: c.name + ' · ' + R.titleCase(c.relationship || 'collector') }) +
                '<div style="min-width:0;flex:1"><div class="strong">' + R.esc(c.name) + '</div><div class="muted small">' + R.esc(c.relationship) + ' · ' + R.esc((c.policy || 'photo_id').replace(/_/g, ' ')) + '</div>' +
                  (!c.pin_created_at ? '<div class="muted small" style="color:var(--danger)">No gate code, they cannot sign in. Press New code.</div>' : '') + '</div>' +
                '<div class="stack" style="gap:4px;align-items:flex-end">' +
                  '<span class="badge ' + (c.approval_status === 'approved' ? (c.is_trusted ? 'badge-green' : 'badge-sky') : 'badge-sun') + '">' +
                    (c.approval_status === 'approved' ? (c.is_trusted ? 'Trusted' : 'Approved') : 'Waiting for the centre') + '</span>' +
                  '<div class="btn-group">' +
                    '<button class="btn btn-sm btn-ghost" @click="regenerateCollectorPin(\'' + R.attr(c.id) + '\',\'' + R.attr(c.name) + '\')">' + R.icon('key-round') + ' New code</button>' +
                    '<button class="btn btn-sm btn-ghost" style="color:var(--danger)" @click="revokeCollector(\'' + R.attr(c.id) + '\',\'' + R.attr(c.name) + '\')">' + R.icon('user-x') + ' Remove</button>' +
                  '</div>' +
                '</div>' +
              '</div>').join('') +
            (!(page.collectors || []).length ? '<div class="muted small" style="padding:4px 0">Nobody else is on the list yet. Family and friends you trust can be added below.</div>' : '') +
          '</div>',
          '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'collectorAdd\',\'' + R.attr((page.child && page.child.id) || '') + '\')">' + R.icon('user-plus') + ' Add collector</button>') +
        R.card('Collection history', R.table({ rows: page.collections || [], compact: true, columns: [
          { label: 'When', render: (r) => '<span class="cell-strong">' + R.dateTime(r.recorded_at) + '</span>' + (r.late ? '<span class="cell-sub" style="color:var(--danger)">Late</span>' : '') },
          { label: 'Who collected', render: (r) => '<span class="strong">' + R.esc(r.collector_name || 'None') + '</span>' + (r.collector_relationship ? '<span class="cell-sub">' + R.esc(r.collector_relationship) + '</span>' : '') },
          { label: 'Method', render: (r) => R.esc(({ gate_qr: 'Centre QR', pin_manual: 'Parent-given code', manual_release: 'Signed at reception' }[r.verification_method]) || (r.verification_method || 'None').replace(/_/g, ' ')) },
          { label: 'Verified by', render: (r) => R.esc(r.verified_by_name || 'staff') },
          { label: '', render: (r) => r.overridden ? '<span class="badge badge-danger">Override</span>' : '' }
        ], emptyTitle: 'Nothing recorded yet', emptyMessage: 'Collection records appear here the moment the gate registers them.' }));
    },

    openModal(ctx, name, id) {
      if (name === 'collectorAdd' && id) {
        ctx.openModal({
          title: 'Add someone who may collect',
          description: 'Every collector gets a 6-digit-style code they type at the gate QR, without the correct code they cannot authenticate and the centre will not release. Add a photo and they are also trusted on sight.',
          endpoint: '/parent/children/' + id + '/collectors',
          submitLabel: 'Add collector',
          successMessage: 'Collector added, press New code on their card any time to replace the code you chose.',
          fields: [
            { name: 'name', label: 'Full name', required: true, span: 2, placeholder: 'e.g. Gogo Miriam Johnson' },
            { name: 'relationship', label: 'Relationship', required: true, placeholder: 'Grandmother, uncle, driver…' },
            { name: 'contactPhone', label: 'Contact phone', placeholder: '+27 83 …' },
            { name: 'policy', label: 'Verification', type: 'select', options: ['photo_id', 'qr_code', 'pin', 'code_word'], value: 'photo_id' },
            { name: 'photoUrl', label: 'Photo (recommended)', type: 'media', accept: 'image/*', scope: 'collector', ownerType: 'learner', ownerId: id },
            { name: 'pin', label: 'Collection code', required: true, span: 2, placeholder: '4–12 digits you will share with them', inputmode: 'numeric', maxlength: 12, help: 'Required. At the gate they scan the centre QR and sign in with their first name and this code. No correct code, no entry.' },
            { name: 'notes', label: 'Notes for the gate', type: 'textarea', span: 2, placeholder: 'Only on Fridays…' }
          ]
        });
        return;
      }
      const children = (ctx.page || {}).children || [];
      ctx.openModal({
        title: 'Report an absence', endpoint: '/parent/absence', submitLabel: 'Report absence',
        description: 'Tell the centre which day your children will be away and why.',
        fields: [
          { name: 'childIds', label: 'Children', type: 'multiselect', span: 2, required: true, options: R.learnerOptions(children), placeholder: 'Search children…' },
          { name: 'date', label: 'Date', type: 'date', required: true, value: R.today() },
          { name: 'reason', label: 'Reason', type: 'textarea', required: true, span: 2 }
        ],
        successMessage: 'Absence reported. The centre has been notified.'
      });
    }
  };

  V.parentPickup = {
    async load(ctx) {
      const [pickup, approvals] = await Promise.all([
        R.api('GET', '/parent/pickup').then((p) => p.data).catch(() => ({ children: [] })),
        R.api('GET', '/parent/collection-approvals').then((p) => p.data).catch(() => ({ approvals: [] }))
      ]);
      return {
        children: pickup.children || [],
        date: pickup.date || R.today(),
        gateSlug: pickup.gateSlug || null,
        hasGateCode: Boolean(pickup.hasGateCode),
        approvals: approvals.approvals || []
      };
    },

    render(ctx, params, page) {
      const children = page.children || [];
      const waiting = children.filter((c) => c.pending_scan_id);
      return R.pageHead('Pickup', 'One QR at the centre gate, everyone proves themselves there, you included.',
        '<a class="btn btn-secondary btn-sm" href="#/parent/children">' + R.icon('key-round') + ' Collection codes</a>') +
        (waiting.length ? '<div class="section"></div><div class="alert alert-info" style="align-items:center">' + R.icon('bell') +
          '<div style="flex:1"><strong>Waiting for reception</strong><div class="muted small">' +
          waiting.map((c) => R.esc(c.first_name)).join(', ') + ', reception has your scan. They will bring your child out.</div></div></div>' : '') +
        '<div class="section"></div>' +
        R.card('Your gate code',
          '<div class="row" style="gap:14px;align-items:center;flex-wrap:wrap">' +
            '<div style="flex:1;min-width:260px"><p class="muted small" style="margin:0">At the centre, scan the printed QR <strong>at the gate</strong> with your phone camera, it opens the gate page only for someone standing there. Type your <strong>first name</strong> and <strong>your own code</strong>, then tap Arriving or Collecting on your child. The code never works on its own: no correct code, no authentication, no collection.</p>' +
            (page.hasGateCode ? '<p class="muted small" style="margin:6px 0 0">You have a code. Generating a new one stops the old code working.</p>'
              : '<p class="muted small" style="margin:6px 0 0"><strong>You have no code yet</strong>, you cannot sign in at the gate without one. Generate it now.</p>') +
            '</div>' +
            '<div class="btn-group">' +
              '<button class="btn btn-primary" @click="parentGateCode()">' + R.icon('key-round') + (page.hasGateCode ? ' New gate code' : ' Get my gate code') + '</button>' +
            '</div>' +
          '</div>') +
        (!children.length ? R.emptyState('No children linked yet', 'Once the centre links your children to your account they appear here.', '', 'users') : '') +
        '<div class="grid grid-2 section">' + children.map((c) => this.childCard(c)).join('') + '</div>' +
        R.card('Someone else collecting? Share a code.',
          '<p class="muted small" style="margin:0 0 10px">Open your child’s page, everyone on the “Who may collect” list has a <strong>New code</strong> button. Generate the 6-digit code, share it with them, and at the gate they scan the centre QR, type their first name and the code. The centre sees them as verified the moment the code matches. You can generate a fresh code any time, old ones stop working.</p>' +
          '<a class="btn btn-secondary btn-sm" href="#/parent/children">Open my children</a>');
    },

    childCard(c) {
      const state = (c.check_out_at || c.attendance_status === 'collected') ? 'gone'
        : (c.pending_scan_id ? 'waiting' : (c.check_in_at ? 'in' : 'not-in'));
      const badge = {
        gone: '<span class="badge badge-muted">Gone home</span>',
        waiting: '<span class="badge badge-sky">Waiting for reception</span>',
        in: '<span class="badge badge-green">In now</span>',
        'not-in': '<span class="badge badge-sun">Not in yet</span>'
      }[state];
      const sub = state === 'waiting'
        ? 'Scan was at ' + R.time(c.pending_since)
        : (c.check_in_at ? 'In at ' + R.time(c.check_in_at) + (c.brought_by_name ? ' · with ' + R.esc(c.brought_by_name) : '') : 'Arrives at ' + R.esc(c.classroom_name || 'the centre'));
      const hint = state === 'gone' ? 'See you tomorrow'
        : state === 'waiting' ? 'Reception is releasing them'
        : state === 'in' ? 'Scan the QR to collect' : 'Scan the QR to check in';
      return '<div class="card">' +
        '<div class="row" style="gap:12px;align-items:center">' +
          R.avatar(c, c.first_name + ' ' + c.last_name, { size: 52, square: true, href: '#/parent/children/' + R.attr(c.id), tip: c.first_name + ' ' + c.last_name + (c.classroom_name ? ' · ' + c.classroom_name : '') }) +
          '<div style="flex:1;min-width:0"><div class="strong" style="font-size:0.95rem">' + R.esc(c.first_name + ' ' + c.last_name) + '</div>' +
            '<div class="muted small">' + sub + '</div></div>' +
          badge +
        '</div>' +
        '<div class="muted small" style="margin-top:12px">' + hint + '</div>' +
      '</div>';
    },

    openModal() { /* no modals on this view yet */ }
  };

  V.parentForms = {
    async load() {
      const [forms, children] = await Promise.all([
        R.api('GET', '/parent/forms').then((p) => p.data).catch(() => []),
        R.api('GET', '/parent/children').then((p) => p.data).catch(() => [])
      ]);
      return { forms: forms || [], children: children || [] };
    },

    render(ctx, params, page) {
      const forms = page.forms || [];
      const children = page.children || [];
      return R.pageHead('Forms', 'Permissions, consents and the paperwork the centre needs from you.') +
        '<div class="grid grid-2 section">' + forms.map((f) => {
          const schema = f.schema_json || {};
          const fields = schema.fields || [];
          return R.card(f.name,
            '<div class="form-description muted small">' + R.richParagraphs(f.description || 'Please complete this form.') + '</div>' +
            '<div class="row" style="margin-bottom:8px"><span class="badge badge-muted">' + R.number(fields.length) + ' questions</span>' +
            (fields.some((x) => x.required) ? '<span class="badge badge-sun">Required fields</span>' : '') + '</div>',
            '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'completeForm\',\'' + R.attr(f.id) + '\')">Complete form</button>');
        }).join('') + '</div>' +
        (forms.length ? '' : R.emptyState('No forms to complete', 'When the centre publishes a form it will appear here.', '', 'clipboard-list')) +
        (children.length ? '' : '<div class="alert alert-warn" style="margin-top:16px">' + R.icon('alert-triangle') + '<span>Your account is not linked to a child yet. Forms that need a child cannot be submitted.</span></div>');
    },

    openModal(ctx, name, id) {
      if (name !== 'completeForm' || !id) return;
      const page = ctx.page || {};
      const form = (page.forms || []).find((f) => f.id === id);
      if (!form) { ctx.toast('That form is no longer available.', 'warn'); return; }
      const schema = form.schema_json || {};
      const children = page.children || [];
      const fields = (schema.fields || []).map((field) => ({
        name: field.key,
        label: field.label,
        type: field.type === 'textarea' ? 'textarea'
          : field.type === 'checkbox' ? 'radio'
          : field.type === 'checkboxes' ? 'checkboxes'
          : field.type === 'select' ? 'select'
          : field.type === 'radio' ? 'radio'
          : field.type === 'date' ? 'date'
          : field.type === 'number' ? 'number'
          : field.type === 'email' ? 'email'
          : field.type === 'phone' ? 'tel'
          : field.type === 'file' ? 'formfile'
          : 'text',
        required: field.required === true,
        options: field.type === 'checkbox'
          ? [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]
          : (field.options || []).map((o) => ({ value: o, label: o })),
        help: field.type === 'checkbox' ? null : (field.helpText || null),
        placeholder: field.type === 'signature' ? 'Type your full name to sign' : null,
        span: field.type === 'textarea' ? 2 : undefined,
        formId: form.id,
        value: field.type === 'checkboxes' ? [] : ''
      }));
      ctx.openModal({
        title: form.name, endpoint: '/forms/' + id + '/submit', submitLabel: 'Submit form', size: 'wide',
        descriptionHtml: R.richParagraphs(form.description || 'Complete every required question.'),
        fields: [
          ...(children.length ? [{ name: 'learnerId', label: 'Child this relates to', type: 'multiselect', oneOrMany: true, options: children.map((c) => ({ value: c.id, label: childLabel(c) })) }] : []),
          ...fields
        ],
        transform: (data) => {
          const payload = {};
          for (const field of fields) payload[field.name] = data[field.name];
          return { data: payload, learnerId: data.learnerId || undefined };
        }
      });
    }
  };

  V.parentMessages = {
    async load(ctx) {
      const conversations = await R.api('GET', '/conversations').then((p) => p.data).catch(() => []);
      const selectedId = ctx.filters.conversationId || (conversations[0] && conversations[0].id) || null;
      const thread = selectedId
        ? await R.api('GET', '/conversations/' + encodeURIComponent(selectedId)).then((p) => p.data).catch(() => null)
        : null;
      return { conversations: conversations || [], selectedId, thread };
    },

    render(ctx, params, page) {
      const conversations = page.conversations || [];
      const thread = page.thread;
      return R.pageHead('Messages', 'A direct line to the people caring for your child.') +
        '<div class="split section"><div class="stack">' +
        R.card('Conversations', conversations.length ? '<div class="conversation-list">' + conversations.map((c) => {
          const active = c.id === page.selectedId;
          return '<button class="conversation-item' + (active ? ' active' : '') + '" @click="setFilter(\'conversationId\',\'' + R.attr(c.id) + '\')">' +
            '<div class="avatar">' + R.icon('message-circle') + '</div>' +
            '<div style="flex:1;min-width:0;text-align:left"><div class="strong truncate" style="font-size:0.88rem">' + R.esc(c.subject || (c.learner_first_name ? c.learner_first_name + ' ' + c.learner_last_name : 'Conversation')) + '</div>' +
            '<div class="muted small truncate">' + R.esc(R.truncate(c.last_message || 'No messages yet', 60)) + '</div></div>' +
            '<div class="muted small">' + (c.last_message_at ? R.relative(c.last_message_at) : '') + '</div></button>';
        }).join('') + '</div>' : R.emptyState('No messages', 'Messages from the centre will appear here.', '', 'messages-square')) +
        '</div><div class="stack">' +
        (thread ? R.card(thread.subject || 'Conversation',
          '<div class="row" style="margin-bottom:12px">' + R.badge(thread.status) +
          '<span class="muted small">' + (thread.participants || []).length + ' participants</span></div>' +
          '<div class="message-thread">' + ((thread.messages || []).length ? thread.messages.map((m) => {
            const mine = ctx.session && ctx.session.user && m.sender_user_id === ctx.session.user.id;
            return '<div class="message' + (mine ? ' mine' : '') + '"><div class="message-meta">' + R.esc(m.sender_name || 'Unknown') + ' · ' + R.relative(m.created_at) + '</div>' +
              '<div class="message-body">' + R.esc(m.body) + '</div></div>';
          }).join('') : '<p class="muted small">No messages yet.</p>') + '</div>' +
          (thread.status === 'closed' ? '<div class="alert alert-info" style="margin-top:12px">This conversation is closed.</div>' :
            '<div class="message-compose"><textarea class="textarea" id="message-body" rows="3" placeholder="Write a reply…"></textarea>' +
            '<button class="btn btn-primary" @click="sendMessage(\'' + R.attr(thread.id) + '\')">' + R.icon('send') + ' Send</button></div>'),
          '<div class="muted small">' + (thread.participants || []).map((p) => R.esc(p.display_name)).join(', ') + '</div>') :
          R.card('Select a conversation', '<p class="muted small">Choose a thread to read it.</p>')) +
        '</div></div>';
    }
  };

  V.parentFinance = {
    async load() {
      const summary = await R.api('GET', '/parent/finance/summary').then((p) => p.data).catch(() => ({ invoices: [], outstanding: 0 }));
      return summary || { invoices: [], outstanding: 0 };
    },

    render(ctx, params, page) {
      const invoices = page.invoices || [];
      const outstanding = Number(page.outstanding || 0);
      const overdue = invoices.filter((i) => ['overdue', 'partially_paid', 'issued'].includes(i.status) && Number(i.total_amount) > Number(i.amount_paid));
      const paymentState = ctx.query && ctx.query.payment;
      const banner = paymentState === 'return'
        ? '<div class="alert alert-info section">' + R.icon('clock') + '<span>Thank you, we are confirming your payment with PayFast. Refresh this page in a moment; the invoice updates as soon as the confirmation arrives.</span></div>'
        : paymentState === 'cancelled'
          ? '<div class="alert alert-warn section">' + R.icon('alert-circle') + '<span>Payment cancelled. Nothing has been charged. You can try again whenever you are ready.</span></div>'
          : '';
      return R.pageHead('Fees', 'What has been billed, what has been paid and what is still open.',
        overdue.length
          ? '<button class="btn btn-primary btn-sm" @click="payStatement()">' + R.icon('credit-card') + ' Pay all open invoices</button>'
          : '') +
        banner +
        '<div class="grid grid-4 section">' +
        R.statCard({ label: 'Outstanding', value: R.money(outstanding), icon: 'wallet', tone: outstanding ? 'clay' : 'green', foot: 'Across all invoices' }) +
        R.statCard({ label: 'Invoices', value: R.number(invoices.length), icon: 'file-text', tone: 'sky', foot: 'Issued to your family' }) +
        R.statCard({ label: 'Open', value: R.number(overdue.length), icon: 'clock', tone: overdue.length ? 'sun' : 'green', foot: 'Awaiting payment' }) +
        R.statCard({ label: 'Paid', value: R.number(invoices.filter((i) => i.status === 'paid').length), icon: 'check-circle', tone: 'green', foot: 'Settled in full' }) +
        '</div>' +
        R.table({ rows: invoices, columns: [
          { label: 'Invoice', render: (i) => '<button class="link-strong mono" @click="openNamedModal(\'parentInvoice\',\'' + R.attr(i.id) + '\')">' + R.esc(i.invoice_number) + '</button><span class="cell-sub">' + R.esc((i.first_name || '') + ' ' + (i.last_name || '')) + '</span>' },
          { label: 'Issued', render: (i) => R.date(i.issued_at) },
          { label: 'Due', render: (i) => R.date(i.due_at) },
          { label: 'Total', align: 'right', render: (i) => R.money(i.total_amount) },
          { label: 'Paid', align: 'right', render: (i) => R.money(i.amount_paid) },
          { label: 'Outstanding', align: 'right', render: (i) => R.money(Number(i.total_amount) - Number(i.amount_paid)) },
          { label: 'Status', render: (i) => R.badge(i.status) },
          { label: '', align: 'right', render: (i) => (['issued', 'partially_paid', 'overdue'].includes(i.status) && Number(i.total_amount) > Number(i.amount_paid)
            ? '<button class="btn btn-sm btn-primary" @click="payInvoice(\'' + R.attr(i.id) + '\')">' + R.icon('credit-card') + ' Pay online</button>'
            : '') }
        ], emptyTitle: 'No invoices', emptyMessage: 'Invoices issued to your family will appear here.' }) +
        '<div class="alert alert-info section">' + R.icon('info') + '<span>Contact the centre office if an invoice looks wrong. Payments are recorded against the invoice, never deleted.</span></div>';
    },

    async openModal(ctx, name, id) {
      if (name !== 'parentInvoice' || !id) return;
      try {
        const payload = await R.api('GET', '/parent/invoices/' + encodeURIComponent(id));
        const invoice = payload.data || {};
        const items = invoice.items || [];
        const payments = invoice.payments || [];
        const parentOrg = invoice.organisation || {};
        const orgLogo = parentOrg.logoUrl
          ? '<span class="brand-logo" style="width:34px;height:34px;flex:0 0 34px"><img src="' + R.attr(parentOrg.logoUrl) + '" alt=""></span>'
          : '';
        const html = '<div class="row" style="justify-content:space-between;align-items:flex-start">' +
          '<div class="row" style="gap:10px">' + orgLogo +
          '<div><div class="mono cell-strong" style="font-size:1.05rem">' + R.esc(invoice.invoice_number) + '</div>' +
          '<div class="muted small">' + R.esc(parentOrg.name || '') + ' · Issued ' + R.date(invoice.issued_at) + '</div></div></div>' +
          '<div style="text-align:right">' + R.badge(invoice.status) + '<div class="muted small">Due ' + R.date(invoice.due_at) + '</div></div></div>' +
          '<div class="section"></div>' + R.table({ rows: items, compact: true, columns: [
            { label: 'Description', render: (x) => R.esc(x.description) },
            { label: 'Qty', align: 'right', render: (x) => R.number(x.quantity) },
            { label: 'Unit', align: 'right', render: (x) => R.money(x.unit_amount, invoice.currency) },
            { label: 'Total', align: 'right', render: (x) => R.money(x.line_total, invoice.currency) }
          ] }) +
          '<div class="kpi-list" style="margin-top:12px">' +
          '<div class="kpi-row"><span class="kpi-label">Total</span><span class="kpi-value">' + R.money(invoice.total_amount, invoice.currency) + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Paid</span><span class="kpi-value">' + R.money(invoice.amount_paid, invoice.currency) + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Outstanding</span><span class="kpi-value">' + R.money(invoice.outstanding, invoice.currency) + '</span></div>' +
          '</div>' +
          (payments.length ? '<div class="section"></div><h3>Payments</h3>' + R.table({ rows: payments, compact: true, columns: [
            { label: 'Received', render: (p) => R.date(p.received_at) },
            { label: 'Method', render: (p) => R.esc(R.titleCase(p.payment_method)) },
            { label: 'Amount', align: 'right', render: (p) => R.money(p.allocated_amount, invoice.currency) },
            { label: 'Status', render: (p) => R.badge(p.status) }
          ] }) : '');
        ctx.openDetail('Invoice ' + invoice.invoice_number, html);
      } catch (error) {
        ctx.toast(error.message || 'The invoice could not be opened.', 'error');
      }
    }
  };

  V.parentSettings = {
    async load(ctx) {
      const [children, consents] = await Promise.all([
        R.api('GET', '/parent/children').then((p) => p.data).catch(() => []),
        R.api('GET', '/parent/consents').then((p) => p.data).catch(() => [])
      ]);
      return { children: children || [], consents: consents || [] };
    },

    render(ctx, params, page) {
      const user = (ctx.session && ctx.session.user) || {};
      const membership = ctx.activeMembership || {};
      const organisation = membership.organisation || {};
      const consents = page.consents || [];
      return R.pageHead('Profile and consent', 'Your details, your permissions and the consents you have given.',
        '<button class="btn btn-secondary btn-sm" @click="openNamedModal(\'password\')">' + R.icon('key-round') + ' Change password</button>') +
        '<div class="split section"><div class="stack">' +
        R.card('Your profile', '<div class="detail-list">' +
          R.detailItem('Name', R.esc(user.displayName || 'None')) +
          R.detailItem('Email', R.esc(user.email || 'None')) +
          R.detailItem('Last sign-in', user.lastLoginAt ? R.dateTime(user.lastLoginAt) : ', ') +
          R.detailItem('Organisation', R.esc(organisation.name || 'None')) +
          '</div><p class="muted small" style="margin-top:10px">To change your name or email, contact the centre office so the change is recorded.</p>') +
        R.card('Consent records', R.table({ rows: consents, columns: [
          { label: 'Child', render: (c) => R.esc((c.first_name || '') + ' ' + (c.last_name || '')) },
          { label: 'Consent', render: (c) => '<span class="cell-strong">' + R.esc(R.titleCase(c.consent_type)) + '</span><span class="cell-sub">' + R.esc(R.truncate(c.purpose, 80)) + '</span>' },
          { label: 'Status', render: (c) => R.badge(c.status) },
          { label: 'Granted', render: (c) => c.granted_at ? R.date(c.granted_at) : ', ' },
          { label: 'Withdrawn', render: (c) => c.withdrawn_at ? R.date(c.withdrawn_at) : ', ' },
          { label: '', align: 'right', render: (c) => c.status !== 'withdrawn' ? '<button class="btn btn-sm btn-ghost" @click="confirmAction(\'Withdraw consent\',\'Withdrawing consent stops the centre using this permission. The record stays for audit.\',\'/consent/' + R.attr(c.id) + '/withdraw\',{body:{reason:\'Withdrawn by guardian from the parent portal\'},submitLabel:\'Withdraw\',successMessage:\'Consent withdrawn\'})">Withdraw</button>' : '' }
        ], emptyTitle: 'No consent records', emptyMessage: 'Consents recorded by the centre will appear here.' })) +
        '</div><div class="stack">' +
        R.card('What the centre can share', '<div class="detail-list">' +
          (page.children || []).map((c) => R.detailItem(childLabel(c), c.canReceiveReports ? 'Reports shared' : 'Reports not shared')).join('') +
          '</div><p class="muted small" style="margin-top:10px">These permissions are set by the centre when your account is linked to a child. Ask the office if something looks wrong.</p>') +
        R.card('Privacy and safety', '<ul class="list-clean">' +
          '<li>' + R.icon('shield-check') + '<div><div class="strong">Your data is isolated</div><div class="muted small">You only ever see the children linked to your account and the organisation caring for them.</div></div></li>' +
          '<li>' + R.icon('eye') + '<div><div class="strong">Access is logged</div><div class="muted small">Staff access to records is audited, and consent changes are kept.</div></div></li>' +
          '<li>' + R.icon('lock') + '<div><div class="strong">Sessions are protected</div><div class="muted small">Changing your password signs out every other session.</div></div></li>' +
          '</ul>') +
        '</div></div>';
    },

    openModal(ctx, name) {
      if (name === 'password') {
        ctx.openModal({
          title: 'Change password', endpoint: '/auth/change-password', submitLabel: 'Change password',
          description: 'Use 10+ characters with upper and lower case, a number and a symbol. Every other session will be signed out.',
          fields: [
            { name: 'currentPassword', label: 'Current password', type: 'password', required: true, span: 2 },
            { name: 'newPassword', label: 'New password', type: 'password', required: true, span: 2 }
          ],
          successMessage: 'Password changed. Other sessions were signed out.'
        });
      }
    }
  };
})();
