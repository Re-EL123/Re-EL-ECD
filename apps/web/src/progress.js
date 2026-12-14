'use strict';

/* Determinate progress toasts for uploads and multi-step exports. */
(function () {
  const R = window.Reel = window.Reel || {};
  const active = {};

  function clamp(value) {
    const number = Number(value) || 0;
    return Math.max(0, Math.min(100, number));
  }

  function formatEta(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return 'Almost done';
    if (seconds < 2) return 'Almost done';
    if (seconds < 60) return 'About ' + Math.ceil(seconds) + 's left';
    return 'About ' + Math.ceil(seconds / 60) + 'm left';
  }

  function start(options) {
    const opts = options || {};
    const id = 'progress-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    const root = document.createElement('div');
    root.className = 'progress-toast';
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    root.innerHTML =
      '<div class="progress-head"><strong></strong><span class="progress-percent">0%</span></div>' +
      '<div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
        '<span class="progress-fill"></span>' +
      '</div>' +
      '<div class="progress-meta"><span class="progress-label"></span><span class="progress-eta">Preparing…</span></div>';
    root.querySelector('strong').textContent = opts.label || 'Working';
    root.querySelector('.progress-label').textContent = opts.stage || 'Starting';
    (document.querySelector('.toast-root') || document.body).appendChild(root);
    active[id] = {
      root, value: 0, started: Date.now(), lastAt: Date.now(), lastValue: 0, rate: 0, done: false
    };
    update(id, opts.value || 0, opts.stage);
    return id;
  }

  function update(id, value, label) {
    const item = active[id];
    if (!item || item.done) return;
    const next = clamp(value);
    const now = Date.now();
    const elapsed = Math.max(1, now - item.lastAt) / 1000;
    const delta = next - item.lastValue;
    if (delta > 0) {
      const instant = delta / elapsed;
      item.rate = item.rate ? (item.rate * 0.7) + (instant * 0.3) : instant;
    }
    item.lastAt = now;
    item.lastValue = next;
    item.value = next;
    const percent = Math.round(next);
    item.root.querySelector('.progress-fill').style.width = percent + '%';
    item.root.querySelector('.progress-percent').textContent = percent + '%';
    const track = item.root.querySelector('.progress-track');
    track.setAttribute('aria-valuenow', String(percent));
    track.setAttribute('aria-label', item.root.querySelector('strong').textContent);
    if (label) item.root.querySelector('.progress-label').textContent = label;
    item.root.querySelector('.progress-eta').textContent = next >= 100 ? 'Finishing up' : formatEta((100 - next) / (item.rate || 1));
  }

  function stage(id, label, value) { update(id, value, label); }

  function finish(id, message) {
    const item = active[id];
    if (!item) return;
    update(id, 100, message || 'Complete');
    item.done = true;
    item.root.classList.add('is-complete');
    window.setTimeout(() => item.root.remove(), 1400);
    delete active[id];
  }

  function fail(id, message) {
    const item = active[id];
    if (!item) return;
    item.done = true;
    item.root.classList.add('is-failed');
    item.root.querySelector('.progress-label').textContent = message || 'Could not complete';
    item.root.querySelector('.progress-eta').textContent = 'Stopped';
    window.setTimeout(() => item.root.remove(), 2600);
    delete active[id];
  }

  R.progress = { start, update, stage, finish, fail };
})();
