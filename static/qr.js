/* Código QR para invitar a la sala. Modo byte, corrección M, versiones 1 a 6 (hasta 106 bytes).
   Se carga recién al abrir la invitación. DudoQR.matrix(texto) → matriz de booleanos. */
(() => {
  'use strict';
  // Por versión: [bytes de corrección por bloque, bytes de datos de cada bloque]
  const BLOCKS = [null,
    [10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]]];

  // GF(256) con el polinomio 0x11d.
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = EXP[i + 255] = x;
    LOG[x] = i;
    x = x & 128 ? (x << 1) ^ 0x11d : x << 1;
  }
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  function correction(data, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) {
      const next = Array(gen.length + 1).fill(0);
      gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
      gen = next;
    }
    const rest = [...data, ...Array(n).fill(0)];
    for (let i = 0; i < data.length; i++) {
      const lead = rest[i];
      if (lead) gen.forEach((g, j) => { rest[i + j] ^= mul(g, lead); });
    }
    return rest.slice(data.length);
  }

  function codewords(text) {
    const bytes = [...new TextEncoder().encode(text)];
    const version = BLOCKS.findIndex(b => b && b[1].reduce((a, n) => a + n, 0) >= bytes.length + 2);
    if (version < 0) throw new Error('Texto demasiado largo para el QR');
    const [ecc, sizes] = BLOCKS[version];
    const total = sizes.reduce((a, n) => a + n, 0);
    const bits = [];
    const push = (value, len) => { for (let i = len - 1; i >= 0; i--) bits.push(value >> i & 1); };
    push(4, 4);
    push(bytes.length, 8);
    bytes.forEach(b => push(b, 8));
    push(0, Math.min(4, total * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; data.length < total; pad ^= 0xec ^ 0x11) data.push(pad);

    let at = 0;
    const blocks = sizes.map(n => data.slice(at, at += n));
    const checks = blocks.map(b => correction(b, ecc));
    const out = [];
    for (let i = 0; i < Math.max(...sizes); i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
    for (let i = 0; i < ecc; i++) for (const c of checks) out.push(c[i]);
    return { version, out };
  }

  const MASKS = [
    (r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
    (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0,
  ];

  function build(version, words, mask) {
    const n = 17 + 4 * version;
    const grid = Array.from({ length: n }, () => Array(n).fill(null));
    const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < n && c < n) grid[r][c] = !!v; };
    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
        const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        set(r0 + r, c0 + c, ring !== 2 && ring !== 4);
      }
    };
    finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
    if (version > 1) {
      const p = n - 7;
      for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(p + r, p + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    }
    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    set(n - 8, 8, true);

    // Formato: corrección M (00) y máscara, con su BCH.
    let bch = mask << 10;
    for (let i = 14; i >= 10; i--) if (bch >> i & 1) bch ^= 0x537 << (i - 10);
    const format = (mask << 10 | bch) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const v = format >> i & 1;
      if (i < 6) set(i, 8, v); else if (i < 8) set(i + 1, 8, v); else set(n - 15 + i, 8, v);
      if (i < 8) set(8, n - 1 - i, v); else if (i < 9) set(8, 7, v); else set(8, 14 - i, v);
    }

    // Datos en zigzag, de abajo a la derecha hacia arriba.
    let bit = 0, up = true;
    for (let right = n - 1; right > 0; right -= 2) {
      if (right === 6) right--;
      for (let k = 0; k < n; k++) {
        const r = up ? n - 1 - k : k;
        for (const c of [right, right - 1]) {
          if (grid[r][c] !== null) continue;
          const v = (words[bit >> 3] ?? 0) >> (7 - bit % 8) & 1;
          bit++;
          grid[r][c] = !!v !== MASKS[mask](r, c);
        }
      }
      up = !up;
    }
    return grid;
  }

  // Penalización de la norma: se elige la máscara más fácil de leer.
  function penalty(grid) {
    const n = grid.length;
    let score = 0, dark = 0;
    const lines = [...grid, ...grid.map((_, c) => grid.map(row => row[c]))];
    for (const line of lines) {
      const s = line.map(v => (v ? 1 : 0)).join('');
      for (const run of s.match(/0{5,}|1{5,}/g) || []) score += run.length - 2;
      for (let i = 0; i + 11 <= n; i++) {
        const part = s.slice(i, i + 11);
        if (part === '10111010000' || part === '00001011101') score += 40;
      }
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (grid[r][c]) dark++;
      if (r && c && grid[r][c] === grid[r - 1][c] && grid[r][c] === grid[r][c - 1] && grid[r][c] === grid[r - 1][c - 1]) score += 3;
    }
    return score + 10 * Math.floor(Math.abs(dark * 20 / (n * n) - 10));
  }

  window.DudoQR = {
    matrix(text) {
      const { version, out } = codewords(text);
      return MASKS.map((_, m) => build(version, out, m))
        .map(grid => [penalty(grid), grid])
        .reduce((best, cur) => (cur[0] < best[0] ? cur : best))[1];
    },
    draw(canvas, text) {
      const grid = this.matrix(text), quiet = 4, size = grid.length + quiet * 2, scale = 10;
      canvas.width = canvas.height = size * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#07140c';
      grid.forEach((row, r) => row.forEach((v, c) => {
        if (v) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }));
    },
  };
})();
