'use strict';

/* Canvas rain and lightning for the Today day scene. Killable by reduced
   motion; cleans up when the scene element is replaced by a re-render. */
(function () {
  const R = window.Reel = window.Reel || {};
  const reduced = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function rainProfile(kind, intensity) {
    const level = Math.max(1, Math.min(3, Number(intensity) || 1));
    if (kind === 'drizzle') return { count: 42 * level, lenMin: 5, lenMax: 9, speed: 200 + level * 40, width: 0.7, opacity: 0.35, splash: 0.15 };
    if (kind === 'thunder' && level >= 3) return { count: 300, lenMin: 22, lenMax: 38, speed: 880, width: 1.5, opacity: 0.62, splash: 0.55 };
    if (kind === 'thunder') return { count: 190, lenMin: 16, lenMax: 28, speed: 720, width: 1.3, opacity: 0.55, splash: 0.45 };
    return {
      count: [0, 95, 170, 270][level],
      lenMin: [0, 12, 16, 22][level], lenMax: [0, 20, 28, 38][level],
      speed: [0, 520, 690, 870][level], width: [0, 1, 1.3, 1.6][level],
      opacity: [0, 0.45, 0.58, 0.68][level], splash: [0, 0.3, 0.45, 0.6][level]
    };
  }

  function boltPath(width, height, startX, rng) {
    const random = typeof rng === 'function' ? rng : Math.random;
    const segments = 8 + Math.floor(random() * 4);
    const endY = height * (0.55 + random() * 0.18);
    const points = [[startX, -10]];
    let x = startX;
    for (let i = 1; i < segments; i += 1) {
      x += (random() - 0.5) * width * 0.09;
      points.push([x, (endY * i) / segments]);
    }
    points.push([x + (random() - 0.5) * 24, endY]);
    const branches = [];
    const branchCount = 1 + Math.floor(random() * 3);
    for (let b = 0; b < branchCount; b += 1) {
      const from = points[2 + Math.floor(random() * Math.max(1, points.length - 4))] || points[1];
      const dir = random() > 0.5 ? 1 : -1;
      const len = 30 + random() * 70;
      branches.push([[from[0], from[1]], [from[0] + dir * len * 0.6, from[1] + len * 0.55],
        [from[0] + dir * len, from[1] + len * 1.05]]);
    }
    const line = (pts) => pts.map((p) => Math.round(p[0]) + ',' + Math.round(p[1])).join(' ');
    return {
      main: line(points),
      branches: branches.map(line),
      points
    };
  }

  let audioCtx = null;
  function rumble(delayMs, volume) {
    try {
      const prefs = R.feedback && R.feedback.prefs ? R.feedback.prefs() : { sound: true };
      if (!prefs.sound) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') { audioCtx.resume().catch(() => {}); return; }
      const startAt = audioCtx.currentTime + (delayMs || 0) / 1000;
      const duration = 1.4;
      const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * duration, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.03 * white) / 1.03; // brown-ish noise
        data[i] = last * 3.2;
      }
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 140;
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(volume || 0.1, startAt + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
      source.connect(filter).connect(gain).connect(audioCtx.destination);
      source.start(startAt);
    } catch (error) { /* audio is decorative */ }
  }

  function startRain(scene, canvas) {
    const kind = scene.getAttribute('data-weather') || 'rain';
    const intensity = Number(scene.getAttribute('data-intensity') || 1);
    const wind = Number(scene.getAttribute('data-wind') || 0);
    const profile = rainProfile(kind === 'thunder' ? 'thunder' : kind, intensity);
    const ctx = canvas.getContext('2d');
    let drops = [];
    let splashes = [];
    let ripples = [];
    let raf = 0;
    let lastTs = 0;
    let width = 0;
    let height = 0;

    function seed() {
      drops = Array.from({ length: profile.count }, () => ({
        x: Math.random() * (width + 80) - 40,
        y: Math.random() * height,
        len: profile.lenMin + Math.random() * (profile.lenMax - profile.lenMin),
        speed: profile.speed * (0.82 + Math.random() * 0.36),
        w: profile.width * (0.8 + Math.random() * 0.5),
        o: profile.opacity * (0.65 + Math.random() * 0.55)
      }));
    }

    function resize() {
      const rect = scene.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!drops.length) seed();
    }

    function frame(ts) {
      raf = 0;
      const nowKind = scene.getAttribute('data-weather') || '';
      if (!scene.isConnected) {
        ctx.clearRect(0, 0, width, height);
        return;
      }
      if (document.hidden) {
        raf = window.requestAnimationFrame(frame);
        return;
      }
      if (!['rain', 'drizzle', 'thunder'].includes(nowKind)) {
        // Weather changed under this node: wipe the last frame so stale
        // rain can never linger over a clearer sky, then stop.
        ctx.clearRect(0, 0, width, height);
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      ctx.clearRect(0, 0, width, height);
      const slant = Math.max(-3, Math.min(7, wind * 0.16));
      const groundY = height * 0.84;
      ctx.lineCap = 'round';
      for (const drop of drops) {
        const dx = slant * drop.len * 0.06;
        ctx.strokeStyle = 'rgba(214,236,255,' + drop.o.toFixed(2) + ')';
        ctx.lineWidth = drop.w;
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - dx, drop.y - drop.len);
        ctx.stroke();
        drop.y += drop.speed * dt;
        drop.x += slant * dt * 6;
        if (drop.y >= groundY + Math.random() * 18) {
          if (Math.random() < profile.splash) {
            splashes.push({ x: drop.x, y: Math.min(drop.y, height - 8), vx: (Math.random() - 0.5) * 60, vy: -(30 + Math.random() * 60), life: 1 });
            if (Math.random() < 0.4) ripples.push({ x: drop.x, y: Math.min(drop.y + 2, height - 6), r: 1, life: 1 });
          }
          drop.y = -20 - Math.random() * 40;
          drop.x = Math.random() * (width + 80) - 40;
        }
        if (drop.x > width + 40) drop.x = -40;
        if (drop.x < -50) drop.x = width + 30;
      }
      splashes = splashes.filter((s) => s.life > 0);
      for (const s of splashes) {
        s.life -= dt * 2.6;
        s.vy += 320 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        ctx.strokeStyle = 'rgba(226,242,255,' + Math.max(0, s.life * 0.7).toFixed(2) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03); ctx.stroke();
      }
      ripples = ripples.filter((r) => r.life > 0);
      for (const r of ripples) {
        r.life -= dt * 1.1;
        r.r += dt * 26;
        ctx.strokeStyle = 'rgba(226,242,255,' + Math.max(0, r.life * 0.4).toFixed(2) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r * 2.1, r.r * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
      }
      raf = window.requestAnimationFrame(frame);
    }

    resize();
    const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { resize(); }) : null;
    if (resizeObserver) resizeObserver.observe(scene);
    raf = window.requestAnimationFrame(frame);
    return function stop() {
      if (raf) window.cancelAnimationFrame(raf);
      try { ctx.clearRect(0, 0, width, height); } catch (error) { /* ignore */ }
      if (resizeObserver) resizeObserver.disconnect();
    };
  }

  function scheduleLightning(scene) {
    const layer = scene.querySelector('.scene-bolt-layer');
    const flash = scene.querySelector('.scene-flash');
    if (!layer) return function () {};
    let timer = 0;
    let alive = true;
    const intensity = Number(scene.getAttribute('data-intensity') || 2);

    function nextDelay() {
      return intensity >= 3 ? 3500 + Math.random() * 4500 : 6000 + Math.random() * 8000;
    }

    function strike() {
      if (!alive || !scene.isConnected || document.hidden) { schedule(); return; }
      const rect = scene.getBoundingClientRect();
      const roll = Math.random();
      if (roll < 0.45) {
        // Forked bolt.
        const bolt = boltPath(rect.width, rect.height, rect.width * (0.12 + Math.random() * 0.76));
        const paths = [bolt.main].concat(bolt.branches).map((d, i) =>
          '<polyline points="' + d + '" class="bolt-' + (i === 0 ? 'core' : 'branch') + '"/>').join('');
        layer.innerHTML = '<svg class="bolt-svg" viewBox="0 0 ' + Math.round(rect.width) + ' ' + Math.round(rect.height) + '" preserveAspectRatio="none" aria-hidden="true">' + paths + '</svg>';
        layer.classList.remove('is-striking');
        void layer.offsetWidth;
        layer.classList.add('is-striking');
        if (flash) {
          flash.classList.remove('is-flashing');
          void flash.offsetWidth;
          flash.classList.add('is-flashing');
        }
        rumble(350 + Math.random() * 700, intensity >= 3 ? 0.16 : 0.1);
      } else if (roll < 0.8) {
        // Sheet lightning: diffuse sky flash, no visible bolt.
        if (flash) {
          flash.classList.remove('is-flashing');
          void flash.offsetWidth;
          flash.classList.add('is-flashing');
        }
        rumble(1200 + Math.random() * 1400, 0.05);
      } else {
        // Distant heat lightning: slow horizon glow only.
        if (flash) {
          flash.classList.remove('is-distant');
          void flash.offsetWidth;
          flash.classList.add('is-distant');
        }
      }
      schedule();
    }

    function schedule() {
      if (!alive) return;
      timer = window.setTimeout(strike, nextDelay());
    }

    schedule();
    return function stop() {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }

  function bind(scene) {
    if (!scene) return;
    const kind = scene.getAttribute('data-weather') || '';
    const intensity = scene.getAttribute('data-intensity') || '0';
    const key = kind + '|' + intensity;
    // A scene element can be re-rendered in place with new weather while
    // keeping its identity in some flows. If the weather changed since we
    // bound it, tear the old loops down and start fresh so stale rain can
    // never paint over a clearer sky.
    if (scene.dataset.wxbound === '1' && scene.dataset.wxkind === key) return;
    if (scene._wxStops) {
      scene._wxStops.forEach((stop) => { try { stop(); } catch (error) { /* ignore */ } });
      scene._wxStops = [];
    }
    scene.dataset.wxbound = '1';
    scene.dataset.wxkind = key;
    if (reduced()) return;
    const stops = [];
    let canvas = scene.querySelector('.scene-rain-canvas');
    if (['rain', 'drizzle', 'thunder'].includes(kind)) {
      if (!canvas) {
        // A previous clear spell on this node removed the canvas; restore
        // it in the same place the markup puts it.
        canvas = document.createElement('canvas');
        canvas.className = 'scene-rain-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        const snow = scene.querySelector('.scene-snow-layer');
        if (snow) scene.insertBefore(canvas, snow);
        else scene.appendChild(canvas);
      }
      stops.push(startRain(scene, canvas));
    } else if (canvas) {
      // No rain in this weather: remove the canvas outright so no stale
      // frame can ever show through.
      canvas.remove();
    }
    if (kind === 'thunder') stops.push(scheduleLightning(scene));
    else if (kind !== 'thunder') {
      const layer = scene.querySelector('.scene-bolt-layer');
      if (layer) layer.innerHTML = '';
    }
    scene._wxStops = stops;
  }

  function scan(root) {
    const scenes = (root && root.querySelectorAll ? root.querySelectorAll('.day-scene') : document.querySelectorAll('.day-scene'));
    Array.prototype.slice.call(scenes).forEach(bind);
  }

  function init() {
    scan(document);
    const observer = new MutationObserver(() => scan(document));
    observer.observe(document.body, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['data-weather', 'data-intensity']
    });
  }

  R.weatherScene = { bind, scan, rainProfile, boltPath, kinds: ['rain', 'drizzle', 'thunder'] };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
