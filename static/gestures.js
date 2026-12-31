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

    // Dos ojos junto a la víctima, que se clavan en ella. En un duelo cada par va junto
    // a su dueño mirando al rival, y quien pierde pestañea.
    stare(fromEl, toEl, { onHit, duel = false, loses = false } = {}) {
      if (reduceMotion || !toEl || (duel && !fromEl)) return false;
      const w = compact() ? 50 : 76, h = w * 0.62;
      const near = duel ? fromEl : toEl, target = center(toEl.getBoundingClientRect());
      const spot = spotNear(near.getBoundingClientRect(), w, h);
      const start = fromEl ? center(fromEl.getBoundingClientRect()) : center(document.querySelector('.game-table').getBoundingClientRect());
      const len = Math.hypot(target.x - spot.x, target.y - spot.y) || 1;
      const gx = (target.x - spot.x) / len * 8, gy = (target.y - spot.y) / len * 9;
      const eye = (x) => `<g transform="translate(${x} 31)"><ellipse rx="22" ry="27" fill="#fff" stroke="#1b1430" stroke-width="2.500"/><g class="ge-look"><ellipse rx="12" ry="14" fill="${loses ? '#c2703a' : '#2f7fd6'}"/><ellipse rx="6.500" ry="8" fill="#120d22"/><circle cx="4" cy="-5" r="3" fill="#fff"/></g><path class="ge-lid" fill="#d99a6c" stroke="#1b1430" stroke-width="2.500" d=""/></g>`;
      const el = put('g-eyes', `<svg viewBox="0 0 100 62">${eye(25)}${eye(75)}</svg>`);
      el.style.width = `${w}px`;
      const looks = el.querySelectorAll('.ge-look'), lids = el.querySelectorAll('.ge-lid');
      const FLY = 420, total = duel ? 3700 : 2900;
      let landed = false;
      run(total, (t, ms) => {
        const go = ease(clamp(ms / FLY)), stay = ms - FLY;
        if (stay >= 0 && !landed) { landed = true; onHit?.(); }
        const lock = ease(clamp((stay - 380) / 170));
        const gone = clamp((ms - total + 220) / 220);
        const strain = duel ? clamp((stay - 700) / 1500) : 0;
        const lost = loses && stay > 2300;
        let shut = Math.max(lock * (duel ? 0.2 : 0.3), 1 - Math.abs(stay - 330) / 110, duel ? 0 : 1 - Math.abs(stay - 1500) / 90);
        if (lost) shut = 0.55 + 0.45 * Math.abs(Math.cos((stay - 2300) / 85));
        else if (duel) shut = Math.max(shut, 0.2 + strain * 0.12 * (1 + Math.sin(ms / 45)));
        for (const g of looks) g.setAttribute('transform', `translate(${gx * lock} ${gy * lock})`);
        const y = -27 + 54 * clamp(shut);
        for (const l of lids) {
          l.style.display = shut > 0.03 ? '' : 'none';
          // Párpado: el óvalo del ojo, desde arriba hasta y.
          const x = 22 * Math.sqrt(Math.max(0, 1 - (y / 27) ** 2));
          l.setAttribute('d', `M${-x} ${y}A22 27 0 ${y > 0 ? 1 : 0} 1 ${x} ${y}Q0 ${y + 5} ${-x} ${y}Z`);
        }
        place(el, start.x + (spot.x - start.x) * go + (strain && !lost ? Math.sin(ms / 19) * strain * 1.6 : 0), start.y + (spot.y - start.y) * go - hump(go) * 40 * (go < 1),
          { s: Math.min(1, 0.3 + go) * (1 - gone) * (duel && !loses && stay > 2300 ? 1.18 : 1) + 0.001, r: lost ? 7 : 0 });
      }, () => el.remove());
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

    ghostSvg,
  };

  window.Gestures2D = Gestures2D;
})();
