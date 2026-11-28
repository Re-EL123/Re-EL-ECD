'use strict';
/** Offline packs: opt-in, per-user and per-centre, removable at any time. */
(function () {
  const R = window.Reel = window.Reel || {};
  const store = () => window.ReelOfflineStore;

  const PACKS = [
    { id: 'today', label: 'Today, registers and class notes', permission: 'reports.read.daycare',
      paths: ['/dashboard', '/staff/morning', '/learner-attendance/current-presence'] },
    { id: 'learners', label: 'Learner records', permission: 'learners.read.daycare',
      paths: ['/learners?pageSize=200'] },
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

  async function getCached(path) {
    try {
      const record = await store().get('responses', keyFor(path));
      return record ? { data: record.data, savedAt: record.savedAt, offline: true } : null;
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
      await store().put('responses', keyFor(path), { data: payload, savedAt: new Date().toISOString(), path });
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
    await store().clear('responses');
    await store().clear('packs');
  }

  R.offline = {
    PACKS, getDataSaver, setDataSaver, getCached, downloadPack, removePack, listPacks, wipe,
    get isSupported() { return Boolean(store()); }
  };
})();
