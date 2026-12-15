'use strict';
/** Offline packs: opt-in, per-user and per-centre, removable at any time. */
(function () {
  const R = window.Reel = window.Reel || {};
  const store = () => window.ReelOfflineStore;

  const PACKS = [
    { id: 'today', label: 'Today, registers and class notes', permission: 'reports.read.daycare',
      paths: ['/dashboard', '/staff/today', '/tasks?status=open', '/notifications?pageSize=6', '/learner-attendance/current-presence', '/curriculum/domains', '/organisations/current/settings'] },
    { id: 'learners', label: 'Learner records', permission: 'learners.read.daycare',
      paths: ['/learners?page=1&pageSize=25', '/learners?pageSize=100', '/classrooms', '/branches'] },
    { id: 'attendance', label: 'Attendance register', permission: 'attendance.read.daycare',
      paths: ['/learner-attendance', '/learner-attendance/current-presence', '/learner-attendance/reports', '/classrooms'] },
    { id: 'curriculum', label: 'Curriculum and lesson guides', permission: 'curriculum.read.daycare',
      paths: ['/curriculum/overview', '/curriculum/lesson-plans?pageSize=100', '/curriculum/domains', '/curriculum/frameworks', '/curriculum/activities', '/nursery-rhyme-audio', '/books'] },
    { id: 'assessments', label: 'Observations and assessments', permission: 'assessments.read.daycare',
      paths: ['/assessments/overview', '/assessments/observations', '/assessments/periods', '/learners?pageSize=100'] },
    { id: 'parents', label: 'Parent messages and forms', permission: 'messages.read.own',
      paths: ['/communications/overview', '/announcements', '/conversations', '/forms', '/notifications?pageSize=6'] },
    { id: 'finance', label: 'Fees and payment records', permission: 'finance.read.daycare',
      paths: ['/finance/overview', '/invoices', '/fee-plans', '/finance/aging'] },
    { id: 'staff', label: 'Staff records and shifts', permission: 'staff.read.daycare',
      paths: ['/staff', '/staff-shifts', '/staff-attendance', '/leave'] },
    { id: 'rhymes', label: 'Nursery rhyme recordings', permission: 'curriculum.read.daycare',
      paths: ['/nursery-rhyme-audio'] },
    { id: 'books', label: 'Book library', permission: 'curriculum.read.daycare', paths: ['/books'] }
  ];

  function scope() {
    const app = window.ReelApp || {};
    const user = (app.session && app.session.user && app.session.user.id) || 'anon';
    return user + '|' + (app.activeOrganisationId || 'none');
  }
  function keyFor(path) { return scope() + '|' + path; }

  async function getDataSaver() {
    try { return (await store().get('kv', 'dataSaver')) === true; }
    catch (error) { return false; }
  }
  async function setDataSaver(value) {
    const enabled = value === true;
    await store().put('kv', 'dataSaver', enabled);
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.ready.catch(() => null);
      if (registration && registration.active) registration.active.postMessage({ type: 'dataSaver', value: enabled });
    }
    return enabled;
  }

  function unwrap(record) {
    if (!record) return null;
    let data = record.data;
    // Legacy packs stored the whole envelope; unwrap one level.
    if (data && typeof data === 'object' && !Array.isArray(data) && 'data' in data && 'meta' in data) data = data.data;
    return { data, savedAt: record.savedAt, offline: true };
  }

  function basePaths() {
    const bases = new Set();
    PACKS.forEach((pack) => (pack.paths || []).forEach((entry) => bases.add(String(entry).split('?')[0])));
    ['/staff/morning'].forEach((entry) => bases.add(entry));
    return Array.from(bases);
  }

  function cacheable(path) {
    const base = String(path || '').split('?')[0];
    return basePaths().some((entry) => base === entry || base.indexOf(entry + '/') === 0);
  }

  async function cacheResponse(path, data) {
    try {
      if (window.ReelCookieConsent && !ReelCookieConsent.functionalAllowed()) return false;
      if (!cacheable(path) || data === undefined) return false;
      await store().put('responses', keyFor(path), { data, savedAt: new Date().toISOString(), path: String(path) });
      return true;
    } catch (error) { return false; }
  }

  async function getCached(path) {
    try {
      const exact = await store().get('responses', keyFor(path));
      if (exact) return unwrap(exact);
      const wanted = String(path || '');
      const base = wanted.split('?')[0];
      const prefix = scope() + '|';
      const keys = await store().keys('responses') || [];
      const stored = keys.filter((key) => String(key).indexOf(prefix) === 0).map((key) => String(key).slice(prefix.length));
      const match = stored.find((entry) => entry === base) ||
        stored.find((entry) => entry.split('?')[0] === base) ||
        stored.find((entry) => entry.indexOf(base + '?') === 0);
      if (!match) return null;
      const record = await store().get('responses', prefix + match);
      return unwrap(record);
    } catch (error) { return null; }
  }

  async function downloadPack(id) {
    const pack = PACKS.find((entry) => entry.id === id);
    if (!pack) throw new Error('Unknown offline pack.');
    const app = window.ReelApp || {};
    if (pack.permission && !(app.session && typeof app.has === 'function' && app.has(pack.permission))) {
      throw new Error('You do not have permission to download this pack.');
    }
    let bytes = 0;
    for (const path of pack.paths) {
      const payload = await R.api('GET', path);
      const text = JSON.stringify(payload && payload.data !== undefined ? payload.data : payload);
      bytes += text.length;
      await store().put('responses', keyFor(path), { data: payload && payload.data !== undefined ? payload.data : payload, savedAt: new Date().toISOString(), path });
    }
    await store().put('packs', scope() + '|' + pack.id, {
      id: pack.id, label: pack.label, paths: pack.paths, savedAt: new Date().toISOString(), bytes, scope: scope()
    });
    return { id: pack.id, bytes, savedAt: new Date().toISOString() };
  }

  async function removePack(id) {
    const pack = PACKS.find((entry) => entry.id === id);
    if (!pack) return;
    const meta = await store().get('packs', scope() + '|' + id);
    for (const path of (meta && meta.paths) || pack.paths) await store().remove('responses', keyFor(path));
    await store().remove('packs', scope() + '|' + id);
  }

  async function listPacks() {
    const results = [];
    for (const pack of PACKS) {
      const meta = await store().get('packs', scope() + '|' + pack.id).catch(() => null);
      results.push(Object.assign({}, pack, { savedAt: meta && meta.savedAt, bytes: meta && meta.bytes }));
    }
    return results;
  }

  async function wipe() {
    // Keep the outbox. Removing queued writes would lose data.
    await store().clear('responses');
    await store().clear('packs');
  }

  async function wipeAll() {
    await store().clear('responses');
    await store().clear('packs');
    if (store().clearOutboxScope) await store().clearOutboxScope(scope());
  }

  R.offline = {
    PACKS, getDataSaver, setDataSaver, getCached, cacheResponse, cacheable, downloadPack, removePack, listPacks, wipe, wipeAll,
    get isSupported() { return Boolean(store()); }
  };
})();
