'use strict';

/*
 * Progressive enhancement for static marketing pages. All essential content
 * is already in the HTML. This only improves WhatsApp links and old hash URLs.
 */
(function () {
  function configValue(name) {
    return String(window[name] || '').trim();
  }

  function digitsOnly(value) {
    return value.replace(/[^0-9]/g, '');
  }

  function whatsappUrl(number, message) {
    return 'https://wa.me/' + digitsOnly(number) + '?text=' + encodeURIComponent(message);
  }

  function enhanceWhatsApp() {
    var number = configValue('REEL_WHATSAPP_NUMBER');
    if (!number) return;
    var links = document.querySelectorAll('[data-whatsapp-message]');
    for (var i = 0; i < links.length; i += 1) {
      var link = links[i];
      var message = link.getAttribute('data-whatsapp-message');
      if (message) link.href = whatsappUrl(number, message);
    }
  }

  function redirectOldHash() {
    var hash = String(window.location.hash || '');
    if (hash.indexOf('#/') !== 0) return;
    if (window.location.pathname.indexOf('/app') === 0) return;
    window.location.replace('/app/' + hash);
  }

  function init() {
    enhanceWhatsApp();
    redirectOldHash();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
