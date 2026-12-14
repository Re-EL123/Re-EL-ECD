'use strict';

/* Living day-scene ecosystem.
   The CSS walk cycles are replaced by this small behavior engine: animals
   wander their home ranges, turn around, graze the flora down, drink at
   the lake, rest, look around and react to the reported weather. Plants
   regrow (faster in rain), butterflies drift to blooming plants, and
   pointing at or tapping the scene gets friendly reactions (a look, a
   happy hop, hearts). Everything stays gentle: the lion rests and yawns,
   the crocodile sunbathes, nothing chases or is chased.
   Disabled under reduced motion, and rebinds automatically when the
   Today view re-renders its scene. */
(function () {
  const R = window.Reel = window.Reel || {};
  const SVGNS = 'http://www.w3.org/2000/svg';
  const reduced = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Per-species behaviour. speed is scene units per second on land.
  const SPECIES = {
    'an-elephant': { speed: 14, graze: true, drink: true, rest: 0.15, label: 'elephant' },
    'an-giraffe': { speed: 18, graze: true, drink: true, rest: 0.12, label: 'giraffe' },
    'an-zebra': { speed: 24, graze: true, drink: true, rest: 0.12, label: 'zebra' },
    'an-springbok': { speed: 30, graze: true, drink: true, rest: 0.1, label: 'springbok' },
    'an-lion': { speed: 10, graze: false, drink: true, rest: 0.55, label: 'lion' },
    'an-rhino': { speed: 12, graze: true, drink: false, rest: 0.2, label: 'rhino' },
    'an-warthog': { speed: 34, graze: true, drink: false, rest: 0.08, label: 'warthog' },
    'an-ostrich': { speed: 26, graze: true, drink: false, rest: 0.12, label: 'ostrich' }
  };
  const SHELTER_X = [110, 210, 325, 505, 705, 850];
  const SHORE_MIN = 490;
  const SHORE_MAX = 810;

  // Pure weather-to-behaviour mapping (unit-tested).
  function stateForWeather(kind, intensity) {
    const level = Number(intensity) || 0;
    if (kind === 'rain' || kind === 'drizzle' || kind === 'thunder') {
      return { shelter: true, speedMul: 1.15, rangeMul: 1, shiver: false, regrowMul: 2.4, startle: kind === 'thunder' && level >= 2 };
    }
    if (kind === 'snow') return { shelter: false, speedMul: 0.6, rangeMul: 0.85, shiver: true, regrowMul: 0.5, startle: false };
    if (kind === 'fog') return { shelter: false, speedMul: 0.55, rangeMul: 0.5, shiver: false, regrowMul: 0.8, startle: false };
    return { shelter: false, speedMul: 1, rangeMul: 1, shiver: false, regrowMul: 1.15, startle: false };
  }

  function parseTranslate(transform) {
    const m = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(transform || '');
    const s = /scale\(([-\d.]+)\)/.exec(transform || '');
    return { x: m ? Number(m[1]) : 0, y: m ? Number(m[2]) : 0, scale: s ? Number(s[1]) : 1 };
  }
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function svgPoint(svg, clientX, clientY) {
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = new DOMPoint(clientX, clientY);
    const p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }

  function bind(scene) {
    if (!scene || scene.dataset.ecoBound === '1') return;
    scene.dataset.ecoBound = '1';
    if (reduced()) return;
    const svg = scene.querySelector('.scene-art');
    if (!svg) return;
    scene.classList.add('eco-live');

    // Particle layer (hearts, petals, spray, extra ripples).
    let particles = scene.querySelector('.eco-particles');
    if (!particles) {
      particles = document.createElementNS(SVGNS, 'g');
      particles.setAttribute('class', 'eco-particles');
      svg.appendChild(particles);
    }
    const lake = scene.querySelector('.scene-lake');

    function spawnRipple(x, y, baseRx) {
      if (!lake) return;
      const el = document.createElementNS(SVGNS, 'ellipse');
      el.setAttribute('class', 'eco-ripple');
      el.setAttribute('cx', x); el.setAttribute('cy', y);
      el.setAttribute('rx', baseRx || 6); el.setAttribute('ry', (baseRx || 6) * 0.32);
      lake.appendChild(el);
      window.setTimeout(() => el.remove(), 2600);
    }
    function burst(kind, x, y) {
      const make = (i) => {
        let el;
        if (kind === 'heart') {
          el = document.createElementNS(SVGNS, 'path');
          el.setAttribute('d', 'M0 2.2 C-3.4 -1.6 -7.4 1.2 0 6.4 C7.4 1.2 3.4 -1.6 0 2.2 Z');
          el.setAttribute('class', 'eco-particle-heart');
          el.setAttribute('transform', 'translate(' + x + ' ' + (y - 8) + ')');
        } else if (kind === 'petal') {
          el = document.createElementNS(SVGNS, 'ellipse');
          el.setAttribute('class', 'eco-particle-petal');
          el.setAttribute('cx', x); el.setAttribute('cy', y);
          el.setAttribute('rx', 2.2); el.setAttribute('ry', 1.3);
        } else {
          el = document.createElementNS(SVGNS, 'circle');
          el.setAttribute('class', 'eco-particle-spray');
          el.setAttribute('cx', x); el.setAttribute('cy', y);
          el.setAttribute('r', 1.4);
        }
        particles.appendChild(el);
        const dx = kind === 'spray' ? rand(-26, 26) : rand(-16, 16);
        const dy = kind === 'spray' ? rand(-30, -14) : kind === 'heart' ? rand(-20, -13) : rand(-12, 4);
        const anim = el.animate([
          { transform: 'translate(0px, 0px) scale(0.6)', opacity: 1 },
          { transform: 'translate(' + dx + 'px, ' + dy + 'px) scale(1.05)', opacity: kind === 'spray' ? 0.95 : 0.9, offset: 0.55 },
          { transform: 'translate(' + (dx * 1.25) + 'px, ' + (kind === 'spray' ? dy + 42 : dy - 6) + 'px) scale(0.9)', opacity: 0 }
        ], { duration: kind === 'heart' ? 1100 : 850, delay: i * 70, easing: 'ease-out', fill: 'backwards' });
        anim.onfinish = () => el.remove();
      };
      const count = kind === 'heart' ? 3 : kind === 'petal' ? 6 : 7;
      for (let i = 0; i < count; i += 1) make(i);
    }

    // Flora: each plant-inner scales with growth; grazers shrink it.
    const plants = Array.prototype.slice.call(scene.querySelectorAll('.eco-flora .plant-inner')).map((inner) => {
      const outer = inner.parentElement;
      const pos = parseTranslate(outer.getAttribute('transform'));
      return { el: inner, outer, x: pos.x, y: pos.y, scale: rand(0.65, 1), max: 1, grazedBy: null };
    });

    // Land walkers.
    const agents = Array.prototype.slice.call(scene.querySelectorAll('.wild-walk')).map((walker) => {
      const animalEl = walker.querySelector('.animal');
      if (!animalEl) return null;
      const speciesClass = Array.prototype.find.call(animalEl.classList, (c) => SPECIES[c]);
      if (!speciesClass) return null;
      const cfg = SPECIES[speciesClass];
      const placed = walker.parentElement;
      const pos = parseTranslate(placed.getAttribute('transform'));
      return {
        walker, animalEl, cfg, speciesClass,
        baseX: pos.x, baseY: pos.y, scale: pos.scale,
        x: pos.x, dir: Math.random() > 0.5 ? 1 : -1,
        baseFlip: speciesClass === 'an-zebra',
        mode: 'walk', plan: null, targetX: pos.x, until: 0,
        plant: null, rippleAt: 0, cooldownUntil: 0, yawnAt: rand(4, 9)
      };
    }).filter(Boolean);

    function applyFacing(agent) {
      const flip = agent.dir < 0 !== agent.baseFlip;
      agent.animalEl.style.transform = 'scaleX(' + (flip ? -1 : 1) + ')';
    }
    function applyPosition(agent) {
      const offset = (agent.x - agent.baseX) / (agent.scale || 1);
      agent.walker.style.transform = 'translateX(' + offset.toFixed(1) + 'px)';
    }
    function setMode(agent, mode, seconds) {
      agent.mode = mode;
      agent.until = performance.now() + (seconds || 0) * 1000;
      agent.walker.classList.toggle('eco-still', mode !== 'walk');
      agent.walker.classList.remove('eco-grazing', 'eco-drinking', 'eco-looking');
      if (mode === 'graze') agent.walker.classList.add('eco-grazing');
      if (mode === 'drink') agent.walker.classList.add('eco-drinking');
      if (mode === 'look' || mode === 'shelter' || mode === 'greet') agent.walker.classList.add('eco-looking');
    }
    function homeRange(agent, wx) {
      const half = 270 * (wx.rangeMul || 1);
      return [clamp(agent.baseX - half, 35, 865), clamp(agent.baseX + half, 35, 865)];
    }
    function nearestPlant(agent) {
      let best = null;
      let bestDist = Infinity;
      for (const plant of plants) {
        if (plant.scale < 0.5 || plant.grazedBy) continue;
        const d = Math.abs(plant.x - agent.x);
        if (d < bestDist) { bestDist = d; best = plant; }
      }
      return bestDist < 150 ? best : null;
    }
    function chooseNext(agent, wx, forceReshelter) {
      if (agent.plant && agent.plant.grazedBy === agent) agent.plant.grazedBy = null;
      agent.plant = null;
      if (wx.shelter) {
        let target = SHELTER_X[0];
        for (const sx of SHELTER_X) if (Math.abs(sx - agent.x) < Math.abs(target - agent.x)) target = sx;
        agent.targetX = clamp(target, 35, 865);
        agent.plan = 'shelter';
        setMode(agent, 'walk');
        return;
      }
      const roll = Math.random();
      const range = homeRange(agent, wx);
      if (agent.cfg.graze && roll < 0.42) {
        const plant = nearestPlant(agent);
        if (plant) {
          agent.plant = plant;
          plant.grazedBy = agent;
          agent.targetX = clamp(plant.x - agent.dir * 16, range[0], range[1]);
          agent.plan = 'graze';
          setMode(agent, 'walk');
          return;
        }
      }
      if (agent.cfg.drink && roll < 0.62 && agent.x < SHORE_MAX - 40) {
        agent.targetX = clamp(rand(SHORE_MIN + 30, SHORE_MAX - 30), range[0], range[1]);
        if (agent.targetX > agent.x - 20) { agent.plan = 'drink'; setMode(agent, 'walk'); return; }
      }
      if (roll < 0.62 + agent.cfg.rest * 0.5) {
        agent.targetX = rand(range[0], range[1]);
        agent.plan = 'walk';
        setMode(agent, 'walk');
        return;
      }
      agent.targetX = agent.x;
      agent.plan = null;
      setMode(agent, Math.random() < 0.5 ? 'rest' : 'look', agent.cfg.rest > 0.4 ? rand(6, 12) : rand(2.5, 5));
    }
    function arrive(agent, wx) {
      if (agent.plan === 'graze' && agent.plant && agent.plant.grazedBy === agent) {
        if (Math.abs(agent.plant.x - agent.x) < 42) {
          setMode(agent, 'graze', rand(4, 8));
          return;
        }
        agent.plant.grazedBy = null;
        agent.plant = null;
      }
      if (agent.plan === 'drink') {
        setMode(agent, 'drink', rand(3.5, 6));
        agent.rippleAt = 0;
        return;
      }
      if (agent.plan === 'shelter') {
        setMode(agent, 'shelter', rand(5, 9));
        return;
      }
      // Plain wander arrival: often pause to look, graze in place, or rest.
      const roll = Math.random();
      if (agent.cfg.graze && roll < 0.3) {
        const plant = nearestPlant(agent);
        if (plant && Math.abs(plant.x - agent.x) < 60) {
          agent.plant = plant; plant.grazedBy = agent;
          setMode(agent, 'graze', rand(4, 7));
          return;
        }
      }
      if (roll < 0.55) setMode(agent, 'look', rand(2.5, 5));
      else if (roll < 0.8 || agent.cfg.rest > 0.4) setMode(agent, 'rest', agent.cfg.rest > 0.4 ? rand(6, 12) : rand(2, 4));
      else chooseNext(agent, wx);
    }

    // Buffalo: anchored at the shore, alternating drink and head-up looks.
    const buffalo = scene.querySelector('.an-buffalo');
    let buffaloHeadAt = performance.now() + rand(5000, 9000);
    function tickBuffalo(now) {
      if (!buffalo || now < buffaloHeadAt) return;
      const up = !buffalo.classList.contains('eco-headup');
      buffalo.classList.toggle('eco-headup', up);
      buffaloHeadAt = now + (up ? rand(3000, 5000) : rand(5000, 9000));
    }

    // Butterflies glide to blooming plants.
    const butterflies = Array.prototype.slice.call(scene.querySelectorAll('.bf-home')).map((home) => {
      const outer = home.parentElement;
      const pos = parseTranslate(outer.getAttribute('transform'));
      return { home, baseX: pos.x, baseY: pos.y };
    });
    let butterflyAt = performance.now() + 6000;

    let lastTs = 0;
    let startleAt = performance.now() + 9000;
    let raf = 0;
    let shivering = false;

    function frame(ts) {
      raf = 0;
      if (!scene.isConnected) return;
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      if (!document.hidden) {
        const wx = stateForWeather(scene.getAttribute('data-weather') || '', scene.getAttribute('data-intensity') || 0);
        if (wx.shiver !== shivering) {
          shivering = wx.shiver;
          const herd = scene.querySelector('.scene-animals');
          if (herd) herd.classList.toggle('eco-shivering', shivering);
        }
        for (const agent of agents) {
          const now = ts;
          if (agent.mode === 'walk') {
            const dx = agent.targetX - agent.x;
            if (Math.abs(dx) < 5) {
              arrive(agent, wx);
            } else {
              agent.dir = dx > 0 ? 1 : -1;
              agent.x += agent.dir * agent.cfg.speed * wx.speedMul * dt;
              applyFacing(agent);
            }
          } else if (now >= agent.until) {
            if (agent.mode === 'graze' && agent.plant) agent.plant.grazedBy = null;
            chooseNext(agent, wx);
          }
          if (agent.mode === 'drink' && now >= agent.rippleAt) {
            agent.rippleAt = now + 1100;
            spawnRipple(agent.x + agent.dir * 40, 201, 6);
            if (agent.speciesClass === 'an-elephant' && Math.random() < 0.35) {
              burst('spray', agent.x + agent.dir * 34, 188);
            }
          }
          if (agent.speciesClass === 'an-lion' && agent.mode === 'rest' && now >= agent.yawnAt) {
            agent.yawnAt = now + rand(6000, 12000);
            agent.walker.classList.add('eco-yawning');
            window.setTimeout(() => agent.walker.classList.remove('eco-yawning'), 1400);
          }
          applyPosition(agent);
        }
        // Plants: grazed ones shrink, the rest regrow (rain helps).
        for (const plant of plants) {
          const target = plant.grazedBy && plant.grazedBy.mode === 'graze' ? 0.35 : plant.max;
          const rate = plant.grazedBy && plant.grazedBy.mode === 'graze' ? 0.09 : 0.028 * wx.regrowMul;
          const nextScale = plant.scale < target ? Math.min(target, plant.scale + rate * dt * 3) : Math.max(target, plant.scale - rate * dt * 3);
          if (Math.abs(nextScale - plant.scale) > 0.004) {
            plant.scale = nextScale;
            plant.el.style.transform = 'scale(' + plant.scale.toFixed(2) + ')';
          }
        }
        tickBuffalo(ts);
        if (wx.startle && ts >= startleAt) {
          startleAt = ts + rand(8000, 14000);
          scene.classList.add('eco-birds-scatter');
          window.setTimeout(() => scene.classList.remove('eco-birds-scatter'), 1600);
          const agent = agents[Math.floor(Math.random() * agents.length)];
          if (agent) {
            agent.walker.classList.add('eco-startle');
            window.setTimeout(() => agent.walker.classList.remove('eco-startle'), 550);
          }
        }
        if (ts >= butterflyAt) {
          butterflyAt = ts + rand(11000, 16000);
          const bloomed = plants.filter((pl) => pl.scale > 0.85 && pl.outer.querySelector('.plant-flower'));
          if (bloomed.length && butterflies.length) {
            const bf = butterflies[Math.floor(Math.random() * butterflies.length)];
            const plant = bloomed[Math.floor(Math.random() * bloomed.length)];
            bf.home.style.transform = 'translate(' + (plant.x - bf.baseX) + 'px,' + (plant.y - 20 - bf.baseY) + 'px)';
          }
        }
      }
      raf = window.requestAnimationFrame(frame);
    }

    for (const agent of agents) {
      const wx0 = stateForWeather(scene.getAttribute('data-weather') || '', scene.getAttribute('data-intensity') || 0);
      chooseNext(agent, wx0);
      applyFacing(agent);
      applyPosition(agent);
    }
    raf = window.requestAnimationFrame(frame);

    // Pointer reactions: hover to say hello, tap for a happy hop.
    let lastHoverAt = 0;
    function nearestAgent(x) {
      let best = null; let bestDist = Infinity;
      for (const agent of agents) {
        const d = Math.abs(agent.x - x);
        if (d < bestDist) { bestDist = d; best = agent; }
      }
      return { agent: best, dist: bestDist };
    }
    function greet(agent, x, point) {
      const now = performance.now();
      if (!agent || now < agent.cooldownUntil) return;
      agent.cooldownUntil = now + 2600;
      agent.dir = x >= agent.x ? 1 : -1;
      applyFacing(agent);
      if (agent.mode !== 'walk' || point) {
        const wasPlan = agent.plan;
        setMode(agent, 'greet', 1.7);
        agent.plan = wasPlan;
      }
      agent.walker.classList.add('eco-happy');
      window.setTimeout(() => agent.walker.classList.remove('eco-happy'), 1200);
      burst('heart', agent.x, agent.baseY - 34 * (agent.scale || 1));
    }
    function reactToPointer(clientX, clientY, isTap, event) {
      const p = svgPoint(svg, clientX, clientY);
      if (!p) return;
      const target = event && event.target;
      // Tap a plant: happy wiggle, petals, faster regrowth.
      const plantEl = target && target.closest ? target.closest('.plant-inner') : null;
      if (plantEl && isTap) {
        const plant = plants.find((pl) => pl.el === plantEl);
        plantEl.classList.add('eco-wiggle');
        window.setTimeout(() => plantEl.classList.remove('eco-wiggle'), 700);
        if (plant) { plant.scale = Math.min(plant.max, plant.scale + 0.3); burst('petal', plant.x, plant.y - 14); }
        return;
      }
      if (isTap && target && target.closest && target.closest('.eco-resident')) {
        const resident = target.closest('.eco-resident');
        const kind = resident.getAttribute('data-eco-kind') || '';
        resident.classList.add('eco-alert');
        window.setTimeout(() => resident.classList.remove('eco-alert'), 1500);
        const box = resident.getBBox ? resident.getBBox() : { x: 0, y: 0 };
        burst('heart', (box.x || 0) + 8, (box.y || 0) - 4);
        if (kind === 'hippo') spawnRipple(p.x, 205, 8);
        return;
      }
      if (isTap && p.y > 192 && lake) {
        spawnRipple(p.x, Math.min(214, Math.max(196, p.y)), 7);
        return;
      }
      const found = nearestAgent(p.x);
      if (found.agent && found.dist < (isTap ? 80 : 105)) {
        greet(found.agent, p.x, isTap);
      }
    }
    function onMove(event) {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      const now = performance.now();
      if (now - lastHoverAt < 140) return;
      lastHoverAt = now;
      reactToPointer(event.clientX, event.clientY, false, event);
    }
    function onDown(event) {
      reactToPointer(event.clientX, event.clientY, true, event);
    }
    svg.addEventListener('pointermove', onMove, { passive: true });
    svg.addEventListener('pointerdown', onDown, { passive: true });

    scene._ecoStop = function () {
      if (raf) window.cancelAnimationFrame(raf);
      svg.removeEventListener('pointermove', onMove);
      svg.removeEventListener('pointerdown', onDown);
    };
  }

  function scan(root) {
    const scenes = root && root.querySelectorAll ? root.querySelectorAll('.day-scene') : document.querySelectorAll('.day-scene');
    Array.prototype.slice.call(scenes).forEach(bind);
  }

  function init() {
    scan(document);
    const observer = new MutationObserver(() => scan(document));
    observer.observe(document.body, { childList: true, subtree: true });
  }

  R.ecosystem = { bind, scan, stateForWeather, species: SPECIES };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
