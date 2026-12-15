'use strict';

/*
 * Cookie and storage consent banner (app shell and marketing site).
 *
 * Essential storage (session/CSRF cookies) is always on because the app
 * cannot work without it. Analytics (GA4 + first-party diagnostics) and
 * functional storage (theme/workspace preferences and offline downloads)
 * are opt-in: nothing is granted until the visitor chooses. The choice is
 * stored locally, can be changed any time via a Cookie settings link
 * ([data-cookie-settings] elements open the preferences), and applies
 * immediately: analytics consent is pushed to Reel.analytics, and choosing
 * Essential only clears stored functional preferences and cached offline
 * data (the sync outbox is always kept, so queued work is never lost).
 */
(function () {
  var STORAGE_KEY = 'reel.cookieConsent.v1';
  var VERSION = 1;
  var SHOW_DELAY_MS = 500;
  var FUNCTIONAL_KEYS = [
    'reel.theme', 'reel.density', 'reel.activeOrganisation', 'reel.sidebar', 'reel.voiceUri'
  ];
  var banner = null;
  var prefsPanel = null;

  function readChoice() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.v !== VERSION) return null;
      return {
        v: VERSION,
        analytics: parsed.analytics === 'granted' ? 'granted' : 'denied',
        functional: parsed.functional === 'granted' ? 'granted' : 'denied',
        ts: Number(parsed.ts || 0)
      };
    } catch (error) { return null; }
  }

  function hasChoice() { return Boolean(readChoice()); }

  // Undecided visitors keep today's behaviour; only an explicit denial
  // stops functional storage.
  function functionalAllowed() {
    var choice = readChoice();
    return !choice || choice.functional === 'granted';
  }

  function analyticsAllowed() {
    var choice = readChoice();
    return Boolean(choice && choice.analytics === 'granted');
  }

  function clearFunctionalStorage() {
    FUNCTIONAL_KEYS.forEach(function (key) {
      try { window.localStorage.removeItem(key); } catch (error) { /* private mode */ }
    });
    try {
      if (window.Reel && Reel.offline && Reel.offline.wipe) Reel.offline.wipe();
    } catch (error) { /* offline storage is optional */ }
  }

  function applyChoice(choice) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        v: VERSION, analytics: choice.analytics, functional: choice.functional, ts: Date.now()
      }));
    } catch (error) { /* remember for this page only */ }
    if (window.Reel && Reel.analytics && Reel.analytics.setConsent) {
      Reel.analytics.setConsent(choice.analytics);
    }
    if (choice.functional !== 'granted') clearFunctionalStorage();
  }

  function saveAndHide(analytics, functional) {
    applyChoice({ analytics: analytics, functional: functional });
    hide();
  }

  function ensureBanner() {
    if (banner) return banner;
    banner = document.createElement('section');
    banner.id = 'reel-cookie-banner';
    banner.className = 'cookie-banner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Cookie preferences');
    banner.setAttribute('aria-describedby', 'reel-cookie-desc');
    banner.hidden = true;
    banner.innerHTML =
      '<div class="cookie-banner-copy">' +
        '<strong class="cookie-title">We value your privacy</strong>' +
        '<p id="reel-cookie-desc" class="cookie-text">Essential cookies keep you signed in and protect forms, and are always on. With your permission we also use analytics to understand aggregate usage and functional storage to remember preferences and offline downloads. No advertising trackers or cross-site profiling. Read our <a class="cookie-policy-link" href="/app/#/legal/cookies">Cookie Policy</a>.</p>' +
        '<div class="cookie-prefs" data-cookie-prefs hidden>' +
          prefRow('essential', 'Essential', 'Sign-in session and form protection. Always on.', true, true) +
          prefRow('analytics', 'Analytics', 'Optional diagnostics (GA4) that help us fix bugs and improve the product. No personal or child data is sent.', false, false) +
          prefRow('functional', 'Functional', 'Remembers preferences such as theme and workspace, and keeps downloads you explicitly save for offline use.', false, false) +
          '<div class="cookie-prefs-actions">' +
            '<button type="button" class="cookie-btn cookie-btn-primary" data-cookie-action="save">Save choices</button>' +
            '<button type="button" class="cookie-btn cookie-btn-ghost" data-cookie-action="back">Back</button>' +
          '</div>' +
        '</div>' +
        '<div class="cookie-actions" data-cookie-actions>' +
          '<button type="button" class="cookie-btn cookie-btn-primary" data-cookie-action="all">Accept all</button>' +
          '<button type="button" class="cookie-btn cookie-btn-secondary" data-cookie-action="essential">Essential only</button>' +
          '<button type="button" class="cookie-btn cookie-btn-ghost" data-cookie-action="customise">Customise</button>' +
        '</div>' +
      '</div>';
    prefsPanel = banner.querySelector('[data-cookie-prefs]');
    banner.addEventListener('click', onBannerClick);
    document.body.appendChild(banner);
    return banner;
  }

  function prefRow(key, title, description, locked, checkedByDefault) {
    return '<div class="cookie-pref-row">' +
      '<div class="cookie-pref-copy"><strong>' + title + '</strong><span>' + description + '</span></div>' +
      '<label class="cookie-switch">' +
        '<input type="checkbox" data-cookie-pref="' + key + '"' + (locked ? ' checked disabled' : '') + (checkedByDefault ? ' checked' : '') + '>' +
        '<span class="cookie-switch-track" aria-hidden="true"></span>' +
        '<span class="cookie-switch-label">' + (locked ? 'Always on' : 'Off') + '</span>' +
      '</label>' +
    '</div>';
  }

  function syncSwitchLabels() {
    if (!banner) return;
    banner.querySelectorAll('[data-cookie-pref]').forEach(function (input) {
      if (input.disabled) return;
      var label = input.parentNode && input.parentNode.querySelector('.cookie-switch-label');
      if (label) label.textContent = input.checked ? 'On' : 'Off';
    });
  }

  function showPrefs(show) {
    if (!banner || !prefsPanel) return;
    prefsPanel.hidden = !show;
    var actions = banner.querySelector('[data-cookie-actions]');
    if (actions) actions.hidden = show;
    if (show) {
      var choice = readChoice();
      banner.querySelectorAll('[data-cookie-pref]').forEach(function (input) {
        if (input.disabled) return;
        var key = input.getAttribute('data-cookie-pref');
        input.checked = choice ? choice[key] === 'granted' : false;
      });
      syncSwitchLabels();
    }
  }

  function reveal() {
    var active = ensureBanner();
    active.hidden = false;
    active.classList.add('is-visible');
  }

  function hide() {
    if (!banner) return;
    banner.hidden = true;
    banner.classList.remove('is-visible');
    showPrefs(false);
  }

  function maybeShow() {
    if (hasChoice()) return false;
    reveal();
    return true;
  }

  function openPreferences() {
    reveal();
    showPrefs(true);
  }

  function prefValue(key) {
    if (!banner) return false;
    var input = banner.querySelector('[data-cookie-pref="' + key + '"]');
    return Boolean(input && input.checked);
  }

  function onBannerClick(event) {
    var target = event.target;
    while (target && target !== banner && !target.getAttribute('data-cookie-action')) target = target.parentNode;
    if (!target || target === banner) return;
    var action = target.getAttribute('data-cookie-action');
    if (action === 'all') saveAndHide('granted', 'granted');
    else if (action === 'essential') saveAndHide('denied', 'denied');
    else if (action === 'customise') showPrefs(true);
    else if (action === 'back') showPrefs(false);
    else if (action === 'save') {
      saveAndHide(prefValue('analytics') ? 'granted' : 'denied', prefValue('functional') ? 'granted' : 'denied');
    }
  }

  function onDocumentClick(event) {
    var target = event.target;
    if (target && target.closest && target.closest('[data-cookie-settings]')) {
      event.preventDefault();
      openPreferences();
    }
  }

  function init() {
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('change', function (event) {
      if (event.target && event.target.getAttribute && event.target.getAttribute('data-cookie-pref')) syncSwitchLabels();
    });
    if (!hasChoice()) window.setTimeout(maybeShow, SHOW_DELAY_MS);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.ReelCookieConsent = {
    hasChoice: hasChoice,
    choice: readChoice,
    functionalAllowed: functionalAllowed,
    analyticsAllowed: analyticsAllowed,
    saveAndHide: saveAndHide,
    maybeShow: maybeShow,
    openPreferences: openPreferences,
    hide: hide
  };
})();
