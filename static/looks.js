// Estilo de cada persona: dados, cacho y mesa. Lo usan las tarjetas 2D, la mesa 3D y el editor.
(() => {
  'use strict';

  // Figuras en una caja de 24×24. Una sola definición para HTML (máscaras) y canvas.
  const SYMBOLS = {
    punto: { name: 'Punto', d: 'M12 2a10 10 0 1 1 0 20a10 10 0 1 1 0-20Z' },
    estrella: { name: 'Estrella', d: 'M12 1.5l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.6 5.6 21.1 7 14 1.7 9l7.2-.9Z' },
    corazon: { name: 'Corazón', d: 'M12 21C5 16 1.5 12.2 1.5 8.2A5.4 5.4 0 0 1 12 5.5a5.4 5.4 0 0 1 10.5 2.7c0 4-3.5 7.8-10.5 12.8Z' },
    rombo: { name: 'Rombo', d: 'M12 1l8 11-8 11-8-11Z' },
    cuadrado: { name: 'Cuadrado', d: 'M3 3h18v18H3Z' },
    trebol: { name: 'Trébol', d: 'M12 1.5a4.8 4.8 0 0 1 3.9 7.6a4.8 4.8 0 1 1-2.6 7.4L15 22.5H9l1.7-6a4.8 4.8 0 1 1-2.6-7.4A4.8 4.8 0 0 1 12 1.5Z' },
    joker: { name: 'Joker', d: 'M5.5 18.5C5.5 13 4.5 10.5 1.5 12C2.5 6 8 5.5 10 10C10 7 10.8 5 12 3.5C13.2 5 14 7 14 10C16 5.5 21.5 6 22.5 12C19.5 10.5 18.5 13 18.5 18.5ZM5 19.8h14V23H5ZM1.8 11a2.3 2.3 0 1 1 0 4.6a2.3 2.3 0 1 1 0-4.6ZM12 .5a2.3 2.3 0 1 1 0 4.6a2.3 2.3 0 1 1 0-4.6ZM22.2 11a2.3 2.3 0 1 1 0 4.6a2.3 2.3 0 1 1 0-4.6Z' },
    calavera: { name: 'Calavera', holes: true, d: 'M12 2C6.5 2 3 5.6 3 10.5c0 2.8 1.2 4.6 3 5.9V21h3v-2.5h2V21h2v-2.5h2V21h3v-4.6c1.8-1.3 3-3.1 3-5.9C21 5.6 17.5 2 12 2ZM8.5 8.5a2.7 2.7 0 1 1 0 5.4a2.7 2.7 0 1 1 0-5.4ZM15.5 8.5a2.7 2.7 0 1 1 0 5.4a2.7 2.7 0 1 1 0-5.4Z' },
    corona: { name: 'Corona', d: 'M2 7l5 4 5-8 5 8 5-4-2 11H4ZM4 19.5h16V22H4Z' },
    rayo: { name: 'Rayo', d: 'M14 1L4 14h6l-2 9 12-14h-7Z' },
    gato: { name: 'Gato', holes: true, d: 'M3 2l5.5 4.5a11 11 0 0 1 7 0L21 2v11c0 5-4 9-9 9s-9-4-9-9ZM8 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4ZM16 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4Z' },
  };
  const DIE_SHAPES = [['clasico', 'Clásico'], ['redondo', 'Redondo'], ['bola', 'Bolita'], ['gema', 'Gema']];
  const ONES = ['punto', 'joker', 'calavera', 'corona', 'estrella', 'corazon', 'rayo', 'gato'];
  const MARKS = ['punto', 'estrella', 'corazon', 'rombo', 'cuadrado', 'trebol'];
  const CUP_PATTERNS = [['cuero', 'Cuero'], ['rayas', 'Rayas'], ['lunares', 'Lunares'], ['zigzag', 'Zigzag'], ['cuadros', 'Cuadros']];
  const MAX_CUP = 4, MAX_TABLE = 8;
  let stickers = [];
  const ready = fetch('/static/stickers.json').then((r) => r.json()).then((s) => { stickers = s; }).catch(() => {});

  const DEFAULTS = {
    die: { color: '#f4efe6', pip: '#1c2b3a', shape: 'clasico', one: 'punto', mark: 'punto' },
    cup: { color: '#68391d', trim: '#e8b86d', pattern: 'cuero', stickers: [] },
    table: { color: '#226b40', wood: '#3d2413', stickers: [] },
  };

  const hex = (v, or) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : or);
  const pick = (v, list, or) => (list.includes(v) ? v : or);
  const num = (v, a, b, or) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : or);
  const emoji = (v) => typeof v === 'string' && (stickers.length ? stickers.includes(v) : v.length <= 8);

  function normalize(raw) {
    const d = raw?.die || {}, c = raw?.cup || {}, t = raw?.table || {};
    const list = (v, max, map) => (Array.isArray(v) ? v.filter((s) => s && emoji(s.e)).slice(0, max).map(map) : []);
    return {
      die: {
        color: hex(d.color, DEFAULTS.die.color),
        pip: hex(d.pip, DEFAULTS.die.pip),
        shape: pick(d.shape, DIE_SHAPES.map((s) => s[0]), 'clasico'),
        one: pick(d.one, ONES, 'punto'),
        mark: pick(d.mark, MARKS, 'punto'),
      },
      cup: {
        color: hex(c.color, DEFAULTS.cup.color),
        trim: hex(c.trim, DEFAULTS.cup.trim),
        pattern: pick(c.pattern, CUP_PATTERNS.map((s) => s[0]), 'cuero'),
        stickers: list(c.stickers, MAX_CUP, (s) => ({ e: s.e, x: num(s.x, 0, 1, 0.5), y: num(s.y, 0, 1, 0.5) })),
      },
      table: {
        color: hex(t.color, DEFAULTS.table.color),
        wood: hex(t.wood, DEFAULTS.table.wood),
        stickers: list(t.stickers, MAX_TABLE, (s) => ({
          e: s.e, x: num(s.x, -1, 1, 0), y: num(s.y, -1, 1, 0), s: num(s.s, 0.6, 2, 1), r: num(s.r, -180, 180, 0),
        })),
      },
    };
  }

  // Mezcla con blanco (k > 0) o negro (k < 0).
  function shade(color, k) {
    const n = parseInt(color.slice(1), 16), to = k > 0 ? 255 : 0, a = Math.abs(k);
    return '#' + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - a) + to * a).toString(16).padStart(2, '0')).join('');
  }
  function luminance(color) {
    const n = parseInt(color.slice(1), 16);
    const [r, g, b] = [16, 8, 0].map((s) => {
      const v = ((n >> s) & 255) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  // Puntos que casi no se ven sobre el dado dejarían de leerse: se cambian por blanco o negro.
  function readablePip(die, pip) {
    const a = luminance(die), b = luminance(pip);
    if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 2.4) return pip;
    return a > 0.2 ? '#16212e' : '#ffffff';
  }

  const dieColors = (die) => [shade(die.color, 0.35), die.color, shade(die.color, -0.16)];
  const feltColors = (color) => [shade(color, 0.12), color, shade(color, -0.2), shade(color, -0.45)];

  function svg(name, color = 'currentColor') {
    const s = SYMBOLS[name] || SYMBOLS.punto;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color}"${s.holes ? ' fill-rule="evenodd"' : ''} d="${s.d}"/></svg>`;
  }
  const mask = (name) => `url("data:image/svg+xml,${encodeURIComponent(svg(name, '#000'))}")`;
  function draw(ctx, name, x, y, size) {
    const s = SYMBOLS[name] || SYMBOLS.punto;
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.fill(new Path2D(s.d), s.holes ? 'evenodd' : 'nonzero');
    ctx.restore();
  }

  // Deja en `el` el estilo de los dados y cachos que tiene dentro.
  function apply(el, look) {
    const plain = !look || (JSON.stringify(look.die) === JSON.stringify(DEFAULTS.die));
    const die = look?.die || DEFAULTS.die, cup = look?.cup || DEFAULTS.cup;
    const [a, b] = dieColors(die);
    const vars = {
      '--die-a': plain ? '' : a, '--die-b': plain ? '' : b, '--die-pip': plain ? '' : readablePip(die.color, die.pip),
      '--cup-a': shade(cup.color, 0.12), '--cup-b': shade(cup.color, -0.3),
      '--pip-mask': die.mark === 'punto' ? '' : mask(die.mark),
      '--one-mask': die.one === 'punto' ? '' : mask(die.one),
    };
    for (const [k, v] of Object.entries(vars)) if (v) el.style.setProperty(k, v); else el.style.removeProperty(k);
    el.toggleAttribute('data-die-mark', die.mark !== 'punto');
    el.toggleAttribute('data-die-one', die.one !== 'punto');
    if (die.shape === 'clasico') el.removeAttribute('data-die-shape'); else el.setAttribute('data-die-shape', die.shape);
  }

  window.Looks = {
    SYMBOLS, DIE_SHAPES, ONES, MARKS, CUP_PATTERNS, MAX_CUP, MAX_TABLE, DEFAULTS, ready,
    get stickers() { return stickers; },
    normalize, shade, readablePip, dieColors, feltColors, svg, mask, draw, apply,
  };
})();
