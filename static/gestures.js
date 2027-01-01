// Gestos y fantasmas de la mesa 2D. La mesa 3D (table3d.js) tiene los suyos.
// Todo se dibuja en una capa sobre la mesa que no recibe toques: las tarjetas se
// vuelven a crear en cada turno y no pueden cargar con una animación.
(() => {
  'use strict';

  const reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const out = (t) => 1 - (1 - t) ** 3;
  const hump = (t) => Math.sin(clamp(t) * Math.PI);
  const center = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
  const compact = () => window.innerWidth < 769 || window.innerHeight <= 500;

  let layer = null;
  function put(className, html = '') {
    if (!layer?.isConnected) {
      layer = document.createElement('div');
      layer.className = 'gesture-layer';
      layer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(layer);
    }
    const el = document.createElement('div');
    el.className = className;
    el.innerHTML = html;
    layer.appendChild(el);
    return el;
  }

  // Llama a step(t, ms) en cada cuadro. Devuelve una función que lo corta.
  function run(total, step, done) {
    let start = null, over = false;
    const finish = () => { if (!over) { over = true; done?.(); } };
    const frame = (now) => {
      if (over) return;
      start ??= now;
      const ms = Math.min(total, now - start);
      step(ms / total, ms);
      if (ms < total) requestAnimationFrame(frame); else finish();
    };
    step(0, 0);
    requestAnimationFrame(frame);
    return finish;
  }

  const place = (el, x, y, { s = 1, sx = 1, r = 0, o = 1 } = {}) => {
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${r}deg) scale(${s * sx}, ${s})`;
    el.style.opacity = o;
  };

  // Lugar libre de la mesa junto a `at`: no puede tapar tarjetas, apuesta ni botones.
  function spotNear(at, w, h) {
    const table = document.querySelector('.game-table').getBoundingClientRect();
    const taken = [...document.querySelectorAll('.game-table .player-card, .game-table .bid-area, .game-table .turn-banner, #self-card, .game-table button, .game-table .qc-bubble')]
      .map((el) => el.getBoundingClientRect()).filter((r) => r.width);
    const c = center(at), rx = at.width / 2 + w / 2 + 4, ry = at.height / 2 + h / 2 + 4;
    let best = null;
    for (let ring = 0; ring < 16; ring++) {
      for (let i = 0; i < 32; i++) {
        const a = i / 32 * Math.PI * 2, x = c.x + Math.cos(a) * (rx + ring * 9), y = c.y + Math.sin(a) * (ry + ring * 9);
        if (x - w / 2 < table.left + 2 || x + w / 2 > table.right - 2 || y - h / 2 < table.top + 2 || y + h / 2 > table.bottom - 2) continue;
        let over = 0;
        for (const r of taken) {
          over += Math.max(0, Math.min(r.right, x + w / 2) - Math.max(r.left, x - w / 2)) * Math.max(0, Math.min(r.bottom, y + h / 2) - Math.max(r.top, y - h / 2));
        }
        const cost = over + ring * w * h * 0.01;
        if (!best || cost < best.cost) best = { x, y, cost };
      }
    }
    return best || c;
  }

  // ── Dibujos ──
  // El mismo fantasma de la mesa 3D: sábana con ruedo de ondas, ojos, brillo y mejillas.
  let ghostId = 0;
  function ghostSvg() {
    const id = `gg${++ghostId}`;
    return `<svg class="ghost-svg" viewBox="0 0 100 112" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0.5"><stop offset="0" stop-color="#fff"/><stop offset="0.6" stop-color="#eeeafc"/><stop offset="1" stop-color="#b9afe6"/></linearGradient></defs>
      <g class="gs-arms" fill="url(#${id})"><ellipse class="gs-arm-l" cx="13" cy="62" rx="13" ry="9"/><ellipse class="gs-arm-r" cx="87" cy="62" rx="13" ry="9"/></g>
      <path fill="url(#${id})" d="M50 3C28 3 18 20 17 44L12 97c-.5 6 6 9 10 4l3-3c3-3 6-3 9 1l3 4c3 4 8 4 11 0l2-3 2 3c3 4 8 4 11 0l3-4c3-4 6-4 9-1l3 3c4 5 10.5 2 10-4L83 44C82 20 72 3 50 3Z"/>
      <g class="gs-open" fill="#1b1430"><ellipse cx="38" cy="42" rx="6.500" ry="9"/><ellipse cx="62" cy="42" rx="6.500" ry="9"/><g fill="#fff"><circle cx="40.500" cy="38.500" r="2.400"/><circle cx="64.500" cy="38.500" r="2.400"/></g></g>
      <g class="gs-shut" fill="none" stroke="#1b1430" stroke-width="3.500" stroke-linecap="round"><path d="M31 43q7 6 14 0M55 43q7 6 14 0"/></g>
      <g fill="#ff9ec4" opacity=".7"><ellipse cx="29" cy="55" rx="5" ry="3"/><ellipse cx="71" cy="55" rx="5" ry="3"/></g>
      <ellipse class="gs-mouth" cx="50" cy="60" rx="6" ry="6" fill="#1b1430"/></svg>`;
  }

  // Una explosión corta de rayitas doradas donde chocan dos cosas.
  function spark(x, y, size) {
    const el = put('g-spark', `<svg viewBox="-50 -50 100 100">${Array.from({ length: 10 }, (_, i) =>
      `<path d="M0-${i % 2 ? 24 : 20}V-${i % 2 ? 38 : 47}" transform="rotate(${i * 36})"/>`).join('')}</svg>`);
    el.style.width = `${size}px`;
    run(420, (t) => place(el, x, y, { s: 0.35 + out(t) * 0.85, o: 1 - t * t }), () => el.remove());
  }

  // Las tarjetas saltan más tarde cuanto más lejos están del golpe.
  function hop(from, force) {
    for (const el of document.querySelectorAll('#other-players .player-card, #self-card .dice-container, .game-table .bid-area')) {
      const c = center(el.getBoundingClientRect()), far = Math.hypot(c.x - from.x, c.y - from.y);
      const h = Math.max(4, 15 - far / 55) * force;
      el.animate?.({ translate: ['0 0', `0 ${-h}px`, '0 0', `0 ${-h * 0.25}px`, '0 0'] }, { duration: 380, delay: far * 0.35, easing: 'ease-out' });
    }
  }

  function shake(el, px = 6) {
    el?.animate?.({ translate: ['0 0', `${-px}px 0`, `${px}px 0`, `${-px * 0.7}px 0`, `${px * 0.6}px 0`, `${-px * 0.3}px 0`, '0 0'] }, { duration: 480, easing: 'ease-out' });
  }

  let stopStare = null; // una sola mirada a la vez

  const SPLATS = { '🍅': ['#d8362a', '#9d1f17'], '🥚': ['#fdf6e3', '#f5b52e'], '💩': ['#7a4a22', '#4f2d12'] };
  // Mancha plana: borde irregular, gotas sueltas y un par de chorreos que bajan.
  function splatSvg(main, dark, emoji) {
    const pts = Array.from({ length: 22 }, (_, i) => {
      const a = i / 22 * Math.PI * 2, r = (i % 2 ? 26 : 37) + Math.random() * 11;
      return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r];
    });
    const mid = (p, q) => `${(p[0] + q[0]) / 2} ${(p[1] + q[1]) / 2}`;
    const path = `M${mid(pts.at(-1), pts[0])}${pts.map((p, i) => `Q${p[0]} ${p[1]} ${mid(p, pts[(i + 1) % pts.length])}`).join('')}Z`;
    const drops = Array.from({ length: 7 }, () => {
      const a = Math.random() * Math.PI * 2, r = 44 + Math.random() * 5;
      return `<circle cx="${50 + Math.cos(a) * r}" cy="${50 + Math.sin(a) * r}" r="${1.5 + Math.random() * 3.5}"/>`;
    }).join('');
    const drips = [34, 52, 68].map((x) => `<rect class="g-drip" x="${x - 3.5}" y="62" width="7" height="${30 + Math.random() * 34}" rx="3.5"/>`).join('');
    const core = emoji === '🥚' ? `<circle cx="50" cy="48" r="17" fill="${dark}"/><circle cx="44" cy="42" r="5" fill="#ffe08a"/>`
      : `<ellipse cx="47" cy="50" rx="19" ry="16" fill="${dark}" opacity=".75"/><g fill="#fff" opacity=".35"><ellipse cx="35" cy="34" rx="9" ry="4.5" transform="rotate(-35 35 34)"/></g>`;
    const seeds = emoji === '🍅' ? [[40, 46], [56, 56], [52, 40], [62, 47]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="2.4" ry="1.6" fill="#ffd9a0"/>`).join('') : '';
    return `<svg viewBox="0 0 100 135" aria-hidden="true"><g class="g-blob" fill="${main}">${drips}<path d="${path}"/>${drops}${core}${seeds}</g></svg>`;
  }

  const emojiSize = () => (compact() ? 40 : 60);
  const offers = new Map(); // `quien>a quien:gesto` → corta su espera

  const Gestures2D = {
    // El fantasma sale de su tarjeta, crece sobre la víctima, le grita y vuelve.
    scare(fromEl, toEl, { onHit } = {}) {
      if (reduceMotion || !fromEl || !toEl) return false;
      const a = center(fromEl.getBoundingClientRect()), rect = toEl.getBoundingClientRect(), b = center(rect);
      const size = compact() ? 74 : 112;
      // Le grita desde un hueco de la mesa: no tapa sus dados ni la apuesta.
      const dx = a.x - b.x, stop = spotNear(rect, size * 0.85, size * 0.95);
      const el = put('g-ghost', ghostSvg() + '<b class="g-boo">¡BU!</b>');
      el.style.width = `${size}px`;
      el.classList.toggle('g-ghost--flip', stop.x > window.innerWidth / 2);
      fromEl.classList.add('ghost-away');
      let hit = false;
      run(2400, (t) => {
        const go = t < 0.1 ? 0 : t < 0.4 ? ease((t - 0.1) / 0.3) : t < 0.68 ? 1 : 1 - ease((t - 0.68) / 0.32);
        const boo = t > 0.4 && t < 0.7;
        if (boo && !hit) { hit = true; shake(toEl, 9); onHit?.(); }
        el.classList.toggle('g-ghost--boo', boo);
        place(el, a.x + (stop.x - a.x) * go + (boo ? Math.sin(t * 190) * 3 : 0), a.y + (stop.y - a.y) * go - hump(go) * 46 * (go < 1), {
          s: 0.3 + 0.62 * Math.min(1, go * 1.6) + (boo ? 0.3 * Math.min(1, hump((t - 0.4) / 0.3) * 2) : 0),
          r: (t < 0.4 ? 1 : -1) * Math.sign(-dx || 1) * 16 * hump(go) * (go < 1),
          o: Math.min(1, t * 12, (1 - t) * 10),
        });
      }, () => { el.remove(); document.querySelectorAll('.ghost-away').forEach((c) => c.classList.remove('ghost-away')); });
      return true;
    },

    // Fallo destapado: se infla, intenta un «¡BU!» y sale disparado como un globo.
    fizzle(card) {
      if (reduceMotion || !card) return false;
      const size = compact() ? 70 : 104, rect = card.getBoundingClientRect();
      // El hueco incluye el globo de texto, que va debajo: no tapa dados de nadie.
      const a = center(rect), room = spotNear(rect, size, size * 1.45);
      const spot = { x: room.x, y: room.y - size * 0.18 };
      const el = put('g-ghost g-ghost--fizzle', ghostSvg() + '<b class="g-boo">¡B…!</b>');
      el.style.width = `${size}px`;
      card.classList.add('ghost-away');
      let leaked = false;
      run(2600, (t) => {
        const up = out(clamp(t / 0.3)), leak = clamp((t - 0.38) / 0.4), back = ease(clamp((t - 0.8) / 0.2));
        const wild = hump(leak);
        if (leak > 0 && !leaked) {
          leaked = true;
          el.querySelector('.g-boo').textContent = 'pfff…';
        }
        el.classList.toggle('g-ghost--boo', t > 0.2 && t < 0.62);
        const x = a.x + (spot.x - a.x) * up, y = a.y + (spot.y - a.y) * up;
        place(el, x + (a.x - x) * back + Math.sin(leak * 22) * 14 * wild, y + (a.y - y) * back - 30 * wild, {
          s: Math.max(0.05, up * (1 - leak * 0.65) + 0.25 * up * (1 - leak) - back * 0.2),
          r: Math.sin(leak * 28) * 75 * wild + (leak >= 1 ? 90 * (1 - back) : 0),
          o: Math.min(1, t * 8, (1 - t) * 10),
        });
      }, () => { el.remove(); document.querySelectorAll('.ghost-away').forEach((c) => c.classList.remove('ghost-away')); });
      return true;
    },

    // Nace un fantasma: se levanta de la tarjeta y se encoge hasta su lugar.
    rise(card) {
      if (reduceMotion || !card) return;
      const r = card.getBoundingClientRect(), chip = card.querySelector('.ghost-chip')?.getBoundingClientRect();
      if (!r.width) return;
      const a = center(r), b = chip?.width ? center(chip) : a, size = compact() ? 74 : 104;
      const el = put('g-ghost', ghostSvg());
      el.style.width = `${size}px`;
      run(1500, (t) => {
        const up = out(clamp(t / 0.45)), back = ease(clamp((t - 0.66) / 0.34));
        place(el, a.x + (b.x - a.x) * back + Math.sin(t * 14) * 5 * (1 - back), a.y - 16 * up * (1 - back) + (b.y - a.y) * back, {
          s: Math.max(0.05, up) * (1 - back * (1 - (chip?.width || size * 0.3) / size)), r: Math.sin(t * 11) * 9 * (1 - back), o: Math.min(1, t * 5, (1 - t) * 14),
        });
      }, () => el.remove());
    },

    // Mirar fijo: un haz va de quien mira a su víctima y un cartel dice quién es quién.
    // En el duelo los dos haces chocan, el punto se empuja y el de quien pestañea se corta.
    stare(fromEl, toEl, { onHit, duel = false, loses = null, label = '', verdict = '' } = {}) {
      if (!fromEl || !toEl) return false;
      stopStare?.();
      // El haz sale y llega al borde de cada tarjeta: no cruza sus dados.
      const ra = fromEl.getBoundingClientRect(), rb = toEl.getBoundingClientRect(), ca = center(ra), cb = center(rb);
      const edge = (r, c, other) => {
        const k = Math.min(1, r.width / 2 / Math.abs(other.x - c.x || 1e-6), r.height / 2 / Math.abs(other.y - c.y || 1e-6));
        return { x: c.x + (other.x - c.x) * k, y: c.y + (other.y - c.y) * k };
      };
      const a = edge(ra, ca, cb), b = edge(rb, cb, ca);
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
      const wrap = put('g-stare');
      wrap.innerHTML = `<svg class="gs-beams" width="100%" height="100%">
        <polygon class="gs-cone gs-a"/><line class="gs-line gs-a"/><polygon class="gs-cone gs-b"/><line class="gs-line gs-b"/></svg>
        <div class="gs-ring"></div>${duel ? '<div class="gs-ring"></div>' : ''}<div class="gs-pill"></div>`;
      const [coneA, lineA, coneB, lineB] = wrap.querySelectorAll('polygon, line');
      const rings = [...wrap.querySelectorAll('.gs-ring')], pill = wrap.querySelector('.gs-pill');
      pill.textContent = label;
      const box = (el, r) => Object.assign(el.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
      box(rings[0], toEl.getBoundingClientRect());
      if (duel) box(rings[1], fromEl.getBoundingClientRect());
      const spot = spotNear({ left: (a.x + b.x) / 2, right: (a.x + b.x) / 2, top: (a.y + b.y) / 2, bottom: (a.y + b.y) / 2, width: 0, height: 0 },
        pill.offsetWidth, pill.offsetHeight);
      const beam = (cone, line, from, to, show) => {
        cone.style.display = line.style.display = show > 0 ? '' : 'none';
        const x = from.x + (to.x - from.x) * show, y = from.y + (to.y - from.y) * show, w = 6 + 16 * show;
        cone.setAttribute('points', `${from.x},${from.y} ${x + nx * w},${y + ny * w} ${x - nx * w},${y - ny * w}`);
        for (const [k, v] of [['x1', from.x], ['y1', from.y], ['x2', x], ['y2', y]]) line.setAttribute(k, v);
      };
      let clash = null, landed = false, said = false;
      const total = duel ? 4200 : 3000;
      const finish = run(total, (t, ms) => {
        const go = ease(clamp(ms / 420));
        if (go >= 1 && !landed) { landed = true; onHit?.(); }
        if (!duel) {
          beam(coneA, lineA, a, b, go);
          beam(coneB, lineB, b, a, 0);
        } else {
          // El punto de choque se va corriendo hacia quien va a pestañear.
          const push = ms < 700 ? 0 : clamp((ms - 700) / 1900);
          const k = 0.5 + Math.sin(ms / 140) * 0.06 * (1 - push) + (loses === 'to' ? 0.22 : -0.22) * push;
          const mid = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
          const broken = ms > 2700;
          beam(coneA, lineA, a, mid, broken && loses === 'from' ? 0 : go);
          beam(coneB, lineB, b, mid, broken && loses === 'to' ? 0 : go);
          if (ms > 420 && !clash) clash = put('g-clash', '💥');
          if (clash) place(clash, mid.x, mid.y, { s: broken ? 1.8 : 1 + Math.sin(ms / 60) * 0.18, o: broken ? clamp(1 - (ms - 2700) / 400) : 1 });
          if (broken && !said) {
            said = true;
            pill.textContent = verdict;
            rings[loses === 'to' ? 0 : 1].classList.add('gs-ring--lost');
          }
        }
        const pop = out(clamp(ms / 260));
        pill.style.transform = `translate(${spot.x}px, ${spot.y}px) translate(-50%, -50%) scale(${0.6 + 0.4 * pop})`;
        wrap.style.opacity = clamp((total - ms) / 300);
      }, () => { clash?.remove(); wrap.remove(); if (stopStare === finish) stopStare = null; });
      stopStare = finish;
      return true;
    },

    // Un puño cae dos veces junto a su dueño: ondas, y todo salta.
    knock(card, { onHit } = {}) {
      if (reduceMotion || !card) return false;
      const size = emojiSize(), spot = spotNear(card.getBoundingClientRect(), size * 1.1, size * 1.1);
      const fist = put('g-emoji', '✊');
      fist.style.fontSize = `${size}px`;
      const HITS = [240, 640];
      let hits = 0;
      run(1200, (t, ms) => {
        const up = ms < HITS[0] ? 1 - (ms / HITS[0]) ** 3 : ms < HITS[1] ? hump((ms - HITS[0]) / (HITS[1] - HITS[0])) * 0.8 : 0;
        const flat = hits ? Math.max(0, 1 - (ms - HITS[hits - 1]) / 130) : 0;
        place(fist, spot.x, spot.y - up * size * 0.95 + flat * 3, { s: (1 + up * 0.35) * (1 - flat * 0.12), sx: 1 + flat * 0.3, r: up * -14, o: Math.min(1, ms / 90, (1200 - ms) / 220) });
        while (hits < 2 && ms >= HITS[hits]) {
          const ring = put('g-ring');
          ring.style.width = `${size * 3.6}px`;
          run(560, (k) => place(ring, spot.x, spot.y + size * 0.3, { s: 0.2 + out(k) * 0.8, o: 0.85 * (1 - k) }), () => ring.remove());
          hop(spot, hits ? 1 : 0.65);
          onHit?.(hits);
          hits++;
        }
      }, () => fist.remove());
      return true;
    },

    // Los dados de su tarjeta saltan y giran, cada uno a su tiempo.
    rattle(card) {
      const dice = card?.querySelectorAll('.die, .die-hidden');
      if (reduceMotion || !dice?.length) return false;
      dice.forEach((d, i) => d.animate?.([
        { transform: 'none' }, { transform: `translateY(-${9 + i % 3 * 4}px) rotate(${i % 2 ? 150 : -150}deg)`, offset: 0.4 },
        { transform: `rotate(${i % 2 ? 360 : -360}deg)`, offset: 0.75 }, { transform: `translateY(-4px) rotate(${i % 2 ? 368 : -368}deg)`, offset: 0.87 },
        { transform: `rotate(${i % 2 ? 360 : -360}deg)` },
      ], { duration: 720, delay: i * 45, easing: 'ease-in-out' }));
      return true;
    },

    // Tréboles que dan vueltas alrededor de la tarjeta.
    luck(card) {
      if (reduceMotion || !card) return false;
      const r = card.getBoundingClientRect(), c = center(r), n = 7, size = compact() ? 17 : 25;
      const bits = Array.from({ length: n }, (_, i) => {
        const el = put('g-emoji', i % 3 === 2 ? '✨' : '🍀');
        el.style.fontSize = `${size}px`;
        return el;
      });
      run(1900, (t) => bits.forEach((el, i) => {
        const k = clamp(t * 1.25 - i * 0.03), a = i / n * Math.PI * 2 + ease(k) * Math.PI * 2.2;
        place(el, c.x + Math.cos(a) * (r.width / 2 + size * 0.35), c.y + Math.sin(a) * (r.height / 2 + size * 0.3) - out(k) * 8,
          { s: 0.4 + hump(k) * 0.8, r: k * 300, o: Math.min(1, k * 6, (1 - k) * 5) });
      }), () => bits.forEach((el) => el.remove()));
      return true;
    },

    // Ofrece algo (un brindis, la mano) y lo deja un rato esperando respuesta.
    offer(key, emoji, fromEl, toEl, { onHit } = {}) {
      if (reduceMotion || !toEl) return false;
      const size = emojiSize(), spot = spotNear(toEl.getBoundingClientRect(), size * 1.1, size * 1.15);
      const start = center((fromEl || document.querySelector('.game-table')).getBoundingClientRect());
      const el = put('g-emoji', emoji);
      el.style.fontSize = `${size}px`;
      const sx = start.x > spot.x ? 1 : -1, total = 4200;
      let landed = false;
      offers.get(key)?.();
      offers.set(key, run(total, (t, ms) => {
        const go = ease(clamp(ms / 460)), wait = Math.max(0, ms - 460);
        if (wait && !landed) { landed = true; onHit?.(); }
        // Se cansa de esperar y baja.
        const tired = ease(clamp((ms - 3400) / 700));
        place(el, start.x + (spot.x - start.x) * go, start.y + (spot.y - start.y) * go - hump(go) * 50 * (go < 1) + tired * size * 0.35,
          { s: 0.3 + go * 0.7 + Math.sin(wait / 190) * 0.045 * (1 - tired), sx, r: Math.sin(wait / 130) * 9 * (1 - tired) - tired * 65 * sx, o: Math.min(1, (total - ms) / 260) });
      }, () => { el.remove(); offers.delete(key); }));
      return true;
    },

    // La respuesta: dos iguales se encuentran junto a quien ofreció.
    meet(key, emoji, fromEl, toEl, { onHit } = {}) {
      offers.get(key)?.();
      if (reduceMotion || !fromEl || !toEl) return false;
      const size = emojiSize(), spot = spotNear(toEl.getBoundingClientRect(), size * 1.9, size * 1.2);
      let pair = [fromEl, toEl].map((el) => ({ from: center(el.getBoundingClientRect()), el: put('g-emoji', emoji) }));
      pair.forEach((p) => { p.el.style.fontSize = `${size}px`; });
      if (pair[0].from.x > pair[1].from.x) pair = pair.reverse();
      let hit = false;
      run(1750, (t, ms) => {
        const go = ease(clamp(ms / 430)), slam = clamp((ms - 560) / 110) ** 2, bounce = hump((ms - 670) / 260) * 0.3, back = ease(clamp((ms - 1300) / 450));
        if (ms >= 670 && !hit) { hit = true; spark(spot.x, spot.y - size * 0.1, size * 2.1); onHit?.(); }
        pair.forEach((p, i) => {
          const side = i ? 1 : -1, gap = (0.95 - 0.55 * slam + bounce) * size;
          const x = spot.x + side * gap, y = spot.y;
          place(p.el, p.from.x + (x - p.from.x) * (go - back), p.from.y + (y - p.from.y) * (go - back) - hump(go) * 40 * (go < 1),
            { s: (0.3 + 0.7 * go) * (1 - back * 0.7), sx: i ? 1 : -1, r: side * (14 * go - 26 * slam + bounce * 40), o: Math.min(1, go * 4, (1 - back) * 3) });
        });
      }, () => pair.forEach((p) => p.el.remove()));
      return true;
    },

    // Cachipún: tres sacudidas con el puño y las dos manos se abren a la vez.
    rps(key, fromEl, toEl, { hands, winner, onHit } = {}) {
      offers.get(key)?.();
      if (reduceMotion || !fromEl || !toEl) return false;
      const size = emojiSize(), spot = spotNear(fromEl.getBoundingClientRect(), size * 2.6, size * 1.6);
      const pair = [fromEl, toEl].map((el, i) => ({ i, from: center(el.getBoundingClientRect()), el: put('g-emoji', '✊') }));
      pair.forEach((p) => { p.el.style.fontSize = `${size}px`; });
      const order = pair[0].from.x > pair[1].from.x ? [...pair].reverse() : pair;
      let shown = false;
      run(3200, (t, ms) => {
        const go = ease(clamp(ms / 430)), back = ease(clamp((ms - 2750) / 450)), shaking = ms > 430 && ms < 1350;
        const bob = shaking ? Math.abs(Math.sin((ms - 430) / 920 * Math.PI * 3)) : 0;
        if (ms >= 1350 && !shown) {
          shown = true;
          pair.forEach((p) => { p.el.textContent = hands[p.i]; });
          spark(spot.x, spot.y, size * 2.2);
          onHit?.();
        }
        const grow = ease(clamp((ms - 1600) / 300));
        order.forEach((p, k) => {
          const side = k ? 1 : -1, won = winner === p.i, lost = winner !== null && !won;
          const x = spot.x + side * size * 0.75, y = spot.y - bob * size * 0.45;
          place(p.el, p.from.x + (x - p.from.x) * (go - back), p.from.y + (y - p.from.y) * (go - back), {
            s: (0.3 + 0.7 * go) * (1 - back * 0.7) * (1 + (won ? 0.45 : lost ? -0.3 : 0) * grow), sx: k ? 1 : -1,
            r: lost ? side * 25 * grow : -side * bob * 20, o: Math.min(1, go * 4, (1 - back) * 3) * (lost ? 1 - 0.45 * grow : 1),
          });
        });
      }, () => pair.forEach((p) => p.el.remove()));
      return true;
    },

    // Te llegó un tomate (o algo peor): mancha la pantalla. Se limpia tocándola.
    splat(emoji) {
      const tint = SPLATS[emoji];
      if (!tint || document.querySelectorAll('.g-splat').length > 3) return false;
      const [main, dark] = tint, w = window.innerWidth, h = window.innerHeight;
      const size = Math.min(230, Math.max(130, w * 0.42));
      // Repartidas en la mitad de arriba y el medio: los botones de apostar quedan a la vista.
      [[0.28, 0.24, 1], [0.72, 0.4, 0.8], [0.46, 0.55, 0.55]].forEach(([fx, fy, k], n) => {
        const el = document.createElement('div');
        el.className = 'g-splat';
        const d = size * k;
        Object.assign(el.style, { width: `${d}px`, height: `${d * 1.35}px`, left: `${w * fx - d / 2 + (Math.random() - 0.5) * 50}px`,
          top: `${h * fy - d / 2 + (Math.random() - 0.5) * 50}px`, animationDelay: `${n * 90}ms` });
        el.innerHTML = splatSvg(main, dark, emoji);
        document.body.appendChild(el);
        let gone = false;
        const wipe = () => {
          if (gone) return;
          gone = true;
          el.classList.add('g-splat--wiped');
          setTimeout(() => el.remove(), 260);
        };
        for (const type of ['pointerdown', 'pointerenter']) el.querySelector('.g-blob').addEventListener(type, wipe);
        setTimeout(wipe, 4500 + n * 300);
      });
      return true;
    },

    // Paraguas que se abre sobre una tarjeta y aguanta el golpe.
    umbrella(card) {
      const r = card?.getBoundingClientRect();
      if (!r?.width) return false;
      const size = compact() ? 62 : 84, at = center(r);
      const el = put('g-umbrella', `<svg viewBox="0 0 100 96" aria-hidden="true"><path d="M50 54V82q0 10-9 10t-9-9" fill="none" stroke="#e8d5b0" stroke-width="6" stroke-linecap="round"/>
        <path d="M3 52C6 22 26 6 50 6s44 16 47 46q-8-9-16 0-8-9-15 0-8-9-16 0-8-9-16 0-7-9-15 0-8-9-16 0Z" fill="#3b82f6" stroke="#1b1430" stroke-width="3" stroke-linejoin="round"/>
        <path d="M50 6Q33 20 34 52M50 6Q67 20 66 52" fill="none" stroke="#1d4ed8" stroke-width="3"/></svg>`);
      el.style.width = `${size}px`;
      run(1900, (t, ms) => place(el, at.x, Math.max(size / 2, at.y - size * 0.25) + Math.sin(clamp((ms - 1000) / 300) * Math.PI) * 10,
        { s: out(clamp(ms / 180)) + 0.001, o: clamp((1 - t) * 6) }), () => el.remove());
      return true;
    },

    // 🔮 sobre la tarjeta de alguien por quien apostaron.
    crystal(card, text, won) {
      const r = card?.getBoundingClientRect();
      if (!r?.width) return;
      const el = put(`g-crystal${won ? ' g-crystal--won' : ''}`);
      el.textContent = text;
      const x = r.left + r.width / 2, y = Math.min(window.innerHeight - 14, r.bottom + 2);
      run(5000, (t, ms) => place(el, x, y, { s: 0.4 + 0.6 * out(clamp(ms / 250)) + (won ? hump((ms - 250) / 400) * 0.35 : 0), o: clamp((1 - t) * 10) }), () => el.remove());
    },

    // La mancha chica que queda un rato sobre la tarjeta de quien lo recibió.
    stain(card, emoji) {
      const tint = SPLATS[emoji], r = card?.getBoundingClientRect();
      if (!tint || !r?.width) return false;
      const el = put('g-stain', splatSvg(tint[0], tint[1], emoji));
      const d = Math.min(r.width, 78);
      el.style.width = `${d}px`;
      const at = center(r);
      run(1800, (t) => place(el, at.x, at.y, { s: 0.3 + 0.7 * out(clamp(t * 5)), o: 0.8 * clamp((1 - t) * 3) }), () => el.remove());
      return true;
    },

    // Gana la partida: su tarjeta salta y llueve papel picado.
    celebrate(card) {
      if (reduceMotion) return;
      card?.animate?.({ translate: ['0 0', '0 -18px', '0 0', '0 -10px', '0 0'], scale: ['1', '1.08', '1', '1.04', '1'] }, { duration: 1500, easing: 'ease-out' });
      const colors = ['#ffd58a', '#fff6e0', '#e8b86d', '#7ee2a8', '#c4b5fd'];
      for (let i = 0; i < 70; i++) {
        const el = document.createElement('i');
        el.className = 'g-confetti';
        el.style.background = colors[i % colors.length];
        el.style.left = `${Math.random() * 100}vw`;
        document.body.appendChild(el);
        el.animate?.({ translate: ['0 -5vh', `${(Math.random() - 0.5) * 120}px 105vh`], rotate: ['0deg', `${(Math.random() - 0.5) * 1400}deg`] },
          { duration: 1800 + Math.random() * 1600, delay: Math.random() * 700, easing: 'cubic-bezier(.3,.2,.6,1)', fill: 'both' });
        setTimeout(() => el.remove(), 4200);
      }
    },

    ghostSvg,
  };

  window.Gestures2D = Gestures2D;
})();
