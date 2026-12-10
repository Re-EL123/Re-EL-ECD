'use strict';
/**
 * Content protection deterrents.
 *
 * These make casual downloading and screenshotting harder. They cannot stop
 * operating-system screen capture, a phone camera, or DevTools. Real security
 * comes from access control, audit logs and not storing sensitive data where
 * it should not be.
 */
(function () {
  const R = window.Reel = window.Reel || {};
  let mode = null;
  let bound = false;

  function isEditing(target) {
    return Boolean(target && target.closest && target.closest('input, textarea, [contenteditable="true"]'));
  }

  function onContextMenu(event) {
    const target = event.target;
    if (mode === 'public' && target && target.closest && target.closest('.protect-image, video.protect-image')) {
      event.preventDefault();
    }
  }

  function onDragStart(event) {
    const target = event.target;
    if (target && target.closest && target.closest('.protect-image, video.protect-image')) event.preventDefault();
  }

  function onKeyDown(event) {
    if (!event) return;
    const key = String(event.key || '');
    const mod = event.ctrlKey || event.metaKey;
    if (mode === 'public' && mod && key.toLowerCase() === 's') {
      event.preventDefault();
      return;
    }
    if (mode !== 'app') return;
    // PrintScreen and common screenshot chords. The OS may still capture first.
    if (key === 'PrintScreen' || key === 'Print') { event.preventDefault(); return; }
    if (mod && event.shiftKey && ['3', '4', '5', 's', 'S'].includes(key)) event.preventDefault();
  }

  function applyMode(next) {
    mode = next;
    document.documentElement.dataset.contentMode = next || 'other';
    renderWatermark();
  }

  function renderWatermark() {
    if (mode !== 'app' || !R.appWatermark) {
      document.documentElement.removeAttribute('data-watermark');
      return;
    }
    document.documentElement.setAttribute('data-watermark', R.appWatermark);
  }

  function init() {
    if (bound) return;
    bound = true;
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('dragstart', onDragStart, true);
    document.addEventListener('keydown', onKeyDown, true);
  }

  R.protect = {
    init,
    setMode: applyMode,
    setWatermark(text) { R.appWatermark = String(text || ''); renderWatermark(); },
    get mode() { return mode; }
  };
})();
