'use strict';

/**
 * Unified "Today" workspace: one home for the day that brings together
 * management attention (dashboard/alerts/KPIs), the teaching timeline
 * (schedule, plans/activities/modules/guides), classroom/gate context,
 * in-flow evidence capture and end-of-day wrap-up.
 */
(function () {
  const R = window.Reel;
  const V = R.views;

  function esc(s) { return R.esc(s == null ? '' : String(s)); }
  function time(iso) { return R.time ? R.time(iso) : (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ', '); }

  function statusLabel(s) {
    return ({ scheduled: 'Scheduled', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled' })[s] || R.titleCase(s || '');
  }

  /**
   * Honest temporal state, what the timeline can truthfully claim right now.
   * The database only stores scheduled/in_progress/completed/cancelled; overdue,
   * running-late, currently-live and never-started are derived from real clock
   * vs real block window, so the UI never calls a missed lesson "upcoming".
   */
  function temporalState(b, nowMs) {
    if (b.status === 'completed') return 'completed';
    if (b.status === 'cancelled') return 'cancelled';
    const startMs = b.startsAt ? new Date(b.startsAt).getTime() : 0;
    const endMs = b.endsAt ? new Date(b.endsAt).getTime() : (startMs ? startMs + 45 * 60000 : 0);
    if (b.status === 'in_progress') return endMs && nowMs > endMs ? 'overdue' : 'live';
    if (endMs && nowMs >= endMs) return 'missed';
    if (startMs && nowMs >= startMs) return 'now';
    return 'upcoming';
  }
  function deckStateLabel(state) {
    return ({ completed: 'Completed', live: 'In progress', overdue: 'Running over', now: 'Now, start it', upcoming: 'Scheduled', missed: 'Not started', cancelled: 'Cancelled' })[state] || state;
  }
  function deckStateTone(state) {
    return ({ completed: 'badge-green', live: 'badge-sun', overdue: 'badge-warn', now: 'badge-sun', upcoming: 'badge-sky', missed: 'badge-warn', cancelled: 'badge-muted' })[state] || 'badge-muted';
  }
  /** The index of the block that needs a human right now, the honest centre of the deck. */
  function honestCurrentIndex(timeline, nowMs) {
    const states = timeline.map((b) => temporalState(b, nowMs));
    const pick = ['live', 'now', 'overdue', 'missed', 'upcoming'];
    for (const s of pick) {
      const i = states.indexOf(s);
      if (i !== -1) return i;
    }
    return timeline.length - 1;
  }

  function findBlock(page, id) {
    return ((page && page.timeline) || []).find((b) => b.id === id) || null;
  }

  function blockClassroomLearners(page, block) {
    const all = (page && page.children) || [];
    if (!block || !block.classroomId) return all;
    const scoped = all.filter((c) => c.classroomId === block.classroomId);
    return scoped.length ? scoped : all;
  }

  function presentSet(page) {
    const reports = ((page && page.dailyReports) || {}).children || [];
    return new Set(reports.map((c) => c.id));
  }

  function participationLearners(page, block) {
    const present = presentSet(page);
    return blockClassroomLearners(page, block).map((c) => Object.assign({}, c, { present: present.has(c.id) }));
  }

  function materialList(text) {
    if (!text) return [];
    return String(text).split(/\n|,|•|·/).map((s) => s.trim()).filter(Boolean);
  }

  function buildPrefillSummary(child) {
    const acts = (child && child.todayActivities) || [];
    if (acts.length) return 'Today we enjoyed: ' + acts.join(', ') + '.';
    return child && child.activitiesSummary ? child.activitiesSummary : '';
  }

  /** Lightweight, per-tab suggestion state, "done" and "snoozed" survive silent refreshes. */
  function suggestionState() {
    try {
      if (typeof sessionStorage === 'undefined') return {};
      return JSON.parse(sessionStorage.getItem('reel.today.suggestions') || '{}') || {};
    } catch (error) { return {}; }
  }
  function suggestionKey(text) {
    return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
  }

  /** Wrap a finished/secondary section so teachers can fold it away. */
  function collapsible(id, title, inner, open) {
    return '<div class="today-collapsible" id="' + R.attr(id) + '" x-data="{ open: ' + (open ? 'true' : 'false') + ' }">' +
      '<button type="button" class="today-collapse-btn" @click="open = !open" :aria-expanded="String(open)">' +
        R.icon('chevron-down') + '<span>' + esc(title) + '</span><span class="muted small" x-text="open ? \'Hide\' : \'Show\'"></span></button>' +
      '<div class="today-collapse-body" x-show="open" x-cloak>' + inner + '</div></div>';
  }

  /** Calendar rows carry the same event data in a different shape. Use them as
   *  a fallback when /staff/today returns no timeline (scoping, permissions or
   *  a role without teaching perms) so scheduled work is never invisible. */
  function calendarEventToBlock(e) {
    return {
      id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at,
      status: e.status || 'scheduled', classroomId: e.classroom_id, classroom: e.classroom_name,
      staffName: e.staff_name, notes: e.notes,
      lessonPlanId: e.lesson_plan_id, lessonPlanTitle: e.lesson_plan_title, activityId: e.activity_id,
      activity: e.activity_id ? {
        id: e.activity_id, title: e.activity_title, description: e.activity_description,
        materials: e.activity_materials, safetyNotes: e.activity_safety_notes,
        type: e.activity_type, durationMinutes: e.activity_duration_minutes
      } : null,
      module: e.lesson_plan_module_id ? { id: e.lesson_plan_module_id, title: e.module_title } : null,
      momentsCaptured: { captured: Number(e.participation_count) || 0, total: 0 },
      participation: []
    };
  }

  function upcomingWhen(event, page) {
    const start = new Date(event.starts_at);
    const today = new Date((page && page.nowIso) || Date.now());
    if (start.toDateString() === today.toDateString()) return R.time(event.starts_at);
    return R.date(event.starts_at) + ' · ' + R.time(event.starts_at);
  }

  function statPill(label, value, icon) {
    return '<div class="row today-pill" style="gap:8px;align-items:center;padding:8px 12px;border-radius:12px">' +
      R.icon(icon) + '<div><div class="strong" style="font-size:0.95rem;line-height:1.1">' + esc(value) + '</div><div class="muted small">' + esc(label) + '</div></div></div>';
  }

  /**
   * The chart-card UI kit piece: one glass card, one canvas, a ghost action
   * and a “click the chart” hint. Every chart on the page is a button in
   * disguise, this is the single place that makes that obvious and honest.
   */
  function chartCard(opts) {
    return '<div class="card glass chart-card anim-in anim-delay-' + (opts.delay || 1) + '">' +
      '<div class="card-head"><h3>' + opts.title + '</h3><a class="btn btn-sm btn-ghost" href="' + R.attr(opts.href) + '">' + esc(opts.action) + ' ' + R.icon('arrow-right') + '</a></div>' +
      '<div class="chart-body" style="height:' + (opts.height || 240) + 'px"><canvas id="' + R.attr(opts.id) + '" role="img" aria-label="' + R.attr(opts.hint) + '"></canvas></div>' +
      (opts.sub ? '<div class="chart-sub">' + esc(opts.sub) + '</div>' : '') +
      '<div class="chart-hint">' + R.icon('mouse-pointer-click') + '<span>' + esc(opts.hint) + '</span></div>' +
    '</div>';
  }

  function timeOfDay(now) {
    const h = (now instanceof Date ? now : new Date()).getHours();
    if (h < 5) return { greeting: 'Good evening', label: 'Night', icon: 'moon', tone: 'A quiet close to the day.', phase: 'night' };
    if (h < 8) return { greeting: 'Good morning', label: 'Early morning', icon: 'sunrise', tone: 'A calm start to the day.', phase: 'dawn' };
    if (h < 12) return { greeting: 'Good morning', label: 'Morning', icon: 'sunrise', tone: 'A calm start to the day.', phase: 'morning' };
    if (h < 15) return { greeting: 'Good afternoon', label: 'Midday', icon: 'sun', tone: 'Keep the momentum going.', phase: 'midday' };
    if (h < 18) return { greeting: 'Good afternoon', label: 'Afternoon', icon: 'sun', tone: 'Keep the momentum going.', phase: 'afternoon' };
    if (h < 20) return { greeting: 'Good evening', label: 'Sunset', icon: 'sunset', tone: 'A good moment to wrap up.', phase: 'dusk' };
    return { greeting: 'Good evening', label: 'Night', icon: 'moon', tone: 'A quiet close to the day.', phase: 'night' };
  }

  function clockDisplay(now) {
    const pad = (n) => String(n).padStart(2, '0');
    return pad(now.getHours()) + ':' + pad(now.getMinutes());
  }

  V.today = {
    async load(ctx) {
      const canDashboard = ctx.has('reports.read.daycare');
      const teachingPerms = ctx.has(['curriculum.create.daycare', 'assessments.create.assigned', 'attendance.record.assigned', 'attendance.record.own', 'staff_attendance.record.assigned', 'staff_attendance.record.own']);
      let billingLockError = null;
      function captureBillingLock(err) {
        if (err && (err.code === 'FORBIDDEN' || err.status === 403) &&
          (err.details && err.details.billingLock || /subscription payment is overdue/i.test(err.message || ''))) {
          billingLockError = err;
        }
        return null;
      }
      const settled = await Promise.allSettled([
        teachingPerms ? R.api('GET', '/staff/today').catch(captureBillingLock) : Promise.resolve(null),
        canDashboard ? R.api('GET', '/dashboard').catch(captureBillingLock) : Promise.resolve(null),
        R.api('GET', '/tasks?status=open').catch(captureBillingLock),
        R.api('GET', '/notifications?pageSize=6').catch(captureBillingLock),
        ctx.has('curriculum.read.daycare')
          ? R.api('GET', '/curriculum/calendar?from=' + R.today() + '&to=' + R.today()).catch(captureBillingLock) : Promise.resolve(null),
        R.api('GET', '/curriculum/domains').catch(captureBillingLock),
        ctx.has('organisation.read.daycare')
          ? R.api('GET', '/organisations/current/settings').catch(captureBillingLock) : Promise.resolve(null)
      ]);
      // A billing lock must stop the page, not degrade it into empty numbers.
      if (billingLockError) throw billingLockError;
      const [todayRes, dashRes, tasksRes, notifRes, calRes, domainsRes, settingsRes] = settled;
      let today = todayRes.status === 'fulfilled' && todayRes.value ? todayRes.value.data : null;
      const dashboard = dashRes.status === 'fulfilled' && dashRes.value ? dashRes.value.data : null;
      const tasks = tasksRes.status === 'fulfilled' && tasksRes.value ? tasksRes.value.data : [];
      const notifications = notifRes.status === 'fulfilled' && notifRes.value ? notifRes.value.data : [];
      const calendarToday = calRes.status === 'fulfilled' && calRes.value ? calRes.value.data : [];
      const domains = domainsRes.status === 'fulfilled' && domainsRes.value ? domainsRes.value.data : [];
      // Today and the calendar can disagree when a role lacks teaching perms or
      // event scoping hides a block. Anything the calendar shows for today is
      // legitimate for this teacher, so fold missing rows into the timeline.
      if (today && Array.isArray(calendarToday) && calendarToday.length) {
        const have = new Set((today.timeline || []).map((b) => b.id));
        const extras = calendarToday.filter((e) => e && e.id && !have.has(e.id)).map(calendarEventToBlock);
        if (extras.length) {
          today = Object.assign({}, today, {
            timeline: (today.timeline || []).concat(extras).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
          });
        }
      }
      const orgSettings = settingsRes.status === 'fulfilled' && settingsRes.value ? settingsRes.value.data : {};
      // Day-scene weather: never blocks Today, races a short timeout so a slow
      // network still renders instantly, and a failure simply omits the widget.
      const weather = await Promise.race([
        Reel.weather.load({ location: orgSettings.weather }).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 2500))
      ]);
      const now = new Date();
      return {
        today: today || { expected: 0, present: 0, recorded: 0, children: [], timeline: [], absentees: [], focusChildren: [], unverifiedDropoffs: [], gateScans: [], unopened: [], unfinished: {}, dailyReports: { children: [], missing: 0, draft: 0, presentCount: 0 }, wrapUp: { unfinishedBlocks: [], unfinishedCount: 0 }, unmarkedIds: [] },
        dashboard,
        tasks: tasks || [],
        notifications: notifications || [],
        calendarToday: calendarToday || [],
        domains: domains || [],
        canDashboard,
        teachingPerms,
        weather,
        nowIso: now.toISOString(),
        date: R.today()
      };
    },

    render(ctx, params, page) {
      const t = page.today || {};
      const timeline = t.timeline || [];
      const now = new Date(page.nowIso || Date.now());
      const nowMs = now.getTime();
      const tod = timeOfDay(now);
      const firstName = (ctx.session && ctx.session.user && ctx.session.user.displayName ? String(ctx.session.user.displayName).split(' ')[0] : 'there');
      const next = timeline.find((b) => b.status === 'scheduled' || b.status === 'in_progress') || null;
      const nextIdx = next ? timeline.indexOf(next) : -1;

      // Charts for manager dashboard, every chart is clickable and deep-links
      // to the screen behind its numbers, with a pointer cursor on hover.
      const d = page.dashboard || {};
      const trend = d.attendanceTrend || [];
      const revenue = d.revenueByMonth || [];
      const chartGo = (hash) => () => { window.location.hash = hash; };
      const chartCursor = (event, elements) => {
        const target = event && event.native && event.native.target;
        if (target) target.style.cursor = (elements && elements.length) ? 'pointer' : 'default';
      };
      if (page.canDashboard) {
        // Chart.js's fill plugin cannot draw through null points, mark the
        // missing day in the subtitle instead of inventing a zero or a gap.
        const trendLabels = trend.map((x) => new Date(x.attendance_date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }));
        const trendPresent = trend.map((x) => x.present);
        const trendMarked = trend.map((x) => x.marked);
        ctx.chart('attendance-trend', 'line', {
          labels: trendLabels,
          datasets: [
            { label: 'Present', data: trendPresent, borderColor: '#3A7D44', backgroundColor: 'rgba(58,125,68,0.12)', fill: true, tension: 0.35, pointRadius: 2, pointHoverRadius: 5 },
            { label: 'Marked', data: trendMarked, borderColor: '#E89A2B', backgroundColor: 'transparent', borderDash: [4, 4], tension: 0.35, pointRadius: 0 }
          ]
        }, { onClick: chartGo('#/app/learner-attendance?unmarked=1'), onHover: chartCursor });
        ctx.chart('revenue-chart', 'bar', {
          labels: revenue.map((r) => r.month),
          datasets: [
            { label: 'Invoiced', data: revenue.map((r) => r.invoiced), backgroundColor: '#A8D5AE', borderRadius: 6 },
            { label: 'Collected', data: revenue.map((r) => r.collected), backgroundColor: '#3A7D44', borderRadius: 6 }
          ]
        }, { onClick: chartGo('#/app/finance'), onHover: chartCursor });
      }

      // Teaching day charts (rings & progress)
      const rings = t.rings || {};
      const hasDayData = (t.expected || 0) > 0 || page.teachingPerms;
      if (hasDayData) {
        ctx.chart('today-progress', 'bar', {
          labels: ['Register (today)', 'Observations (month)', 'Reports (month)'],
          datasets: [{ label: 'Progress %', data: [Number(rings.registerPct || 0), Number(rings.observationsPublishedPct || 0), Number(rings.dailyReportsPct || 0)], backgroundColor: ['#3D8FAE', '#81599B', '#E89A2B'], borderRadius: 10, barThickness: 26, hoverBackgroundColor: ['#3D8FAE', '#81599B', '#E89A2B'] }]
        }, {
          scales: { y: { beginAtZero: true, max: 100, ticks: { callback: (v) => v + '%' } } },
          plugins: { legend: { display: false }, tooltip: { callbacks: { afterLabel: (item) => 'Click to open' } } },
          onClick: (event, elements) => {
            const index = elements && elements.length ? elements[0].index : 0;
            if (index === 0) window.location.hash = '#/app/learner-attendance?unmarked=1';
            else if (index === 1) window.location.hash = '#/app/assessments';
            else {
              const wrap = document.getElementById('today-wrapup');
              if (wrap) wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          },
          onHover: chartCursor
        });
        const doneBlocks = timeline.filter((b) => b.status === 'completed').length;
        const inProg = timeline.filter((b) => b.status === 'in_progress').length;
        const remaining = Math.max(0, timeline.length - doneBlocks - inProg);
        const evidenceTotal = timeline.reduce((n, b) => n + (((b.momentsCaptured || {}).total) || 0), 0);
        const evidenceDone = timeline.reduce((n, b) => n + (((b.momentsCaptured || {}).captured) || 0), 0);
        ctx.chart('today-blocks', 'doughnut', {
          labels: ['Blocks done', 'Blocks in progress', 'Blocks remaining', 'Moments captured', 'Moments still to capture'],
          datasets: [
            { data: [doneBlocks, inProg, remaining || (timeline.length ? 0 : 1)], backgroundColor: ['#3A7D44', '#E89A2B', '#E8E3D8'], borderWidth: 0, hoverOffset: 8 },
            { data: [evidenceDone, Math.max(0, evidenceTotal - evidenceDone)], backgroundColor: ['#81599B', '#EDE6F5'], borderWidth: 0, hoverOffset: 8 }
          ]
        }, { cutout: '62%', onClick: chartGo('#/app/calendar'), onHover: chartCursor, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } }, tooltip: { callbacks: { afterLabel: () => 'Click to open the calendar' } } } });
      }

      // Subtitles render raw HTML, escape everything sourced from user data.
      const upcoming = (t.upcoming || []).slice();
      const nextSoon = upcoming[0];
      const upcomingHint = nextSoon
        ? ' Next up: ' + esc(nextSoon.title) + ' on ' + esc(R.date(nextSoon.startsAt)) + ' at ' + esc(time(nextSoon.startsAt)) + '.'
        : '';
      const headerSub = timeline.length
        ? (next ? ('Up next: ' + esc(next.title) + ' at ' + esc(time(next.startsAt)) + '.') : 'All planned blocks for today are complete, nice work.' + upcomingHint)
        : (page.canDashboard ? 'Your centre at a glance for ' + R.date(page.date) + '.' + upcomingHint : 'Nothing scheduled today yet.' + upcomingHint);

      const timeLine = '<span class="today-time-badge">' + R.icon(tod.icon) + ' ' + esc(tod.label) + ' · ' + R.time(now.toISOString()) + '</span>' +
        '<span class="today-live" id="today-live" data-since="' + Date.now() + '" title="Today refreshes itself automatically, the blocks, register, reports and suggestions below stay current."><span class="today-live-dot"></span>Live</span>';

      let html = '<div class="today-wrap" id="today-root">';
      html += R.pageHead(tod.greeting + ', ' + esc(firstName), headerSub + ' ' + esc(tod.tone) + '<div style="margin-top:6px">' + timeLine + ' · ' + R.date(page.date) + '</div>',
        '<button class="btn btn-secondary btn-sm" @click="openNamedModal(\'quickMoment\')">' + R.icon('camera') + ' Quick moment</button>' +
        '<button class="btn btn-secondary btn-sm" @click="printDayPack()">' + R.icon('printer') + ' Print day pack</button>' +
        (page.canDashboard && ctx.has('learners.create.daycare') ? '<button class="btn btn-secondary btn-sm" @click="openNamedModal(\'learner\')">' + R.icon('user-plus') + ' Add learner</button>' : '') +
        R.refreshButton()
      );
      html += R.teachingNav(ctx, 'today');

      // Sections are assembled in the order a teacher actually needs them:
      // prep in the morning, capture at midday, wrap-up in the evening.
      // Today's activities are the point of the page: they come first, directly
      // under the scene, so a teacher is teaching within one scroll.
      const phaseOrder = (phase) => {
        if (phase === 'dawn' || phase === 'morning') return ['hero', 'timeline', 'upNext', 'upcoming', 'stats', 'suggestions', 'register', 'dashboard', 'prep', 'focus', 'insights', 'wrapup'];
        if (phase === 'dusk' || phase === 'night') return ['hero', 'timeline', 'wrapup', 'upNext', 'upcoming', 'stats', 'suggestions', 'register', 'dashboard', 'focus', 'insights', 'prep'];
        return ['hero', 'timeline', 'upNext', 'upcoming', 'stats', 'suggestions', 'register', 'dashboard', 'focus', 'insights', 'wrapup', 'prep'];
      };
      const order = phaseOrder(tod.phase).filter((key) => key !== 'dashboard' || page.canDashboard);
      const parts = {
        hero: this.renderDayScene(ctx, page),
        stats: this.renderMiniStats(ctx, page),
        suggestions: this.renderSuggestions(ctx, page),
        dashboard: page.canDashboard ? this.renderDashboard(ctx, page) : '',
        register: this.renderPeopleStrip(ctx, page),
        insights: this.renderInsights(ctx, page),
        focus: this.renderFocus(ctx, page),
        upNext: this.renderUpNext(ctx, page, next),
        timeline: this.renderTimeline(ctx, page, timeline, nextIdx, nowMs),
        upcoming: this.renderUpcoming(page),
        wrapup: this.renderWrapUp(ctx, page),
        prep: this.renderPrepList(page)
      };
      html += '<h2 class="sr-only">Today overview</h2>';
      html += this.renderJumpBar(order);
      order.forEach((key) => {
        if (!parts[key]) return;
        if (key === 'wrapup') html += collapsible('today-wrapup-fold', 'Wrap up the day', parts[key], true);
        else if (key === 'prep') html += collapsible('today-prep-fold', 'Prep list for today', parts[key], tod.phase !== 'dusk' && tod.phase !== 'night');
        else html += parts[key];
      });

      html += '</div>';
      return html;
    },

    /** Sticky section rail, the page is long, so make it navigable. */
    renderJumpBar(order) {
      const LABELS = {
        hero: ['Today', 'today-hero'], stats: ['Numbers', 'today-stats'], suggestions: ['Next steps', 'today-suggestions'],
        dashboard: ['Dashboard', 'today-dashboard'], prep: ['Prep list', 'today-prep'], register: ['Register', 'today-register'],
        insights: ['Insights', 'today-insights'], focus: ['Observe', 'today-focus'], upNext: ['Up next', 'today-upnext'],
        timeline: ['Today’s activities', 'today-schedule'], upcoming: ['Coming up', 'today-upcoming'], wrapup: ['Wrap-up', 'today-wrapup']
      };
      return '<nav class="today-jump" id="today-jump" aria-label="Jump to a Today section"><div class="today-jump-scroll">' +
        order.map((key, i) => {
          const label = LABELS[key];
          return '<button type="button" class="today-jump-link' + (i === 0 ? ' is-active' : '') + '" data-jump="' + R.attr(label[1]) +
            '" @click="scrollToTodayBlock(\'' + R.attr(label[1]) + '\')">' + esc(label[0]) + '</button>';
        }).join('') + '</div></nav>';
    },

    /**
     * The day scene: a neon-glass landscape card that breathes with the time
     * of day, dawn, morning, midday, afternoon, dusk or night, with a
     * travelling sun (or moon), drifting clouds, hills and trees, live weather
     * for the centre's location and the day's most valuable numbers beneath.
     */
    /**
     * Mini stat deck, four small, thumb-friendly numbers for people who do
     * not see the management dashboard. Sits right under the hero so the
     * state of the day is readable at a glance.
     */
    renderMiniStats(ctx, page) {
      if (page.canDashboard) return ''; // dashboard KPIs already cover this
      const t = page.today || {};
      const timeline = t.timeline || [];
      const dr = t.dailyReports || { missing: 0, presentCount: 0 };
      const tasksDue = ((t.unfinished || {}).tasksDueToday) || 0;
      const done = timeline.filter((b) => b.status === 'completed').length;
      const items = [
        { icon: 'user-check', label: 'Present', value: R.number(t.present || 0) + '/' + R.number(t.expected || 0), tone: 'green' },
        { icon: 'blocks', label: 'Blocks done', value: R.number(done) + '/' + R.number(timeline.length), tone: 'sky' },
        { icon: 'file-text', label: 'Reports missing', value: R.number(dr.missing || 0), tone: dr.missing ? 'clay' : 'green' },
        { icon: 'list-checks', label: 'Tasks due', value: R.number(tasksDue), tone: tasksDue ? 'sun' : 'green' }
      ];
      return '<div class="kpi-deck section anim-in" id="today-stats" role="list">' + items.map((k) =>
        '<div class="kpi-mini tone-' + esc(k.tone) + '" role="listitem"><span class="kpi-mini-ico">' + R.icon(k.icon) + '</span>' +
        '<span class="kpi-mini-body"><span class="kpi-mini-value">' + esc(k.value) + '</span>' +
        '<span class="kpi-mini-label">' + esc(k.label) + '</span></span></div>').join('') + '</div>';
    },

    renderDayScene(ctx, page) {
      const t = page.today || {};
      const now = new Date(page.nowIso || Date.now());
      const tod = timeOfDay(now);
      const w = page.weather || null;
      const timeline = t.timeline || [];
      const next = timeline.find((b) => b.status === 'scheduled' || b.status === 'in_progress') || null;
      const dr = t.dailyReports || { missing: 0, draft: 0 };
      const tasksDue = ((t.unfinished || {}).tasksDueToday) || 0;
      const orgName = (ctx.activeOrganisation && ctx.activeOrganisation.name) || '';
      const place = (w && w.city) ? ((w.approximate ? 'near ' : '') + w.city) : (orgName || 'Your centre');
      const h = now.getHours() + now.getMinutes() / 60;

      // Sun (or moon) position: when the forecast gives us sunrise/sunset, ride
      // the real arc; otherwise fall back to a 06:00–19:00 sweep.
      let frac = Math.max(0, Math.min(1, (h - 6) / 13));
      if (w && w.sunrise && w.sunset) {
        const rise = w.sunrise.slice(-5).split(':');
        const set = w.sunset.slice(-5).split(':');
        const riseMin = Number(rise[0]) * 60 + Number(rise[1]);
        const setMin = Number(set[0]) * 60 + Number(set[1]);
        const nowMin = now.getHours() * 60 + now.getMinutes();
        if (setMin > riseMin) frac = Math.max(0, Math.min(1, (nowMin - riseMin) / (setMin - riseMin)));
      }
      const orbLeft = (6 + frac * 82).toFixed(1);
      const orbBottom = (14 + Math.sin(frac * Math.PI) * 46).toFixed(1);
      const isNight = tod.phase === 'night';
      // Weather kind/intensity drive the scene layers (rain, snow, fog,
      // thunder, cloud cover, sun dimming). Legacy cached weather without a
      // kind falls back to its label.
      const wxKind = (w && w.kind) || (() => {
        const label = String((w && w.label) || '').toLowerCase();
        if (/thunder/.test(label)) return 'thunder';
        if (/snow/.test(label)) return 'snow';
        if (/fog/.test(label)) return 'fog';
        if (/drizzle/.test(label)) return 'drizzle';
        if (/rain|shower/.test(label)) return 'rain';
        if (/overcast|cloud/.test(label)) return 'cloudy';
        return 'clear';
      })();
      const wxIntensity = w && Number.isFinite(w.intensity) ? Math.max(0, Math.min(3, w.intensity)) : (wxKind === 'cloudy' ? 2 : wxKind === 'clear' ? 0 : 1);
      const windKmh = w ? Math.max(Number(w.wind) || 0, Number(w.gusts) || 0) : 0;
      const windFactor = windKmh < 10 ? 0.6 : windKmh < 20 ? 1 : windKmh < 35 ? 1.6 : 2.2;
      const rainDx = windKmh < 10 ? 6 : windKmh < 20 ? 14 : windKmh < 35 ? 26 : 40;

      const info = [];
      info.push({
        key: 'register', icon: 'user-check', tone: 'green', label: 'Register',
        value: R.number(t.present || 0) + ' / ' + R.number(t.expected || 0) + ' present' + (t.registerPct ? ' · ' + R.percent(t.registerPct) + ' recorded' : '')
      });
      if (next) info.push({ key: 'next', icon: 'clock', tone: 'sky', label: 'Next block', value: esc(next.title) + ' at ' + time(next.startsAt) });
      else info.push({ key: 'schedule', icon: 'check-circle', tone: 'green', label: 'Schedule', value: timeline.length ? 'All planned blocks complete' : 'Nothing scheduled yet' });
      if (w) {
        if (!isNight && w.sunset) {
          info.push({
            key: 'outdoor', icon: 'sun', tone: 'sun', label: 'Outdoor play window',
            value: 'until ' + esc(String(w.sunset).slice(-5)) + ' · UV ' + (w.uv === null ? ', ' : R.number(w.uv)) + ' · ' + R.number(w.wind || 0) + ' km/h wind' + (Number(w.gusts) > Number(w.wind || 0) + 10 ? ' · gusts ' + R.number(w.gusts) : '') + (Number(w.precipitation) > 0 ? ' · ' + w.precipitation + ' mm/hr rain' : '')
          });
        } else {
          info.push({
            key: 'evening', icon: 'moon', tone: 'sky', label: 'Evening conditions',
            value: (w.sunrise ? 'Sunrise ' + esc(String(w.sunrise).slice(-5)) + ' · ' : '') + 'feels like ' + R.number(w.feels !== null ? w.feels : w.temp) + '°C'
          });
        }
      }
      if (dr.missing || tasksDue) {
        info.push({ key: 'wrapup', icon: 'list-checks', tone: 'clay', label: 'Wrap-up', value: (dr.missing ? R.number(dr.missing) + ' report' + (dr.missing === 1 ? '' : 's') + ' to write' : '') + (dr.missing && tasksDue ? ' · ' : '') + (tasksDue ? R.number(tasksDue) + ' task' + (tasksDue === 1 ? '' : 's') + ' due' : '') });
      }

      // Layered vector landscape: hazy far koppies, a closer ridge, real
      // flat-top acacia silhouettes, a grass-bladed meadow, shapes with real
      // form instead of flat ellipses, and birds at dawn/dusk.
      const scene =
        '<div class="scene-sky"></div>' +
        '<div class="scene-horizon"></div>' +
        '<svg class="scene-art" viewBox="0 0 900 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
          '<defs>' +
            '<g id="acacia">' +
              '<path class="trunk" d="M-2.3 46 L-1.5 26 L-1.1 8 L1.1 8 L1.5 26 L2.3 46 Z"/>' +
              '<path class="trunk" d="M-1.2 27 L-13.4 17.6 L-12.4 14.4 L-0.4 24.2 Z"/>' +
              '<path class="trunk" d="M1.2 27 L13.4 16.6 L12.4 13.6 L0.4 24.2 Z"/>' +
              '<path class="canopy" d="M-41 1 C-29 -7 -14.5 -10.5 0 -10.5 C14.5 -10.5 29 -7 41 1 C30.5 4.7 15.5 6 0 6 C-15.5 6 -30.5 4.7 -41 1 Z"/>' +
            '</g>' +
            '<g id="cloud">' +
              '<ellipse class="cl cl-1" cx="0" cy="2" rx="30" ry="8.6"/>' +
              '<ellipse class="cl cl-2" cx="-21" cy="6" rx="15" ry="6.4"/>' +
              '<ellipse class="cl cl-3" cx="21" cy="6" rx="16" ry="7"/>' +
              '<ellipse class="cl cl-1" cx="-8" cy="-4" rx="13" ry="7"/>' +
              '<ellipse class="cl cl-2" cx="9" cy="-5" rx="12" ry="6.6"/>' +
            '</g>' +

          '<linearGradient id="lakeGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fc3d6"/><stop offset="0.55" stop-color="#679fb8"/><stop offset="1" stop-color="#497f9c"/></linearGradient>' +
          '</defs>' +
          '<path class="ridge ridge-far" d="M0 132 L60 124 C110 114 150 124 205 116 C258 108 285 118 330 110 C346 106 353 98 373 98 C393 98 399 106 415 110 C480 120 520 104 585 108 C650 112 692 126 762 118 C822 111 862 120 900 114 L900 220 L0 220 Z"/>' +
          '<use href="#acacia" transform="translate(60 112) scale(0.4)" class="tree tree-far"/>' +
          '<use href="#acacia" transform="translate(118 100) scale(0.52)" class="tree tree-far"/>' +
          '<use href="#acacia" transform="translate(392 73) scale(0.64)" class="tree tree-far"/>' +
          '<use href="#acacia" transform="translate(585 91) scale(0.46)" class="tree tree-far"/>' +
          '<use href="#acacia" transform="translate(836 101) scale(0.4)" class="tree tree-far"/>' +
          '<path class="ridge ridge-near" d="M0 158 C110 146 200 164 320 152 C430 141 520 166 640 154 C750 144 830 160 900 152 L900 220 L0 220 Z"/>' +
          '<use href="#acacia" transform="translate(105 116) scale(0.82)" class="tree tree-near"/>' +
          '<use href="#acacia" transform="translate(208 122) scale(1.0)" class="tree tree-near"/>' +
          '<use href="#acacia" transform="translate(322 103) scale(1.18)" class="tree tree-near"/>' +
          '<use href="#acacia" transform="translate(700 115) scale(0.9)" class="tree tree-near"/>' +
          '<use href="#acacia" transform="translate(852 128) scale(0.76)" class="tree tree-near"/>' +
          '<path class="meadow-band" d="M0 184 C150 174 280 190 430 180 C580 171 700 188 900 179 L900 220 L0 220 Z"/>' +
          '<circle class="flower f1" cx="150" cy="206" r="2.1"/><circle class="flower f2" cx="235" cy="213" r="1.9"/>' +
          '<circle class="flower f1" cx="340" cy="201" r="2.0"/><circle class="flower f2" cx="470" cy="209" r="2.2"/>' +
          '<circle class="flower f1" cx="640" cy="204" r="1.9"/><circle class="flower f2" cx="760" cy="213" r="2.1"/><circle class="flower f1" cx="392" cy="216" r="1.8"/>' +
          '<path class="grass" d="M0 188L0.0 170.5 L2.6 188 L3.4 188L5.6 171.5 L8.2 188 L9.0 188L11.2 172.5 L13.8 188 L14.6 188L16.8 173.5 L19.4 188 L20.2 188L22.4 174.5 L25.0 188 L25.8 188L28.0 175.5 L30.6 188 L31.4 188L33.6 176.5 L36.2 188 L37.0 188L39.2 177.5 L41.8 188 L42.6 188L44.8 178.5 L47.4 188 L48.2 188L50.4 170.5 L53.0 188 L53.8 188L56.0 171.5 L58.6 188 L59.4 188L61.6 172.5 L64.2 188 L65.0 188L67.2 173.5 L69.8 188 L70.6 188L72.8 174.5 L75.4 188 L76.2 188L78.4 175.5 L81.0 188 L81.8 188L84.0 176.5 L86.6 188 L87.4 188L89.6 177.5 L92.2 188 L93.0 188L95.2 178.5 L97.8 188 L98.6 188L100.8 170.5 L103.4 188 L104.2 188L106.4 171.5 L109.0 188 L109.8 188L112.0 172.5 L114.6 188 L115.4 188L117.6 173.5 L120.2 188 L121.0 188L123.2 174.5 L125.8 188 L126.6 188L128.8 175.5 L131.4 188 L132.2 188L134.4 176.5 L137.0 188 L137.8 188L140.0 177.5 L142.6 188 L143.4 188L145.6 178.5 L148.2 188 L149.0 188L151.2 170.5 L153.8 188 L154.6 188L156.8 171.5 L159.4 188 L160.2 188L162.4 172.5 L165.0 188 L165.8 188L168.0 173.5 L170.6 188 L171.4 188L173.6 174.5 L176.2 188 L177.0 188L179.2 175.5 L181.8 188 L182.6 188L184.8 176.5 L187.4 188 L188.2 188L190.4 177.5 L193.0 188 L193.8 188L196.0 178.5 L198.6 188 L199.4 188L201.6 170.5 L204.2 188 L205.0 188L207.2 171.5 L209.8 188 L210.6 188L212.8 172.5 L215.4 188 L216.2 188L218.4 173.5 L221.0 188 L221.8 188L224.0 174.5 L226.6 188 L227.4 188L229.6 175.5 L232.2 188 L233.0 188L235.2 176.5 L237.8 188 L238.6 188L240.8 177.5 L243.4 188 L244.2 188L246.4 178.5 L249.0 188 L249.8 188L252.0 170.5 L254.6 188 L255.4 188L257.6 171.5 L260.2 188 L261.0 188L263.2 172.5 L265.8 188 L266.6 188L268.8 173.5 L271.4 188 L272.2 188L274.4 174.5 L277.0 188 L277.8 188L280.0 175.5 L282.6 188 L283.4 188L285.6 176.5 L288.2 188 L289.0 188L291.2 177.5 L293.8 188 L294.6 188L296.8 178.5 L299.4 188 L300.2 188L302.4 170.5 L305.0 188 L305.8 188L308.0 171.5 L310.6 188 L311.4 188L313.6 172.5 L316.2 188 L317.0 188L319.2 173.5 L321.8 188 L322.6 188L324.8 174.5 L327.4 188 L328.2 188L330.4 175.5 L333.0 188 L333.8 188L336.0 176.5 L338.6 188 L339.4 188L341.6 177.5 L344.2 188 L345.0 188L347.2 178.5 L349.8 188 L350.6 188L352.8 170.5 L355.4 188 L356.2 188L358.4 171.5 L361.0 188 L361.8 188L364.0 172.5 L366.6 188 L367.4 188L369.6 173.5 L372.2 188 L373.0 188L375.2 174.5 L377.8 188 L378.6 188L380.8 175.5 L383.4 188 L384.2 188L386.4 176.5 L389.0 188 L389.8 188L392.0 177.5 L394.6 188 L395.4 188L397.6 178.5 L400.2 188 L401.0 188L403.2 170.5 L405.8 188 L406.6 188L408.8 171.5 L411.4 188 L412.2 188L414.4 172.5 L417.0 188 L417.8 188L420.0 173.5 L422.6 188 L423.4 188L425.6 174.5 L428.2 188 L429.0 188L431.2 175.5 L433.8 188 L434.6 188L436.8 176.5 L439.4 188 L440.2 188L442.4 177.5 L445.0 188 L445.8 188L448.0 178.5 L450.6 188 L451.4 188L453.6 170.5 L456.2 188 L457.0 188L459.2 171.5 L461.8 188 L462.6 188L464.8 172.5 L467.4 188 L468.2 188L470.4 173.5 L473.0 188 L473.8 188L476.0 174.5 L478.6 188 L479.4 188L481.6 175.5 L484.2 188 L485.0 188L487.2 176.5 L489.8 188 L490.6 188L492.8 177.5 L495.4 188 L496.2 188L498.4 178.5 L501.0 188 L501.8 188L504.0 170.5 L506.6 188 L507.4 188L509.6 171.5 L512.2 188 L513.0 188L515.2 172.5 L517.8 188 L518.6 188L520.8 173.5 L523.4 188 L524.2 188L526.4 174.5 L529.0 188 L529.8 188L532.0 175.5 L534.6 188 L535.4 188L537.6 176.5 L540.2 188 L541.0 188L543.2 177.5 L545.8 188 L546.6 188L548.8 178.5 L551.4 188 L552.2 188L554.4 170.5 L557.0 188 L557.8 188L560.0 171.5 L562.6 188 L563.4 188L565.6 172.5 L568.2 188 L569.0 188L571.2 173.5 L573.8 188 L574.6 188L576.8 174.5 L579.4 188 L580.2 188L582.4 175.5 L585.0 188 L585.8 188L588.0 176.5 L590.6 188 L591.4 188L593.6 177.5 L596.2 188 L597.0 188L599.2 178.5 L601.8 188 L602.6 188L604.8 170.5 L607.4 188 L608.2 188L610.4 171.5 L613.0 188 L613.8 188L616.0 172.5 L618.6 188 L619.4 188L621.6 173.5 L624.2 188 L625.0 188L627.2 174.5 L629.8 188 L630.6 188L632.8 175.5 L635.4 188 L636.2 188L638.4 176.5 L641.0 188 L641.8 188L644.0 177.5 L646.6 188 L647.4 188L649.6 178.5 L652.2 188 L653.0 188L655.2 170.5 L657.8 188 L658.6 188L660.8 171.5 L663.4 188 L664.2 188L666.4 172.5 L669.0 188 L669.8 188L672.0 173.5 L674.6 188 L675.4 188L677.6 174.5 L680.2 188 L681.0 188L683.2 175.5 L685.8 188 L686.6 188L688.8 176.5 L691.4 188 L692.2 188L694.4 177.5 L697.0 188 L697.8 188L700.0 178.5 L702.6 188 L703.4 188L705.6 170.5 L708.2 188 L709.0 188L711.2 171.5 L713.8 188 L714.6 188L716.8 172.5 L719.4 188 L720.2 188L722.4 173.5 L725.0 188 L725.8 188L728.0 174.5 L730.6 188 L731.4 188L733.6 175.5 L736.2 188 L737.0 188L739.2 176.5 L741.8 188 L742.6 188L744.8 177.5 L747.4 188 L748.2 188L750.4 178.5 L753.0 188 L753.8 188L756.0 170.5 L758.6 188 L759.4 188L761.6 171.5 L764.2 188 L765.0 188L767.2 172.5 L769.8 188 L770.6 188L772.8 173.5 L775.4 188 L776.2 188L778.4 174.5 L781.0 188 L781.8 188L784.0 175.5 L786.6 188 L787.4 188L789.6 176.5 L792.2 188 L793.0 188L795.2 177.5 L797.8 188 L798.6 188L800.8 178.5 L803.4 188 L804.2 188L806.4 170.5 L809.0 188 L809.8 188L812.0 171.5 L814.6 188 L815.4 188L817.6 172.5 L820.2 188 L821.0 188L823.2 173.5 L825.8 188 L826.6 188L828.8 174.5 L831.4 188 L832.2 188L834.4 175.5 L837.0 188 L837.8 188L840.0 176.5 L842.6 188 L843.4 188L845.6 177.5 L848.2 188 L849.0 188L851.2 178.5 L853.8 188 L854.6 188L856.8 170.5 L859.4 188 L860.2 188L862.4 171.5 L865.0 188 L865.8 188L868.0 172.5 L870.6 188 L871.4 188L873.6 173.5 L876.2 188 L877.0 188L879.2 174.5 L881.8 188 L882.6 188L884.8 175.5 L887.4 188 L888.2 188L890.4 176.5 L893.0 188 L893.8 188L896.0 177.5 L898.6 188 L899.4 188L900 187 L900 220 L0 220 Z"/>' +
          '<g class="eco-flora">' +
          '<g transform="translate(90 196)"><g class="plant-inner"><path class="plant-blade" d="M-3 0 C-4 -7 -3 -12 0 -17"/><path class="plant-blade2" d="M0 0 C0 -8 1 -14 3 -19"/><path class="plant-blade" d="M3 0 C4 -6 6 -10 8 -13"/></g></g>' +
          '<g transform="translate(150 198)"><g class="plant-inner"><path class="plant-blade2" d="M-3 0 C-4 -6 -2 -11 1 -15"/><path class="plant-blade" d="M1 0 C1 -7 2 -12 4 -16"/><circle class="plant-flower" cx="3" cy="-14" r="1.9"/><circle class="plant-centre" cx="3" cy="-14" r="0.8"/></g></g>' +
          '<g transform="translate(210 186)"><g class="plant-inner"><path class="plant-stem" d="M0 0 C1 -6 0 -10 -1 -14"/><ellipse class="plant-leaf" cx="-5" cy="-12" rx="4" ry="2.6" transform="rotate(-25 -5 -12)"/><ellipse class="plant-leaf2" cx="5" cy="-14" rx="4.4" ry="2.8" transform="rotate(20 5 -14)"/><ellipse class="plant-leaf" cx="0" cy="-17" rx="4" ry="2.6"/><circle class="plant-berry" cx="-2" cy="-10" r="1.1"/><circle class="plant-berry" cx="3" cy="-9" r="1.1"/></g></g>' +
          '<g transform="translate(255 197)"><g class="plant-inner"><path class="plant-blade" d="M-3 0 C-5 -7 -3 -12 0 -16"/><path class="plant-blade2" d="M1 0 C1 -8 2 -13 4 -18"/><circle class="plant-flower" cx="-1" cy="-13" r="2"/><circle class="plant-centre" cx="-1" cy="-13" r="0.8"/><circle class="plant-flower" cx="5" cy="-11" r="1.6"/></g></g>' +
          '<g transform="translate(330 185)"><g class="plant-inner"><path class="plant-stem" d="M0 0 C-1 -6 0 -10 1 -14"/><ellipse class="plant-leaf2" cx="-5" cy="-13" rx="4.4" ry="2.8" transform="rotate(-20 -5 -13)"/><ellipse class="plant-leaf" cx="5" cy="-12" rx="4" ry="2.6" transform="rotate(24 5 -12)"/><ellipse class="plant-leaf2" cx="0" cy="-17" rx="4.2" ry="2.6"/><circle class="plant-berry" cx="2" cy="-10" r="1.1"/></g></g>' +
          '<g transform="translate(380 196)"><g class="plant-inner"><path class="plant-blade2" d="M-3 0 C-4 -7 -2 -12 1 -17"/><path class="plant-blade" d="M2 0 C2 -6 4 -11 6 -14"/></g></g>' +
          '<g transform="translate(455 197)"><g class="plant-inner"><path class="plant-blade" d="M-2 0 C-3 -8 -1 -13 2 -18"/><path class="plant-blade2" d="M2 0 C3 -6 5 -10 7 -12"/></g></g>' +
          '<g transform="translate(520 198)"><g class="plant-inner"><path class="plant-blade2" d="M-3 0 C-4 -6 -2 -11 1 -15"/><path class="plant-blade" d="M1 0 C1 -7 2 -12 4 -16"/><circle class="plant-flower" cx="3" cy="-13" r="1.8"/><circle class="plant-centre" cx="3" cy="-13" r="0.8"/></g></g>' +
          '<g transform="translate(640 197)"><g class="plant-inner"><path class="plant-blade" d="M-3 0 C-5 -7 -3 -12 0 -17"/><path class="plant-blade2" d="M1 0 C1 -8 2 -13 4 -18"/><circle class="plant-flower" cx="0" cy="-14" r="1.9"/><circle class="plant-centre" cx="0" cy="-14" r="0.8"/></g></g>' +
          '<g transform="translate(705 186)"><g class="plant-inner"><path class="plant-stem" d="M0 0 C1 -6 0 -10 -1 -14"/><ellipse class="plant-leaf" cx="-5" cy="-13" rx="4.2" ry="2.7" transform="rotate(-22 -5 -13)"/><ellipse class="plant-leaf2" cx="5" cy="-13" rx="4.2" ry="2.7" transform="rotate(22 5 -13)"/><ellipse class="plant-leaf" cx="0" cy="-17" rx="4" ry="2.6"/></g></g>' +
          '<g transform="translate(790 197)"><g class="plant-inner"><path class="plant-blade2" d="M-3 0 C-4 -7 -2 -12 1 -17"/><path class="plant-blade" d="M3 0 C3 -6 5 -10 7 -13"/></g></g>' +
          '<g transform="translate(875 196)"><g class="plant-inner"><path class="plant-blade" d="M-2 0 C-3 -8 -1 -13 2 -18"/><path class="plant-blade2" d="M2 0 C3 -6 5 -10 7 -12"/><circle class="plant-flower" cx="4" cy="-12" r="1.7"/></g></g>' +
          '</g>' +
          '<g class="scene-animals">' +
            '<g transform="translate(505 187) scale(1.28)">' +
              '<ellipse class="an-shadow" cx="0" cy="17" rx="21" ry="2.8"/>' +
              '<g class="animal an-buffalo">' +
                '<g class="leg leg-b"><path class="af-far" d="M-13 -2 L-9 -2 L-9.5 9 L-10 15.5 L-12.6 15.5 L-13 7 Z"/><path class="af-dark" d="M-12.6 15.5 L-10 15.5 L-9.9 17.8 L-12.7 17.8 Z"/></g>' +
                '<g class="leg leg-a"><path class="af-far" d="M9 -2 L12.8 -2 L12.4 9 L12 15.5 L9.4 15.5 L9 7 Z"/><path class="af-dark" d="M9.4 15.5 L12 15.5 L12.1 17.8 L9.3 17.8 Z"/></g>' +
                '<g class="tail-sway" style="--tail-dur:4.2s"><path class="af-line" stroke-width="1.9" d="M-20 -14 Q-25 -6 -24 3"/><ellipse class="af-dark" cx="-24" cy="5.5" rx="2.4" ry="3.4"/></g>' +
                '<ellipse class="af-body" cx="0" cy="-11" rx="20" ry="11"/>' +
                '<ellipse class="af-body" cx="11" cy="-18" rx="10" ry="7"/>' +
                '<ellipse class="af-light" cx="11" cy="-21.5" rx="8" ry="3" opacity="0.55"/>' +
                '<path class="af-line" stroke-width="1.6" opacity="0.5" d="M-4 -20 Q-2 -12 -4 -5 M6 -21 Q8 -13 6 -6"/>' +
                '<g class="leg leg-b"><path class="af-body" d="M-6 -2 L-2.4 -2 L-2.8 9 L-3.2 15.5 L-5.8 15.5 L-6.2 7 Z"/><path class="af-dark" d="M-5.8 15.5 L-3.2 15.5 L-3.1 17.8 L-5.9 17.8 Z"/></g>' +
                '<g class="leg leg-a"><path class="af-body" d="M15 -2 L18.6 -2 L18.2 9 L17.8 15.5 L15.2 15.5 L14.8 7 Z"/><path class="af-dark" d="M15.2 15.5 L17.8 15.5 L17.9 17.8 L15.1 17.8 Z"/></g>' +
                '<g class="an-neck an-drink" style="--neck-dur:7s">' +
                  '<path class="af-body" d="M13 -16 C20 -20 24 -26 25 -32 L33 -29 C33 -20 28 -11 20 -7 Z"/>' +
                  '<path class="af-body" d="M24 -31 C28 -35 38 -34 41 -30 L37 -24 C31 -26 27 -26 24 -24 Z"/>' +
                  '<ellipse class="af-light" cx="32" cy="-33.5" rx="5.5" ry="3.2"/>' +
                  '<path class="af-hornl" d="M26 -34 C18 -45 25 -53 35 -50 C41 -48 42 -42 40 -37"/>' +
                  '<path class="af-hornl" d="M36 -34 C36 -46 44 -51 50 -45 C54 -42 53 -36 49 -33"/>' +
                  '<ellipse class="af-body" cx="23" cy="-31" rx="3.6" ry="2.4" transform="rotate(-24 23 -31)"/><ellipse class="af-light" cx="23" cy="-31" rx="1.8" ry="1.2" transform="rotate(-24 23 -31)"/><ellipse class="af-body" cx="40" cy="-32" rx="3.6" ry="2.4" transform="rotate(20 40 -32)"/><ellipse class="af-light" cx="40" cy="-32" rx="1.8" ry="1.2" transform="rotate(20 40 -32)"/>' +
                  '<ellipse class="af-muzzle" cx="38.5" cy="-26.5" rx="5.4" ry="3.8"/><circle class="af-dark" cx="40.6" cy="-27.6" r="1.15"/><circle class="af-dark" cx="36.6" cy="-25" r="1"/>' +
                  '<circle class="af-eye" cx="31" cy="-30" r="1.6"/><circle class="af-eye-glint" cx="31.6" cy="-30.6" r="0.55"/>' +
                  '<path class="af-dark" d="M29 -22 L35 -22 L32 -16.8 Z"/>' +
                '</g>' +
              '</g></g>' +
            '<g transform="translate(175 182) scale(1.05)"><g class="wild-walk" style="--walk-from:-50px;--walk-to:770px;--walk-dur:420s;--walk-delay:-55s">' +
              '<ellipse class="an-shadow" cx="0" cy="19" rx="17" ry="2.8"/>' +
              '<g class="wild-gait wild-gait-sway" style="--gait-dur:2.8s"><g class="animal an-elephant">' +
                '<g class="leg leg-a"><path class="af-far" d="M-15 -3 L-10.5 -3 L-11 8 L-11.4 15.5 L-14.6 15.5 L-15.2 6 Z"/><path class="af-far" d="M-14.6 15.5 L-11.4 15.5 L-11.3 18.2 L-14.7 18.2 Z"/></g>' +
                '<g class="leg leg-b"><path class="af-far" d="M15 -3 L19.5 -3 L19 8 L18.6 15.5 L15.4 15.5 L14.8 6 Z"/><path class="af-far" d="M15.4 15.5 L18.6 15.5 L18.7 18.2 L15.3 18.2 Z"/></g>' +
                '<g class="tail-sway" style="--tail-dur:3.4s"><path class="af-line" d="M-21 -14 Q-26 -8 -25 0"/><circle class="af-dark" cx="-25" cy="1.6" r="1.9"/></g>' +
                '<ellipse class="af-body" cx="0" cy="-12" rx="22" ry="12"/>' +
                '<ellipse class="af-body" cx="10" cy="-19" rx="9" ry="6"/>' +
                '<ellipse class="af-light" cx="1" cy="-4" rx="15" ry="5" opacity="0.5"/>' +
                '<path class="af-line" d="M-6 -20 Q-4 -12 -6 -5 M4 -21 Q6 -13 4 -6" opacity="0.45"/>' +
                '<g class="leg leg-b"><path class="af-body" d="M-7.5 -2 L-3.5 -2 L-4 9 L-4.4 16 L-7.4 16 L-7.8 7 Z"/><path class="af-body" d="M-7.4 16 L-4.4 16 L-4.3 18.4 L-7.5 18.4 Z"/><circle class="af-light" cx="-6.4" cy="17.2" r="0.9"/><circle class="af-light" cx="-5.2" cy="17.2" r="0.9"/></g>' +
                '<g class="leg leg-a"><path class="af-body" d="M8 -2 L12 -2 L11.6 9 L11.2 16 L8.4 16 L8.2 7 Z"/><path class="af-body" d="M8.4 16 L11.2 16 L11.3 18.4 L8.3 18.4 Z"/><circle class="af-light" cx="9.5" cy="17.2" r="0.9"/><circle class="af-light" cx="10.6" cy="17.2" r="0.9"/></g>' +
                '<circle class="af-body" cx="18" cy="-18" r="10"/>' +
                '<g class="an-earf"><ellipse class="af-dark" cx="13" cy="-19" rx="7" ry="9"/><ellipse class="af-inner" cx="12" cy="-19" rx="4.4" ry="6.2"/></g>' +
                '<circle class="af-eye" cx="21.5" cy="-20.5" r="1.3"/>' +
                '<g class="an-trunk"><path class="af-trunk" d="M25 -16 C30 -14 30 -6 26 -3"/><path class="af-trunk" d="M26 -3 Q23.5 -0.5 25 1.5" stroke-width="3.4"/></g>' +
                '<path class="af-tusk" d="M24 -11 Q28 -7 25 -4.5"/>' +
              '</g></g>' +
            '</g></g>' +
            '<g transform="translate(300 184) scale(1.22)"><g class="wild-walk" style="--walk-from:-70px;--walk-to:610px;--walk-dur:420s;--walk-delay:-165s">' +
              '<ellipse class="an-shadow" cx="0" cy="19" rx="15" ry="2.6"/>' +
              '<g class="wild-gait" style="--gait-dur:2.2s"><g class="animal an-giraffe">' +
                '<g class="leg leg-a"><path class="af-far" d="M-6.5 -1 L-3 -1 L-3.6 9 L-4 16.5 L-6.2 16.5 L-6.6 8 Z"/><path class="af-dark" d="M-6.2 16.5 L-4 16.5 L-3.9 18.6 L-6.3 18.6 Z"/></g>' +
                '<g class="leg leg-b"><path class="af-far" d="M5.5 -1 L8.8 -1 L8.4 9 L8 16.5 L5.8 16.5 L5.4 8 Z"/><path class="af-dark" d="M5.8 16.5 L8 16.5 L8.1 18.6 L5.7 18.6 Z"/></g>' +
                '<g class="tail-sway" style="--tail-dur:4.6s"><path class="af-line" stroke-width="1.8" d="M-16 -7 Q-22 -2 -21.5 8"/><ellipse class="af-dark" cx="-21.5" cy="11" rx="1.7" ry="2.8"/></g>' +
                '<path class="af-body" d="M-14 0 C-18 -4 -17 -11 -11 -14 C-2 -18 12 -16 17 -11 C21 -7 20 1 15 3 C6 6 -6 5 -14 0 Z"/>' +
                '<ellipse class="af-light" cx="0" cy="0" rx="11" ry="3.2" opacity="0.55"/>' +
                '<ellipse class="af-dark" cx="-8" cy="-8" rx="3.2" ry="2.4"/><ellipse class="af-dark" cx="2" cy="-11" rx="3" ry="2.2"/><ellipse class="af-dark" cx="11" cy="-7" rx="2.8" ry="2"/>' +
                '<g class="an-neck" style="--neck-dur:16s">' +
                  '<path class="af-body" d="M11 -12 C14 -21 13 -35 11 -44 L17 -44 C19 -33 18 -19 17 -11 Z"/>' +
                  '<path class="af-dark" d="M9.8 -14 C11.8 -24 11.2 -34 10 -42.5 L12.6 -43 C13.4 -33 13.2 -22 12.6 -13 Z"/>' +
                  '<ellipse class="af-dark" cx="14.8" cy="-27" rx="2" ry="2.6"/><ellipse class="af-dark" cx="15.6" cy="-36" rx="1.7" ry="2"/>' +
                  '<path class="af-body" d="M10 -44 C14 -48 25 -47 28 -43 L24 -37 C19 -39 14 -38 11 -37 Z"/>' +
                  '<ellipse class="af-light" cx="24" cy="-41" rx="3.6" ry="2.4" opacity="0.85"/>' +
                  '<path class="af-line" stroke-width="1.5" d="M14.5 -46.5 L13.5 -51.5 M20.5 -46.8 L20.8 -51.8"/><circle class="af-dark" cx="13.4" cy="-52.2" r="1.5"/><circle class="af-dark" cx="20.9" cy="-52.4" r="1.4"/>' +
                  '<ellipse class="af-body" cx="9.8" cy="-43.5" rx="2.8" ry="1.6" transform="rotate(-28 9.8 -43.5)"/>' +
                  '<circle class="af-eye" cx="17.5" cy="-43" r="1.25"/><circle class="af-dark" cx="25.5" cy="-40.8" r="0.8"/>' +
                '</g>' +
                '<g class="leg leg-b"><path class="af-body" d="M-11.5 -1 L-8 -1 L-8.6 9 L-9 16.5 L-11.2 16.5 L-11.4 8 Z"/><path class="af-dark" d="M-11.2 16.5 L-9 16.5 L-8.9 18.6 L-11.3 18.6 Z"/></g>' +
                '<g class="leg leg-a"><path class="af-body" d="M11 -1 L14.4 -1 L13.8 9 L13.2 16.5 L11 16.5 L10.8 8 Z"/><path class="af-dark" d="M11 16.5 L13.2 16.5 L13.3 18.6 L10.9 18.6 Z"/></g>' +
              '</g></g>' +
            '</g></g>' +
            '<g transform="translate(455 184) scale(1.08)"><g class="wild-walk" style="--walk-from:380px;--walk-to:-100px;--walk-dur:420s;--walk-delay:-95s">' +
              '<ellipse class="an-shadow" cx="0" cy="19" rx="16" ry="2.8"/>' +
              '<g class="wild-gait" style="--gait-dur:1.8s"><g class="animal an-zebra" transform="scale(-1 1)">' +
                '<g class="leg leg-a"><path class="af-far" d="M-13.5 -2 L-10 -2 L-10.6 9 L-11 16.5 L-13.2 16.5 L-13.4 8 Z"/><path class="af-dark" d="M-13.2 16.5 L-11 16.5 L-10.9 18.6 L-13.3 18.6 Z"/></g>' +
                '<g class="leg leg-b"><path class="af-far" d="M5.5 -2 L8.8 -2 L8.4 9 L8 16.5 L5.8 16.5 L5.4 8 Z"/><path class="af-dark" d="M5.8 16.5 L8 16.5 L8.1 18.6 L5.7 18.6 Z"/></g>' +
                '<g class="tail-sway" style="--tail-dur:3.8s"><path class="af-line" stroke-width="1.8" d="M-19 -14 Q-24 -8 -23 2"/><ellipse class="af-dark" cx="-23" cy="4.5" rx="1.7" ry="2.7"/></g>' +
                '<ellipse class="af-body" cx="0" cy="-11" rx="20" ry="10"/>' +
                '<ellipse class="af-far" cx="0" cy="-5" rx="16" ry="4.5" opacity="0.55"/>' +
                '<path class="af-stripe" d="M-13 -19 L-9 -4 M-6 -20.5 L-2 -4 M2 -20.5 L6 -4 M10 -19 L14 -5 M16 -16 L19 -6"/>' +
                '<g class="an-neck" style="--neck-dur:13s">' +
                  '<path class="af-body" d="M14 -15 C19 -21 20 -28 18 -33 L24 -32 C25 -24 22 -16 18 -11 Z"/>' +
                  '<path class="af-stripe" d="M15 -19 L20 -21 M14.5 -25 L19.5 -27 M15 -31 L19.5 -32.5"/>' +
                  '<path class="af-line" stroke-width="3.2" d="M13.5 -13 C12 -23 11.8 -32 13.5 -39.5"/>' +
                  '<path class="af-bodyline" stroke-width="1.3" stroke-dasharray="2.6 2.6" d="M13.5 -13 C12 -23 11.8 -32 13.5 -39.5"/>' +
                  '<path class="af-body" d="M18 -33 C21 -37 31 -36 33 -32 L29 -27 C24 -29 20 -28 18 -27 Z"/>' +
                  '<path class="af-stripe" d="M18.5 -35.5 L23 -34.5 M19 -31 L24 -30"/>' +
                  '<ellipse class="af-dark" cx="28.5" cy="-32.5" rx="4" ry="2.8" opacity="0.85"/><circle class="af-light" cx="30" cy="-33" r="0.8"/>' +
                  '<circle class="af-eye" cx="21" cy="-33.5" r="1.2"/>' +
                  '<path class="af-body" d="M16 -34 L13.8 -38.6 L18.6 -36.6 Z"/><path class="af-dark" d="M14.6 -37.4 L13.8 -38.6 L15.6 -37.8 Z"/>' +
                  '<path class="af-body" d="M20 -35 L19 -39.4 L22.6 -37 Z"/><path class="af-dark" d="M19.6 -38.2 L19 -39.4 L20.6 -38.6 Z"/>' +
                '</g>' +
                '<g class="leg leg-b"><path class="af-body" d="M-6.5 -2 L-3.2 -2 L-3.8 9 L-4.2 16.5 L-6.4 16.5 L-6.8 8 Z"/><path class="af-stripe" stroke-width="1.6" d="M-6.6 5 L-3.4 5.4 M-6.2 10.5 L-3.8 10.8"/><path class="af-dark" d="M-6.4 16.5 L-4.2 16.5 L-4.1 18.6 L-6.5 18.6 Z"/></g>' +
                '<g class="leg leg-a"><path class="af-body" d="M12.5 -2 L15.8 -2 L15.4 9 L15 16.5 L12.8 16.5 L12.4 8 Z"/><path class="af-stripe" stroke-width="1.6" d="M12.6 5 L15.6 5.4 M12.9 10.5 L15.2 10.8"/><path class="af-dark" d="M12.8 16.5 L15 16.5 L15.1 18.6 L12.7 18.6 Z"/></g>' +
              '</g></g>' +
            '</g></g>' +
            '<g transform="translate(620 185) scale(1.12)"><g class="wild-walk" style="--walk-from:-40px;--walk-to:250px;--walk-dur:420s;--walk-delay:-260s">' +
              '<ellipse class="an-shadow" cx="0" cy="17" rx="13" ry="2.4"/>' +
              '<g class="wild-gait wild-gait-pronk" style="--gait-dur:1.5s"><g class="animal an-springbok">' +
                '<g class="leg leg-a"><path class="af-far" d="M-10 -2 L-7.8 -2 L-8.2 7 L-8.5 13.5 L-10.2 13.5 L-10.4 6 Z"/><path class="af-dark" d="M-10.2 13.5 L-8.5 13.5 L-8.4 15.6 L-10.3 15.6 Z"/></g>' +
                '<g class="leg leg-b"><path class="af-far" d="M6 -2 L8.2 -2 L7.8 7 L7.5 13.5 L5.8 13.5 L5.6 6 Z"/><path class="af-dark" d="M5.8 13.5 L7.5 13.5 L7.6 15.6 L5.7 15.6 Z"/></g>' +
                '<g class="tail-sway" style="--tail-dur:2.6s"><path class="af-tailw" d="M-14.5 -11 Q-19 -9 -18 -3.5"/></g>' +
                '<ellipse class="af-body" cx="0" cy="-9" rx="15" ry="8"/>' +
                '<ellipse class="af-light" cx="0" cy="-4.5" rx="11" ry="3.6"/>' +
                '<ellipse class="af-light" cx="-11.5" cy="-9.5" rx="3.4" ry="4.2"/>' +
                '<path class="af-line" stroke-width="1.7" d="M-10 -8 C-2 -5.5 6 -5.5 12 -8.5"/>' +
                '<g class="an-neck" style="--neck-dur:9s">' +
                  '<path class="af-body" d="M10 -12 C15 -17 16 -23 14 -27 L19 -26 C20 -19 18 -13 15 -9 Z"/>' +
                  '<path class="af-body" d="M14 -27 C17 -30 24 -29 26 -26 L22 -22 C19 -23 16 -23 14 -22 Z"/>' +
                  '<ellipse class="af-light" cx="21.5" cy="-26" rx="2.6" ry="2" transform="rotate(-18 21.5 -26)"/>' +
                  '<ellipse class="af-body" cx="13.2" cy="-28.6" rx="3" ry="1.5" transform="rotate(-24 13.2 -28.6)"/><ellipse class="af-dark" cx="11.6" cy="-29.6" rx="1.3" ry="0.9" transform="rotate(-24 11.6 -29.6)"/>' +
                  '<circle class="af-eye" cx="18" cy="-26.5" r="1.1"/><circle class="af-dark" cx="24.8" cy="-25" r="0.75"/>' +
                  '<path class="af-horn" d="M17 -29 C17 -37 12 -39 10 -35 M20 -29 C21 -37 26 -39 28 -35"/>' +
                '</g>' +
                '<g class="leg leg-b"><path class="af-light" d="M-4.6 -2 L-2.6 -2 L-3 7 L-3.3 13.5 L-5 13.5 L-5.1 6 Z"/><path class="af-dark" d="M-5 13.5 L-3.3 13.5 L-3.2 15.6 L-5.1 15.6 Z"/></g>' +
                '<g class="leg leg-a"><path class="af-light" d="M10.8 -2 L12.8 -2 L12.4 7 L12.1 13.5 L10.4 13.5 L10.2 6 Z"/><path class="af-dark" d="M10.4 13.5 L12.1 13.5 L12.2 15.6 L10.3 15.6 Z"/></g>' +
              '</g></g>' +
            '</g></g>' +
            '<g transform="translate(735 185) scale(1.1)"><g class="wild-walk" style="--walk-from:-30px;--walk-to:150px;--walk-dur:420s;--walk-delay:-335s">' +
              '<ellipse class="an-shadow" cx="0" cy="17" rx="16" ry="2.6"/>' +
              '<g class="wild-gait" style="--gait-dur:3.4s"><g class="animal an-lion">' +
                '<g class="leg leg-a"><path class="af-far" d="M-12.5 -2 L-9 -2 L-9.5 8 L-9.9 14.5 L-12.1 14.5 L-12.5 7 Z"/><path class="af-far" d="M-12.1 14.5 L-9.9 14.5 L-9.8 16.8 L-12.2 16.8 Z"/></g>' +
                '<g class="leg leg-b"><path class="af-far" d="M6.5 -2 L9.8 -2 L9.4 8 L9 14.5 L6.8 14.5 L6.4 7 Z"/><path class="af-far" d="M6.8 14.5 L9 14.5 L9.1 16.8 L6.7 16.8 Z"/></g>' +
                '<g class="tail-sway" style="--tail-dur:5.2s"><path class="af-line" stroke-width="1.9" d="M-17 -12 Q-27 -13 -26 -21"/><circle class="af-dark" cx="-26" cy="-22.5" r="2.5"/></g>' +
                '<ellipse class="af-body" cx="0" cy="-10" rx="18" ry="9"/>' +
                '<ellipse class="af-light" cx="0" cy="-4" rx="12" ry="3.4" opacity="0.55"/>' +
                '<g class="leg leg-b"><path class="af-body" d="M-5.5 -2 L-2.2 -2 L-2.6 8 L-3 14.5 L-5.2 14.5 L-5.6 7 Z"/><path class="af-light" d="M-5.2 14.5 L-3 14.5 L-2.9 16.8 L-5.3 16.8 Z"/></g>' +
                '<g class="leg leg-a"><path class="af-body" d="M12.5 -2 L15.6 -2 L15.2 8 L14.8 14.5 L12.6 14.5 L12.2 7 Z"/><path class="af-light" d="M12.6 14.5 L14.8 14.5 L14.9 16.8 L12.5 16.8 Z"/></g>' +
                '<g class="an-headbob">' +
                  '<circle class="af-mane" cx="18" cy="-18" r="10.5"/>' +
                  '<circle class="af-mane2" cx="18.5" cy="-17.5" r="8.2"/>' +
                  '<circle class="af-body" cx="12" cy="-24" r="1.9"/>' +
                  '<circle class="af-face" cx="20" cy="-18" r="5.4"/>' +
                  '<ellipse class="af-light" cx="23.5" cy="-15.5" rx="3" ry="2.2"/>' +
                  '<ellipse class="af-nose" cx="25.8" cy="-16.8" rx="1.3" ry="0.9"/>' +
                  '<path class="af-line" stroke-width="1" d="M26 -15 Q24 -13.8 22 -14.2"/>' +
                  '<circle class="af-eye" cx="20.5" cy="-19.5" r="1.15"/>' +
                '</g>' +
              '</g></g>' +
            '</g></g>' +
          '<g transform="translate(150 122) scale(0.98)"><g class="wild-walk" style="--walk-from:-40px;--walk-to:430px;--walk-dur:420s;--walk-delay:-120s">' +
              '<ellipse class="an-shadow" cx="0" cy="17" rx="16" ry="2.4"/>' +
              '<g class="wild-gait" style="--gait-dur:2.6s"><g class="animal an-rhino">' +
                '<g class="leg leg-a"><path class="af-far" d="M-12 -2 L-8.4 -2 L-8.8 9 L-9.2 15.5 L-11.8 15.5 L-12.2 7 Z"/><path class="af-dark" d="M-11.8 15.5 L-9.2 15.5 L-9.1 17.6 L-11.9 17.6 Z"/></g>' +
                '<g class="leg leg-b"><path class="af-far" d="M8 -2 L11.6 -2 L11.2 9 L10.8 15.5 L8.2 15.5 L7.8 7 Z"/><path class="af-dark" d="M8.2 15.5 L10.8 15.5 L10.9 17.6 L8.1 17.6 Z"/></g>' +
                '<g class="tail-sway" style="--tail-dur:4.8s"><path class="af-line" stroke-width="1.7" d="M-19 -13 Q-23 -8 -22 -2"/></g>' +
                '<ellipse class="af-body" cx="0" cy="-11" rx="19" ry="10"/>' +
                '<ellipse class="af-body" cx="11" cy="-16" rx="8" ry="6"/>' +
                '<ellipse class="af-light" cx="0" cy="-4" rx="13" ry="3.6" opacity="0.5"/>' +
                '<path class="af-line" stroke-width="2.2" opacity="0.65" d="M6 -18 Q8 -11 6 -5 M-6 -18 Q-4 -11 -6 -5"/>' +
                '<g class="leg leg-b"><path class="af-body" d="M-5 -2 L-1.6 -2 L-2 9 L-2.4 15.5 L-5 15.5 L-5.4 7 Z"/><path class="af-dark" d="M-5 15.5 L-2.4 15.5 L-2.3 17.6 L-5.1 17.6 Z"/></g>' +
                '<g class="leg leg-a"><path class="af-body" d="M13 -2 L16.4 -2 L16 9 L15.6 15.5 L13 15.5 L12.6 7 Z"/><path class="af-dark" d="M13 15.5 L15.6 15.5 L15.7 17.6 L12.9 17.6 Z"/></g>' +
                '<path class="af-body" d="M16 -16 C21 -20 23 -25 22 -29 L29 -27 C29 -20 26 -14 21 -11 Z"/>' +
                '<path class="af-body" d="M22 -29 C25 -32 33 -31 35 -28 L31 -24 C27 -25 24 -25 22 -24 Z"/>' +
                '<path class="af-hornw" d="M24 -27.5 Q26 -32.5 26.5 -26.5 Q25.5 -24 24 -25 Z"/>' +
                '<path class="af-hornw" d="M29.5 -28 Q34 -37 33.5 -26.5 Q32.5 -23.5 29.5 -25 Z"/>' +
                '<ellipse class="af-body" cx="19.5" cy="-26.5" rx="3.2" ry="2.4" transform="rotate(-20 19.5 -26.5)"/><ellipse class="af-light" cx="19.5" cy="-26.5" rx="1.7" ry="1.2" transform="rotate(-20 19.5 -26.5)"/>' +
                '<circle class="af-eye" cx="26" cy="-26.5" r="1.45"/><circle class="af-eye-glint" cx="26.5" cy="-27.1" r="0.5"/><circle class="af-dark" cx="33" cy="-27" r="0.95"/>' +
              '</g></g>' +
            '</g></g>' +
            '<g transform="translate(250 186) scale(1.28)"><g class="wild-walk" style="--walk-from:-60px;--walk-to:560px;--walk-dur:420s;--walk-delay:-210s">' +
              '<ellipse class="an-shadow" cx="0" cy="16" rx="12" ry="2.2"/>' +
              '<g class="wild-gait" style="--gait-dur:1.15s"><g class="animal an-warthog">' +
                '<g class="leg leg-a"><path class="af-far" d="M-8 -1 L-5.6 -1 L-5.9 7 L-6.1 13.5 L-7.9 13.5 L-8.1 6 Z"/><path class="af-dark" d="M-7.9 13.5 L-6.1 13.5 L-6 15.4 L-8 15.4 Z"/></g>' +
                '<g class="leg leg-b"><path class="af-far" d="M6 -1 L8.4 -1 L8.1 7 L7.9 13.5 L6.1 13.5 L5.9 6 Z"/><path class="af-dark" d="M6.1 13.5 L7.9 13.5 L8 15.4 L6 15.4 Z"/></g>' +
                '<g class="tail-sway" style="--tail-dur:2.4s"><path class="af-line" stroke-width="1.6" d="M-13 -10 Q-16 -16 -15.5 -21"/><ellipse class="af-dark" cx="-15.5" cy="-22.5" rx="2" ry="3"/></g>' +
                '<ellipse class="af-body" cx="0" cy="-8" rx="13" ry="7.5"/>' +
                '<ellipse class="af-body" cx="6" cy="-13" rx="8" ry="5.5"/>' +
                '<path class="af-dark" d="M-7 -14 L-5 -22 L-3 -15.5 L-1 -22.5 L1 -15.5 L3 -22 L5 -15 L7 -20.5 L9 -13.5 C3 -17 -4 -17 -7 -14 Z"/>' +
                '<g class="leg leg-b"><path class="af-body" d="M-3.5 -1 L-1.3 -1 L-1.6 7 L-1.9 13.5 L-3.7 13.5 L-3.9 6 Z"/><path class="af-dark" d="M-3.7 13.5 L-1.9 13.5 L-1.8 15.4 L-3.8 15.4 Z"/></g>' +
                '<g class="leg leg-a"><path class="af-body" d="M9.5 -1 L11.7 -1 L11.4 7 L11.1 13.5 L9.3 13.5 L9.1 6 Z"/><path class="af-dark" d="M9.3 13.5 L11.1 13.5 L11.2 15.4 L9.2 15.4 Z"/></g>' +
                '<path class="af-body" d="M9 -10 C14 -14 15 -19 14 -24 L20 -23 C21 -16 19 -10 14 -7 Z"/>' +
                '<path class="af-body" d="M14 -24 C16 -29 26 -29 28.5 -25 L24 -18.5 C20 -20 16 -20 14 -18 Z"/>' +
                '<circle class="af-far" cx="22" cy="-26" r="2"/><circle class="af-far" cx="24.5" cy="-19.5" r="1.7"/>' +
                '<ellipse class="af-snout" cx="26" cy="-22" rx="5.2" ry="3.8"/><circle class="af-dark" cx="27.8" cy="-22.3" r="1.2"/><circle class="af-dark" cx="24.6" cy="-21.8" r="1.2"/>' +
                '<path class="af-tusk" d="M28 -19.5 Q34 -17.5 32.5 -10.5 M20.5 -20.5 Q24 -16 22 -12"/>' +
                '<path class="af-line" stroke-width="1" d="M29 -21 L33.5 -22.5 M29 -19.2 L33 -18.6"/>' +
                '<path class="af-body" d="M14.5 -25 L10.5 -31.5 L17.5 -28.5 Z"/><path class="af-light" d="M14.6 -26.5 L12.8 -29.4 L16 -27.8 Z"/><path class="af-body" d="M19.5 -26.5 L19 -32.5 L23 -29 Z"/><path class="af-light" d="M20.2 -28 L20 -30.4 L21.8 -28.8 Z"/>' +
                '<circle class="af-eye" cx="20.5" cy="-24.5" r="1.55"/><circle class="af-eye-glint" cx="21.1" cy="-25.1" r="0.55"/>' +
              '</g></g>' +
            '</g></g>' +
            '<g transform="translate(400 183) scale(1.32)"><g class="wild-walk" style="--walk-from:-80px;--walk-to:640px;--walk-dur:420s;--walk-delay:-300s">' +
              '<ellipse class="an-shadow" cx="0" cy="18" rx="13" ry="2.4"/>' +
              '<g class="wild-gait" style="--gait-dur:1.9s"><g class="animal an-ostrich">' +
                '<g class="leg leg-b"><path class="af-far" d="M-9 -6 L-5 -6 L-5.6 4 L-6.2 15 L-8.4 15 L-8.8 4 Z"/><path class="af-line" stroke-width="2.4" d="M-7.3 15 L-7.6 19"/><path class="af-dark" d="M-9.6 17.5 L-5.4 17.5 L-5.2 19.4 L-9.8 19.4 Z"/><path class="af-darkline" stroke-width="1.1" d="M-7.4 17.6 L-7.4 19.3"/><circle class="af-neckl2" cx="-6.2" cy="9" r="2"/></g>' +
                '<g class="leg leg-a"><path class="af-far" d="M4 -6 L8 -6 L7.4 4 L6.8 15 L4.6 15 L4.2 4 Z"/><path class="af-line" stroke-width="2.4" d="M5.7 15 L5.4 19"/><path class="af-dark" d="M3.4 17.5 L7.6 17.5 L7.8 19.4 L3.2 19.4 Z"/><path class="af-darkline" stroke-width="1.1" d="M5.5 17.6 L5.5 19.3"/><circle class="af-neckl2" cx="5.8" cy="9" r="2"/></g>' +
                '<ellipse class="af-darkw" cx="-14" cy="-17" rx="5" ry="2.6" transform="rotate(-24 -14 -17)"/><ellipse class="af-feather" cx="-15" cy="-12.5" rx="4.6" ry="2.3" transform="rotate(-6 -15 -12.5)"/><ellipse class="af-darkw" cx="-13" cy="-8.5" rx="4.2" ry="2.1" transform="rotate(14 -13 -8.5)"/>' +
                '<ellipse class="af-body" cx="0" cy="-16" rx="14" ry="9"/>' +
                '<g class="an-wing"><ellipse class="af-darkw" cx="-2" cy="-15" rx="10" ry="6.5"/><ellipse class="af-feather" cx="-6" cy="-12" rx="3.4" ry="1.7" transform="rotate(-14 -6 -12)"/><ellipse class="af-feather" cx="1" cy="-11" rx="3.4" ry="1.7" transform="rotate(-8 1 -11)"/><ellipse class="af-feather" cx="7" cy="-12" rx="3" ry="1.6" transform="rotate(-16 7 -12)"/><path class="af-line" stroke-width="1.3" opacity="0.55" d="M-8 -18 Q-2 -14 5 -17"/></g>' +
                '<g class="an-neckbob">' +
                  '<path class="af-neckl" d="M9 -20 C13 -26 14 -33 15 -39"/>' +
                  '<ellipse class="af-headskin" cx="17.5" cy="-41" rx="5.2" ry="3.7"/>' +
                  '<path class="af-beak" d="M21.5 -42 L28.5 -40 L21 -38.6 Z"/>' +
                  '<path class="af-darkw" d="M5 -17 L9.5 -24 L12 -16.5 Z"/><path class="af-darkw" d="M9 -18.5 L12.5 -25 L14.5 -18 Z"/><circle class="af-eye" cx="18.5" cy="-42" r="1.8"/><circle class="af-eye-glint" cx="19.2" cy="-42.7" r="0.6"/><path class="af-line" stroke-width="1" d="M16 -44.6 L15.2 -46.4 M18.5 -45.2 L18.5 -47.2 M21 -44.6 L21.8 -46.2"/>' +
                  '<circle class="af-dark" cx="20.8" cy="-43.4" r="0.55"/><circle class="af-dark" cx="16" cy="-43.8" r="0.55"/>' +
                '</g>' +
              '</g></g>' +
            '</g></g>' +
          '<g class="scene-lake">' +
          '<path class="termite" d="M238 197 C242 186 246 178 250 171 C252 167 255 167 257 172 C261 180 264 189 266 197 Z"/>' +
          '<path class="termite-shade" d="M238 197 C242 186 246 178 250 171 C251 169 252 168 253 168 C250 180 248 189 248 197 Z"/>' +
          '<ellipse class="af-dark" cx="253" cy="185" rx="2" ry="2.8"/><ellipse class="af-dark" cx="258" cy="192" rx="1.5" ry="2"/>' +
          '<path class="plant-blade" d="M244 197 C243 192 244 189 246 186"/><path class="plant-blade2" d="M260 197 C261 193 260 190 258 187"/>' +
          '<ellipse class="lake-shore" cx="650" cy="209" rx="194" ry="17"/>' +
          '<ellipse class="lake-water" cx="650" cy="207" rx="184" ry="15"/>' +
          '<ellipse class="lake-band" cx="650" cy="203" rx="148" ry="8.5"/>' +
          '<ellipse class="ripple-ring" cx="558" cy="198" rx="7" ry="2"/>' +
          '<ellipse class="ripple-ring" cx="558" cy="198" rx="7" ry="2" style="animation-delay:-1.6s"/>' +
          '<ellipse class="ripple-ring" cx="636" cy="212" rx="8" ry="2.2"/>' +
          '<ellipse class="ripple-ring" cx="770" cy="211" rx="8" ry="2.2" style="animation-delay:-2.2s"/>' +
          '<ellipse class="ripple-ring" cx="820" cy="209" rx="7" ry="2" style="animation-delay:-0.8s"/>' +
          '<g class="animal an-hippo eco-resident" data-eco-kind="hippo" transform="translate(705 199) scale(1.45)">' +
            '<path class="af-body" d="M-27 5 C-21 -8 16 -10 25 1 L27 6 L-27 6 Z"/>' +
            '<ellipse class="af-light" cx="-4" cy="-4.5" rx="13" ry="3.4" opacity="0.5"/>' +
            '<g class="an-headbob">' +
              '<circle class="af-body" cx="13" cy="-8" r="3.4"/><circle class="af-light" cx="13" cy="-8" r="1.9"/>' +
              '<ellipse class="af-body" cx="25" cy="-2" rx="10.5" ry="7.5"/>' +
              '<ellipse class="af-light" cx="32" cy="0.5" rx="6" ry="4.6"/>' +
              '<circle class="af-dark" cx="35" cy="-0.5" r="1.4"/><circle class="af-dark" cx="35" cy="2.2" r="1.4"/>' +
              '<circle class="af-body" cx="20" cy="-6.5" r="2.6"/><circle class="af-eye" cx="20.5" cy="-6.5" r="1.3"/><circle class="af-eye-glint" cx="21" cy="-7.1" r="0.45"/><path class="af-darkline" stroke-width="1.2" d="M28 4.2 Q32 6.2 36.5 4.2"/>' +
            '</g>' +
            '<circle class="bubble-up" cx="36" cy="4" r="1.5"/><circle class="bubble-up" cx="38" cy="5" r="1.1" style="animation-delay:-1.8s"/>' +
          '</g>' +
          '<g class="animal an-croc eco-resident" data-eco-kind="croc" transform="translate(792 205) scale(1.32) rotate(-3)">' +
            '<g class="croc-tail"><path class="af-body" d="M-36 1 L-62 5.5 L-37 6.5 Z"/></g>' +
            '<path class="af-body" d="M-38 1 C-20 -3.5 16 -4 32 -1.5 L38 0.5 L32 4 C12 7 -20 7 -38 4.5 Z"/>' +
            '<path class="af-darkline" stroke-width="1.7" d="M-28 -3 L-25 -6.2 L-22 -3.2 M-16 -3.6 L-13 -6.6 L-10 -3.8 M-4 -3.8 L-1 -6.8 L2 -4 M8 -3.6 L11 -6.4 L14 -3.6 M20 -3.2 L23 -5.8 L26 -3"/>' +
            '<path class="af-bodyline" stroke-width="2.6" d="M28 -2.5 L45 -1.5 L45 2.5 L28 3.5 Z"/>' +
            '<path class="af-teeth" d="M29 3 L31 5.6 L33 3.2 L35 5.8 L37 3.4 L39 5.8 L41 3.6 L43 5.6 L45 3.8 L45 1.6 L29 1.8 Z"/>' +
            '<circle class="af-dark" cx="30" cy="-3.5" r="2.8"/><circle class="af-eye" cx="30" cy="-3.8" r="1.3"/><circle class="af-dark" cx="36.5" cy="-3.4" r="2.2"/><circle class="af-eye" cx="36.5" cy="-3.7" r="0.9"/><circle class="af-dark" cx="43.5" cy="-1.6" r="1.2"/><circle class="af-dark" cx="43.5" cy="1.2" r="1.2"/>' +
          '</g>' +
          '<ellipse class="sparkle" cx="585" cy="207" rx="5" ry="1.1"/>' +
          '<ellipse class="sparkle" cx="700" cy="214" rx="6" ry="1.2" style="animation-delay:-1.4s"/>' +
          '<ellipse class="sparkle" cx="782" cy="205" rx="4.4" ry="1" style="animation-delay:-2.6s"/>' +
          '<g class="animal an-flamingo eco-resident" data-eco-kind="flamingo" transform="translate(590 197) scale(1.05)">' +
            '<path class="af-leg" d="M-3 -11 L-7 -4 L-2.5 -0.5"/>' +
            '<path class="af-leg" d="M1 -11 L0.5 2 L1.5 13"/>' +
            '<ellipse class="ripple-ring" cx="1.5" cy="13" rx="5" ry="1.5"/>' +
            '<ellipse class="af-body" cx="0" cy="-16" rx="11" ry="6.5"/>' +
            '<ellipse class="af-darkw" cx="-2" cy="-17" rx="6.5" ry="4"/>' +
            '<g class="an-headdip"><path class="af-neckl" stroke-width="3.2" d="M8 -18 C13 -24 12 -30 8 -33"/><ellipse class="af-body" cx="7" cy="-34" rx="3.4" ry="2.6"/><path class="af-beak" d="M4.5 -33.5 L-0.5 -31 L4.5 -30.5 Z"/><path class="af-dark" d="M0.5 -31.8 L-0.5 -31 L1 -30.2 Z"/></g>' +
          '</g>' +
          '<g class="animal an-flamingo eco-resident" data-eco-kind="flamingo" transform="translate(618 200) scale(0.9)">' +
            '<path class="af-leg" d="M-2 -11 L-1.5 12"/>' +
            '<ellipse class="af-body" cx="0" cy="-16" rx="11" ry="6.5"/>' +
            '<ellipse class="af-darkw" cx="-2" cy="-17" rx="6.5" ry="4"/>' +
            '<g class="an-headdip" style="animation-delay:-2.4s"><path class="af-neckl" stroke-width="3.2" d="M-8 -18 C-13 -24 -12 -30 -8 -33"/><ellipse class="af-body" cx="-7" cy="-34" rx="3.4" ry="2.6"/><path class="af-beak" d="M-9.5 -33.5 L-14.5 -31 L-9.5 -30.5 Z"/></g>' +
          '</g>' +
          '<g class="animal an-flamingo eco-resident" data-eco-kind="flamingo" transform="translate(564 201) scale(0.82)">' +
            '<path class="af-leg" d="M0 -11 L0.5 12"/>' +
            '<ellipse class="af-body" cx="0" cy="-16" rx="11" ry="6.5"/>' +
            '<ellipse class="af-darkw" cx="-2" cy="-17" rx="6.5" ry="4"/>' +
            '<g class="an-headdip" style="animation-delay:-4.1s"><path class="af-neckl" stroke-width="3.2" d="M8 -18 C13 -24 12 -30 8 -33"/><ellipse class="af-body" cx="7" cy="-34" rx="3.4" ry="2.6"/><path class="af-beak" d="M4.5 -33.5 L-0.5 -31 L4.5 -30.5 Z"/></g>' +
          '</g>' +
          '<g class="animal an-duck eco-resident" data-eco-kind="duck" transform="translate(668 210) scale(1.1)">' +
            '<ellipse class="af-body" cx="0" cy="-4" rx="7" ry="4.4"/>' +
            '<path class="af-darkw" d="M-6 -6 L-10 -9 L-4 -3 Z"/>' +
            '<g class="an-dabble"><path class="af-body" d="M4 -6 C6 -9 7 -11 7 -13"/><circle class="af-body" cx="7.5" cy="-14" r="3.4"/><ellipse class="af-beakd" cx="11" cy="-13.6" rx="2.4" ry="1.3"/><circle class="af-eye" cx="8.2" cy="-14.8" r="0.8"/></g>' +
          '</g>' +
          '<g class="animal an-duck duck2 eco-resident" data-eco-kind="duck" transform="translate(736 213) scale(0.95)">' +
            '<ellipse class="af-body" cx="0" cy="-4" rx="7" ry="4.4"/>' +
            '<g class="an-dabble" style="animation-delay:-1.9s"><path class="af-body" d="M-4 -6 C-6 -9 -7 -11 -7 -13"/><circle class="af-body" cx="-7.5" cy="-14" r="3.4"/><ellipse class="af-beakd" cx="-11" cy="-13.6" rx="2.4" ry="1.3"/><circle class="af-eye" cx="-8.2" cy="-14.8" r="0.8"/></g>' +
          '</g>' +
          '<path class="lily" d="M630 212 a10 3.6 0 1 1 6 -3 L630 212 Z"/>' +
          '<path class="lily" d="M768 215 a9 3.2 0 1 1 5 -2.6 L768 215 Z"/>' +
          '<g class="lotus" transform="translate(775 212)"><path class="af-lotus" d="M0 0 C-3 -3 -3 -6 0 -7 C3 -6 3 -3 0 0 Z"/><path class="af-lotus" d="M-4 0 C-6 -2 -5 -5 -2 -5 C-1 -3 -2 -1 -4 0 Z"/><path class="af-lotus" d="M4 0 C6 -2 5 -5 2 -5 C1 -3 2 -1 4 0 Z"/></g>' +
          '<g class="animal an-frog eco-resident" data-eco-kind="frog" transform="translate(631 209) scale(1.4)">' +
            '<ellipse class="af-body" cx="0" cy="0" rx="3.2" ry="2.3"/>' +
            '<circle class="af-light" cx="-1.4" cy="-2" r="1"/><circle class="af-light" cx="1.4" cy="-2" r="1"/><circle class="af-eye" cx="-1.4" cy="-2.2" r="0.5"/><circle class="af-eye" cx="1.4" cy="-2.2" r="0.5"/>' +
            '<circle class="frog-throat" cx="0" cy="-0.6" r="1.3"/>' +
          '</g>' +
          '<g transform="translate(498 209)">' +
            '<path class="af-log" d="M-36 -2 L36 -2 L38 3 Q0 8 -36 3 Z"/>' +
            '<ellipse class="af-logend" cx="-36" cy="0.5" rx="3" ry="2.6"/><path class="af-line" stroke-width="1.1" opacity="0.55" d="M-38 0.5 Q-36 -1 -34 0.5"/>' +
            '<g class="animal an-turtle eco-resident" data-eco-kind="turtle" transform="translate(-14 -7) scale(1.9)">' +
              '<path class="af-body" d="M-12 3 C-10 -7 10 -7 12 3 Z"/>' +
              '<path class="af-darkline" stroke-width="1.4" d="M-12 3 Q0 6.5 12 3"/>' +
              '<path class="af-darkline" stroke-width="1.1" d="M-2 -5.8 L2 -5.8 L2.6 -1.5 L-2.6 -1.5 Z M-7 -4 L-3.4 -4 M3.4 -4 L7 -4 M-2.6 -1.5 L-2 -1.5 M2 -1.5 L2.6 -1.5 M-8 -0.5 Q-9 -3 -7 -4"/>' +
              '<circle class="af-dark" cx="-5" cy="-1.8" r="1.7" opacity="0.3"/><circle class="af-dark" cx="5" cy="-1.8" r="1.7" opacity="0.3"/><circle class="af-dark" cx="0" cy="-3.4" r="1.5" opacity="0.3"/>' +
              '<path class="af-skin" d="M-10 2 L-12.5 5.5 L-10.5 6.2 L-8 3 Z"/><path class="af-skin" d="M8 2 L11 6 L13 5 L11 1 Z"/>' +
              '<g class="turtle-head"><path class="af-skin" d="M10 -1 L16 -1 L16.5 1.5 L11 2 Z"/><circle class="af-skin" cx="16.5" cy="-0.6" r="3.1"/><circle class="af-eye" cx="17.6" cy="-1.4" r="0.9"/><circle class="af-dark" cx="19" cy="0.4" r="0.55"/></g>' +
            '</g>' +
            '<g class="animal an-kingfisher eco-resident" data-eco-kind="kingfisher" transform="translate(30 -4) scale(1.35)">' +
              '<g class="kf-tail"><path class="af-darkw" d="M-4 -2 L-10 4 L-5 5 L-1 1 Z"/></g>' +
              '<ellipse class="af-body" cx="0" cy="-4" rx="5" ry="3.6"/>' +
              '<ellipse class="af-darkw" cx="-1" cy="-5" rx="3.4" ry="2" transform="rotate(-18 -1 -5)"/>' +
              '<ellipse class="af-breast" cx="2.5" cy="-3" rx="3" ry="2.4"/>' +
              '<circle class="af-body" cx="4.5" cy="-7" r="2.8"/>' +
              '<path class="af-beakd" d="M6.5 -7.4 L13 -6.6 L6.5 -6 Z"/>' +
              '<circle class="af-feather" cx="6.2" cy="-6.4" r="1"/><circle class="af-eye" cx="5.5" cy="-7.8" r="0.95"/>' +
            '</g>' +
          '</g>' +
          '<g transform="translate(640 192)"><g class="dart-a"><g class="df-flap"><ellipse class="df-wing" cx="-1" cy="-2.4" rx="5" ry="1.5"/><ellipse class="df-wing" cx="2" cy="-2.4" rx="4.4" ry="1.4"/><ellipse class="df-body" cx="0" cy="0" rx="7" ry="1.4"/></g></g></g>' +
          '<g transform="translate(730 188)"><g class="dart-b"><g class="df-flap" style="animation-delay:-0.09s"><ellipse class="df-wing" cx="-1" cy="-2.4" rx="5" ry="1.5"/><ellipse class="df-wing" cx="2" cy="-2.4" rx="4.4" ry="1.4"/><ellipse class="df-body" cx="0" cy="0" rx="7" ry="1.4"/></g></g></g>' +
          '<g transform="translate(462 222)"><g class="reeds">' +
            '<path class="reed-blade" d="M0 0 C-2 -12 -1 -20 2 -28"/><path class="reed-blade" d="M5 0 C4 -10 6 -18 9 -25"/><path class="reed-blade" d="M-5 0 C-7 -9 -6 -16 -3 -22"/>' +
            '<path class="reed-stem" d="M2 0 C2 -8 2 -14 3 -20"/><ellipse class="cattail" cx="3" cy="-22" rx="1.8" ry="4.6"/>' +
          '</g></g>' +
          '<g transform="translate(840 222)"><g class="reeds" style="animation-delay:-1.7s">' +
            '<path class="reed-blade" d="M0 0 C2 -12 1 -20 -2 -27"/><path class="reed-blade" d="M-5 0 C-4 -10 -6 -17 -9 -23"/>' +
            '<path class="reed-stem" d="M-2 0 C-2 -8 -2 -13 -3 -19"/><ellipse class="cattail" cx="-3" cy="-21" rx="1.8" ry="4.6"/>' +
          '</g></g>' +
          '<g class="rocks"><ellipse cx="472" cy="216" rx="9" ry="3.4"/><ellipse cx="484" cy="218" rx="6" ry="2.6"/><ellipse cx="832" cy="217" rx="8" ry="3.2"/><ellipse cx="822" cy="219" rx="5.4" ry="2.4"/></g>' +
          '<g class="animal an-frog eco-resident" data-eco-kind="frog" transform="translate(832 212) scale(1.25)">' +
            '<ellipse class="af-body" cx="0" cy="0" rx="3.2" ry="2.3"/>' +
            '<circle class="af-light" cx="-1.4" cy="-2" r="1"/><circle class="af-light" cx="1.4" cy="-2" r="1"/><circle class="af-eye" cx="-1.4" cy="-2.2" r="0.5"/><circle class="af-eye" cx="1.4" cy="-2.2" r="0.5"/>' +
            '<circle class="frog-throat" cx="0" cy="-0.6" r="1.3" style="animation-delay:-0.9s"/>' +
          '</g>' +
          '<ellipse class="lake-front" cx="650" cy="213" rx="184" ry="10"/>' +
          '<g class="weaver" transform="translate(345 112) scale(1.35)"><g class="weaver-sway"><path class="af-nestline" d="M-3 -13 L-2 -6 M3 -13 L2 -6"/><path class="af-nest" d="M-8 -6 C-9 4 -5 12 0 13 C5 12 9 4 8 -6 C4 -9 -4 -9 -8 -6 Z"/><path class="af-nestline" d="M-7.5 -2.5 Q0 -0.5 7.5 -2.5 M-7 2 Q0 4 7 2 M-5 6.5 Q0 8.5 5 6.5"/><ellipse class="af-dark" cx="3.2" cy="6.8" rx="2.4" ry="3.2" transform="rotate(16 3.2 6.8)"/><path class="af-nestline" d="M-3 12.5 L-4 17 M1 13 L1 18 M4.5 12 L6 16.5"/></g></g>' +
          '<g transform="translate(185 172)"><g class="bf-home"><g class="wander-a"><g class="butterfly bf-orange"><g transform="scale(1.5)"><g class="bfw-side"><path class="bfw" d="M1.2 -0.5 C3 -5.5 8 -6.5 9.5 -3.5 C10.5 -1 7 0.8 1.6 0.6 Z"/><path class="bfw" d="M1.4 1 C4 0.8 8 1.6 7.6 4.4 C7.2 6.8 3.4 6.4 1.8 3.6 Z"/><circle class="bfw-spot" cx="5.4" cy="-3" r="1.05"/><circle class="bfw-spot" cx="7.4" cy="-1.8" r="0.8"/></g><g class="bfw-side" transform="scale(-1 1)"><path class="bfw" d="M1.2 -0.5 C3 -5.5 8 -6.5 9.5 -3.5 C10.5 -1 7 0.8 1.6 0.6 Z"/><path class="bfw" d="M1.4 1 C4 0.8 8 1.6 7.6 4.4 C7.2 6.8 3.4 6.4 1.8 3.6 Z"/><circle class="bfw-spot" cx="5.4" cy="-3" r="1.05"/><circle class="bfw-spot" cx="7.4" cy="-1.8" r="0.8"/></g><ellipse class="bf-body" cx="0" cy="0.8" rx="1.1" ry="3.1"/><circle class="bf-body" cx="0" cy="-2.8" r="1.35"/><path class="bf-ant" d="M-0.6 -3.8 Q-2.2 -6 -3.8 -6.6"/><circle class="bf-body" cx="-4" cy="-6.8" r="0.95"/><path class="bf-ant" d="M0.6 -3.8 Q2.2 -6 3.8 -6.6"/><circle class="bf-body" cx="4" cy="-6.8" r="0.95"/></g></g></g></g></g>' +
          '<g transform="translate(425 178)"><g class="bf-home"><g class="wander-b"><g class="butterfly bf-blue"><g transform="scale(1.5)"><g class="bfw-side"><path class="bfw" d="M1.2 -0.5 C3 -5.5 8 -6.5 9.5 -3.5 C10.5 -1 7 0.8 1.6 0.6 Z"/><path class="bfw" d="M1.4 1 C4 0.8 8 1.6 7.6 4.4 C7.2 6.8 3.4 6.4 1.8 3.6 Z"/><circle class="bfw-spot" cx="5.4" cy="-3" r="1.05"/><circle class="bfw-spot" cx="7.4" cy="-1.8" r="0.8"/></g><g class="bfw-side" transform="scale(-1 1)"><path class="bfw" d="M1.2 -0.5 C3 -5.5 8 -6.5 9.5 -3.5 C10.5 -1 7 0.8 1.6 0.6 Z"/><path class="bfw" d="M1.4 1 C4 0.8 8 1.6 7.6 4.4 C7.2 6.8 3.4 6.4 1.8 3.6 Z"/><circle class="bfw-spot" cx="5.4" cy="-3" r="1.05"/><circle class="bfw-spot" cx="7.4" cy="-1.8" r="0.8"/></g><ellipse class="bf-body" cx="0" cy="0.8" rx="1.1" ry="3.1"/><circle class="bf-body" cx="0" cy="-2.8" r="1.35"/><path class="bf-ant" d="M-0.6 -3.8 Q-2.2 -6 -3.8 -6.6"/><circle class="bf-body" cx="-4" cy="-6.8" r="0.95"/><path class="bf-ant" d="M0.6 -3.8 Q2.2 -6 3.8 -6.6"/><circle class="bf-body" cx="4" cy="-6.8" r="0.95"/></g></g></g></g></g>' +
          '<g transform="translate(765 170)"><g class="bf-home"><g class="wander-c"><g class="butterfly bf-white"><g transform="scale(1.5)"><g class="bfw-side"><path class="bfw" d="M1.2 -0.5 C3 -5.5 8 -6.5 9.5 -3.5 C10.5 -1 7 0.8 1.6 0.6 Z"/><path class="bfw" d="M1.4 1 C4 0.8 8 1.6 7.6 4.4 C7.2 6.8 3.4 6.4 1.8 3.6 Z"/><circle class="bfw-spot" cx="5.4" cy="-3" r="1.05"/><circle class="bfw-spot" cx="7.4" cy="-1.8" r="0.8"/></g><g class="bfw-side" transform="scale(-1 1)"><path class="bfw" d="M1.2 -0.5 C3 -5.5 8 -6.5 9.5 -3.5 C10.5 -1 7 0.8 1.6 0.6 Z"/><path class="bfw" d="M1.4 1 C4 0.8 8 1.6 7.6 4.4 C7.2 6.8 3.4 6.4 1.8 3.6 Z"/><circle class="bfw-spot" cx="5.4" cy="-3" r="1.05"/><circle class="bfw-spot" cx="7.4" cy="-1.8" r="0.8"/></g><ellipse class="bf-body" cx="0" cy="0.8" rx="1.1" ry="3.1"/><circle class="bf-body" cx="0" cy="-2.8" r="1.35"/><path class="bf-ant" d="M-0.6 -3.8 Q-2.2 -6 -3.8 -6.6"/><circle class="bf-body" cx="-4" cy="-6.8" r="0.95"/><path class="bf-ant" d="M0.6 -3.8 Q2.2 -6 3.8 -6.6"/><circle class="bf-body" cx="4" cy="-6.8" r="0.95"/></g></g></g></g></g>' +
          '</g>' +
          '</g>' +
          '<g class="birds">' +
            '<g class="eagle-glide"><g class="eagle-bob"><path class="eagle-shape" d="M-17 0 Q-7 -7 0 -2 Q7 -7 17 0 Q8 2.5 0 1.5 Q-8 2.5 -17 0 Z"/></g></g>' +
            '<path class="bird-stroke" d="M292 62 Q297.5 56.5 303 62 Q308.5 56.5 314 62"/>' +
            '<path class="bird-stroke" d="M346 46 Q350.6 41.8 355.2 46 Q359.8 41.8 364.4 46"/>' +
            '<path class="bird-stroke" d="M254 50 Q258 46.4 262 50 Q266 46.4 270 50"/>' +
          '</g>' +
          '<use href="#cloud" class="clouduse cu1" x="150" y="46"/>' +
          '<use href="#cloud" class="clouduse cu2" x="560" y="86"/>' +
          '<use href="#cloud" class="clouduse cu3" x="770" y="30"/>' +
        '</svg>' +
        (isNight ? '<div class="scene-stars"></div>' : '') +
        '<div class="scene-fog-layer" aria-hidden="true"></div>' +
        '<canvas class="scene-rain-canvas" aria-hidden="true"></canvas>' +
        '<div class="scene-snow-layer" aria-hidden="true"></div>' +
        '<div class="scene-flash" aria-hidden="true"></div>' +
        '<div class="scene-bolt-layer" aria-hidden="true"></div>' +
        '<div class="scene-orb ' + (isNight ? 'scene-moon' : 'scene-sun') + '" style="left:' + orbLeft + '%;bottom:' + orbBottom + '%"></div>' +
        '<div class="scene-veil"></div>';
      const live = timeline.some((b) => b.status === 'in_progress');
      let html = '<div class="card day-card today-hero" id="today-hero" data-phase="' + esc(tod.phase) + '">';
      html += '<div class="day-scene" data-weather="' + esc(wxKind) + '" data-intensity="' + wxIntensity + '" data-wind="' + windKmh + '" style="--wind-factor:' + windFactor + ';--rain-dx:' + rainDx + 'px" role="img" aria-label="' + R.attr(tod.label + ', ' + (w ? w.label : place)) + '">';
      html += scene;
      html += '<div class="scene-overlay">' +
        '<div class="scene-left">' +
          '<div class="scene-clock">' + esc(clockDisplay(now)) + (live ? '<span class="live-badge"><span class="live-pulse"></span>Live</span>' : '') + '</div>' +
          '<div class="scene-phase">' + R.icon(tod.icon) + ' ' + esc(tod.label) + '<span class="scene-tone">' + esc(tod.tone) + '</span></div>' +
        '</div>' +
        '<div class="scene-right">' +
          (w
            ? '<div class="scene-temp">' + R.number(w.temp) + '°</div>' +
              '<div class="scene-cond">' + R.icon(w.icon) + ' ' + esc(w.label) + '</div>' +
              '<div class="scene-place">' + R.icon('map-pin') + ' ' + esc(place) + '</div>'
            : '<div class="scene-place" style="margin-top:auto">' + R.icon('map-pin') + ' ' + esc(place) + '</div>') +
        '</div>' +
      '</div>';
      html += '</div>';
      html += '<div class="day-info day-info-tiles">' + info.map((row) =>
        '<button type="button" class="day-tile tile-' + esc(row.tone) + '" data-tile="' + esc(row.key || '') + '" @click="todayTile(\'' + R.esc(row.key || '') + '\')">' +
          '<span class="day-tile-ico">' + R.icon(row.icon) + '</span>' +
          '<div class="day-tile-body"><div class="day-info-label">' + esc(row.label) + '</div>' +
          '<div class="day-info-value">' + row.value + '</div></div>' +
          R.icon('arrow-up-right') +
        '</button>').join('') + '</div>';
      html += '</div>';
      return html;
    },

    renderSuggestions(ctx, page) {
      const t = page.today || {};
      const timeline = t.timeline || [];
      const dr = t.dailyReports || { missing: 0, draft: 0, children: [] };
      const gate = t.gateScans || [];
      const unverified = t.unverifiedDropoffs || [];
      const unmarked = (t.unmarkedIds || []).length;
      const focus = t.focusChildren || [];
      const tasksDue = ((t.unfinished || {}).tasksDueToday) || 0;

      const suggestions = [];
      if (gate.length) suggestions.push({ icon: 'door-open', tone: 'sun', text: R.number(gate.length) + (gate.length === 1 ? ' collector is' : ' collectors are') + ' waiting at the gate', foot: gate.slice(0, 2).map((g) => g.collectorName + ' for ' + g.childFirst).join(' · ') + (gate.length > 2 ? '…' : ''), href: '#/app/learner-attendance', action: 'Release', mins: 1 });
      if (unverified.length) suggestions.push({ icon: 'user-plus', tone: 'clay', text: 'Verify ' + R.number(unverified.length) + ' unverified drop-off' + (unverified.length === 1 ? '' : 's'), foot: unverified.map((d) => d.childFirst + ' with ' + d.broughtByName).join(' · '), href: '#/app/learner-attendance', action: 'Fix', mins: 2 });
      if (unmarked) suggestions.push({ icon: 'clipboard-check', tone: 'sun', text: 'Finish marking the register', foot: R.number(unmarked) + (unmarked === 1 ? ' child' : ' children') + ' not marked yet', href: '#/app/learner-attendance?unmarked=1', action: 'Open register', mins: 3 });
      if (dr.missing) suggestions.push({ icon: 'file-text', tone: 'clay', text: 'Write ' + R.number(dr.missing) + ' daily report' + (dr.missing === 1 ? '' : 's'), foot: 'Guardians are waiting for today’s news', go: 'today-wrapup', action: 'Wrap up', mins: 5 });
      else if (dr.draft) suggestions.push({ icon: 'send', tone: 'sun', text: 'Share ' + R.number(dr.draft) + ' draft report' + (dr.draft === 1 ? '' : 's'), foot: 'Drafts don’t reach guardians until shared', go: 'today-wrapup', action: 'Wrap up', mins: 5 });
      if (focus.length) suggestions.push({ icon: 'eye', tone: 'sky', text: 'Capture a moment for ' + esc(focus[0].firstName || focus[0].name), foot: 'No fresh observation in a while', click: 'openNamedModal(\'quickMomentFor\',\'' + R.attr(focus[0].id) + '\')', action: 'Quick moment', mins: 2 });
      if (tasksDue) suggestions.push({ icon: 'list-checks', tone: 'clay', text: 'Complete ' + R.number(tasksDue) + (tasksDue === 1 ? ' task' : ' tasks') + ' due today', foot: 'Due by end of day', href: '#/app/tasks', action: 'Open tasks', mins: 5 });
      if (!timeline.length && (page.teachingPerms || t.expected)) suggestions.push({ icon: 'calendar-days', tone: 'sky', text: 'Nothing is scheduled yet today', foot: 'Plan the day so the team knows what’s next', href: '#/app/calendar', action: 'Plan the day', mins: 5 });

      const saved = suggestionState();
      const visible = suggestions.filter((s) => saved[suggestionKey(s.text)] !== 'done').slice(0, 5);
      if (!visible.length) {
        if (!(t.expected || page.teachingPerms)) return '';
        return '<div class="card glass section today-suggest anim-in" id="today-suggestions"><div class="row" style="gap:10px;align-items:center;padding:6px 2px">' +
          '<span class="suggest-ico suggest-ok">' + R.icon('check-circle') + '</span>' +
          '<div class="suggest-copy"><div class="strong" style="font-size:0.9rem">All caught up</div><div class="muted small">Nothing needs your attention right now, nice work.</div></div></div></div>';
      }

      return '<div class="card glass section today-suggest anim-in" id="today-suggestions"><div class="card-head"><h3>' + R.icon('sparkles') + ' Suggested next steps</h3><span class="muted small">Picked up from today’s register, reports and tasks</span></div>' +
        '<div class="stack" style="gap:8px">' + visible.map((s) => {
          const key = suggestionKey(s.text);
          const snoozed = saved[key] === 'snoozed';
          return '<div class="suggest-row' + (snoozed ? ' is-snoozed' : '') + '" data-suggest-key="' + R.attr(key) + '">' +
            '<span class="suggest-ico suggest-' + esc(s.tone) + '">' + R.icon(s.icon) + '</span>' +
            '<div class="suggest-copy"><div class="strong" style="font-size:0.9rem' + (snoozed ? ';text-decoration:line-through;opacity:.65' : '') + '">' + esc(s.text) + '</div>' +
              (s.foot ? '<div class="muted small">' + esc(s.foot) + '</div>' : '') + '</div>' +
            (s.mins ? '<span class="suggest-mins">' + R.icon('clock') + ' ≈ ' + s.mins + ' min</span>' : '') +
            (s.href
              ? '<a class="btn btn-sm btn-secondary" href="' + R.attr(s.href) + '">' + esc(s.action) + ' ' + R.icon('arrow-right') + '</a>'
              : (s.go
                ? '<button class="btn btn-sm btn-secondary" @click="scrollToTodayBlock(\'' + R.attr(s.go) + '\')">' + esc(s.action) + ' ' + R.icon('arrow-down') + '</button>'
                : '<button class="btn btn-sm btn-secondary" @click="' + R.attr(s.click) + '">' + esc(s.action) + '</button>')) +
            '<button type="button" class="btn btn-ghost btn-icon btn-sm suggest-done" title="Mark done" aria-label="Mark done: ' + R.attr(s.text) + '" @click="todaySuggestDone(\'' + R.attr(key) + '\')">' + R.icon('check') + '</button>' +
            '<button type="button" class="btn btn-ghost btn-icon btn-sm suggest-snooze" title="' + (snoozed ? 'Bring back' : 'Snooze for this session') + '" aria-label="' + (snoozed ? 'Bring back' : 'Snooze') + ': ' + R.attr(s.text) + '" @click="todaySuggestSnooze(\'' + R.attr(key) + '\')">' + R.icon(snoozed ? 'rotate-ccw' : 'clock-3') + '</button>' +
          '</div>';
        }).join('') + '</div></div>';
    },

    renderDashboard(ctx, page) {
      const d = page.dashboard || {};
      const finance = d.finance || {};
      const attendance = d.attendance || {};
      const learners = d.learners || {};
      const alerts = d.alerts || [];
      const tasks = (page.tasks || []).slice(0, 6);
      const upcoming = (d.upcoming || page.calendarToday || []).filter((e) => {
        if (e.status === 'completed' || e.status === 'cancelled') return false;
        const start = e.starts_at ? new Date(e.starts_at).getTime() : 0;
        return !start || start >= Date.now() - 3600000;
      });
      const notifications = page.notifications || [];
      const trendRows = d.attendanceTrend || [];
      const latestTrend = trendRows.length ? String(trendRows[trendRows.length - 1].attendance_date).slice(0, 10) : '';
      const noTodayData = Boolean(latestTrend && latestTrend < String(page.date || R.today()));

      let html = '';
      if (alerts.length) {
        html += '<div class="stack section">' + alerts.map((a) => {
          let link = a.link || '';
          if (link.indexOf('learner-attendance') !== -1 && link.indexOf('unmarked') === -1) link += (link.includes('?') ? '&' : '?') + 'unmarked=1';
          return '<div class="alert ' + (a.severity === 'critical' || a.severity === 'warning' ? 'alert-warn' : 'alert-info') + '">' + R.icon('info') + '<span>' + esc(a.message) + '</span>' + (link ? '<a class="btn btn-sm btn-ghost row-end" href="' + R.attr(link) + '">Open</a>' : '') + '</div>';
        }).join('') + '</div>';
      }

      html += '<div class="grid grid-4 section" id="today-dashboard">' +
        R.statCard({ label: 'Enrolled learners', value: R.number(learners.enrolled), icon: 'users', href: '#/app/learners', foot: learners.waitlisted ? learners.waitlisted + ' waitlisted' : 'All places confirmed' }) +
        R.statCard({ label: 'Attendance today', value: attendance.marked ? R.percent(attendance.rate) : ', ', icon: 'calendar-check', tone: 'sky', href: '#/app/learner-attendance', foot: attendance.marked ? ((attendance.present || 0) + ' present · ' + (attendance.absent || 0) + ' absent') : 'Awaiting register, no data yet' }) +
        R.statCard({ label: 'Outstanding fees', value: R.money(finance.outstanding), icon: 'wallet', tone: 'clay', href: '#/app/finance', foot: 'Collected today ' + R.money(finance.collected) }) +
        R.statCard({ label: 'Open incidents', value: R.number((d.incidents || {}).total), icon: 'shield-alert', tone: (d.incidents || {}).total ? 'danger' : 'green', href: '#/app/safety', foot: 'Health and safety register' }) +
        '</div>';

      html += '<div class="chart-grid section">' +
        chartCard({ id: 'attendance-trend', title: R.icon('trending-up') + ' Attendance · last 14 days', height: 240, hint: 'Click the chart to open the register', href: '#/app/learner-attendance?unmarked=1', action: 'Open register', delay: 1, sub: noTodayData ? 'No attendance recorded today yet, the open gap marks today.' : 'Daily present and marked counts.' }) +
        chartCard({ id: 'revenue-chart', title: R.icon('wallet') + ' Revenue & collections', height: 240, hint: 'Click the chart to open finance', href: '#/app/finance', action: 'Finance', delay: 2 }) +
        '</div>';
      html += '<div class="grid grid-2 section today-dash-grid">' +
        R.card('Tasks needing attention', tasks.length ? '<div class="stack">' + tasks.map((t) => '<div class="row" style="gap:10px;align-items:flex-start"><span class="badge ' + R.priorityTone(t.priority) + '">' + esc(t.priority) + '</span><div style="flex:1;min-width:0"><div class="strong" style="font-size:0.88rem">' + esc(t.title) + '</div><div class="muted small">' + esc(t.assignee_name || 'Unassigned') + ' · due ' + R.date(t.due_at) + '</div></div><button class="btn btn-sm btn-secondary" @click="actUndoable(\'PATCH\',\'/tasks/' + R.attr(t.id) + '\',{status:\'done\'},{successMessage:\'Task completed\'},{status:\'' + R.attr(t.status) + '\'})">Done</button></div>').join('') + '</div>' : R.emptyState('No open tasks', 'Everything assigned is complete.', '', 'check-circle'), '<a class="btn btn-sm btn-ghost" href="#/app/tasks">All tasks ' + R.icon('arrow-right') + '</a>') +
        R.card('Coming up', upcoming.length ? '<div class="timeline">' + upcoming.map((event) => '<div class="timeline-item"><div class="t-time">' + esc(upcomingWhen(event, page)) + ' · ' + esc(event.classroom_name || '') + '</div><div class="t-title">' + esc(event.title) + '</div><div class="t-body">' + esc(R.titleCase(event.status || 'scheduled')) + '</div></div>').join('') + '</div>' : R.emptyState('Nothing coming up', 'The rest of the day is clear, nothing needs to start.', '<a class="btn btn-sm btn-secondary" href="#/app/calendar">Open calendar</a>', 'calendar'), '<a class="btn btn-sm btn-ghost" href="#/app/calendar">Calendar ' + R.icon('arrow-right') + '</a>') +
        R.card('At a glance', '<div class="kpi-list">' +
          '<div class="kpi-row"><span class="kpi-label">Staff on record</span><span class="kpi-value">' + R.number((d.staff || {}).total) + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Applications in progress</span><span class="kpi-value">' + R.number((d.applications || {}).total) + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Published observations</span><span class="kpi-value">' + R.number((d.observations || {}).total) + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Unread notifications</span><span class="kpi-value">' + R.number(ctx.unread) + '</span></div>' +
          '</div>') +
        R.card('Latest notifications', notifications.length ? '<ul class="list-clean">' + notifications.map((n) => '<li><span class="dot ' + (n.read_at ? 'muted' : '') + '"></span><div style="flex:1"><div class="strong" style="font-size:0.86rem">' + esc(n.title) + '</div><div class="muted small">' + esc(R.truncate(n.body, 90)) + '</div><div class="muted" style="font-size:0.72rem">' + R.relative(n.created_at) + '</div></div></li>').join('') + '</ul>' : R.emptyState('All caught up', 'No notifications right now.', '', 'bell'), '<a class="btn btn-sm btn-ghost" href="#/app/communications">Open ' + R.icon('arrow-right') + '</a>') +
        '</div>';
      return html;
    },

    renderPeopleStrip(ctx, page) {
      const t = page.today || {};
      const absentees = t.absentees || [];
      const unverified = t.unverifiedDropoffs || [];
      const gate = t.gateScans || [];
      const expected = t.expected || 0;
      return '<div class="card glass today-strip section anim-in" id="today-register">' +
        '<div class="today-strip-stats">' +
          statPill('Present', R.number(t.present || 0) + ' / ' + R.number(expected), 'user-check') +
          statPill('Absent', R.number(absentees.length), 'user-x') +
          statPill('Unmarked', R.number((t.unmarkedIds || []).length), 'help-circle') +
          (gate.length ? statPill('Gate releases', R.number(gate.length), 'door-open') : '') +
          (unverified.length ? statPill('Unverified drop-offs', R.number(unverified.length), 'alert-triangle') : '') +
        '</div>' +
        '<div class="today-strip-links row" style="gap:8px;flex-wrap:wrap;margin-top:10px">' +
          '<a class="btn btn-sm btn-secondary" href="#/app/learner-attendance">' + R.icon('clipboard-check') + ' Register & gate</a>' +
          '<a class="btn btn-sm btn-secondary" href="#/app/calendar">' + R.icon('calendar-days') + ' Full calendar</a>' +
          '<a class="btn btn-sm btn-secondary" href="#/app/modules">' + R.icon('blocks') + ' Modules</a>' +
        '</div>' +
        (absentees.length ? '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><span class="muted small">Away today:</span>' +
          absentees.map((a) => '<span class="badge badge-danger">' + esc(a.name) + (a.reason ? ' · ' + esc(R.truncate(a.reason, 30)) : '') + '</span>').join('') + '</div>' : '') +
        (unverified.length ? '<div class="alert alert-sun" style="margin:12px 0 0;align-items:center">' + R.icon('user-plus') +
          '<div style="flex:1"><strong>Who brought these?</strong><div class="muted small">' + unverified.map((d) => '<strong>' + esc(d.childFirst) + '</strong>, ' + esc(d.broughtByName)).join(' · ') + '</div></div>' +
          '<a class="btn btn-sm btn-secondary" href="#/app/learner-attendance">Fix on register</a></div>' : '') +
        (gate.length ? '<div class="alert alert-info" style="margin:12px 0 0;align-items:center">' + R.icon('door-open') +
          '<div style="flex:1"><strong>' + R.number(gate.length) + ' waiting for release</strong><div class="muted small">' +
          gate.slice(0,3).map((g) => esc(g.collectorName) + ' for ' + esc(g.childFirst)).join(' · ') + (gate.length > 3 ? '…' : '') + '</div></div>' +
          '<a class="btn btn-sm btn-primary" href="#/app/learner-attendance">Release</a></div>' : '') +
        '</div>';
    },

    renderInsights(ctx, page) {
      const t = page.today || {};
      const timeline = t.timeline || [];
      const rings = t.rings || {};
      const dr = t.dailyReports || { presentCount: 0, missing: 0, draft: 0 };
      const doneBlocks = timeline.filter((b) => b.status === 'completed').length;
      const moments = t.moments || { children: [], streak: 0 };
      const momentsDone = (moments.children || []).filter((c) => c.done).length;
      if (!(t.expected || 0) && !page.teachingPerms && !timeline.length) return '';
      const present = Number(t.present || 0);
      const expected = Number(t.expected || 0);
      const registerPct = expected ? Math.min(100, Math.round((present / expected) * 100)) : Number(t.registerPct || 0);
      return '<div class="section today-insights" id="today-insights"><div class="chart-grid chart-grid-3">' +
        '<div class="card glass chart-card ring-card anim-in anim-delay-1"><div class="card-head"><h3>' + R.icon('sun') + ' Classroom now</h3><span class="muted small">' + esc(R.date(page.date)) + '</span></div>' +
          '<div class="ring-row">' +
            '<div class="ring" data-ring="' + R.attr(String(registerPct)) + '" style="--ring-size:118px;--ring-colour:var(--reel-green-500)">' +
              '<div class="ring-hole"><span class="ring-value">0%</span></div>' +
            '</div>' +
            '<div class="ring-side kpi-list">' +
              '<div class="kpi-row"><span class="kpi-label">Present</span><span class="kpi-value">' + R.number(present) + '</span></div>' +
              '<div class="kpi-row"><span class="kpi-label">Expected</span><span class="kpi-value">' + R.number(expected) + '</span></div>' +
              '<div class="kpi-row"><span class="kpi-label">Recorded</span><span class="kpi-value">' + R.percent(t.registerPct || 0) + '</span></div>' +
            '</div>' +
          '</div>' +
          '<div class="chart-hint">' + R.icon('clipboard-check') + '<span><a href="#/app/learner-attendance?unmarked=1">Finish the register →</a></span></div>' +
        '</div>' +
        chartCard({ id: 'today-progress', title: R.icon('activity') + ' Progress snapshot', height: 168, hint: 'Click a bar: register, assessments or reports', href: '#/app/assessments', action: 'Assessments', delay: 2, sub: 'Register today · observations and reports ' + esc(rings.label || 'this month') }) +
        chartCard({ id: 'today-blocks', title: R.icon('pie-chart') + ' Blocks & moments', height: 168, hint: 'Click the chart to open the calendar', href: '#/app/calendar', action: 'Calendar', delay: 3, sub: 'Blocks completed: ' + R.number(doneBlocks) + ' / ' + R.number(timeline.length) + ' · moments this week: ' + R.number(momentsDone) + ' of ' + R.number((moments.children || []).length) + (moments.streak ? ' · ' + R.number(moments.streak) + ' wk streak' : '') }) +
        '</div></div>';
    },

    renderFocus(ctx, page) {
      const focus = ((page.today || {}).focusChildren) || [];
      if (!focus.length) return '';
      return '<div class="card glass section anim-in" id="today-focus"><div class="card-head"><h3>' + R.icon('eye') + ' Observe today</h3><span class="muted small">Children who could use a fresh observation</span></div>' +
        '<div class="stack">' + focus.map((c) => '<div class="row" style="gap:10px;justify-content:space-between;padding:8px 10px;background:var(--surface-2);border-radius:12px">' +
          '<div class="row" style="gap:10px;min-width:0">' + R.avatar(c, c.name, { size: 'xs', href: '#/app/learners/' + R.attr(c.id), tip: c.name + ' · ' + (c.lastObservation ? 'last observed ' + R.date(c.lastObservation) : 'no observation yet') }) +
          '<div style="min-width:0"><div class="strong" style="font-size:0.88rem">' + esc(c.name) + '</div><div class="muted small">' + esc(c.classroom || 'Classroom') + (c.lastObservation ? ' · last ' + R.date(c.lastObservation) : ' · no observation yet') + '</div></div></div>' +
          '<div class="btn-group"><button class="btn btn-sm btn-secondary" @click="openNamedModal(\'quickMomentFor\',\'' + R.attr(c.id) + '\')">' + R.icon('camera') + ' Moment</button>' +
          '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'observationFor\',\'' + R.attr(c.id) + '\')">' + R.icon('plus') + ' Observe</button></div></div>').join('') + '</div></div>';
    },

    /** The next activities after today, so "nothing left today" is not a dead end. */
    renderUpcoming(page) {
      const rows = (((page || {}).today || {}).upcoming || []).slice(0, 3);
      if (!rows.length) return '';
      return '<div class="card glass section today-upcoming anim-in" id="today-upcoming">' +
        '<div class="card-head"><h3>' + R.icon('calendar-clock') + ' Coming up after today</h3>' +
          '<span class="muted small">Next 14 days</span></div>' +
        '<div class="stack">' + rows.map((u) => {
          const when = R.date(u.startsAt) + ' · ' + time(u.startsAt) + (u.endsAt ? ' – ' + time(u.endsAt) : '');
          return '<div class="row" style="gap:10px;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--surface-2);border-radius:12px">' +
            '<div style="min-width:0"><div class="strong" style="font-size:.9rem">' + esc(u.title) + '</div>' +
              '<div class="muted small">' + esc(when) + (u.classroom ? ' · ' + esc(u.classroom) : '') +
              (u.activityTitle ? ' · ' + esc(R.truncate(u.activityTitle, 40)) : '') + '</div></div>' +
            '<a class="btn btn-sm btn-ghost" href="#/app/calendar">' + R.icon('calendar-days') + ' Calendar ' + R.icon('arrow-right') + '</a></div>';
        }).join('') + '</div></div>';
    },

    renderUpNext(ctx, page, next) {
      if (!next) {
        const soon = (((page || {}).today || {}).upcoming || [])[0];
        if (!soon) return '';
        return '<div class="card glass today-next section anim-in" id="today-upnext"><div class="row next-row" style="justify-content:space-between;gap:14px;align-items:center">' +
          '<div class="row" style="gap:12px;align-items:center;min-width:0"><span class="next-ico">' + R.icon('calendar-clock') + '</span>' +
            '<div style="min-width:0"><div class="muted small" style="text-transform:uppercase;letter-spacing:.1em;font-weight:700;color:var(--reel-sky-700)">Nothing more today</div>' +
              '<div class="strong" style="font-size:1.02rem;margin:1px 0">' + esc(soon.title) + '</div>' +
              '<div class="muted small">' + esc(R.date(soon.startsAt)) + ' at ' + esc(time(soon.startsAt)) + (soon.classroom ? ' · ' + esc(soon.classroom) : '') + '</div></div></div>' +
          '<a class="btn btn-sm btn-secondary" href="#/app/calendar">' + R.icon('calendar-days') + ' View on calendar</a></div></div>';
      }
      const nowMs = new Date(page.nowIso || Date.now()).getTime();
      const mins = Math.round((new Date(next.startsAt).getTime() - nowMs) / 60000);
      let nudge = '';
      if (next.status === 'in_progress') nudge = 'In progress now, keep the guide handy.';
      else if (mins <= 0) nudge = 'It’s time, start this block when you’re ready.';
      else if (mins <= 10) nudge = 'Starting in ' + mins + ' min, time for a smooth transition.';
      else nudge = 'Up next at ' + time(next.startsAt) + '.';
      const nextMod = next.module || null;
      const nextPosition = next.position || null;
      const nextSteps = (next.guide && next.guide.stepCount) || null;
      const nextResume = nextPosition && nextPosition.step_index > 0 && nextSteps && nextPosition.step_index < nextSteps
        ? 'Step ' + (nextPosition.step_index + 1) + ' of ' + nextSteps + ', Resume'
        : (nextPosition && nextPosition.completed_at ? 'Taught ✓' : null);
      return '<div class="card glass today-next section anim-in pulse-now" id="today-upnext" style="border-left:4px solid var(--reel-green-500)"><div class="row next-row" style="justify-content:space-between;gap:14px;align-items:center">' +
        '<div class="row" style="gap:12px;align-items:center;min-width:0"><span class="next-ico" aria-hidden="true">' + R.icon('sparkles') + '</span>' +
        '<div style="min-width:0"><div class="muted small" style="text-transform:uppercase;letter-spacing:0.1em;font-weight:700;color:var(--reel-green-700)">Up next</div><div class="strong" style="font-size:1.06rem;margin:1px 0">' + esc(next.title) + '</div>' +
        '<div class="muted small">' + esc(nudge) + (next.classroom ? ' · ' + esc(next.classroom) : '') + (nextMod && nextMod.title ? ' · ' + esc(nextMod.title) : '') + '</div></div></div>' +
        '<div class="btn-group next-actions">' +
          '<button class="btn btn-sm btn-primary" @click="openLesson(\'' + R.attr(next.id) + '\')">' + R.icon('presentation') + ' Open lesson workspace</button>' +
          (next.lessonPlanId ? '<button class="btn btn-sm btn-ghost" @click="openGuide(\'' + R.attr(next.lessonPlanId) + '\')">' + R.icon('book-open') + ' ' + (nextResume || 'Guide only') + '</button>' : '') +
          (nextMod && nextMod.id ? '<button class="btn btn-sm btn-ghost" @click="downloadExport(\'/learning-modules/' + R.attr(nextMod.id) + '/teacher-guide\')">' + R.icon('file-down') + ' Teacher guide</button>' : '') +
          (next.status === 'scheduled' ? '<button class="btn btn-sm btn-primary" @click="act(\'POST\',\'/curriculum/calendar/events/' + R.attr(next.id) + '/start\',{},{successMessage:\'Block started, enjoy teaching.\'})">' + R.icon('play') + ' Start</button>' : '') +
          (next.status === 'in_progress' ? '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'completeBlock\',\'' + R.attr(next.id) + '\')">' + R.icon('check') + ' Complete</button>' : '') +
        '</div></div></div>';
    },

    /**
     * Today's blocks as an Orbit Deck 3D carousel: the block that needs the
     * room is in the centre, its neighbours lean back in perspective. Every
     * badge, dot and border is the honest temporal state (see temporalState), 
     * never "upcoming" for a window that already passed, never "Live" for a
     * block nobody started. Arrows, dots, arrow keys and horizontal drag all
     * move the deck; side cards are clickable to travel.
     */
    renderTimeline(ctx, page, timeline, nextIdx, nowMs) {
      // Completed blocks don't belong in the working timeline, they live on in
      // Wrap up the day. Everything still on your plate (or late for it) does.
      const deckBlocks = timeline.filter((b) => b.status !== 'completed');
      const done = timeline.length - deckBlocks.length;
      const hasBlocks = deckBlocks.length > 0;
      const nextBlock = nextIdx >= 0 && timeline[nextIdx] ? timeline[nextIdx] : null;
      const nextIdxDeck = nextBlock ? deckBlocks.findIndex((b) => b.id === nextBlock.id) : -1;
      let html = '<section class="section deck-section" id="today-schedule" aria-label="Today’s timeline">' +
        '<div class="deck-head">' +
          '<h2>Today’s timeline</h2>' +
          '<span class="deck-summary">' + (hasBlocks ? (R.number(deckBlocks.length) + ' to go' + (done ? ' · ' + R.number(done) + ' done' : '')) : (done ? R.number(done) + ' done, nothing left today' : 'Nothing scheduled today')) + '</span>' +
          '<div class="deck-head-actions">' +
            (hasBlocks
              ? '<button class="btn btn-sm btn-ghost deck-recenter" type="button" data-deck-recenter title="Jump back to the block that needs you right now">' + R.icon('locate-fixed') + ' Back to now</button>' +
                (done ? '<button class="btn btn-sm btn-ghost" type="button" @click="toggleTodayCompleted()">' + R.icon('check-circle') + ' Completed (' + R.number(done) + ')</button>' : '') +
                '<button class="deck-arrow" type="button" data-deck-prev aria-label="Previous block">' + R.icon('chevron-left') + '</button>' +
                '<span class="deck-count" id="deck-count"></span>' +
                '<button class="deck-arrow" type="button" data-deck-next aria-label="Next block">' + R.icon('chevron-right') + '</button>'
              : '') +
          '</div>' +
        '</div>';
      if (!timeline.length) {
        html += R.emptyState('No blocks scheduled for today', 'Plan your day from the calendar, link lesson plans and activities so everything shows up here, ready to teach.',
          '<a class="btn btn-primary" href="#/app/calendar">' + R.icon('calendar-plus') + ' Schedule the day</a>', 'calendar-days');
        html += '</section>';
        return html;
      }
      if (!hasBlocks) {
        const evTotal = timeline.reduce((n, b) => n + (((b.momentsCaptured || {}).total) || 0), 0);
        const evDone = timeline.reduce((n, b) => n + (((b.momentsCaptured || {}).captured) || 0), 0);
        const soon = (((page || {}).today || {}).upcoming || [])[0];
        html += '<div class="card glass section today-deck-empty" id="today-deck-empty">' +
          '<div class="deck-empty-top">' + R.icon('check-circle') +
            '<div><div class="strong">All blocks complete</div><div class="muted small">' + R.number(done) + ' of ' + R.number(timeline.length) + ' blocks · ' +
              R.number(evDone) + ' of ' + R.number(evTotal) + ' moments captured</div>' +
              (soon ? '<div class="deck-next-hint">Next: ' + esc(soon.title) + ' · ' + esc(R.date(soon.startsAt)) + ' at ' + esc(time(soon.startsAt)) + '</div>' : '') +
            '</div></div>' +
          '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px">' +
            '<button class="btn btn-sm btn-primary" @click="scrollToTodayBlock(\'today-wrapup\')">' + R.icon('sunset') + ' Wrap up the day</button>' +
            '<button type="button" class="btn btn-sm btn-ghost" @click="toggleTodayDeckDetails()">Show completed blocks</button>' +
          '</div>' +
          '<div class="deck-details" hidden><ol class="deck-print">' + timeline.map((b) =>
            '<li><strong>' + esc(time(b.startsAt)) + '</strong>, ' + esc(b.title) + ' (Completed)' + (b.classroom ? ' · ' + esc(b.classroom) : '') +
              ' <button type="button" class="btn btn-sm btn-ghost" @click="openLesson(\'' + R.attr(b.id) + '\')">' + R.icon('presentation') + ' Reopen lesson</button></li>').join('') + '</ol></div>' +
        '</div></section>';
        return html;
      }
      const saved = Number(ctx.deckSelection);
      const currentIdx = Number.isInteger(saved) && saved >= 0 && saved < deckBlocks.length
        ? saved
        : honestCurrentIndex(deckBlocks, nowMs);
      html += '<div class="deck" id="today-deck">' +
        '<div class="deck-stage" id="deck-stage" tabindex="0" role="group" aria-roledescription="carousel" aria-label="Today’s remaining blocks, drag, use arrow keys, or the dots below" data-current="' + currentIdx + '">';
      deckBlocks.forEach((b, i) => {
        const state = temporalState(b, nowMs);
        const offset = Math.max(-2, Math.min(2, i - currentIdx));
        html += '<article class="deck-card deck-card--' + state + (state === 'missed' ? ' is-missed' : '') + '" tabindex="-1" data-offset="' + offset + '" data-index="' + i + '" role="group" aria-roledescription="slide" aria-label="Block ' + (i + 1) + ' of ' + deckBlocks.length + '"' + (offset === 0 ? '' : ' aria-hidden="true"') + '>' +
          '<div class="deck-scroll">' + this.renderBlock(page, b, { state, isNext: i === nextIdxDeck }) + '</div>' +
        '</article>';
      });
      html += '</div>' +
        '<div class="deck-dots" role="group" aria-label="Jump to a block">';
      deckBlocks.forEach((b, i) => {
        const state = temporalState(b, nowMs);
        html += '<button type="button" class="deck-dot' + (i === currentIdx ? ' is-active' : '') + '" data-deck-dot="' + i + '" data-tone="' + state + '" aria-label="Block ' + (i + 1) + ': ' + esc(b.title) + ', ' + esc(deckStateLabel(state)) + '" aria-current="' + (i === currentIdx ? 'true' : 'false') + '" title="' + esc(time(b.startsAt)) + ', ' + esc(b.title) + ' · ' + esc(deckStateLabel(state)) + '"></button>';
      });
      html += '</div>' +
        '<div class="deck-swipe-hint" aria-hidden="true">' + R.icon('move-horizontal') + ' Swipe to move between blocks</div></div>' +
        // Print view: one honest linear list, no 3D theatre.
        '<ol class="deck-print" aria-label="Today’s remaining blocks (print)">' +
          deckBlocks.map((b) => {
            const state = temporalState(b, nowMs);
            return '<li><strong>' + esc(time(b.startsAt)) + (b.endsAt ? ' – ' + esc(time(b.endsAt)) : '') + '</strong>, ' + esc(b.title) + ' (' + esc(deckStateLabel(state)) + ')' + (b.classroom ? ' · ' + esc(b.classroom) : '') + '</li>';
          }).join('') + '</ol>' +
        (done
          ? '<div class="deck-completed" hidden><div class="muted small">Completed earlier today</div><ol class="deck-print">' +
            timeline.filter((b) => b.status === 'completed').map((b) =>
              '<li><strong>' + esc(time(b.startsAt)) + '</strong>, ' + esc(b.title) + ' (Completed)' + (b.classroom ? ' · ' + esc(b.classroom) : '') +
              ' <button type="button" class="btn btn-sm btn-ghost" @click="openLesson(\'' + R.attr(b.id) + '\')">' + R.icon('presentation') + ' Reopen lesson</button></li>').join('') +
            '</ol></div>'
          : '');
      html += '</section>';
      return html;
    },

    renderBlock(page, b, flags) {
      const isNext = flags && flags.isNext;
      const state = (flags && flags.state) || temporalState(b, Date.now());
      const plan = b.plan;
      const act = b.activity;
      const mod = b.module;
      const part = b.participation || [];
      const learners = participationLearners(page.today || {}, b);
      const absentInScope = learners.filter((l) => !l.present);
      const materials = materialList(act && act.materials);
      const safety = act && act.safetyNotes ? String(act.safetyNotes).trim() : '';
      const position = b.position || null;
      const positionSteps = (b.guide && b.guide.stepCount) || (position ? null : 0);
      const resumedLabel = position && position.step_index > 0 && position.step_index < (positionSteps || Infinity)
        ? 'Step ' + (position.step_index + 1) + ' of ' + (positionSteps || '?') + ', Resume'
        : (position && position.completed_at ? 'Taught ✓' : null);
      const interactive = (b.guide && b.guide.interactive) || null;
      const interactiveCount = b.guide ? Number(b.guide.interactiveCount || 0) : 0;
      const firstInteractiveIndex = b.guide && b.guide.firstInteractiveIndex != null ? Number(b.guide.firstInteractiveIndex) : null;
      const border = state === 'completed' ? 'var(--reel-green-500)' : state === 'live' ? 'var(--reel-sun-500)' : state === 'now' ? 'var(--reel-sun-500)' : state === 'overdue' ? 'var(--reel-warn-500, #c77d2a)' : (isNext && state === 'upcoming' ? 'var(--reel-sky-500)' : 'var(--border-subtle)');
      const bg = state === 'completed' ? 'rgba(58,125,68,0.04)' : (state === 'live' || state === 'now' ? 'rgba(232,154,43,0.06)' : 'var(--surface-1)');

      let h = '<div class="card glass today-block anim-in" data-block="' + R.attr(b.id) + '" style="border-left:4px solid ' + border + ';--block-bg:' + bg + '">';
      h += '<div class="row" style="justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">' +
        '<div style="min-width:0;flex:1">' +
          '<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px">' +
            '<span class="strong">' + esc(time(b.startsAt)) + (b.endsAt ? ' – ' + esc(time(b.endsAt)) : '') + '</span>' +
            '<span class="badge ' + deckStateTone(state) + '">' + esc(deckStateLabel(state)) + '</span>' +
            (isNext && state === 'upcoming' ? '<span class="badge badge-sky">Up next</span>' : '') +
            (state === 'now' ? '<span class="badge badge-sun">Start now</span>' : '') +
          '</div>' +
          '<div class="strong" style="font-size:1.02rem">' + esc(b.title) + '</div>' +
          '<div class="muted small">' + esc(b.classroom || 'Whole centre') + (b.staffName ? ' · ' + esc(b.staffName) : '') + '</div>' +
        '</div>' +
        '<div class="btn-group" style="flex-wrap:wrap">' +
          '<button class="btn btn-sm btn-primary" @click="openLesson(\'' + R.attr(b.id) + '\')" title="Open the full lesson workspace for this activity">' + R.icon('presentation') + ' Teach full lesson</button>' +
          (b.lessonPlanId && interactiveCount > 0 && firstInteractiveIndex != null ? '<button class="btn btn-sm btn-secondary" @click="openGuideInteractive(\'' + R.attr(b.lessonPlanId) + '\',' + firstInteractiveIndex + ')" title="Jump straight to the first interactive slide">' + R.icon('zap') + ' Interactive slides · ' + R.number(interactiveCount) + '</button>' : '') +
          (b.lessonPlanId ? '<button class="btn btn-sm btn-ghost" @click="openGuide(\'' + R.attr(b.lessonPlanId) + '\')">' + R.icon('book-open') + ' ' + (resumedLabel || (b.guide && b.guide.available ? 'Guide only' : 'Guide')) + '</button>' : '') +
          (mod && mod.id ? '<button class="btn btn-sm btn-ghost" @click="downloadExport(\'/learning-modules/' + R.attr(mod.id) + '/teacher-guide\')" title="Download module teacher guide (PDF)">' + R.icon('file-down') + ' Teacher guide</button>' : '') +
          (b.status === 'scheduled' ? '<button class="btn btn-sm btn-secondary" @click="act(\'POST\',\'/curriculum/calendar/events/' + R.attr(b.id) + '/start\',{},{successMessage:\'Block started, enjoy teaching.\'})">' + R.icon('play') + ' ' + (state === 'missed' ? 'Start late' : state === 'now' ? 'Start now' : 'Start') + '</button>' : '') +
          (b.status === 'in_progress' ? '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'completeBlock\',\'' + R.attr(b.id) + '\')">' + R.icon('check-circle') + ' ' + (state === 'overdue' ? 'Wrap up' : 'Complete') + '</button>' : '') +
          (b.status === 'completed' ? '<button class="btn btn-sm btn-ghost" @click="openNamedModal(\'completeBlock\',\'' + R.attr(b.id) + '\')" title="Edit participation">' + R.icon('edit-2') + ' Participation</button>' : '') +
        '</div></div>';

      if (interactiveCount > 0) {
        const ic = interactive || {};
        const chips = [];
        if (ic.poll) chips.push(ic.poll + (ic.poll === 1 ? ' poll' : ' polls'));
        if (ic.mcq) chips.push(ic.mcq + (ic.mcq === 1 ? ' quiz' : ' quizzes'));
        if (ic.dragdrop) chips.push(ic.dragdrop + ' matching');
        if (ic.whiteboard) chips.push(ic.whiteboard + (ic.whiteboard === 1 ? ' whiteboard' : ' whiteboards'));
        h += '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:10px">' +
          '<span class="muted small" style="margin-right:2px">Interactive:</span>' +
          chips.map((c) => '<span class="badge badge-plum">' + R.icon('zap') + ' ' + esc(c) + '</span>').join('') +
          (firstInteractiveIndex != null ? '<span class="muted small">first at step ' + R.number(firstInteractiveIndex + 1) + '</span>' : '') +
        '</div>';
      }
      if (state === 'overdue') {
        h += '<div class="alert alert-warn" style="margin:10px 0 0;align-items:center;padding:8px 12px">' + R.icon('alert-triangle') +
          '<span class="small">This block is past its planned end and still open. Wrapping up now keeps participation and evidence honest.</span></div>';
      }
      if (state === 'missed') {
        h += '<div class="alert alert-warn" style="margin:10px 0 0;align-items:center;padding:8px 12px;border-style:dashed">' + R.icon('alert-triangle') +
          '<span class="small">This block was never started. It will not count as taught, start it late, or mark it complete to set the record straight.</span></div>';
      }

      if (mod && (mod.title || mod.position)) {
        h += '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">' +
          '<a class="badge badge-muted" href="#/app/modules/' + R.attr(mod.id) + '">' + R.icon('blocks') + ' ' + esc(mod.title || 'Module') + '</a>' +
          (mod.position ? '<span class="muted small">Plan ' + R.number(mod.position) + (mod.total ? ' of ' + R.number(mod.total) : '') + ' in the sequence</span>' : '') +
          (mod.theme ? '<span class="muted small">· ' + esc(mod.theme) + '</span>' : '') +
        '</div>';
      }

      if (plan) {
        h += '<div style="margin-top:10px"><div class="muted small" style="margin-bottom:4px">Lesson plan' + (plan.theme ? ': <strong>' + esc(plan.theme) + '</strong>' : '') + '</div>';
        if (plan.objectives && plan.objectives.length) {
          h += '<div class="row" style="gap:6px;flex-wrap:wrap">' + plan.objectives.slice(0, 8).map((o) => '<span class="badge badge-muted" title="' + R.attr(o.description) + '">' + esc(o.code || 'Objective') + (o.domain ? ' · ' + esc(R.truncate(o.domain, 18)) : '') + '</span>').join('') +
            (plan.objectives.length > 8 ? '<span class="muted small">+' + (plan.objectives.length - 8) + ' more</span>' : '') + '</div>';
        } else {
          h += '<div class="muted small">No objectives linked yet, <a href="#/app/curriculum">link objectives</a> to capture evidence in-flow.</div>';
        }
        if (plan.preparationNotes) h += '<div class="muted small" style="margin-top:6px"><strong>Prep:</strong> ' + esc(R.truncate(plan.preparationNotes, 160)) + '</div>';
      }

      if (act || materials.length || safety) {
        h += '<div class="grid grid-2" style="margin-top:10px;gap:10px">';
        h += '<div style="background:var(--surface-2);border-radius:12px;padding:10px"><div class="strong small" style="margin-bottom:4px">' + R.icon('package') + ' Materials & setup</div>';
        if (materials.length) h += '<ul style="margin:0;padding-left:18px" class="small">' + materials.slice(0, 10).map((m) => '<li>' + esc(m) + '</li>').join('') + '</ul>';
        else if (act && act.description) h += '<div class="muted small">' + esc(R.truncate(act.description, 140)) + '</div>';
        else h += '<div class="muted small">No materials listed, <a href="#/app/activities">add them to the activity</a>.</div>';
        if (act && act.durationMinutes) h += '<div class="muted small" style="margin-top:4px">~' + R.number(act.durationMinutes) + ' min' + (act.type ? ' · ' + esc(R.titleCase(act.type)) : '') + '</div>';
        h += '</div>';
        h += '<div style="background:var(--surface-2);border-radius:12px;padding:10px"><div class="strong small" style="margin-bottom:4px">' + R.icon('shield') + ' Safety & notes</div>';
        h += safety ? '<div class="small">' + esc(safety) + '</div>' : '<div class="muted small">No specific safety notes. Supervise as usual.</div>';
        h += '</div></div>';
      }

      h += '<div style="margin-top:10px"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">' +
        '<div class="muted small">' + R.number(part.length) + ' participation record' + (part.length === 1 ? '' : 's') + (absentInScope.length ? ' · ' + R.number(absentInScope.length) + ' away in this group' : '') + '</div>' +
        '<div class="btn-group"><button class="btn btn-sm btn-ghost" @click="openNamedModal(\'blockObserve\',\'' + R.attr(b.id) + '\')">' + R.icon('sparkles') + ' Capture moment</button></div></div>';
      if (absentInScope.length) {
        h += '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><span class="muted small">Away:</span>' +
          absentInScope.slice(0, 8).map((c) => '<span class="badge badge-muted">' + esc(c.firstName || c.name) + '</span>').join('') +
          (absentInScope.length > 8 ? '<span class="muted small">+' + (absentInScope.length - 8) + '</span>' : '') + '</div>';
      }
      if (part.length) {
        h += '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">' +
          part.slice(0, 10).map((p) => '<span class="badge ' + (p.status === 'participated' ? 'badge-green' : p.status === 'partial' ? 'badge-sun' : 'badge-muted') + '">' + esc(p.name.split(' ')[0]) + ' · ' + esc(p.status) + '</span>').join('') +
          (part.length > 10 ? '<span class="muted small">+' + (part.length - 10) + '</span>' : '') + '</div>';
      }
      h += '</div>';

      h += '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px;padding-top:10px;border-top:1px solid var(--border-subtle)">' +
        (b.lessonPlanId ? '<a class="btn btn-sm btn-ghost" href="#/app/curriculum?tab=plans">Plan</a>' : '') +
        (mod ? '<a class="btn btn-sm btn-ghost" href="#/app/modules/' + R.attr(mod.id) + '">Module</a>' : '') +
        (b.activityId ? '<a class="btn btn-sm btn-ghost" href="#/app/activities">Activity</a>' : '') +
        '<a class="btn btn-sm btn-ghost" href="#/app/calendar">Calendar</a>' +
      '</div>';
      h += '</div>';
      return h;
    },

    renderWrapUp(ctx, page) {
      const t = page.today || {};
      const timeline = t.timeline || [];
      const unfinished = (t.wrapUp && t.wrapUp.unfinishedBlocks) || [];
      const dr = t.dailyReports || { children: [], missing: 0, draft: 0, presentCount: 0 };
      const drafts = ((t.unfinished || {}).draftObservations) || 0;
      const tasksDue = ((t.unfinished || {}).tasksDueToday) || 0;
      const unopened = t.unopened || [];

      // Day completion: blocks, register, reports AND evidence. A day is not
      // wrapped up while the register is blank or no moments were captured.
      const totalBlocks = timeline.length;
      const doneBlocks = timeline.filter((b) => b.status === 'completed').length;
      const reportsCovered = Math.max(0, (dr.presentCount || 0) - (dr.missing || 0));
      const reportsShared = reportsCovered;
      const expected = Number(t.expected || 0);
      const unmarked = (t.unmarkedIds || []).length;
      const marked = Math.max(0, expected - unmarked);
      const evidenceTotal = timeline.reduce((n, b) => n + (((b.momentsCaptured || {}).total) || 0), 0);
      const evidenceDone = timeline.reduce((n, b) => n + (((b.momentsCaptured || {}).captured) || 0), 0);
      const blockPart = totalBlocks ? doneBlocks / totalBlocks : 1;
      const registerPart = expected ? marked / expected : 1;
      const reportPart = dr.presentCount ? reportsShared / dr.presentCount : (expected ? 0 : 1);
      const evidencePart = evidenceTotal ? evidenceDone / evidenceTotal : (doneBlocks === totalBlocks ? 1 : 0);
      const meter = Math.round(((blockPart + registerPart + reportPart + evidencePart) / 4) * 100);

      let html = '<div class="card glass section today-wrapup anim-in" id="today-wrapup" tabindex="-1"><div class="card-head"><h3>' + R.icon('sunset') + ' Wrap up the day</h3><span class="muted small">Close the loop before you go</span></div>';
      html += '<div class="day-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + R.attr(String(meter)) + '" aria-label="Day completion: blocks, register, reports and moments"><div class="day-meter-fill" style="--meter:' + R.attr(String(meter)) + '%"></div></div>' +
        '<div class="day-meter-meta"><span><strong>' + R.number(meter) + '%</strong> of today wrapped up</span>' +
          '<span class="muted small">' + R.number(doneBlocks) + '/' + R.number(totalBlocks) + ' blocks · ' + R.number(marked) + '/' + R.number(expected) + ' register · ' +
          R.number(reportsShared) + '/' + R.number(dr.presentCount || 0) + ' reports · ' + R.number(evidenceDone) + '/' + R.number(evidenceTotal) + ' moments</span></div>';
      html += '<div class="grid grid-3" style="margin:14px 0">' +
        R.statCard({ label: 'Unfinished blocks', value: R.number(unfinished.length), icon: 'clock', tone: unfinished.length ? 'sun' : 'green', foot: unfinished.length ? 'Not yet completed' : 'All done' }) +
        R.statCard({ label: 'Daily reports', value: R.number(dr.missing) + ' / ' + R.number(dr.presentCount), icon: 'file-text', tone: dr.missing ? 'clay' : 'green', foot: dr.missing ? (dr.missing + ' still to write') : (dr.draft ? (dr.draft + ' draft to share') : 'All present children covered') }) +
        R.statCard({ label: 'Drafts & tasks', value: R.number(drafts) + ' · ' + R.number(tasksDue), icon: 'check-square', tone: (drafts + tasksDue) ? 'sun' : 'green', foot: 'Observation drafts · tasks due today' }) +
        '</div>';

      if (unfinished.length) {
        html += '<div class="muted small" style="margin-bottom:6px">Blocks to finish or mark:</div><div class="stack" style="margin-bottom:14px">' +
          unfinished.map((u) => '<div class="row" style="gap:10px;justify-content:space-between;padding:8px 10px;background:var(--surface-2);border-radius:12px">' +
            '<div><span class="strong" style="font-size:0.88rem">' + esc(u.title) + '</span><div class="muted small">' + time(u.startsAt) + ' · ' + esc(statusLabel(u.status)) + '</div></div>' +
            '<button class="btn btn-sm btn-secondary" @click="openNamedModal(\'completeBlock\',\'' + R.attr(u.id) + '\')">Complete</button></div>').join('') + '</div>';
      }

      const taughtBlocks = (t.timeline || []).filter((b) => b.status === 'completed' && b.lessonPlanId);
      if (taughtBlocks.length) {
        html += '<div class="muted small" style="margin-bottom:6px">What you taught today:</div><div class="stack" style="margin-bottom:14px">' +
          taughtBlocks.map((b) => {
            const mc = b.momentsCaptured || { captured: 0, total: 0 };
            const pct = mc.total ? Math.round((mc.captured / mc.total) * 100) : 0;
            const tone = pct >= 50 ? 'badge-green' : 'badge-sun';
            const stepsTotal = b.guide && b.guide.stepCount ? R.number(b.guide.stepCount) : '?';
            return '<div class="row" style="gap:10px;justify-content:space-between;padding:8px 10px;background:var(--surface-2);border-radius:12px">' +
              '<div><span class="strong" style="font-size:0.88rem">' + R.icon('check-circle') + ' ' + esc(b.lessonPlanTitle || b.title) + '</span>' +
              '<div class="muted small">Step 1–' + esc(stepsTotal) + ' · ' + R.number(mc.captured) + ' of ' + R.number(mc.total) + ' children had a moment captured</div></div>' +
              '<div class="btn-group"><span class="badge ' + tone + '">' + R.percent(pct) + '</span>' +
              '<button class="btn btn-sm btn-ghost" @click="openLesson(\'' + R.attr(b.id) + '\')">' + R.icon('presentation') + ' Reopen lesson</button></div></div>';
          }).join('') + '</div>';
      }

      if (dr.presentCount) {
        html += '<div class="muted small" style="margin-bottom:6px">Daily reports for children present today (prefilled from today’s participation):</div><div class="stack">' +
          (dr.children || []).map((c) => {
            const badge = c.reportId ? (c.reportShared ? '<span class="badge badge-green">Shared</span>' : '<span class="badge badge-sun">Draft</span>') : '<span class="badge badge-danger">Missing</span>';
            const btn = c.reportId
              ? '<a class="btn btn-sm btn-secondary" href="#/app/learners/' + R.attr(c.id) + '?tab=reports">' + R.icon('edit-2') + ' ' + (c.reportShared ? 'View' : 'Finish') + '</a>'
              : '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'dailyReport\',\'' + R.attr(c.id) + '\')">' + R.icon('plus') + ' Write report</button>';
            const hint = c.todayActivities && c.todayActivities.length ? '<div class="muted small">Today: ' + esc(R.truncate(c.todayActivities.join(', '), 70)) + '</div>' : '';
            return '<div class="row" style="gap:10px;justify-content:space-between;padding:8px 10px;background:var(--surface-2);border-radius:12px;align-items:flex-start">' +
              R.avatar(c, c.name, { size: 'xs', href: '#/app/learners/' + R.attr(c.id), tip: c.name + ' · ' + (c.reportId ? (c.reportShared ? 'report shared' : 'draft report') : 'no report yet') }) +
              '<div style="min-width:0"><div class="strong" style="font-size:0.88rem">' + esc(c.name) + ' ' + badge + '</div><div class="muted small">' + esc(c.classroom || 'Classroom') + '</div>' + hint + '</div>' +
              '<div class="btn-group">' + btn + '</div></div>';
          }).join('') + '</div>';
      } else {
        html += '<p class="muted small">Mark attendance first, daily report shortcuts will appear for children present today.</p>';
      }

      if (unopened.length) {
        html += '<div class="section"></div><div class="muted small" style="margin-bottom:6px">Families who haven’t seen recent shares:</div><div class="stack">' +
          unopened.map((u) => '<div class="row" style="gap:10px;justify-content:space-between;padding:8px 10px;background:var(--surface-2);border-radius:12px">' +
            '<div style="min-width:0"><span class="strong" style="font-size:0.86rem">' + esc(u.childName || u.guardianFirst || 'A family') + '</span>' +
              '<div class="muted small">' + esc(u.guardianFirst && u.childName ? u.guardianFirst + ' · ' : '') + esc(R.truncate(u.detail || '', 120)) + '</div></div>' +
            '<span class="badge ' + (u.kind === 'digest' ? 'badge-sky' : 'badge-sun') + '">' + (u.kind === 'digest' ? 'Digest' : 'Shared') + '</span></div>').join('') + '</div>';
      }

      if (tasksDue) {
        html += '<div class="section"></div><a class="btn btn-sm btn-secondary" href="#/app/tasks">' + R.icon('list-checks') + ' View ' + R.number(tasksDue) + ' task' + (tasksDue === 1 ? '' : 's') + ' due today</a>';
      }
      html += '</div>';
      return html;
    },

    renderPrepList(page) {
      const timeline = ((page.today || {}).timeline) || [];
      const materials = [];
      const seen = new Set();
      timeline.forEach((b) => {
        materialList(b.activity && b.activity.materials).forEach((m) => {
          const k = m.toLowerCase();
          if (!seen.has(k)) { seen.add(k); materials.push(m); }
        });
      });
      let h = '<div class="card glass section today-prep anim-in" id="today-prep"><div class="card-head"><h3>' + R.icon('clipboard-list') + ' Prep list for today</h3><span class="muted small">Materials, safety notes and schedule, handy to print</span></div>';
      h += '<div class="grid grid-2" style="gap:16px"><div><div class="strong small" style="margin-bottom:6px">Schedule</div>' +
        (timeline.length ? '<ol style="margin:0;padding-left:18px">' + timeline.map((b) => '<li style="margin-bottom:6px"><strong>' + esc(time(b.startsAt)) + '</strong>, ' + esc(b.title) + (b.classroom ? ' <span class="muted">(' + esc(b.classroom) + ')</span>' : '') + '</li>').join('') + '</ol>' : '<p class="muted small">No blocks scheduled.</p>') +
        '</div><div><div class="strong small" style="margin-bottom:6px">Materials to gather</div>' +
        (materials.length ? '<ul style="margin:0;padding-left:18px">' + materials.map((m) => '<li>' + esc(m) + '</li>').join('') + '</ul>' : '<p class="muted small">No materials listed on today’s activities.</p>') +
        '</div></div>';
      const safetyBlocks = timeline.filter((b) => b.activity && b.activity.safetyNotes);
      if (safetyBlocks.length) {
        h += '<div style="margin-top:12px"><div class="strong small" style="margin-bottom:6px">Safety notes</div>' +
          safetyBlocks.map((b) => '<div class="alert alert-warn" style="margin:6px 0">' + R.icon('shield-alert') + '<span><strong>' + esc(b.title) + ':</strong> ' + esc(b.activity.safetyNotes) + '</span></div>').join('') + '</div>';
      }
      h += '</div>';
      return h;
    },

    openModal(ctx, name, id) {
      const page = ctx.page || {};
      const t = page.today || {};
      if (name === 'completeBlock' || name === 'blockObserve' || name === 'blockObserveFor' || name === 'blockObserveMany') {
        const parts = name === 'blockObserveFor' ? String(id || '').split(':') : [];
        const blockId = name === 'blockObserveFor' ? parts[0] : id;
        const presetLearnerId = name === 'blockObserveFor' ? parts[1] : undefined;
        if (name === 'blockObserve' || name === 'blockObserveFor') {
          // fall through to quick capture with block context
          const b2 = findBlock(t, blockId);
          const learners = blockClassroomLearners(t, b2 || {});
          const options = learners.map((c) => ({ value: c.id, label: c.name + (c.classroom ? ' · ' + c.classroom : '') }));
          const domains = page.domains || [];
          ctx.openModal({
            title: b2 ? 'Capture a moment, ' + b2.title : 'Capture a moment',
            description: 'One photo, one tag, one sentence, shared with the family in moments.' + (b2 && b2.plan && b2.plan.objectives && b2.plan.objectives.length ? ' This block works towards: ' + b2.plan.objectives.map((o) => o.code).filter(Boolean).join(', ') + '.' : ''),
            endpoint: '/assessments/quick-moments',
            submitLabel: 'Share with the family',
            successMessage: 'Moment shared, the family will see it shortly.',
            fields: [
              { name: 'learnerId', label: 'Child', type: 'multiselect', oneOrMany: true, required: true, options, value: presetLearnerId || (options.length === 1 ? options[0].value : undefined) },
              { name: 'domainId', label: 'What was it about? (optional)', type: 'select', options: domains.map((d) => ({ value: d.id, label: d.name })), placeholder: 'Pick the domain it showed' },
              { name: 'photoUrls', label: 'Photo', type: 'media', multiple: true, accept: 'image/*', capture: 'environment', scope: 'observation', ownerType: 'learner' },
              { name: 'note', label: 'One sentence', type: 'textarea', span: 2, placeholder: b2 ? ('During ' + b2.title + ', …') : 'A lovely moment from today…' }
            ]
          });
          return;
        }
        if (name === 'blockObserveMany') {
          const parts = String(id || '').split(':');
          const b2 = findBlock(t, parts[0]);
          const learners = blockClassroomLearners(t, b2 || {});
          const options = learners.map((c) => ({ value: c.id, label: c.name + (c.classroom ? ' · ' + c.classroom : '') }));
          ctx.openModal({
            title: 'Capture moments, ' + (b2 ? b2.title : 'Activity'),
            description: 'Select one or more children. The same photo and sentence goes to each selected child’s family.',
            endpoint: '/assessments/quick-moments/bulk',
            submitLabel: 'Share with families',
            successMessage: 'Moments saved, families will see them shortly.',
            size: 'wide',
            fields: [
              { name: 'learnerIds', label: 'Children, select one or more', type: 'multiselect', required: true, span: 2,
                options, value: parts[1] ? [parts[1]] : [] },
              { name: 'domainId', label: 'What was it about? (optional)', type: 'select', options: (page.domains || []).map((d) => ({ value: d.id, label: d.name })) },
              { name: 'photoUrls', label: 'Photo', type: 'media', multiple: true, accept: 'image/*', capture: 'environment', scope: 'observation', ownerType: 'learner' },
              { name: 'note', label: 'One sentence', type: 'textarea', span: 2, placeholder: b2 ? ('During ' + b2.title + ', …') : 'A lovely moment from today…' }
            ],
            transform: (data) => ({
              learnerIds: Array.isArray(data.learnerIds) ? data.learnerIds : [],
              domainId: data.domainId || undefined,
              photoUrls: data.photoUrls || [],
              note: data.note || ''
            }),
            onSuccess: () => {} // stay in the lesson workspace
          });
          return;
        }
        const b = findBlock(t, id);
        if (!b) { ctx.toast('That block has changed, refresh and try again.', 'warn'); return; }
        const learners = participationLearners(t, b);
        const existing = new Map((b.participation || []).map((p) => [p.learnerId, p]));
        const rows = learners.map((l) => {
          const prev = existing.get(l.id);
          return { learnerId: l.id, status: prev ? prev.status : (l.present ? 'participated' : 'absent'), summary: prev ? (prev.summary || '') : '' };
        });
        ctx.openModal({
          title: 'Complete: ' + (b.title || 'Block'),
          endpoint: '/curriculum/calendar/events/' + b.id + '/complete',
          method: 'POST',
          submitLabel: 'Mark complete',
          successMessage: 'Block completed and participation saved.',
          size: 'wide',
          description: 'Capture who took part and any notes. This feeds daily reports and the evidence loop.',
          fields: [
            { name: 'notes', label: 'Overall notes', type: 'textarea', span: 2, value: b.notes || '' },
            { name: 'participation', label: 'Participation', type: 'repeater', itemLabel: 'Child', span: 2,
              columns: [
                { key: 'learnerId', label: 'Child', type: 'select', options: learners.map((l) => ({ value: l.id, label: l.name + (l.present ? '' : ' (away)') })) },
                { key: 'status', label: 'Status', type: 'select', options: [
                  { value: 'participated', label: 'Participated' },
                  { value: 'partial', label: 'Partial' },
                  { value: 'absent', label: 'Absent' },
                  { value: 'not_observed', label: 'Not observed' }
                ] },
                { key: 'summary', label: 'Notes', type: 'textarea', span: 2 }
              ],
              value: rows }
          ],
          // Complete → offer capture now, not as a separate step somewhere else.
          onSuccess: () => {
            const block = b;
            const first = (rows.find((r) => r.status === 'participated' || r.status === 'partial') || {}).learnerId || (rows[0] || {}).learnerId;
            if (first) ctx.openNamedModal('blockObserveFor', block.id + ':' + first);
          }
        });
        return;
      }
      if (name === 'dailyReport') {
        const dr = (((t.dailyReports || {}).children) || []).find((c) => c.id === id);
        const child = dr || (((t.children || []).find((c) => c.id === id)) || { id: id, name: 'child' });
        const prefill = buildPrefillSummary(child);
        ctx.openModal({
          title: 'Daily report, ' + (child.name || 'Child'),
          endpoint: '/learners/' + child.id + '/daily-reports',
          submitLabel: 'Save report',
          successMessage: 'Daily report saved.',
          size: 'wide',
          description: 'Prefilled from today’s participation where possible, edit and share when ready.',
          fields: [
            { name: 'reportDate', label: 'Date', type: 'date', value: t.date || R.today(), required: true },
            { name: 'mood', label: 'Mood', type: 'select', options: ['Happy', 'Calm', 'Curious', 'Tired', 'Upset', 'Energetic'], placeholder: 'How was their day?' },
            { name: 'meals', label: 'Meals', type: 'textarea', span: 2 },
            { name: 'naps', label: 'Naps / rest', type: 'textarea', span: 2 },
            { name: 'toileting', label: 'Toileting', type: 'textarea', span: 2 },
            { name: 'activitiesSummary', label: 'Activities & highlights', type: 'textarea', span: 2, value: prefill },
            { name: 'notes', label: 'Notes for family', type: 'textarea', span: 2 },
            { name: 'photoUrls', label: 'Photos', type: 'media', multiple: true, accept: 'image/*', capture: 'environment', scope: 'daily_report', ownerType: 'learner', ownerId: child.id },
            { name: 'sharedWithGuardians', label: 'Share with guardians now', type: 'checkbox', value: false }
          ]
        });
        return;
      }
      if (name === 'learner') {
        ctx.openModal({
          title: 'Add a learner',
          endpoint: '/learners',
          submitLabel: 'Create learner',
          fields: [
            { name: 'firstName', label: 'First name', required: true },
            { name: 'lastName', label: 'Last name', required: true },
            { name: 'dateOfBirth', label: 'Date of birth', type: 'date', required: true },
            { name: 'branchId', label: 'Branch', type: 'multiselect', oneOrMany: true, required: true, options: ctx.branches.map((b) => ({ value: b.id, label: b.name })) },
            { name: 'gender', label: 'Gender', type: 'select', options: ['female', 'male', 'other', 'prefer not to say'] },
            { name: 'homeLanguage', label: 'Home language' },
            { name: 'enrolmentDate', label: 'Enrolment date', type: 'date', value: R.today() },
            { name: 'notes', label: 'Notes', type: 'textarea', span: 2 }
          ]
        });
        return;
      }
      if (name === 'task') {
        ctx.openModal({ title: 'New task', endpoint: '/tasks', submitLabel: 'Create task', fields: [
          { name: 'title', label: 'Task title', required: true, span: 2 },
          { name: 'description', label: 'Description', type: 'textarea', span: 2 },
          { name: 'priority', label: 'Priority', type: 'select', options: ['low', 'medium', 'high', 'urgent'], value: 'medium' },
          { name: 'dueAt', label: 'Due date', type: 'date' }
        ] });
        return;
      }
    }
  };
})();
