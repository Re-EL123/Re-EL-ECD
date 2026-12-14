'use strict';

/* Magnetic primary buttons. The pull is small, optional and pointer-only. */
(function () {
  var RADIUS = 130;
  var MAX_PULL = 9;
  var active = null;
  var frame = 0;

  function reduced() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function enabled() {
    try {
      var saved = JSON.parse(localStorage.getItem('reel.feedback.v1') || '{}');
      return saved.motion !== false;
    } catch { return true; }
  }

  function isMagnetic(el) {
    if (!el || !el.classList || el.disabled) return false;
    // Persistent topbar chrome stays put: translating or squishing it on
    // press can move the painted button out from under the pointer and
    // swallow the tap (the click then lands on the header, not the button).
    if (el.closest && el.closest('.topbar')) return false;
    return el.classList.contains('magnetic') || el.classList.contains('btn-primary') ||
      (el.classList.contains('mk-button') && !el.classList.contains('mk-secondary') && !el.classList.contains('mk-ghost'));
  }

  function reset(el) {
    if (!el) return;
    el.style.setProperty('--mx', '0px');
    el.style.setProperty('--my', '0px');
    el.classList.remove('is-magnetic-active');
  }

  function update() {
    frame = 0;
    if (!active) return;
    reset(active);
    active = null;
  }

  function move(event) {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    if (reduced() || !enabled()) return;
    var el = event.target && event.target.closest ? event.target.closest('.magnetic, .btn-primary, .mk-button') : null;
    if (!isMagnetic(el)) {
      if (active) { reset(active); active = null; }
      return;
    }
    var rect = el.getBoundingClientRect();
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    var dx = event.clientX - cx;
    var dy = event.clientY - cy;
    var distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > RADIUS) {
      if (active === el) { reset(el); active = null; }
      return;
    }
    var pull = 1 - distance / RADIUS;
    el.style.setProperty('--mx', (dx / (distance || 1)) * MAX_PULL * pull + 'px');
    el.style.setProperty('--my', (dy / (distance || 1)) * MAX_PULL * pull + 'px');
    el.classList.add('is-magnetic-active');
    if (active && active !== el) reset(active);
    active = el;
  }

  // Press physics: squish on pointerdown, spring release handled by CSS.
  document.addEventListener('pointerdown', (event) => {
    const el = event.target.closest && event.target.closest('.btn, .stat-card-link, .avatar-link, .avatar[data-person-name], .mk-button');
    if (el && !el.disabled && !(el.closest && el.closest('.topbar'))) el.classList.add('is-pressed');
  }, { passive: true });
  ['pointerup', 'pointercancel'].forEach((type) => {
    document.addEventListener(type, () => {
      document.querySelectorAll('.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
    }, { passive: true });
  });

  document.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('pointerleave', function () { if (active) { reset(active); active = null; } });
  document.addEventListener('blur', function () { if (active) { reset(active); active = null; } });
})();
