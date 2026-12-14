'use strict';

/*
 * Accessible, progressive installation banner.
 *
 * Native Chromium installation uses beforeinstallprompt + prompt(). Browsers
 * without that API, especially iOS Safari, receive accurate manual steps.
 * Nothing here can force an operating system to offer installation.
 */
(function () {
  var STORAGE_KEY = 'reel.installPrompt.dismissedUntil';
  var INSTALLED_KEY = 'reel.installPrompt.installed';
  var SIGNED_UP_KEY = 'reel.installPrompt.signedUpAt';
  var REMIND_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
  var FALLBACK_DELAY_MS = 1400;
  var SIGNUP_SHOW_DELAY_MS = 800;
  var justSignedUp = false;
  var deferredPrompt = null;
  var banner = null;
  var scheduled = false;
  var memoryDismissed = false;

  function readStorage(key) {
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  }

  function writeStorage(key, value) {
    try { window.localStorage.setItem(key, value); } catch (error) { /* private mode */ }
  }

  function removeStorage(key) {
    try { window.localStorage.removeItem(key); } catch (error) { /* private mode */ }
  }

  function userAgent() { return String(window.navigator && window.navigator.userAgent || ''); }

  function lowerAgent() { return userAgent().toLowerCase(); }

  function isIOS() {
    var ua = userAgent();
    var platform = String(window.navigator && window.navigator.platform || '');
    var touchPoints = Number(window.navigator && window.navigator.maxTouchPoints || 0);
    return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
  }

  function isIPhone() { return /iPhone|iPod/.test(userAgent()); }

  function isIPad() {
    var ua = userAgent();
    var platform = String(window.navigator && window.navigator.platform || '');
    var touchPoints = Number(window.navigator && window.navigator.maxTouchPoints || 0);
    return /iPad/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
  }

  function isAndroid() { return /android/i.test(userAgent()); }

  function isSafari() {
    var ua = lowerAgent();
    if (ua.indexOf('safari') === -1) return false;
    return ua.indexOf('crios') === -1 && ua.indexOf('fxios') === -1 &&
      ua.indexOf('edgios') === -1 && ua.indexOf('opios') === -1 &&
      ua.indexOf('chrome') === -1 && ua.indexOf('chromium') === -1 &&
      ua.indexOf('edg') === -1 && ua.indexOf('opr') === -1;
  }

  function isChrome() {
    var ua = lowerAgent();
    return (ua.indexOf('chrome') !== -1 || ua.indexOf('chromium') !== -1 || ua.indexOf('crios') !== -1) &&
      ua.indexOf('edg') === -1 && ua.indexOf('opr') === -1 && ua.indexOf('samsungbrowser') === -1;
  }

  function isEdge() {
    var ua = lowerAgent();
    return ua.indexOf('edg') !== -1 || ua.indexOf('edgios') !== -1 || ua.indexOf('edga') !== -1 || ua.indexOf('edge') !== -1;
  }

  function isMobile() { return isIOS() || isAndroid(); }

  function matchMedia(query) {
    try { return Boolean(window.matchMedia && window.matchMedia(query).matches); } catch (error) { return false; }
  }

  function isStandalone() {
    var nav = window.navigator || {};
    return Boolean(nav.standalone) || matchMedia('(display-mode: standalone)') ||
      matchMedia('(display-mode: fullscreen)') || matchMedia('(display-mode: minimal-ui)');
  }

  function signedUpAt() {
    var value = Number(readStorage(SIGNED_UP_KEY) || 0);
    return isFinite(value) && value > 0 ? value : 0;
  }

  function hasSession() {
    try { return Boolean(window.ReelApp && window.ReelApp.session); } catch (error) { return false; }
  }

  // The banner is for people who have actually signed up and have not
  // installed the app yet: either they just completed signup in this page
  // load, or they hold a live signed-in session (which only signup can
  // create). A signup recorded in an earlier visit is not enough on its
  // own, so the banner never appears on the signed-out login screen.
  function eligible() {
    if (isStandalone() || dismissed()) return false;
    return justSignedUp || hasSession();
  }

  function noteSignup() {
    justSignedUp = true;
    memoryDismissed = false;
    removeStorage(STORAGE_KEY);
    writeStorage(SIGNED_UP_KEY, String(Date.now()));
    window.setTimeout(function () { showIfAllowed(); }, SIGNUP_SHOW_DELAY_MS);
  }

  function dismissed() {
    if (memoryDismissed || readStorage(INSTALLED_KEY) === '1') return true;
    var until = Number(readStorage(STORAGE_KEY) || 0);
    return isFinite(until) && until > Date.now();
  }

  function modeForDevice() {
    if (isIOS()) {
      if (!isSafari()) return 'ios-open-safari';
      return isIPad() ? 'ipad-safari' : 'iphone-safari';
    }
    if (isAndroid()) return 'android-chrome';
    if (isChrome() || isEdge()) return 'desktop-chromium';
    if (isSafari()) return 'safari-other';
    return 'manual';
  }

  function titleFor(mode) {
    if (mode === 'native') return 'Install Re-EL ECD';
    if (mode === 'iphone-safari' || mode === 'ipad-safari') return 'Add Re-EL ECD to your Home Screen';
    if (mode === 'ios-open-safari') return 'Open Re-EL ECD in Safari';
    return 'Install Re-EL ECD on this device';
  }

  function copyFor(mode) {
    if (mode === 'native') return 'Keep your centre one click away, open it in app style, and start faster. No app store download is needed.';
    if (mode === 'iphone-safari' || mode === 'ipad-safari') return 'Create a home-screen app for faster access. It uses this page in a simpler app-style window.';
    if (mode === 'ios-open-safari') return 'iPhone and iPad web apps are installed from Safari using Add to Home Screen.';
    if (mode === 'android-chrome') return 'Add Re-EL ECD to your home screen for faster launching and app-style use.';
    if (mode === 'desktop-chromium') return 'Install Re-EL ECD on this computer or Chromebook. It remains a web app, not an app store download.';
    if (mode === 'safari-other') return 'Add Re-EL ECD to your Dock or Home Screen when your Safari version offers it.';
    return 'Check your browser menu for Install app, Add to Home Screen, Add to Dock, or Install this site as an app.';
  }

  function stepsFor(mode) {
    if (mode === 'iphone-safari' || mode === 'ipad-safari') {
      return [
        'Tap the Share button.',
        'Scroll if needed and tap Add to Home Screen.',
        'Tap Add. Return to your Home Screen and open Re-EL ECD.'
      ];
    }
    if (mode === 'ios-open-safari') {
      return [
        'Open this page in Safari.',
        'Tap Share, then Add to Home Screen.',
        'Tap Add and launch Re-EL ECD from your Home Screen.'
      ];
    }
    if (mode === 'android-chrome') {
      return [
        'Open the browser menu with the three dots.',
        'Choose Install app or Add to Home screen.',
        'Confirm Install or Add.'
      ];
    }
    if (mode === 'desktop-chromium') {
      var browser = isEdge() ? 'Edge' : 'Chrome';
      return [
        'Use the install icon in the address bar, or open the browser menu.',
        browser === 'Edge' ? 'Choose Apps, then Install this site as an app.' : 'Choose Install Re-EL ECD or Install app.',
        'Confirm Install.'
      ];
    }
    if (mode === 'safari-other') {
      return [
        'Open the Safari File menu.',
        'Choose Add to Dock when available.',
        'Confirm Add. Older Safari versions may not support web app installation.'
      ];
    }
    return [
      'Open your browser menu.',
      'Look for Install app, Add to Home Screen, Add to Dock, or Install this site as an app.',
      'Confirm installation. If it is not listed, this browser or OS version cannot install web apps.'
    ];
  }

  function iconUrl() {
    var link = document.querySelector('link[rel="apple-touch-icon"], link[rel="icon"]');
    if (link && link.href) return link.href;
    return '/assets/branding/logo-re-el-ecd-192.png';
  }

  function render(mode) {
    var active = ensureBanner();
    var native = mode === 'native';
    var title = titleFor(mode);
    var steps = native ? [] : stepsFor(mode);
    var stepsHtml = '';
    var i;
    for (i = 0; i < steps.length; i += 1) {
      stepsHtml += '<li><span class="install-step-number">' + String(i + 1) + '</span><span>' + steps[i] + '</span></li>';
    }
    active.setAttribute('data-install-mode', mode);
    active.innerHTML =
      '<div class="install-banner-glow" aria-hidden="true"></div>' +
      '<div class="install-banner-icon"><img src="' + iconUrl().replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '" alt="" width="52" height="52"></div>' +
      '<div class="install-banner-copy">' +
        '<div class="install-eyebrow">Install app</div>' +
        '<h2 class="install-title" id="reel-install-title">' + title + '</h2>' +
        '<p class="install-text" id="reel-install-description">' + copyFor(mode) + '</p>' +
        (stepsHtml ? '<ol class="install-steps">' + stepsHtml + '</ol>' : '') +
        '<div class="install-actions">' +
          (native ? '<button class="btn btn-primary btn-sm" type="button" data-install-action="install">Install app</button>' : '') +
          '<button class="btn btn-secondary btn-sm" type="button" data-install-action="dismiss">Not now</button>' +
        '</div>' +
      '</div>' +
      '<button class="install-close" type="button" data-install-action="dismiss" aria-label="Close installation prompt">' +
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg>' +
      '</button>';
  }

  function ensureBanner() {
    if (banner) return banner;
    banner = document.createElement('section');
    banner.id = 'reel-install-banner';
    banner.className = 'install-banner';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-modal', 'false');
    banner.setAttribute('aria-labelledby', 'reel-install-title');
    banner.setAttribute('aria-describedby', 'reel-install-description');
    banner.setAttribute('aria-live', 'polite');
    banner.hidden = true;
    banner.addEventListener('click', onBannerClick);
    document.body.appendChild(banner);
    return banner;
  }

  function reveal() {
    var active = ensureBanner();
    active.hidden = false;
    active.classList.add('is-visible');
    document.documentElement.classList.add('reel-install-visible');
  }

  function hide() {
    if (!banner) return;
    banner.hidden = true;
    banner.classList.remove('is-visible');
    document.documentElement.classList.remove('reel-install-visible');
  }

  function dismiss() {
    memoryDismissed = true;
    writeStorage(STORAGE_KEY, String(Date.now() + REMIND_AFTER_MS));
    hide();
  }

  function markInstalled() {
    memoryDismissed = true;
    writeStorage(INSTALLED_KEY, '1');
    removeStorage(STORAGE_KEY);
    deferredPrompt = null;
    hide();
  }

  function show(mode) {
    if (isStandalone()) { hide(); return false; }
    render(mode || (deferredPrompt ? 'native' : modeForDevice()));
    reveal();
    return true;
  }

  function showIfAllowed(mode) {
    if (!eligible()) return false;
    return show(mode);
  }

  function fallbackMode() { return modeForDevice(); }

  function scheduleFallback() {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(function () {
      if (!deferredPrompt && eligible()) show(fallbackMode());
    }, FALLBACK_DELAY_MS);
  }

  function install() {
    if (!deferredPrompt) {
      render(modeForDevice());
      reveal();
      return;
    }
    var prompt = deferredPrompt;
    deferredPrompt = null;
    try {
      var result = prompt.prompt();
      if (result && typeof result.catch === 'function') result.catch(function () { /* user or browser cancelled */ });
      if (prompt.userChoice && typeof prompt.userChoice.then === 'function') {
        prompt.userChoice.then(function (choice) {
          if (choice && choice.outcome === 'accepted') markInstalled(); else dismiss();
        }, dismiss);
      } else {
        dismiss();
      }
    } catch (error) {
      render(modeForDevice());
      reveal();
    }
  }

  function onBannerClick(event) {
    var target = event.target;
    while (target && target !== banner && !target.getAttribute('data-install-action')) target = target.parentNode;
    if (!target || target === banner) return;
    var action = target.getAttribute('data-install-action');
    if (action === 'install') install(); else dismiss();
  }

  window.addEventListener('beforeinstallprompt', function (event) {
    if (isStandalone()) return;
    event.preventDefault();
    deferredPrompt = event;
    if (eligible()) show('native');
  });

  window.addEventListener('appinstalled', markInstalled);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && banner && !banner.hidden) dismiss();
  });

  function init() {
    // Launched as the installed app (home screen / dock): remember that
    // this device has installed, so the banner never nags in a browser tab.
    if (isStandalone()) writeStorage(INSTALLED_KEY, '1');
    scheduleFallback();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.addEventListener('load', scheduleFallback);

  window.ReelInstallPrompt = {
    show: show, hide: hide, dismiss: dismiss, isStandalone: isStandalone,
    modeForDevice: modeForDevice, noteSignup: noteSignup, maybeShow: showIfAllowed, eligible: eligible
  };
})();
