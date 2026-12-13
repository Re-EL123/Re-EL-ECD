'use strict';

/* Progressive motion for the static marketing pages. All content is readable
   without this script. The animations use the site's existing GSAP copy. */
(function () {
  var reduceMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  function rotateLiveMessages() {
    var nodes = document.querySelectorAll('[data-live-rotator]');
    if (!nodes.length) return;
    var messages = [
      'Collector verified at the gate',
      'Register marked for 7 learners',
      'Pending release sent to reception',
      'Family notified on release'
    ];
    var index = 0;
    window.setInterval(function () {
      index = (index + 1) % messages.length;
      for (var i = 0; i < nodes.length; i += 1) nodes[i].textContent = messages[index];
    }, 2800);
  }

  function revealOnScroll() {
    var sections = document.querySelectorAll('.mk-section, .mk-final, .mk-strip');
    var i;
    for (i = 0; i < sections.length; i += 1) sections[i].classList.add('mk-reveal');
    if (!window.IntersectionObserver) {
      for (i = 0; i < sections.length; i += 1) sections[i].classList.add('is-visible');
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      for (var j = 0; j < entries.length; j += 1) {
        if (entries[j].isIntersecting) {
          entries[j].target.classList.add('is-visible');
          observer.unobserve(entries[j].target);
        }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });
    for (i = 0; i < sections.length; i += 1) observer.observe(sections[i]);
  }

  function parallax() {
    var visual = document.querySelector('[data-hero-visual]');
    if (!visual || !window.matchMedia('(pointer: fine)').matches) return;
    visual.addEventListener('mousemove', function (event) {
      var rect = visual.getBoundingClientRect();
      var x = (event.clientX - rect.left) / rect.width - 0.5;
      var y = (event.clientY - rect.top) / rect.height - 0.5;
      window.gsap.to('[data-float="device"]', { x: x * 12, duration: 0.6, ease: 'power2.out' });
      window.gsap.to('[data-float="phone"]', { x: x * -16, duration: 0.6, ease: 'power2.out' });
      window.gsap.to('[data-float="badge"]', { x: x * 8, y: -y * 6, duration: 0.6, ease: 'power2.out' });
    });
    visual.addEventListener('mouseleave', function () {
      window.gsap.to('[data-float="device"], [data-float="phone"], [data-float="badge"]',
        { x: 0, y: 0, duration: 0.8, ease: 'power2.out' });
    });
  }

  function init() {
    document.documentElement.classList.add('mk-motion');
    if (reduceMotion) return;

    rotateLiveMessages();
    revealOnScroll();

    if (!window.gsap) return;
    window.gsap.from('.mk-hero-copy > *', {
      y: 18, opacity: 0, duration: 0.7, stagger: 0.08, ease: 'power2.out', clearProps: 'transform,opacity'
    });
    window.gsap.from('[data-hero-visual]', {
      opacity: 0, scale: 0.97, duration: 0.9, delay: 0.15, ease: 'power2.out', clearProps: 'transform,opacity'
    });
    window.gsap.to('[data-float="device"]', { y: -10, duration: 3.2, repeat: -1, yoyo: true, ease: 'sine.inOut' });
    window.gsap.to('[data-float="phone"]', { y: 12, duration: 2.9, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 0.35 });
    window.gsap.to('[data-float="badge"]', { y: -7, duration: 2.5, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 0.6 });
    parallax();
  }

  ready(init);
})();
