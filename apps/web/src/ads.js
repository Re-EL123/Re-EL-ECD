'use strict';

/* Ad delivery for signed-in areas.
   Asks the API for one ad per placement (banner, inline, popup) targeted
   at the viewer by the server (audience, schedule and frequency are all
   enforced server-side), renders the creative, and reports impressions,
   clicks, dismissals and video engagement. Ads appear only after signup
   sign-in (a session must exist) and never on signed-out pages. */
(function () {
  var R = window.Reel = window.Reel || {};
  var PLACEMENTS = ['banner', 'inline', 'popup'];
  var state = { area: null, started: false };
  var seenImpression = {};
  var seenPopup = {};
  var dismissedKinds = {};
  var observer = null;

  function esc(value) { return R.esc ? R.esc(value) : String(value || ''); }
  function attr(value) { return R.attr ? R.attr(value) : String(value || '').replace(/"/g, '&quot;'); }

  function device() {
    try {
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 760) return 'mobile';
      if (window.innerWidth < 760) return 'mobile';
      return 'desktop';
    } catch (error) { return 'desktop'; }
  }

  function hasSession() {
    try { return Boolean(window.ReelApp && ReelApp.session); } catch (error) { return false; }
  }

  function track(ad, eventType, placement) {
    if (!ad || !ad.id || !R.api) return;
    try {
      var request = R.api('POST', '/ads/' + encodeURIComponent(ad.id) + '/events', {
        eventType: eventType, placement: placement || ad.kind, device: device(), area: state.area
      });
      if (request && request.catch) request.catch(function () { /* analytics is best-effort */ });
    } catch (error) { /* analytics is best-effort */ }
  }

  function creativeHtml(ad) {
    if (ad.creativeType === 'video' && ad.videoUrl) {
      return '<video class="ad-media" src="' + attr(ad.videoUrl) + '" autoplay muted loop playsinline preload="auto" aria-label="' + attr(ad.headline || 'Sponsored video') + '"></video>';
    }
    if (ad.creativeType === 'image' && ad.imageUrl) {
      return '<img class="ad-media" src="' + attr(ad.imageUrl) + '" alt="' + attr(ad.headline || 'Sponsored') + '" loading="lazy">';
    }
    return '';
  }

  function linkAttrs(ad) {
    if (!ad.linkUrl) return '';
    var external = /^https?:\/\//i.test(ad.linkUrl);
    return 'href="' + attr(ad.linkUrl) + '"' + (external ? ' target="_blank" rel="noopener sponsored"' : '');
  }

  function unitHtml(ad, placement) {
    var media = creativeHtml(ad);
    var linkedMedia = ad.linkUrl ? '<a class="ad-media-link" data-ad-link ' + linkAttrs(ad) + '>' + media + '</a>' : media;
    var text = '';
    if (ad.headline || ad.bodyText || ad.creativeType === 'text') {
      text = '<div class="ad-copy">' +
        (ad.headline ? '<strong class="ad-headline">' + esc(ad.headline) + '</strong>' : '') +
        (ad.bodyText ? '<span class="ad-body">' + esc(ad.bodyText) + '</span>' : '') +
        (ad.linkUrl && media ? '<span class="ad-cta">Learn more</span>' : '') +
        '</div>';
    }
    var close = (ad.closeable !== false || placement === 'popup')
      ? '<button type="button" class="ad-close" data-ad-dismiss aria-label="Dismiss advertisement">&times;</button>' : '';
    var wholeLink = !media && ad.linkUrl;
    return '<div class="ad-unit ad-unit-' + placement + (wholeLink ? ' ad-unit-linked' : '') + '" data-ad-id="' + attr(ad.id) + '">' +
      '<span class="ad-label">Sponsored</span>' + close +
      (wholeLink
        ? '<a class="ad-text-link" data-ad-link ' + linkAttrs(ad) + '>' + text + '</a>'
        : '<div class="ad-unit-main">' + linkedMedia + text + '</div>') +
      '</div>';
  }

  function observeUnit(unit, ad, placement) {
    if (typeof IntersectionObserver !== 'function') {
      markImpression(unit, ad, placement);
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            var el = entry.target;
            window.setTimeout(function () {
              if (el.isConnected && el.getBoundingClientRect().top < window.innerHeight) {
                markImpression(el, el._ad, el._placement);
              }
            }, 800);
            observer.unobserve(el);
          }
        });
      }, { threshold: 0.5 });
    }
    unit._ad = ad;
    unit._placement = placement;
    observer.observe(unit);
  }

  function markImpression(unit, ad, placement) {
    var key = String(ad.id) + ':' + placement;
    if (seenImpression[key]) return;
    seenImpression[key] = true;
    track(ad, 'impression', placement);
    var video = unit.querySelector('video');
    if (video) {
      video.addEventListener('play', function () { track(ad, 'video_play', placement); }, { once: true });
      var completeSent = false;
      video.addEventListener('timeupdate', function () {
        if (!completeSent && video.duration && video.currentTime >= video.duration - 0.35) {
          completeSent = true;
          track(ad, 'video_complete', placement);
        }
      });
    }
  }

  function bindUnit(scope, ad, placement) {
    scope.addEventListener('click', function (event) {
      var dismissBtn = event.target.closest ? event.target.closest('[data-ad-dismiss]') : null;
      if (dismissBtn) {
        event.preventDefault();
        track(ad, 'dismiss', placement);
        dismissedKinds[placement] = true;
        hidePlacement(placement);
        return;
      }
      var link = event.target.closest ? event.target.closest('[data-ad-link]') : null;
      if (link) track(ad, 'click', placement);
    });
  }

  function slotFor(placement) {
    if (placement === 'banner') return document.getElementById('reel-ad-slot');
    if (placement === 'inline') return document.getElementById('reel-ad-inline');
    return null;
  }

  function hidePlacement(placement) {
    if (placement === 'popup') { closePopup(); return; }
    var slot = slotFor(placement);
    if (slot) { slot.hidden = true; slot.innerHTML = ''; }
  }

  function renderPlacement(ad, placement) {
    if (!ad) return;
    if (placement === 'popup') { showPopup(ad); return; }
    var slot = slotFor(placement);
    if (!slot) return;
    slot.innerHTML = unitHtml(ad, placement);
    slot.hidden = false;
    var unit = slot.querySelector('.ad-unit');
    if (unit) {
      bindUnit(slot, ad, placement);
      observeUnit(unit, ad, placement);
    }
  }

  function showPopup(ad) {
    if (!ad || seenPopup[ad.id]) return;
    seenPopup[ad.id] = true;
    closePopup();
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop ad-popup-backdrop';
    backdrop.id = 'reel-ad-popup';
    backdrop.innerHTML = '<div class="modal modal-narrow ad-popup" role="dialog" aria-modal="true" aria-label="Sponsored message">' +
      unitHtml(ad, 'popup') + '</div>';
    document.body.appendChild(backdrop);
    var unit = backdrop.querySelector('.ad-unit');
    if (unit) {
      bindUnit(backdrop, ad, 'popup');
      markImpression(unit, ad, 'popup');
    }
    backdrop.addEventListener('click', function (event) {
      if (event.target === backdrop) {
        track(ad, 'dismiss', 'popup');
        closePopup();
      }
    });
    backdrop._esc = function (event) {
      if (event.key === 'Escape') { track(ad, 'dismiss', 'popup'); closePopup(); }
    };
    document.addEventListener('keydown', backdrop._esc);
    var closeBtn = backdrop.querySelector('[data-ad-dismiss]');
    if (closeBtn) closeBtn.focus();
  }

  function closePopup() {
    var existing = document.getElementById('reel-ad-popup');
    if (!existing) return;
    if (existing._esc) document.removeEventListener('keydown', existing._esc);
    existing.remove();
  }

  function fetchPlacement(placement, area) {
    if (dismissedKinds[placement]) return Promise.resolve(null);
    return R.api('GET', '/ads/serve?kind=' + encodeURIComponent(placement) + '&area=' + encodeURIComponent(area))
      .then(function (res) { return res && res.data ? res.data.ad : null; })
      .catch(function () { return null; });
  }

  function start(area) {
    if (!hasSession()) return;
    var nextArea = area || 'app';
    if (state.started && state.area === nextArea) return;
    state.area = nextArea;
    state.started = true;
    PLACEMENTS.forEach(function (placement) {
      fetchPlacement(placement, nextArea).then(function (ad) {
        if (ad && state.area === nextArea) renderPlacement(ad, placement);
      });
    });
  }

  function onArea(area) {
    if (!hasSession()) return;
    start(area || 'app');
  }

  function refresh() {
    state.started = false;
    if (state.area) start(state.area);
  }

  R.ads = { start: start, onArea: onArea, refresh: refresh, track: track, placements: PLACEMENTS };
})();
