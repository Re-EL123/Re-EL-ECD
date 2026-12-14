'use strict';

/* Offline-first outbox and session snapshot. Writes are never discarded:
   they stay in IndexedDB until the server accepts them. */
(function () {
  const R = window.Reel = window.Reel || {};
  const SESSION_KEY = 'reel.offline.session.v1';
  const OFFLINE_TTL = 72 * 60 * 60 * 1000;

  const BLOCKED = /\/auth\/|\/gate\/|\/billing\/|payfast|\/payment|\/data-exports|\/platform\/|\/cron\/|\/automation\/|impersonation|legal\/acceptance|invitation|password|mfa|\/public\/|\/uploads|\/media\/uploads/i;

  function newId() {
    return 'q-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function currentScope() {
    try {
      const user = window.ReelApp && ReelApp.session && ReelApp.session.user;
      const org = window.ReelApp && ReelApp.activeOrganisationId;
      if (user && org) return user.id + '|' + org;
      return localStorage.getItem('reel.activeOrganisation') || 'anonymous';
    } catch (error) { return 'anonymous'; }
  }

  function cookie(name) {
    try {
      const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return match ? decodeURIComponent(match[1]) : '';
    } catch (error) { return ''; }
  }

  function emit(type, detail) {
    const payload = Object.assign({ type }, detail || {});
    const app = window.ReelApp;
    if (app && typeof app.onSyncStatus === 'function') {
      try { app.onSyncStatus(payload); } catch (error) { /* UI is optional */ }
    }
    try {
      window.dispatchEvent(new CustomEvent('reel:sync', { detail: payload }));
    } catch (error) { /* older browser */ }
  }

  function queueable(method, path) {
    const verb = String(method || 'GET').toUpperCase();
    if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS') return false;
    return !BLOCKED.test(String(path || ''));
  }

  function listOutbox() {
    const store = window.ReelOfflineStore;
    if (!store || typeof store.listOutbox !== 'function') return Promise.resolve([]);
    return store.listOutbox(currentScope()).then((rows) =>
      rows.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))));
  }

  function enqueue(options) {
    const opts = options || {};
    if (!queueable(opts.method, opts.path)) return Promise.resolve(null);
    if (typeof FormData !== 'undefined' && opts.body instanceof FormData) return Promise.resolve(null);
    const store = window.ReelOfflineStore;
    if (!store || typeof store.putOutbox !== 'function') return Promise.resolve(null);
    const record = {
      id: opts.id || newId(),
      scope: opts.scope || currentScope(),
      method: String(opts.method || 'POST').toUpperCase(),
      path: String(opts.path || ''),
      body: opts.body == null ? null : opts.body,
      label: opts.label || 'Change',
      idempotencyKey: opts.idempotencyKey || newId(),
      createdAt: opts.createdAt || new Date().toISOString(),
      status: 'pending',
      attempts: 0,
      lastError: null
    };
    return store.putOutbox(record).then(() => {
      emit('queued', { record });
      return record;
    });
  }

  function pendingCount() {
    const store = window.ReelOfflineStore;
    if (!store || typeof store.listOutbox !== 'function') return Promise.resolve(0);
    return store.listOutbox(currentScope()).then((rows) => rows.filter((row) => row.status !== 'conflict').length);
  }

  function snapshotPath(path) {
    return String(path || '');
  }

  function replay() {
    const store = window.ReelOfflineStore;
    if (!store || typeof store.listOutbox !== 'function') return Promise.resolve({ sent: 0, pending: 0 });
    if (navigator.onLine === false) return Promise.resolve({ sent: 0, pending: 0, offline: true });
    const scope = currentScope();
    return store.listOutbox(scope).then((rows) => {
      const queue = rows.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      let sent = 0;
      let conflict = 0;
      function next(i) {
        if (i >= queue.length) {
          emit('complete', { sent, conflict });
          return { sent, conflict };
        }
        const record = queue[i];
        if (record.status === 'conflict') return next(i + 1);
        const base = String(R.apiBase ? R.apiBase() : '').replace(/\/$/, '');
        const headers = {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Idempotency-Key': record.idempotencyKey
        };
        const csrf = (window.ReelApp && ReelApp.session && ReelApp.session.csrfToken)
          || (readSessionSnapshot() || {}).csrfToken || cookie('reel_csrf');
        if (csrf) headers['X-CSRF-Token'] = csrf;
        const org = (() => { try { return localStorage.getItem('reel.activeOrganisation') || ''; } catch (error) { return ''; } })();
        if (org) headers['X-Organisation-Id'] = org;
        try { const device = localStorage.getItem('reel.deviceId'); if (device) headers['X-Device-Id'] = device; } catch (error) { /* ignore */ }
        record.status = 'syncing';
        record.attempts = Number(record.attempts || 0) + 1;
        return store.putOutbox(record).then(() => fetch(base + '/api/v1' + snapshotPath(record.path), {
          method: record.method,
          headers,
          credentials: base ? 'include' : 'same-origin',
          body: record.body == null ? undefined : JSON.stringify(record.body)
        })).then((response) => {
          if (response.ok) {
            return store.removeOutbox(record.id).then(() => { sent += 1; emit('sent', { record }); return next(i + 1); });
          }
          if ([400, 401, 403, 404, 409, 422].indexOf(response.status) !== -1) {
            record.status = 'conflict';
            record.lastError = 'HTTP ' + response.status;
            conflict += 1;
            emit('conflict', { record });
          } else {
            record.status = 'pending';
            record.lastError = 'HTTP ' + response.status;
          }
          return store.putOutbox(record).then(() => next(i + 1));
        }).catch((error) => {
          record.status = 'pending';
          record.lastError = error && error.message ? error.message : 'Network error';
          return store.putOutbox(record).then(() => next(i + 1));
        });
      }
      return next(0);
    });
  }

  function saveSessionSnapshot(payload) {
    const data = payload || {};
    const impersonated = data.impersonated || (window.ReelApp && ReelApp.impersonated);
    if (impersonated) return;
    const snapshot = {
      savedAt: Date.now(),
      csrfToken: data.csrfToken || cookie('reel_csrf'),
      user: data.user || null,
      memberships: data.memberships || [],
      activeOrganisationId: (window.ReelApp && ReelApp.activeOrganisationId) || data.activeOrganisationId || null,
      features: data.features || [],
      isPlatformAdmin: Boolean(data.isPlatformAdmin)
    };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(snapshot)); } catch (error) { /* storage blocked */ }
  }

  function readSessionSnapshot() {
    try {
      const snapshot = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (!snapshot || !snapshot.user) return null;
      if (Date.now() - Number(snapshot.savedAt || 0) > OFFLINE_TTL) return null;
      return snapshot;
    } catch (error) { return null; }
  }

  function clearSessionSnapshot() {
    try { localStorage.removeItem(SESSION_KEY); } catch (error) { /* ignore */ }
  }

  window.addEventListener('online', () => { emit('online'); replay(); });
  window.addEventListener('offline', () => emit('offline'));

  R.sync = { enqueue, listOutbox, pendingCount, replay, queueable, saveSessionSnapshot, readSessionSnapshot, clearSessionSnapshot, currentScope };
})();
