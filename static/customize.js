// Editor de dados, cacho y mesa. Se abre desde el inicio, la sala y la partida.
// Usa lo de app.js (myLook, saveLook, makeDie, DICE_SETS, FELTS) y looks.js.
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const h = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children.filter(Boolean));
    return el;
  };
  const DIE_COLORS = ['#f4efe6', '#3d5f98', '#b9dcf5', '#b5dccf', '#303037', '#cfb9e6', '#d8433b', '#f2b134', '#2f9e62', '#f27aa8'];
  const PIP_COLORS = ['#1c2b3a', '#ffffff', '#c0392b', '#1565c0', '#2e7d32', '#e8b86d', '#8e24aa'];
  const CUP_COLORS = ['#68391d', '#2b1b12', '#22557c', '#125247', '#7a2638', '#452a63', '#303037', '#b8860b', '#c8517a'];
  const TRIM_COLORS = ['#e8b86d', '#f4efe6', '#c0392b', '#3fa7d6', '#7bc96f', '#1d1d22'];
  const WOOD_COLORS = ['#3d2413', '#6b4526', '#1f1a17', '#8a2f22', '#22405c', '#b98a4a'];
  const CUP_SPOTS = [[0.5, 0.45], [0.22, 0.3], [0.78, 0.65], [0.25, 0.75]];
  const TABLE_SPOTS = [[-0.62, -0.2], [0.62, -0.2], [-0.35, -0.68], [0.35, -0.68], [-0.62, 0.45], [0.62, 0.45], [0, -0.8], [0, 0.82]];

  let draft = null, original = '', tab = 'die', selected = -1, returnFocus = null;

  async function openStyleModal() {
    playSfx('click');
    returnFocus = document.activeElement;
    await _diceSetsReady;
    draft = myLook();
    original = JSON.stringify(draft);
    selected = -1;
    $('style-modal').style.display = 'flex';
    render();
    $('custom-tab-' + tab).focus();
  }

  function closeStyleModal() {
    const modal = $('style-modal');
    if (modal.style.display === 'none') return;
    modal.style.display = 'none';
    if (draft && JSON.stringify(draft) !== original) saveLook(draft);
    returnFocus?.focus?.();
  }

  // Cambiar algo redibuja sin mover el foco ni el desplazamiento.
  function update(change) {
    change();
    const focus = document.activeElement?.dataset?.key, scroll = $('custom-body').scrollTop;
    render();
    if (focus) document.querySelector(`#style-modal [data-key="${CSS.escape(focus)}"]`)?.focus();
    $('custom-body').scrollTop = scroll;
  }

  function render() {
    for (const t of ['die', 'cup', 'table']) {
      $('custom-tab-' + t).setAttribute('aria-selected', String(t === tab));
    }
    $('custom-preview').replaceChildren(...[preview[tab](), tab !== 'die' && stickerTools()].filter(Boolean));
    $('custom-body').replaceChildren(...body[tab]());
  }

  // ── Vista previa ──
  const preview = {
    die() {
      const box = h('div', { className: 'custom-dice' }, ...[1, 2, 3, 4, 5, 6].map((v) => makeDie(v, { size: '' })));
      Looks.apply(box, draft);
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', 'Así se ven tus dados');
      return box;
    },
    cup() {
      const { cup } = draft;
      const body = h('div', { className: `custom-cup pattern-${cup.pattern}` });
      body.style.setProperty('--c', cup.color);
      body.style.setProperty('--c-light', Looks.shade(cup.color, 0.14));
      body.style.setProperty('--c-dark', Looks.shade(cup.color, -0.35));
      body.style.setProperty('--trim', cup.trim);
      const area = h('div', { className: 'custom-cup-area' });
      cup.stickers.forEach((st, i) => area.append(sticker(st, i, area, false)));
      body.append(area);
      return h('div', { className: 'custom-stage' }, body);
    },
    table() {
      const { table } = draft;
      const oval = h('div', { className: 'custom-table' });
      const [a, b, c] = Looks.feltColors(table.color);
      oval.style.background = `radial-gradient(ellipse, ${a}, ${b} 55%, ${c})`;
      oval.style.borderColor = table.wood;
      table.stickers.forEach((st, i) => oval.append(sticker(st, i, oval, true)));
      return h('div', { className: 'custom-stage' }, oval);
    },
  };

  function place(el, st, onTable) {
    el.style.left = `${onTable ? 50 + st.x * 44 : st.x * 100}%`;
    el.style.top = `${onTable ? 50 + st.y * 40 : st.y * 100}%`;
    if (onTable) { el.style.setProperty('--s', st.s); el.style.setProperty('--r', `${st.r}deg`); }
  }

  function move(st, x, y, onTable) {
    if (onTable) {
      const far = Math.hypot(x, y);
      st.x = far > 1 ? x / far : x;
      st.y = far > 1 ? y / far : y;
    } else {
      st.x = Math.min(1, Math.max(0, x));
      st.y = Math.min(1, Math.max(0, y));
    }
  }

  // Una pegatina puesta: se arrastra con el dedo o se mueve con las flechas.
  function sticker(st, i, area, onTable) {
    const el = h('button', { type: 'button', className: 'custom-sticker' + (i === selected ? ' is-selected' : ''), textContent: st.e });
    el.dataset.key = `st-${i}`;
    el.setAttribute('aria-label', `Pegatina ${st.e}. Arrástrala o usa las flechas; Suprimir la quita.`);
    el.setAttribute('aria-pressed', String(i === selected));
    place(el, st, onTable);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const box = area.getBoundingClientRect();
      let moved = false;
      const onMove = (ev) => {
        moved = true;
        const x = (ev.clientX - box.left) / box.width, y = (ev.clientY - box.top) / box.height;
        move(st, onTable ? (x - 0.5) / 0.44 : x, onTable ? (y - 0.5) / 0.4 : y, onTable);
        place(el, st, onTable);
      };
      const onUp = () => {
        el.removeEventListener('pointermove', onMove);
        update(() => { selected = moved || selected !== i ? i : -1; });
      };
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp, { once: true });
    });
    el.addEventListener('click', (e) => { if (e.detail === 0) update(() => { selected = i; }); }); // teclado
    el.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      const size = onTable ? 0.08 : 0.06;
      if (step) { e.preventDefault(); update(() => { selected = i; move(st, st.x + step[0] * size, st.y + step[1] * size, onTable); }); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSticker(i); }
    });
    return el;
  }

  const stickersOf = () => (tab === 'cup' ? draft.cup.stickers : draft.table.stickers);
  function removeSticker(i) {
    update(() => { stickersOf().splice(i, 1); selected = -1; });
  }

  function stickerTools() {
    const st = stickersOf()[selected];
    const bar = h('div', { className: 'custom-tools' });
    if (!st) {
      bar.append(h('span', { textContent: stickersOf().length ? 'Arrastra las pegatinas. Toca una para quitarla.' : 'Elige una pegatina abajo.' }));
      return bar;
    }
    const tool = (key, text, label, run) => {
      const b = h('button', { type: 'button', className: 'custom-tool', textContent: text, onclick: run });
      b.dataset.key = key;
      b.setAttribute('aria-label', label);
      return b;
    };
    if (tab === 'table') {
      bar.append(
        tool('smaller', '−', 'Más chica', () => update(() => { st.s = Math.max(0.6, +(st.s - 0.2).toFixed(1)); })),
        tool('bigger', '+', 'Más grande', () => update(() => { st.s = Math.min(2, +(st.s + 0.2).toFixed(1)); })),
        tool('turn', '↻', 'Girar', () => update(() => { st.r = ((st.r + 210) % 360) - 180; })),
      );
    }
    bar.append(tool('remove', 'Quitar', 'Quitar la pegatina', () => removeSticker(selected)));
    return bar;
  }

  // ── Controles ──
  const section = (title, note, ...children) => h('section', { className: 'custom-section' },
    h('h3', { textContent: title }), note && h('p', { className: 'records-note', textContent: note }), ...children);

  function choice(key, pressed, label, content, onPick, className = 'custom-chip') {
    const b = h('button', { type: 'button', className, onclick: () => { playSfx('click'); update(onPick); } }, content);
    b.dataset.key = key;
    b.setAttribute('aria-pressed', String(pressed));
    b.setAttribute('aria-label', label);
    b.title = label;
    return b;
  }

  function colors(key, list, value, onPick) {
    const row = h('div', { className: 'custom-row' }, ...list.map((c) => {
      const b = choice(`${key}-${c}`, c === value, `Color ${c}`, '', () => onPick(c), 'custom-color');
      b.style.background = c;
      return b;
    }));
    const input = h('input', { type: 'color', value, className: 'custom-picker' });
    input.dataset.key = `${key}-otro`;
    input.setAttribute('aria-label', 'Otro color');
    // Mientras se elige solo cambia la vista previa: redibujar cerraría el selector.
    input.addEventListener('input', () => {
      onPick(input.value);
      $('custom-preview').replaceChildren(...[preview[tab](), tab !== 'die' && stickerTools()].filter(Boolean));
    });
    input.addEventListener('change', () => update(() => {}));
    row.append(h('label', { className: 'custom-other', title: 'Otro color' }, input));
    return row;
  }

  const symbol = (name) => h('span', { className: 'custom-symbol', innerHTML: Looks.svg(name) });

  function presets() {
    return h('div', { className: 'custom-row' }, ...DICE_SETS.map((set) => {
      const look = presetLook(set.id);
      const box = h('span', { className: 'custom-preset' }, h('i', { className: 'style-cup' }), makeDie(5, { size: 'sm' }));
      Looks.apply(box, look);
      const active = look.die.color === draft.die.color && look.cup.color === draft.cup.color;
      return choice(`set-${set.id}`, active, set.name, box, () => {
        Object.assign(draft.die, { color: look.die.color, pip: look.die.pip });
        draft.cup.color = look.cup.color;
      });
    }));
  }

  function palette() {
    const max = tab === 'cup' ? Looks.MAX_CUP : Looks.MAX_TABLE, list = stickersOf();
    return section(`Pegatinas ${list.length}/${max}`, list.length >= max ? 'Quita una para poner otra.' : null,
      h('div', { className: 'custom-row custom-palette' }, ...Looks.stickers.map((e) => {
        const b = choice(`add-${e}`, false, `Pegar ${e}`, e, () => {
          const spots = tab === 'cup' ? CUP_SPOTS : TABLE_SPOTS;
          const [x, y] = spots[list.length % spots.length];
          list.push(tab === 'cup' ? { e, x, y } : { e, x, y, s: 1, r: 0 });
          selected = list.length - 1;
        }, 'custom-emoji');
        b.removeAttribute('aria-pressed');
        b.disabled = list.length >= max;
        return b;
      })));
  }

  const body = {
    die() {
      const d = draft.die;
      return [
        section('Juegos listos', 'Tu cacho y tus dados los ve toda la mesa.', presets()),
        section('Color del dado', null, colors('die', DIE_COLORS, d.color, (c) => { d.color = c; })),
        section('Color de los puntos', Looks.readablePip(d.color, d.pip) === d.pip ? null : 'Con este dado casi no se vería: se usa otro tono.',
          colors('pip', PIP_COLORS, d.pip, (c) => { d.pip = c; })),
        section('Forma', null, h('div', { className: 'custom-row' }, ...Looks.DIE_SHAPES.map(([id, name]) => {
          const box = h('span', {}, makeDie(5, { size: 'sm' }));
          Looks.apply(box, { die: { ...d, shape: id }, cup: draft.cup });
          return choice(`shape-${id}`, d.shape === id, name, box, () => { d.shape = id; });
        }))),
        section('El As (el 1)', 'Sigue siendo comodín: solo cambia el dibujo.', h('div', { className: 'custom-row' },
          ...Looks.ONES.map((id) => choice(`one-${id}`, d.one === id, Looks.SYMBOLS[id].name, symbol(id), () => { d.one = id; })))),
        section('Los puntos', null, h('div', { className: 'custom-row' },
          ...Looks.MARKS.map((id) => choice(`mark-${id}`, d.mark === id, Looks.SYMBOLS[id].name, symbol(id), () => { d.mark = id; })))),
      ];
    },
    cup() {
      const c = draft.cup;
      return [
        palette(),
        section('Color del cacho', 'Los rivales lo ven en la mesa 3D.', colors('cup', CUP_COLORS, c.color, (v) => { c.color = v; })),
        section('Estampado', null, h('div', { className: 'custom-row' }, ...Looks.CUP_PATTERNS.map(([id, name]) =>
          choice(`pattern-${id}`, c.pattern === id, name, name, () => { c.pattern = id; }, 'custom-chip custom-chip--text')))),
        section('Costura y dibujo', null, colors('trim', TRIM_COLORS, c.trim, (v) => { c.trim = v; })),
      ];
    },
    table() {
      const t = draft.table;
      return [
        palette(),
        section('Paño', 'Tu mesa la ves solo tú.', colors('felt', FELTS.map((f) => f.color), t.color, (v) => { t.color = v; })),
        section('Borde de madera (3D)', null, colors('wood', WOOD_COLORS, t.wood, (v) => { t.wood = v; })),
      ];
    },
  };

  const any = (list) => list[Math.floor(Math.random() * list.length)];
  function surprise() {
    playSfx('roll');
    update(() => {
      selected = -1;
      const some = (n, spots, extra) => spots.slice(0, n).map(([x, y]) => ({ e: any(Looks.stickers), x, y, ...extra?.() }));
      if (tab === 'die') {
        const color = any(DIE_COLORS);
        draft.die = { color, pip: Looks.readablePip(color, any(PIP_COLORS)), shape: any(Looks.DIE_SHAPES)[0], one: any(Looks.ONES), mark: any(Looks.MARKS) };
      } else if (tab === 'cup') {
        draft.cup = { color: any(CUP_COLORS), trim: any(TRIM_COLORS), pattern: any(Looks.CUP_PATTERNS)[0], stickers: some(2, CUP_SPOTS) };
      } else {
        draft.table = { color: any(FELTS).color, wood: any(WOOD_COLORS), stickers: some(5, TABLE_SPOTS, () => ({ s: 1, r: Math.round(Math.random() * 50 - 25) })) };
      }
    });
  }

  function reset() {
    playSfx('click');
    update(() => { selected = -1; draft[tab] = Looks.normalize({})[tab]; });
  }

  function setTab(name) {
    tab = name;
    selected = -1;
    $('custom-body').scrollTop = 0;
    render();
  }

  Object.assign(window, { openStyleModal, closeStyleModal, setStyleTab: setTab, surpriseStyle: surprise, resetStyle: reset });
})();
