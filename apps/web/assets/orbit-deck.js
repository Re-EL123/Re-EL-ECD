'use strict';

/* Orbit Deck: progressive 3D feature carousel. The static HTML keeps every
   feature card readable and crawlable before this script runs. */
(function () {
  function reduced() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function init(deck) {
    const cards = Array.prototype.slice.call(deck.querySelectorAll('[data-orbit-card]'));
    if (!cards.length) return;
    const total = cards.length;
    const dotsHost = deck.querySelector('[data-orbit-dots]');
    const live = deck.querySelector('[data-orbit-live]');
    const prev = deck.querySelector('[data-orbit-prev]');
    const next = deck.querySelector('[data-orbit-next]');
    const stage = deck.querySelector('[data-orbit-stage]');
    let index = 0;
    let timer = null;
    let paused = false;
    let pointerStart = null;

    deck.classList.add('is-enhanced');

    const dots = dotsHost ? Array.prototype.slice.call(dotsHost.querySelectorAll('[data-orbit-go]')) : [];

    function relative(position) {
      let value = (position - index + total) % total;
      if (value > total / 2) value -= total;
      return value;
    }

    function render() {
      cards.forEach((card, position) => {
        const offset = relative(position);
        card.classList.toggle('is-active', offset === 0);
        card.classList.toggle('is-prev', offset === -1);
        card.classList.toggle('is-next', offset === 1);
        card.classList.toggle('is-far', offset !== 0 && offset !== -1 && offset !== 1);
        card.setAttribute('aria-hidden', offset === 0 ? 'false' : 'true');
        card.querySelectorAll('a, button').forEach((link) => {
          if (offset === 0) link.removeAttribute('tabindex');
          else link.setAttribute('tabindex', '-1');
        });
      });
      dots.forEach((dot, position) => {
        dot.classList.toggle('is-active', position === index);
        if (position === index) dot.setAttribute('aria-current', 'true');
        else dot.removeAttribute('aria-current');
      });
      if (live && cards[index]) live.textContent = cards[index].getAttribute('data-orbit-label') || 'Feature';
    }

    function go(position) {
      index = (position + total) % total;
      render();
    }

    function stop() { if (timer) { window.clearInterval(timer); timer = null; } }
    function start() {
      if (reduced() || deck.getAttribute('data-orbit-autoplay') === 'false' || paused || timer) return;
      timer = window.setInterval(() => go(index + 1), 6500);
    }
    function pause() { paused = true; stop(); }
    function resume() { paused = false; start(); }

    if (prev) prev.addEventListener('click', () => { go(index - 1); start(); });
    if (next) next.addEventListener('click', () => { go(index + 1); start(); });
    dots.forEach((dot) => dot.addEventListener('click', () => {
      go(Number(dot.getAttribute('data-orbit-go')) || 0);
      start();
    }));

    if (stage) {
      stage.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); go(index - 1); start(); }
        if (event.key === 'ArrowRight') { event.preventDefault(); go(index + 1); start(); }
      });
      stage.addEventListener('pointerdown', (event) => { pointerStart = event.clientX; pause(); });
      stage.addEventListener('pointerup', (event) => {
        if (pointerStart == null) return;
        const delta = event.clientX - pointerStart;
        pointerStart = null;
        if (Math.abs(delta) > 45) go(index + (delta < 0 ? 1 : -1));
        resume();
      });
      stage.addEventListener('pointercancel', () => { pointerStart = null; resume(); });
    }

    deck.addEventListener('mouseenter', pause);
    deck.addEventListener('mouseleave', resume);
    deck.addEventListener('focusin', pause);
    deck.addEventListener('focusout', resume);
    if (document.visibilityState) {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) stop(); else start();
      });
    }

    render();
    start();
  }

  function initAll() {
    const decks = document.querySelectorAll('[data-orbit-deck]');
    Array.prototype.slice.call(decks).forEach(init);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
})();
