'use strict';

// ════════════════════════════════  MESA 3D  ═════════════════════════════════
// Capa visual con Three.js debajo de la interfaz de la partida: mesa de paño,
// cachos de cuero sobre los dados de cada rival y los dados propios en 3D.
// No sabe nada de reglas: app.js le pasa una foto del estado con sync() y
// esta capa solo la dibuja. Si WebGL no está o Three.js no carga, la mesa 2D
// de siempre sigue funcionando y el botón de la barra de stats se oculta.
//
// Rendimiento: Three.js (subset en static/vendor) se carga recién al entrar a
// la partida, no hay sombras reales ni texturas descargadas (todo se pinta en
// canvas al iniciar) y solo se dibuja un cuadro cuando algo cambia o anima.

(function () {
  const PREF_KEY = 'dudoTable3d';
  const ASSET_VERSION = (() => {
    try { return new URL(document.currentScript.src).searchParams.get('v') || ''; }
    catch { return ''; }
  })();
  const THREE_URL = '/static/vendor/three-dudo.min.js' + (ASSET_VERSION ? `?v=${ASSET_VERSION}` : '');

  // Óvalo de la mesa en pantalla: el mismo que dibuja .game-table::after en style.css.
  // `myY`: altura de la fila de mis dados. La mesa es más ancha que la pantalla,
  // como sentado frente a ella: así todos los cachos y dados quedan sobre el paño.
  const OVALS = {
    wide:     { cx: 0.50, cy: 0.49, rx: 0.60, ry: 0.46, myY: 0.745 },
    portrait: { cx: 0.50, cy: 0.50, rx: 0.62, ry: 0.47, myY: 0.745 },
    short:    { cx: 0.50, cy: 0.50, rx: 0.56, ry: 0.47, myY: 0.735 },
  };

  // Caras del BoxGeometry en orden [+x, -x, +y, -y, +z, -z]; las opuestas suman 7.
  const FACE_VALUES = [3, 4, 1, 6, 2, 5];
  const PIPS = {
    1: [[1, 1]],
    2: [[0, 2], [2, 0]],
    3: [[0, 2], [1, 1], [2, 0]],
    4: [[0, 0], [0, 2], [2, 0], [2, 2]],
    5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
    6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
  };

  const reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function webglAvailable() {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch {
      return false;
    }
  }

  function loadPref() {
    try { return localStorage.getItem(PREF_KEY) !== 'off'; } catch { return true; }
  }

  function savePref(on) {
    try { localStorage.setItem(PREF_KEY, on ? 'on' : 'off'); } catch { /* sin storage */ }
  }

  // En el obligado los ases no son comodines (wild = false).
  function isMatch(value, face, wild = true) {
    return face != null && value > 0 && (value === face || (wild && value === 1 && face !== 1));
  }

  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  function easeOutBounce(t) {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  }

  // ── Texturas pintadas en canvas (sin descargas) ──────────────────────────
  // Las texturas se pintan en coordenadas lógicas y se escalan a TEX_SCALE
  // para que se vean nítidas de cerca y en pantallas densas.
  const TEX_SCALE = 2;
  function makeCanvas(size, scale = 1) {
    const c = document.createElement('canvas');
    c.width = c.height = size * scale;
    return c;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const CLASSIC = { die: ['#fffdf8', '#ece6db', '#cfc6b6'], pip: '#1c2b3a', mark: 'punto', one: 'punto' };
  const CLASSIC_CUP = { color: '#68391d', trim: '#e8b86d', pattern: 'cuero', stickers: [] };
  // El estilo de alguien, con los colores ya derivados. Sin cambios: el clásico de siempre.
  function dieSet(die) {
    if (!die || (die.color === Looks.DEFAULTS.die.color && die.pip === Looks.DEFAULTS.die.pip)) {
      return { ...CLASSIC, mark: die?.mark || 'punto', one: die?.one || 'punto' };
    }
    return { die: Looks.dieColors(die), pip: Looks.readablePip(die.color, die.pip), mark: die.mark, one: die.one };
  }
  // Un cubo con las esquinas empujadas hacia adentro: redondas, o planas en la «gema».
  function roundedCube(T, radius, flat = false) {
    const geo = new T.BoxGeometry(1, 1, 1, 16, 16, 16);
    const pos = geo.attributes.position, inner = 0.5 - radius;
    const clamp = (v) => Math.max(-inner, Math.min(inner, v));
    for (let i = 0; i < pos.count; i++) {
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)], core = p.map(clamp);
      const off = p.map((v, k) => v - core[k]);
      const len = flat ? off.reduce((a, v) => a + Math.abs(v), 0) : Math.hypot(...off);
      if (!len) continue;
      pos.setXYZ(i, ...core.map((v, k) => v + off[k] * radius / len));
      if (!flat) geo.attributes.normal.setXYZ(i, ...off.map((v) => v / len));
    }
    if (flat) geo.computeVertexNormals();
    return geo;
  }

  // Perfil suave para torno. Cada tramo conserva su parte de la textura.
  function smoothProfile(T, points, steps = 6) {
    const curve = new T.CatmullRomCurve3(points.map(([x, y]) => new T.Vector3(x, y, 0)), false, 'centripetal');
    return curve.getPoints((points.length - 1) * steps).map((p) => new T.Vector2(Math.max(0, p.x), p.y));
  }

  function paintDieFace(value, match, set = CLASSIC) {
    const S = 128;
    const c = makeCanvas(S, TEX_SCALE);
    const ctx = c.getContext('2d');
    ctx.scale(TEX_SCALE, TEX_SCALE);
    // Borde más oscuro: simula el canto redondeado del dado.
    ctx.fillStyle = set.die[2];
    ctx.fillRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, set.die[0]);
    g.addColorStop(1, set.die[1]);
    ctx.fillStyle = g;
    roundRect(ctx, 5, 5, S - 10, S - 10, 22);
    ctx.fill();

    // Dado que no puedes ver (obligado): signo de pregunta.
    if (!value) {
      ctx.fillStyle = '#8a8478';
      ctx.font = 'bold 72px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', S / 2, S / 2 + 4);
      return c;
    }

    const paint = () => {
      ctx.shadowColor = match ? 'rgba(232,184,109,0.9)' : 'transparent';
      ctx.shadowBlur = match ? 10 * TEX_SCALE : 0;
      ctx.fillStyle = match ? '#d99a2b' : set.pip;
    };
    paint();
    // El As puede ser un dibujo grande (joker, calavera…).
    if (value === 1 && set.one !== 'punto') {
      Looks.draw(ctx, set.one, S / 2, S / 2, 92);
      return c;
    }
    const step = (S - 2 * 30) / 2;
    const r = value === 1 ? 15 : 11;
    for (const [row, col] of PIPS[value]) {
      const x = 30 + col * step;
      const y = 30 + row * step;
      paint();
      if (set.mark === 'punto') {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        Looks.draw(ctx, set.mark, x, y, r * 3.1);
      }
    }
    return c;
  }

  const GREEN_FELT = ['#2e8a52', '#226b40', '#18532f', '#123f24'];
  function paintFelt(colors) {
    const S = 1024;
    const c = makeCanvas(S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    [0, 0.45, 0.85, 1].forEach((at, i) => g.addColorStop(at, colors[i]));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // Grano del paño.
    const img = ctx.getImageData(0, 0, S, S);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 14;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Chapa con la última apuesta de un rival, para el frente de su cacho.
  const TAG_W = 256, TAG_H = 128;
  function paintTag(ctx, move, current) {
    ctx.clearRect(0, 0, TAG_W, TAG_H);
    ctx.fillStyle = current ? '#2a1507' : 'rgba(30,15,6,0.88)';
    ctx.strokeStyle = current ? '#ffd58a' : 'rgba(232,184,109,0.45)';
    ctx.lineWidth = current ? 9 : 5;
    roundRect(ctx, 6, 6, TAG_W - 12, TAG_H - 12, 30);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = current ? '#ffe3ad' : '#e0c79c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!move) {
      ctx.font = '700 62px Inter, sans-serif';
      ctx.fillText('PASÓ', TAG_W / 2, TAG_H / 2 + 4);
      return;
    }
    ctx.font = '800 92px Inter, sans-serif';
    ctx.fillText(move.quantity, 76, TAG_H / 2 + 6, 104);
    ctx.drawImage(paintDieFace(move.face, false), 142, 20, 88, 88);
  }

  // El cacho: color, estampado, costuras y pegatinas. La textura da la vuelta entera.
  function paintLeather(cup = CLASSIC_CUP) {
    const W = 256, H = 128, scale = cup.stickers.length ? 4 : TEX_SCALE;
    const c = document.createElement('canvas');
    c.width = W * scale; c.height = H * scale;
    const ctx = c.getContext('2d');
    ctx.scale(scale, scale);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, Looks.shade(cup.color, 0.12));
    g.addColorStop(1, Looks.shade(cup.color, -0.3));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // La pared del cacho ocupa la franja del medio de la textura.
    ctx.fillStyle = ctx.strokeStyle = cup.trim;
    ctx.globalAlpha = 0.55;
    if (cup.pattern === 'rayas') {
      for (let x = 0; x < W; x += 24) ctx.fillRect(x, H * 0.3, 9, H * 0.4);
    } else if (cup.pattern === 'lunares') {
      for (let row = 0; row < 4; row++) {
        for (let x = (row % 2) * 11; x < W; x += 22) {
          ctx.beginPath();
          ctx.ellipse(x, H * 0.36 + row * H * 0.09, 5, 4.2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (cup.pattern === 'zigzag') {
      ctx.lineWidth = 4;
      for (const top of [H * 0.38, H * 0.5, H * 0.62]) {
        ctx.beginPath();
        for (let x = 0, i = 0; x <= W; x += 16, i++) ctx.lineTo(x, top + (i % 2) * 8 - 4);
        ctx.stroke();
      }
    } else if (cup.pattern === 'cuadros') {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 16; col++) if ((row + col) % 2) ctx.fillRect(col * 16, H * 0.33 + row * 11, 16, 11);
      }
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
      ctx.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5);
    }
    // Costuras (v de la LatheGeometry va de la boca a la base del cacho).
    ctx.strokeStyle = cup.trim;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    for (const y of [H * 0.14, H * 0.72]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // El frente del cacho es el centro de la textura.
    for (const st of cup.stickers) {
      ctx.save();
      ctx.translate(W * (0.5 + (st.x - 0.5) * 0.34), H * (0.37 + st.y * 0.2));
      ctx.scale(1, 0.82);
      ctx.drawImage(stickerCanvas(st.e), -14, -14, 28, 28);
      ctx.restore();
    }
    return c;
  }

  // Un emoji con borde blanco, como recortado de una plancha de pegatinas.
  const stickerCache = new Map();
  function stickerCanvas(emoji) {
    let c = stickerCache.get(emoji);
    if (c) return c;
    const S = 128;
    c = makeCanvas(S);
    const ctx = c.getContext('2d');
    const flat = paintEmoji(emoji), size = S * 0.82, at = (S - size) / 2;
    const white = makeCanvas(S);
    const w = white.getContext('2d');
    w.drawImage(flat, at, at, size, size);
    w.globalCompositeOperation = 'source-in';
    w.fillStyle = '#fff';
    w.fillRect(0, 0, S, S);
    for (let i = 0; i < 16; i++) ctx.drawImage(white, Math.cos(i / 8 * Math.PI) * 6, Math.sin(i / 8 * Math.PI) * 6);
    ctx.drawImage(flat, at, at, size, size);
    stickerCache.set(emoji, c);
    return c;
  }

  function paintBlob() {
    const S = 64;
    const c = makeCanvas(S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.5)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return c;
  }

  // Montoncito de dados perdidos, casi tocándose y sin quedar perfectos. Cada lugar va en dados:
  // [hacia el centro de la mesa, hacia el lado].
  const PILES = {
    1: [[0, 0]],
    2: [[0, -0.5], [0.16, 0.5]],
    3: [[0, -0.5], [0.08, 0.52], [1.04, 0.06]],
    4: [[0, -0.5], [0.07, 0.52], [1.02, -0.42], [1.08, 0.6]],
    5: [[0, -1], [0.1, 0.02], [0, 1.04], [1.08, -0.5], [1.1, 0.54]],
    6: [[0, -1], [0.08, 0.02], [0, 1.04], [1.04, -0.94], [1.1, 0.08], [1.03, 1.1]],
  };
  const PILE_YAW = [0.12, -0.1, 0.05, -0.13, 0.09, -0.06];
  const PILE_GAP = 1.12;

  // Cuánto se pisan dos siluetas convexas en pantalla, en píxeles (negativo: separación).
  const AXES = Array.from({ length: 18 }, (_, i) => [Math.cos(i * Math.PI / 18), Math.sin(i * Math.PI / 18)]);
  function overlap(a, b) {
    let least = Infinity;
    for (const [c, k] of AXES) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, y] of a) { const v = x * c + y * k; if (v < a0) a0 = v; if (v > a1) a1 = v; }
      for (const [x, y] of b) { const v = x * c + y * k; if (v < b0) b0 = v; if (v > b1) b1 = v; }
      least = Math.min(least, Math.min(a1, b1) - Math.max(a0, b0));
      if (least < -4) return least;
    }
    return least;
  }

  // ── Emojis con volumen ───────────────────────────────────────────────────
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  // Dibuja el emoji recortado a su silueta y centrado en un canvas cuadrado.
  function paintEmoji(emoji) {
    const S = 256;
    const raw = makeCanvas(S * 1.5);
    const rctx = raw.getContext('2d', { willReadFrequently: true });
    rctx.font = `${S * 0.9}px ${EMOJI_FONT}`;
    rctx.textAlign = 'center';
    rctx.textBaseline = 'middle';
    rctx.fillStyle = '#ffffff';
    rctx.fillText(emoji, raw.width / 2, raw.height / 2);
    const { data } = rctx.getImageData(0, 0, raw.width, raw.height);
    let x0 = raw.width, y0 = raw.height, x1 = -1, y1 = -1;
    for (let y = 0; y < raw.height; y++) {
      for (let x = 0; x < raw.width; x++) {
        if (data[(y * raw.width + x) * 4 + 3] < 128) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    const c = makeCanvas(S);
    if (x1 < 0) return c;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const k = (S - 8) / Math.max(w, h);
    // En memoria normal: leerlo desde la tarjeta gráfica, ocupada con la mesa, daba un tirón.
    c.getContext('2d', { willReadFrequently: true }).drawImage(raw, x0, y0, w, h, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k);
    return c;
  }

  // Relieve de la silueta en una grilla de (n+1)²: 0 en el borde y más grueso hacia el
  // centro, como un globo. Así una pelota queda redonda y un pulgar, con cuerpo.
  function inflate(canvas, n) {
    const m = n + 1;
    const small = makeCanvas(m);
    const ctx = small.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, m, m);
    const { data } = ctx.getImageData(0, 0, m, m);
    const inside = (x, y) => x >= 0 && y >= 0 && x < m && y < m && data[(y * m + x) * 4 + 3] > 127;
    const edge = [];
    for (let y = -1; y <= m; y++) {
      for (let x = -1; x <= m; x++) {
        if (!inside(x, y) && (inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1))) edge.push(x, y);
      }
    }
    const dist = new Float32Array(m * m);
    let max = 1;
    for (let y = 0; y < m; y++) {
      for (let x = 0; x < m; x++) {
        if (!inside(x, y)) continue;
        let best = Infinity;
        for (let i = 0; i < edge.length; i += 2) {
          const dx = edge[i] - x, dy = edge[i + 1] - y;
          best = Math.min(best, dx * dx + dy * dy);
        }
        dist[y * m + x] = Math.sqrt(best) - 1; // el contorno queda en 0: ahí se unen las dos caras
        max = Math.max(max, dist[y * m + x]);
      }
    }
    let h = dist.map((d) => (d ? max / n * Math.sqrt(1 - Math.pow(1 - d / max, 2)) : 0));
    // Suaviza las aristas del centro sin inflar lo que está fuera de la silueta.
    for (let pass = 0; pass < 3; pass++) {
      h = h.map((v, i) => {
        if (!v) return 0;
        const x = i % m, y = (i - x) / m;
        let sum = 0, count = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(m - 1, y + 1); yy++) {
          for (let xx = Math.max(0, x - 1); xx <= Math.min(m - 1, x + 1); xx++) { sum += h[yy * m + xx]; count++; }
        }
        return sum / count;
      });
    }
    return h;
  }

  // ── Escena ───────────────────────────────────────────────────────────────
  const CUP_DOWN_MS = 380;
  // Un dado perdido espera a que se vean los dados antes de salir.
  const LEAVE_DELAY_MS = 900, LOSE_MS = 1300, RETURN_MS = 2200;
  // Lanzamiento de un emoji: vuelo, rebote en el cacho, bote en el paño, pausa y salida.
  // Cómo cae cada uno: `bounce`, alto del último bote; `splat`, cuánto se aplasta.
  const THROW_STYLE = { '⚽': { bounce: 1.1, settle: 340 }, '💩': { bounce: 0, splat: 0.55 }, '🎲': { bounce: 0.6 } };
  const THROW_MS = { fly: 720, hop: 380, settle: 200, rest: 320, out: 240 };

  const GHOST_FRAME_MS = 40; // los fantasmas flotan a 25 cuadros por segundo: basta y cuida la batería

  // Pantallas donde no hay espacio para cartas y cachos alrededor de un óvalo.
  const isCompact = () => window.innerWidth < 769 || window.innerHeight <= 500;

  class Table3DScene {
    constructor(THREE, host) {
      this.T = THREE;
      this.host = host;
      this.tweens = [];
      this.raf = 0;
      this.dirty = true;
      this.lost = false;
      this.snapshot = null;
      this.seats = new Map();   // pid → { group, cup, dice[], shadow, lifted, angle }
      this.myDice = [];         // meshes
      this.myKey = '';
      this.matchFace = null;
      this.layout = null;

      const W = Math.max(1, host.clientWidth);
      const H = Math.max(1, host.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(dpr, 2));
      renderer.setSize(W, H, false);
      renderer.domElement.className = 'table3d-canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      this.renderer = renderer;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 200);
      this.camera.position.set(0, 13, 11);
      this.camera.lookAt(0, 0, 0);

      this.scene.add(new THREE.HemisphereLight(0xfff3dc, 0x0b2214, 1.7));
      const sun = new THREE.DirectionalLight(0xffffff, 1.9);
      sun.position.set(4, 12, 6);
      this.scene.add(sun);

      this._buildMaterials();
      this.tableGroup = new THREE.Group();
      this.scene.add(this.tableGroup);
      this.myGroup = new THREE.Group();
      this.scene.add(this.myGroup);

      this.raycaster = new THREE.Raycaster();
      this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

      renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.lost = true;
        this.onLost?.();
      });

      this.resizeObs = new ResizeObserver(() => this.resize());
      this.resizeObs.observe(host);
      this.resize();
    }

    _buildMaterials() {
      const T = this.T;
      const tex = this.texture = (canvas) => {
        const t = new T.CanvasTexture(canvas);
        t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        return t;
      };
      const faceMats = (match, lost, set) => {
        const byValue = {};
        for (let v = 1; v <= 6; v++) {
          byValue[v] = new T.MeshPhongMaterial({
            map: tex(paintDieFace(v, match, set)),
            shininess: 40,
            specular: 0x333333,
            emissive: match ? 0x2a1c00 : 0x000000,
            color: lost ? 0xc0685c : 0xffffff, // perdidos: rojizos, se distinguen de los en juego
          });
        }
        return FACE_VALUES.map((v) => byValue[v]);
      };
      this.mats = {
        die: faceMats(false),
        dieMatch: faceMats(true),
        dieLost: faceMats(false, true),
        dieGhost: null, dieGhostMatch: null, dieLosing: null, dieGained: null, // variantes, abajo
        dieHidden: Array(6).fill(new T.MeshPhongMaterial({ map: tex(paintDieFace(0, false)), shininess: 40, specular: 0x333333 })),
        felt: new T.MeshLambertMaterial({ map: tex(paintFelt(GREEN_FELT)) }),
        wood: new T.MeshPhongMaterial({ color: 0x3d2413, shininess: 30, specular: 0x221100 }),
        gold: new T.MeshPhongMaterial({ color: 0xe8b86d, shininess: 60, specular: 0x665533 }),
        leather: new T.MeshLambertMaterial({ map: tex(paintLeather()), side: T.DoubleSide }),
        blob: new T.MeshBasicMaterial({ map: tex(paintBlob()), transparent: true, depthWrite: false }),
      };
      const variant = (mats, props) => {
        const made = new Map(); // cada cara se repite: un material por valor
        return mats.map((m) => {
          if (!made.has(m)) { const c = m.clone(); c.setValues(props); made.set(m, c); }
          return made.get(m);
        });
      };
      // El hueco que deja un dado que se va: se sigue leyendo, para poder contar.
      this.mats.dieGhost = variant(this.mats.die, { transparent: true, opacity: 0.38 });
      this.mats.dieGhostMatch = variant(this.mats.dieMatch, { transparent: true, opacity: 0.5 });
      this.mats.dieLosing = variant(this.mats.die, { color: 0xff6a58, emissive: 0x6b0f08 });
      this.mats.dieGained = variant(this.mats.die, { color: 0x86f0a8, emissive: 0x0c4a20 });
      // Estilo de cada persona: se pinta la primera vez que alguien lo usa.
      const looks = new Map(), shapes = new Map();
      this.look = (wanted) => {
        const key = wanted ? JSON.stringify([wanted.die, wanted.cup]) : '';
        if (!key) return { ...this.mats, geo: this.geo.die };
        let look = looks.get(key);
        if (!look) {
          const set = dieSet(wanted.die);
          const die = faceMats(false, false, set), dieMatch = faceMats(true, false, set);
          look = {
            die, dieMatch, geo: dieGeometry(wanted.die.shape),
            dieGhost: variant(die, { transparent: true, opacity: 0.38 }),
            dieGhostMatch: variant(dieMatch, { transparent: true, opacity: 0.5 }),
            leather: new T.MeshLambertMaterial({ map: tex(paintLeather(wanted.cup)), side: T.DoubleSide }),
          };
          looks.set(key, look);
        }
        return look;
      };
      const dieGeometry = (shape) => {
        const radius = { redondo: 0.23, bola: 0.36, gema: 0.24 }[shape];
        if (!radius) return this.geo.die;
        let geo = shapes.get(shape);
        if (!geo) shapes.set(shape, geo = roundedCube(T, radius, shape === 'gema'));
        return geo;
      };
      // Mi mesa: paño, borde de madera y pegatinas. La ve solo quien la armó.
      this.setTable = (table) => {
        const feltKey = table?.color || '';
        if (feltKey !== this.feltKey) {
          this.feltKey = feltKey;
          this.mats.felt.map.dispose();
          this.mats.felt.map = tex(paintFelt(!table || table.color === Looks.DEFAULTS.table.color ? GREEN_FELT : Looks.feltColors(table.color)));
        }
        this.mats.wood.color.set(table?.wood || Looks.DEFAULTS.table.wood);
        this._placeStickers(table?.stickers || [], tex);
        this.requestRender();
      };
      this.setTable(Table3D.table);
      this.geo = {
        die: roundedCube(T, 0.13),
        blob: new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        // Cacho boca abajo: radio 1 en la boca, alto ~1.45. Se escala según el dado del rival.
        cup: new T.LatheGeometry(smoothProfile(T, [[1, 0], [1.03, 0.06], [0.98, 0.14], [0.9, 0.8], [0.84, 1.32], [0.7, 1.42], [0, 1.45]]), 80)
          .rotateY(Math.PI),
      };
    }

    // ── Geometría de pantalla ↔ mesa ──
    screenToGround(x, y) {
      const T = this.T;
      const ndc = new T.Vector2((x / this.W) * 2 - 1, -(y / this.H) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const p = new T.Vector3();
      return this.raycaster.ray.intersectPlane(this.ground, p) ? p : null;
    }

    groundToScreen(v) {
      const p = v.clone().project(this.camera);
      return [(p.x + 1) / 2 * this.W, (1 - p.y) / 2 * this.H];
    }

    resize() {
      if (this.lost) return;
      const W = this.host.clientWidth;
      const H = this.host.clientHeight;
      if (!W || !H) return;
      this.W = W;
      this.H = H;
      this.renderer.setSize(W, H, false);
      this._sizeEmojis();
      this.camera.aspect = W / H;
      // En pantallas angostas la cámara mira más desde arriba para que la mesa no se aplaste.
      // En celulares, casi desde arriba: lo que importa es leer la cara superior de cada dado.
      const compact = isCompact();
      const portrait = W < H;
      this.oval = !compact ? OVALS.wide : portrait ? OVALS.portrait : OVALS.short;
      this.camera.position.set(0, compact ? 16 : 15, compact ? 6 : 9);
      this.camera.lookAt(0, 0, 0);
      this.camera.updateProjectionMatrix();
      // screenToGround usa matrixWorld, que si no recién se actualiza al dibujar:
      // al girar el teléfono la mesa se calculaba con la cámara anterior.
      this.camera.updateMatrixWorld();
      this._fitTable();
      this._placeMyDice();
      if (this.snapshot) this._layout(this.snapshot, { instant: true });
      this.requestRender();
    }

    // Ajusta la mesa al mismo óvalo que ocupaba la mesa 2D, así las cartas de
    // jugadores, la apuesta y el área propia (DOM) siguen calzando encima.
    _fitTable() {
      const T = this.T;
      const { W, H, oval: OVAL } = this;
      const far = this.screenToGround(W * OVAL.cx, H * (OVAL.cy - OVAL.ry));
      const near = this.screenToGround(W * OVAL.cx, H * (OVAL.cy + OVAL.ry));
      const left = this.screenToGround(W * (OVAL.cx - OVAL.rx), H * OVAL.cy);
      const right = this.screenToGround(W * (OVAL.cx + OVAL.rx), H * OVAL.cy);
      if (!far || !near || !left || !right) return;
      const cz = (far.z + near.z) / 2;
      const rz = (near.z - far.z) / 2;
      const rx = (right.x - left.x) / 2;

      // Tamaño de dado propio: 7,5% del lado corto de la pantalla, entre 30 y 58 px.
      const compact = isCompact();
      const targetPx = compact ? Math.min(W * 0.092, H * 0.085, 46)
        : Math.max(30, Math.min(58, Math.min(W, H) * 0.075));
      const myRowY = H * OVAL.myY;
      const a = this.screenToGround(W / 2, myRowY);
      const b = this.screenToGround(W / 2 + targetPx, myRowY);
      const die = a && b ? a.distanceTo(b) : rx * 0.08;
      // Separación entre mis dos filas para que la cara de un dado no tape la del otro.
      const below = this.screenToGround(W / 2, myRowY + targetPx);
      const myPitchZ = a && below ? 1.38 * a.distanceTo(below) / die : 1.5;

      this.layout = { cz, rx, rz, die, myPitchZ, oppDie: die * (compact ? 0.6 : 0.62), myZ: a ? a.z : cz + rz * 0.74 };

      // Reconstruir la mesa (solo pasa al cambiar el tamaño de la ventana).
      const g = this.tableGroup;
      for (const child of [...g.children]) {
        g.remove(child);
        if (child.geometry !== this.geo.blob) child.geometry.dispose();
      }
      g.position.set(0, 0, cz);

      const felt = new T.Mesh(new T.CircleGeometry(1, 144).rotateX(-Math.PI / 2), this.mats.felt);
      felt.scale.set(rx, 1, rz);
      g.add(felt);

      const ellipse = (sx, sz, y) => {
        const pts = [];
        for (let i = 0; i < 96; i++) {
          const t = (i / 96) * Math.PI * 2;
          pts.push(new T.Vector3(Math.cos(t) * sx, y, Math.sin(t) * sz));
        }
        return new T.CatmullRomCurve3(pts, true);
      };
      const rim = rx * 0.045;
      g.add(new T.Mesh(new T.TubeGeometry(ellipse(rx + rim * 0.7, rz + rim * 0.7, rim * 0.35), 220, rim, 24, true), this.mats.wood));
      g.add(new T.Mesh(new T.TubeGeometry(ellipse(rx - rim * 0.45, rz - rim * 0.45, rim * 0.08), 220, rim * 0.12, 12, true), this.mats.gold));

      const apron = new T.Mesh(new T.CylinderGeometry(1, 0.96, 1, 144, 1, true), this.mats.wood);
      apron.scale.set(rx + rim * 1.2, rim * 6, rz + rim * 1.2);
      apron.position.y = -rim * 3;
      g.add(apron);
      if (this.stickerList) this._placeStickers(this.stickerList);
    }

    // Pegatinas sobre el paño: debajo de todo, planas y sin estirarse con el óvalo.
    _placeStickers(list, tex) {
      const T = this.T;
      if (!this.stickerGroup) {
        this.stickerGroup = new T.Group();
        this.stickerGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        this.stickerMats = new Map();
        this.scene.add(this.stickerGroup);
      }
      this.stickerList = list;
      this.stickerGroup.clear();
      if (!this.layout) return;
      const { rx, rz, cz, die } = this.layout;
      for (const st of list) {
        let mat = this.stickerMats.get(st.e);
        if (!mat) {
          mat = new T.MeshLambertMaterial({ map: (tex || this.texture)(stickerCanvas(st.e)), transparent: true, depthWrite: false });
          this.stickerMats.set(st.e, mat);
        }
        const m = new T.Mesh(this.stickerGeo, mat);
        m.position.set(st.x * rx * 0.8, 0.0015, cz + st.y * rz * 0.8);
        m.rotation.y = -st.r * Math.PI / 180;
        m.scale.setScalar(die * 1.7 * st.s);
        this.stickerGroup.add(m);
      }
    }

    // ── Objetos ──
    _makeDie(value, size, yaw = (Math.random() - 0.5) * 0.3) {
      const T = this.T;
      const group = new T.Group();
      const mesh = new T.Mesh(this.geo.die, this.mats.die);
      mesh.scale.setScalar(size);
      const shadow = new T.Mesh(this.geo.blob, this.mats.blob);
      shadow.scale.setScalar(size * 1.7);
      shadow.position.y = 0.002;
      group.add(shadow, mesh);
      group.userData = { value, size, mesh, shadow };
      mesh.position.y = size / 2;
      mesh.quaternion.copy(this._faceUpQuat(value, yaw));
      return group;
    }

    _faceUpQuat(value, yaw) {
      const T = this.T;
      const e = {
        1: [0, 0, 0],
        6: [Math.PI, 0, 0],
        3: [0, 0, Math.PI / 2],
        4: [0, 0, -Math.PI / 2],
        2: [-Math.PI / 2, 0, 0],
        5: [Math.PI / 2, 0, 0],
      }[value] || [0, 0, 0];
      const face = new T.Quaternion().setFromEuler(new T.Euler(e[0], e[1], e[2]));
      const turn = new T.Quaternion().setFromEuler(new T.Euler(0, yaw, 0));
      return turn.multiply(face);
    }

    _setDieMatch(die, face) {
      const v = die.userData.value;
      const match = isMatch(v, face, this.acesWild), gone = die.userData.gone;
      const look = this.look(die.userData.look);
      die.userData.mesh.geometry = look.geo;
      die.userData.mesh.material = !v ? this.mats.dieHidden
        : match ? (gone ? look.dieGhostMatch : look.dieMatch) : (gone ? look.dieGhost : look.die);
    }

    _makeSeat() {
      const T = this.T;
      const group = new T.Group();
      const cupPivot = new T.Group();
      const cup = new T.Mesh(this.geo.cup, this.mats.leather);
      cupPivot.add(cup);
      const shadow = new T.Mesh(this.geo.blob, this.mats.blob);
      shadow.position.y = 0.003;
      const diceGroup = new T.Group();
      const lostGroup = new T.Group();
      group.add(shadow, diceGroup, cupPivot, lostGroup);
      this.scene.add(group);
      return { group, cupPivot, cup, shadow, diceGroup, lostGroup, dice: [], lost: [], lifted: false, diceKey: '', liftT: 0 };
    }

    // La última apuesta de cada rival, de frente a la cámara sobre su propio cacho: no ocupa mesa.
    _setTag(s, move, current) {
      const key = move === undefined ? '' : `${move ? `${move.quantity}x${move.face}` : 'paso'}${current ? '*' : ''}`;
      const T = this.T;
      if (key && !s.tag) {
        const canvas = document.createElement('canvas');
        canvas.width = TAG_W; canvas.height = TAG_H;
        const map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        s.tag = new T.Mesh(new T.PlaneGeometry(2, 1),
          new T.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false }));
        s.tag.renderOrder = 5;
        s.group.add(s.tag);
      }
      if (!s.tag) return;
      const isNew = key && key.replace('*', '') !== (s.tagKey || '').replace('*', '');
      if (key && key !== s.tagKey) {
        paintTag(s.tag.material.map.image.getContext('2d'), move, current);
        s.tag.material.map.needsUpdate = true;
      }
      s.tagKey = key;
      this._placeTag(s);
      if (isNew && !reduceMotion) {
        const id = s.tagAnim = (s.tagAnim || 0) + 1;
        this._tween(320, 0, (t) => { if (s.tagAnim === id) { s.tagPop = 1 + 0.45 * (1 - easeOutCubic(t)); this._placeTag(s); } });
      }
    }

    _placeTag(s) {
      if (!s.tag) return;
      const size = s.dieSize * 1.15;
      s.tag.visible = !!s.tagKey && s.hasCup && !s.lifted && s.liftT < 0.05;
      s.tag.quaternion.copy(this.camera.quaternion);
      s.tag.position.set(0, size * 0.62, size * 0.8);
      s.tag.scale.setScalar(size * 0.92 * (s.tagPop || 1));
    }

    _dropTag(s) {
      if (!s.tag) return;
      s.tag.material.map.dispose();
      s.tag.material.dispose();
      s.tag.geometry.dispose();
    }

    // ── Dados perdidos de cada rival ──
    // Van juntos, pegados al cacho por el lado que mira al centro de la mesa (en diagonal desde las
    // esquinas), para que se vea de quién son. Si ahí taparían algo, se prueba otro ángulo cercano.

    // Como groundToScreen, sin crear objetos: aquí se llama miles de veces.
    _toPx(x, y, z) {
      const v = this._px ||= new this.T.Vector3();
      v.set(x, y, z).project(this.camera);
      return [(v.x + 1) / 2 * this.W, (1 - v.y) / 2 * this.H];
    }

    // Silueta en pantalla de un dado parado en (x, z), girado `yaw`.
    _dieShape(x, z, size, yaw) {
      const c = Math.cos(yaw) * size / 2, k = Math.sin(yaw) * size / 2, pts = [];
      for (const a of [-1, 1]) for (const b of [-1, 1]) for (const y of [0, size]) {
        pts.push(this._toPx(x + a * c + b * k, y, z + b * c - a * k));
      }
      return pts;
    }

    _cupShape(at, die) {
      const R = die * 1.15, pts = [];
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8;
        for (const [r, y] of [[1.03, 0.06], [0.9, 0.8], [0.84, 1.32], [0.7, 1.42]]) {
          pts.push(this._toPx(at.x + Math.cos(a) * r * R, y * R, at.z + Math.sin(a) * r * R));
        }
      }
      return pts;
    }

    // Lugar de los `n` perdidos alrededor de `at`, sin pisar `own` (cacho o dados del jugador)
    // ni `others` (el resto de la mesa). `prefer`: lugar que conviene mantener.
    _findLostSpot(at, die, n, own, others, prefer) {
      const size = die * 0.62, rad = Math.PI / 180;
      const toCenter = Math.atan2(this.layout.cz - at.z, -at.x);
      const pile = PILES[n];
      // El montoncito tal cual, o de lado si así cabe mejor.
      const shapes = n === 1 ? [pile] : [pile, pile.map(([f, w]) => [w - pile[0][1], f - 0.5])];
      // `turn`: cuánto se desvía del centro. `from`: por qué lado del cacho empieza.
      const options = [];
      shapes.forEach((shape, i) => {
        for (let turn = -40; turn <= 40; turn += 10) {
          for (let from = -100; from <= 100; from += 10) {
            const moved = prefer ? (Math.abs(turn - prefer.turn) + Math.abs(from - prefer.from)) / 25 : 0;
            options.push({ shape, turn, from, cost: i * 2 + Math.abs(turn) / 6 + Math.abs(from) / 12 + moved });
          }
        }
      });
      options.sort((a, b) => a.cost - b.cost);
      let best = null;
      for (const { shape, turn, from } of options) {
        const a = toCenter + turn * rad, b = toCenter + from * rad;
        const ux = Math.cos(a), uz = Math.sin(a), vx = Math.cos(b), vz = Math.sin(b);
        // Si empieza por un costado, va centrado junto al cacho.
        const back = Math.max(...shape.map(([f]) => f)) / 2 * Math.sin(b - a) ** 2;
        const gap = size * PILE_GAP;
        const cells = shape.map(([f0, w]) => {
          const f = f0 - back;
          return [(ux * f - uz * w) * gap, (uz * f + ux * w) * gap];
        });
        const lay = (d) => cells.map(([x, z]) => ({ x: vx * d + x, z: vz * d + z }));
        const shapesAt = (dice) => dice.map((q) => this._dieShape(at.x + q.x, at.z + q.z, size, -a));
        const clear = (d) => !shapesAt(lay(d)).some((q) => own.some((o) => overlap(q, o) > -1.5));
        // Lo más cerca posible del cacho.
        let lo = die * 0.8, hi = die * 4;
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hi) / 2;
          if (clear(mid)) hi = mid; else lo = mid;
        }
        const dice = lay(hi);
        let over = 0;
        for (const q of shapesAt(dice)) {
          for (const [x, y] of q) over += Math.max(0, 2 - x, 2 - y, x - this.W + 2, y - this.H + 2);
          for (const o of others) over += Math.max(0, overlap(q, o) + 2);
          if (best && over >= best.over) break;
        }
        if (!best || over < best.over) best = { dice, yaw: -a, turn, from, over };
        if (!over) break;
      }
      return best;
    }

    // Calcula dónde van los perdidos de todos, con el cacho puesto y con los dados destapados.
    _planLost(snap) {
      const box = this.renderer.domElement.getBoundingClientRect();
      const rect = (l, t, r, b) => [[l, t], [r, t], [r, b], [l, b]];
      const ui = (snap.avoid || []).map((r) => rect(r.left - box.left, r.top - box.top, r.right - box.left, r.bottom - box.top));
      const mine = [...this.myDice, ...this.myLost.lost].map((d) => {
        const g = d.parent === this.myGroup ? { x: 0, z: 0 } : this.myLost.lostGroup.position;
        return this._dieShape(g.x + d.position.x, g.z + d.position.z, d.userData.mesh.scale.x, 0);
      });
      if (this.me?.ghost) mine.push(this._ghostShape(this.me));
      const seats = [...this.seats.values()];
      const diceOf = (s) => this._gridOffsets(s.count).map(([c, r]) => this._dieShape(
        s.group.position.x + c * s.dieSize * s.pitch.x, s.group.position.z + r * s.dieSize * s.pitch.z, s.dieSize, 0));
      const body = new Map(seats.map((s) => [s, {
        cup: s.hasCup ? [this._cupShape(s.group.position, s.dieSize)] : s.ghost ? [this._ghostShape(s)] : [],
        dice: s.hasCup && s.count ? diceOf(s) : [],
      }]));
      // Se llama seguido durante la partida: si nada se movió, vale lo ya calculado.
      const key = JSON.stringify([this.W, this.H, ui, mine, seats.map((s) => [
        s.group.position.x, s.group.position.z, s.dieSize, s.count, s.lost.length, s.hasCup, !!s.ghost])],
      (k, v) => (typeof v === 'number' ? Math.round(v * 20) / 20 : v));
      if (key === this.lostKey) { seats.forEach((s) => this._placeLost(s)); return; }
      this.lostKey = key;
      const placed = [];
      for (const s of seats) {
        const n = s.lost.length;
        if (!n) { s.lostPlan = null; continue; }
        const { cup, dice } = body.get(s);
        const others = [...ui, ...mine, ...placed];
        for (const o of seats) if (o !== s) others.push(...body.get(o).cup, ...body.get(o).dice);
        const find = (own, prefer) => this._findLostSpot(s.group.position, s.dieSize, n, own, others, prefer);
        const near = find(cup.length ? cup : dice, s.lostPlan?.near);
        // Tampoco pisa el cacho: si no, se cruzarían mientras sube o baja.
        const far = cup.length ? find([...cup, ...dice], near) : near;
        s.lostPlan = { near, far };
        for (const p of [near, far]) {
          for (const q of p.dice) placed.push(this._dieShape(s.group.position.x + q.x, s.group.position.z + q.z, s.dieSize * 0.62, p.yaw));
        }
        this._placeLost(s);
      }
    }

    // Al destapar se corren, si hace falta, para dejar lugar a los dados.
    _placeLost(s) {
      const plan = s.lostPlan;
      if (!plan || plan.near.dice.length !== s.lost.length) return;
      // Apenas empieza a subir el cacho, antes de que asomen los dados.
      const t = s.hasCup ? Math.min(1, s.liftT * 4) : 1;
      const at = plan.near.dice.map((a, i) => {
        const b = plan.far.dice[i];
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      });
      const cx = at.reduce((sum, q) => sum + q.x, 0) / at.length;
      const cz = at.reduce((sum, q) => sum + q.z, 0) / at.length;
      s.lostGroup.position.set(cx, 0, cz);
      s.lost.forEach((d, i) => {
        d.position.set(at[i].x - cx, 0, at[i].z - cz);
        d.rotation.y = plan.near.yaw + (plan.far.yaw - plan.near.yaw) * t;
      });
    }

    // Dados perdidos: apagados, sueltos sobre el paño fuera del cacho.
    // Quedan armados como los míos, al lado derecho; a los de los rivales los ubica _planLost.
    // `move`: uno cambió recién, así que se ve salir o volver (lo anima _moveDie).
    _setLostDice(holder, count, size, move = false) {
      if (move) {
        const before = holder.lost.map((d) => this._poseOf(d));
        if (count > holder.lost.length) {
          const d = this._makeDie(1, size, PILE_YAW[count - 1]);
          d.userData.mesh.material = this.mats.dieLost;
          d.userData.mesh.visible = d.userData.shadow.visible = false;
          holder.lostGroup.add(d);
          holder.lost.push(d);
          holder.moving = { die: d };
        } else {
          const d = holder.lost.pop();
          const pose = this._poseOf(d);
          holder.lostGroup.remove(d);
          holder.moving = { die: d, from: pose };
        }
        // Los demás se corren para hacerle lugar, en vez de saltar.
        holder.lost.forEach((d, i) => { if (before[i]) this._slide(d, before[i]); });
      } else if (holder.lost.length !== count) {
        for (const d of holder.lost) holder.lostGroup.remove(d);
        holder.lost = Array.from({ length: count }, (_, i) => {
          const d = this._makeDie(1 + ((i * 3 + 2) % 6), size, PILE_YAW[i]);
          d.userData.mesh.material = this.mats.dieLost;
          holder.lostGroup.add(d);
          return d;
        });
      }
      holder.lost.forEach((d, i) => {
        d.userData.lostSize = size;
        d.userData.mesh.scale.setScalar(size);
        d.userData.mesh.position.y = size / 2;
        d.userData.shadow.scale.setScalar(size * 1.7);
        const [x, z] = PILES[count][i];
        d.position.set(x * size * PILE_GAP, 0, z * size * PILE_GAP);
      });
    }

    _poseOf(d) {
      const at = d.getWorldPosition(new this.T.Vector3());
      return { at, yaw: d.rotation.y };
    }

    // Dibuja el dado en `at` (punto de la mesa) aunque su lugar sea otro: así las animaciones
    // siguen bien aunque el montoncito se reacomode a mitad de camino.
    _drawAt(d, at) {
      const { mesh, shadow } = d.userData;
      d.updateWorldMatrix(true, false);
      const p = d.worldToLocal(at.clone());
      mesh.position.copy(p);
      shadow.position.set(p.x, 0.002, p.z);
    }

    _slide(d, from) {
      const { mesh } = d.userData;
      const base = d.userData.base ||= mesh.quaternion.clone();
      const id = d.userData.slideId = (d.userData.slideId || 0) + 1;
      const up = new this.T.Vector3(0, 1, 0), turn = new this.T.Quaternion(), at = new this.T.Vector3();
      this._tween(360, 0, (t) => {
        if (d.userData.slideId !== id || !d.parent) return;
        const k = easeInOutQuad(t);
        d.getWorldPosition(at).lerp(from.at, 1 - k);
        at.y = mesh.scale.x / 2;
        this._drawAt(d, at);
        const yaw = Math.atan2(Math.sin(from.yaw - d.rotation.y), Math.cos(from.yaw - d.rotation.y));
        mesh.quaternion.copy(base).premultiply(turn.setFromAxisAngle(up, yaw * (1 - k)));
      });
    }

    // ── Un dado que se pierde o se recupera ──
    // Perdido: el dado enrojece, se levanta de entre los del jugador y cae en su montoncito.
    // Recuperado: sale verde del montoncito y vuelve con los que le quedan.
    _moveDie(holder, seat) {
      const move = holder.moving;
      holder.moving = null;
      if (move) (move.from ? this._returnDie : this._loseDie).call(this, move.die, seat, move.from);
    }

    _loseDie(d, seat) {
      const T = this.T;
      const { mesh, shadow } = d.userData;
      const up = new T.Vector3(), from = new T.Vector3(), to = new T.Vector3(), at = new T.Vector3();
      const startQ = new T.Quaternion(), endQ = new T.Quaternion(), spin = new T.Quaternion(), axis = new T.Vector3();
      let size0 = 0;
      const begin = () => {
        const dice = seat ? seat.dice : this.myDice;
        // Mejor uno que no cuente para la apuesta: así los que suman siguen a la vista.
        const src = [...dice].reverse().find((q) => !isMatch(q.userData.value, this.matchFace, this.acesWild)) || dice[dice.length - 1];
        const value = src?.userData.value || 1;
        d.userData.value = value;
        d.userData.base = endQ.copy(this._faceUpQuat(value, 0.08)).clone();
        d.updateWorldMatrix(true, false);
        d.getWorldQuaternion(startQ).invert();
        if (src) {
          src.userData.mesh.getWorldPosition(from);
          startQ.multiply(src.userData.mesh.getWorldQuaternion(spin));
          size0 = src.userData.mesh.scale.x;
          src.userData.gone = true;
          this._setDieMatch(src, this.matchFace);
        } else {
          (seat ? from.copy(seat.group.position) : from.set(0, 0, this.layout.myZ)).setY(this.layout.die / 2);
          startQ.copy(endQ);
          size0 = mesh.scale.x;
        }
        mesh.material = this.mats.dieLosing;
        mesh.visible = shadow.visible = true;
        d.getWorldPosition(to);
        axis.set(to.z - from.z, 0, from.x - to.x);
        if (axis.length() < 0.001) axis.set(1, 0, 0);
        axis.normalize();
      };
      this._tween(LOSE_MS, LEAVE_DELAY_MS, (p) => {
        if (!d.parent) return;
        if (!size0) begin();
        const size1 = this._lostSizeOf(d);
        const rise = size0 * 1.5;
        let size;
        if (p < 0.34) {
          // Se levanta temblando: aquí se ve de quién es.
          const t = p / 0.34;
          at.copy(from);
          at.x += Math.sin(t * Math.PI * 8) * size0 * 0.07 * (1 - t);
          at.y += rise * easeOutCubic(t);
          mesh.quaternion.copy(startQ);
          size = size0 * (1 + 0.18 * easeOutCubic(t));
        } else {
          const t = Math.min(1, (p - 0.34) / 0.52);
          d.getWorldPosition(to);
          const k = easeInOutQuad(t);
          at.copy(from).lerp(to, k);
          size = size0 * 1.18 + (size1 - size0 * 1.18) * k;
          at.y = (from.y + rise) * (1 - t * t) + size1 / 2 * t * t + size0 * 1.1 * Math.sin(t * Math.PI);
          mesh.quaternion.copy(startQ).slerp(endQ, k).premultiply(spin.setFromAxisAngle(axis, k * Math.PI * 2));
          // Un botecito al caer.
          if (t >= 1) at.y = size1 / 2 + size1 * 0.35 * Math.sin(Math.min(1, (p - 0.86) / 0.14) * Math.PI);
        }
        mesh.scale.setScalar(size);
        this._drawAt(d, at);
        shadow.scale.setScalar(size * 1.7);
      }, () => {
        const size = this._lostSizeOf(d);
        mesh.material = this.mats.dieLost;
        mesh.scale.setScalar(size);
        mesh.position.set(0, size / 2, 0);
        mesh.quaternion.copy(endQ);
        shadow.position.set(0, 0.002, 0);
        shadow.scale.setScalar(size * 1.7);
      });
    }

    _lostSizeOf(d) { return d.userData.lostSize || d.userData.size; }

    _returnDie(d, seat, from) {
      const { mesh, shadow } = d.userData;
      const size0 = this._lostSizeOf(d);
      const T = this.T, to = new T.Vector3(), at = new T.Vector3(), spin = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
      const base = mesh.quaternion.clone().premultiply(spin.setFromAxisAngle(up, d.rotation.y));
      d.rotation.y = 0;
      const start = from.at.clone().setY(size0 / 2);
      d.position.set(0, 0, 0);
      mesh.material = this.mats.dieGained;
      this.scene.add(d);
      this._tween(RETURN_MS, 120, (p) => {
        const size1 = seat ? seat.dieSize : this.layout.die;
        if (seat) to.copy(seat.group.position); else to.set(0, 0, this.layout.myZ);
        to.y = size1 * 2.1;
        let size;
        if (p < 0.4) {
          // Espera brillando sobre el montoncito mientras se destapan los dados.
          const t = p / 0.4;
          at.copy(start);
          at.y += size0 * (1.6 * easeOutCubic(Math.min(1, t * 2)) + 0.12 * Math.sin(t * Math.PI * 4));
          size = size0 * (1 + 0.35 * easeOutCubic(t));
        } else {
          const t = Math.min(1, (p - 0.4) / 0.34);
          const k = easeInOutQuad(t);
          at.copy(start).setY(start.y + size0 * 1.6).lerp(to, k);
          at.y += size1 * 1.2 * Math.sin(t * Math.PI);
          size = size0 * 1.35 + (size1 * 1.15 - size0 * 1.35) * k;
          if (p > 0.84) {
            const out = (p - 0.84) / 0.16;
            at.y -= size1 * 1.4 * out * out;
            size *= Math.max(0.001, 1 - out * out);
          }
        }
        mesh.position.copy(at);
        mesh.scale.setScalar(size);
        mesh.quaternion.copy(base).premultiply(spin.setFromAxisAngle(up, p * Math.PI * 4));
        shadow.position.set(at.x, 0.002, at.z);
        shadow.scale.setScalar(size * 1.5);
      }, () => this.scene.remove(d));
    }

    // Dados en filas ordenadas (columna, fila), centradas en el origen: se leen y se cuentan
    // de un vistazo, sin que uno tape a otro.
    _gridOffsets(n, maxCols = 3) {
      // Con 3 o 4 van de a dos por fila: así dejan espacio a los perdidos, que ya son varios.
      const cols = n === 3 || n === 4 ? Math.min(2, maxCols) : Math.min(maxCols, n);
      const rows = Math.ceil(n / Math.max(1, cols));
      return Array.from({ length: n }, (_, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, n - row * cols);
        return [i % cols - (inRow - 1) / 2, row - (rows - 1) / 2];
      });
    }

    // ── Sincronización con el estado del juego ──
    sync(snap, opts = {}) {
      if (this.lost) return;
      this.snapshot = snap;
      this._layout(snap, opts);
      this.requestRender();
    }

    _layout(snap, opts = {}) {
      const L = this.layout;
      if (!L) return;
      const instant = reduceMotion || !!opts.instant;
      const face = snap.phase === 'reveal' ? snap.matchFace : null;
      this.matchFace = face;
      this.acesWild = snap.acesWild !== false;

      // Solo al destapar se gana o se pierde un dado; en otro momento es ponerse al día.
      const canMove = snap.phase === 'reveal' && !instant;
      const alive = new Set();
      snap.seats.forEach((seat, idx) => {
        const hasCup = seat.diceCount > 0 || !!seat.revealed?.length;
        const ghost = hasCup ? null : seat.ghost || null;
        const lostCount = Math.max(0, Math.min(6, seat.lost || 0));
        if (!hasCup && !lostCount && !ghost) return;
        alive.add(seat.pid);
        let s = this.seats.get(seat.pid);
        const moved = canMove && !!s && Math.abs(lostCount - s.lost.length) === 1;
        if (!s) { s = this._makeSeat(); this.seats.set(seat.pid, s); }

        const zone = this._zoneOnTable(seat.zone);
        if (!zone) return;
        const size = s.dieSize = zone.die;
        s.pitch = zone.pitch;
        s.group.position.set(zone.x, 0, zone.z);

        s.hasCup = hasCup;
        s.cup.material = this.look(seat.look).leather;
        s.count = seat.revealed?.length || seat.diceCount;
        s.cupPivot.visible = s.shadow.visible = hasCup;
        // Los perdidos quedan siempre a la vista, al lado del cacho.
        this._setLostDice(s, lostCount, size * 0.62, moved);
        this._applyCup(s, s.liftT);

        const values = seat.revealed?.length ? seat.revealed : Array(seat.diceCount).fill(0);
        const key = values.join(',');
        if (key !== s.diceKey) {
          // Mientras el cacho baja se siguen viendo los dados del reveal: los nuevos
          // se ponen cuando ya está abajo.
          if (!seat.revealed?.length && s.liftT > 0.01 && !instant) s.nextDice = values;
          else this._setSeatDice(s, values);
        } else {
          s.nextDice = null;
          for (const d of s.dice) {
            d.userData.mesh.scale.setScalar(size);
            d.userData.mesh.position.y = size / 2;
            d.userData.shadow.scale.setScalar(size * 1.7);
          }
          this._arrangeSeatDice(s);
        }
        for (const d of s.dice) {
          if (snap.phase !== 'reveal') d.userData.gone = false;
          d.userData.look = seat.look;
          this._setDieMatch(d, face);
        }
        this._moveDie(s, s);

        // Se levanta en el reveal, y en el póker indio para mostrar lo que ves.
        const lift = !!seat.revealed?.length;
        if (lift !== s.lifted) {
          s.lifted = lift;
          this._animateCup(s, lift, instant ? 0 : idx * 70);
        } else if (instant) {
          this._applyCup(s, lift ? 1 : 0);
        }
        // Se sacude recién cuando terminó de bajar.
        if ((opts.rollMine || opts.shakeCups) && !lift && !instant) {
          this._shakeCup(s, idx * 50 + (s.liftT > 0.01 ? CUP_DOWN_MS : 0));
        }
        s.diceGroup.visible = s.liftT > 0.01;
        this._setTag(s, seat.move, seat.pid === snap.bidder);
        this._setGhost(s, ghost, size, instant);
      });
      for (const [pid, s] of this.seats) {
        if (!alive.has(pid)) {
          this.scene.remove(s.group);
          this._dropTag(s);
          this._dropGhost(s);
          this.seats.delete(pid);
        }
      }

      // Dados propios en fila frente a mí.
      const mine = snap.myDice || [];
      const key = mine.join(',');
      if (key !== this.myKey) {
        this.myKey = key;
        for (const d of this.myDice) this.myGroup.remove(d);
        this.myDice = mine.map((v) => this._makeDie(v, L.die));
        this.myDice.forEach((d) => this.myGroup.add(d));
        this._placeMyDice();
        if (opts.rollMine && !instant) { this._rollMyDice(); this._pourCup(snap.myLook); }
      } else {
        for (const d of this.myDice) {
          d.userData.size = L.die;
          d.userData.mesh.scale.setScalar(L.die);
          if (!d.userData.rolling) d.userData.mesh.position.y = L.die / 2;
          d.userData.shadow.scale.setScalar(L.die * 1.7);
        }
        this._placeMyDice();
        if (opts.rollMine && !instant) { this._rollMyDice(); this._pourCup(snap.myLook); }
      }
      for (const d of this.myDice) {
        if (snap.phase !== 'reveal') d.userData.gone = false;
        d.userData.look = snap.myLook;
        this._setDieMatch(d, face);
      }

      // Mis dados perdidos, a la derecha de mi fila.
      const hadMine = !!this.myLost;
      if (!this.myLost) {
        this.myLost = { lostGroup: new this.T.Group(), lost: [] };
        this.myGroup.add(this.myLost.lostGroup);
      }
      const myLost = snap.isSpectator ? 0 : Math.max(0, Math.min(6, snap.myLost || 0));
      this._setLostDice(this.myLost, myLost, L.oppDie * 0.8,
        canMove && hadMine && Math.abs(myLost - this.myLost.lost.length) === 1);
      // Eliminado: en vez de mis dados, mi fantasma.
      if (!this.me) {
        this.me = { group: new this.T.Group() };
        this.scene.add(this.me.group);
      }
      this.me.group.position.set(0, 0, L.myZ);
      const myGhost = mine.length || snap.isSpectator ? null : snap.myGhost || null;
      this._setGhost(this.me, myGhost, L.die, instant);
      // Pegados a los que me quedan.
      const myHalf = mine.length ? Math.max(...this.myDice.map((d) => d.position.x)) + L.die * 0.55 : myGhost ? L.die * 1.1 : 0;
      this.myLost.lostGroup.position.set(myHalf + L.oppDie * 0.8, 0, L.myZ + (myGhost ? L.die * 0.45 : 0));
      this._moveDie(this.myLost, null);
      this._planLost(snap);
      this._setLabel(snap.label || '');
      this._setTurn(snap.turn);
    }

    _setSeatDice(s, values) {
      s.diceKey = values.join(',');
      s.nextDice = null;
      for (const d of s.dice) s.diceGroup.remove(d);
      s.dice = values.map((v, i) => {
        const d = this._makeDie(v || 1 + ((i * 2) % 6), s.dieSize, ((i * 7) % 5 - 2) * 0.05);
        s.diceGroup.add(d);
        return d;
      });
      this._arrangeSeatDice(s);
    }

    _arrangeSeatDice(s) {
      const offs = this._gridOffsets(s.dice.length);
      s.dice.forEach((d, i) => {
        d.position.set(offs[i][0] * s.dieSize * s.pitch.x, 0, offs[i][1] * s.dieSize * s.pitch.z);
      });
    }

    // Lleva una zona en píxeles (centro y tamaño de dado) al paño.
    _zoneOnTable(zone) {
      if (!zone) return null;
      const { x, y, die } = zone;
      const at = this.screenToGround(x, y);
      const right = this.screenToGround(x + 10, y);
      const below = this.screenToGround(x, y + 10);
      if (!at || !right || !below) return null;
      const perPxX = at.distanceTo(right) / 10, perPxZ = at.distanceTo(below) / 10;
      const size = die * perPxX;
      return {
        x: at.x, z: at.z, die: size,
        pitch: { x: 1.13, z: (isCompact() ? 1.34 : 1.42) * die * perPxZ / size },
      };
    }

    // Dónde se ven en pantalla los dados de un jugador (null: los propios).
    dicePoint(pid, recovered) {
      const L = this.layout;
      if (!L) return null;
      const s = pid === null ? null : this.seats.get(pid);
      if (pid !== null && !s) return null;
      const at = s ? s.group.position.clone() : new this.T.Vector3(0, L.die / 2, L.myZ);
      // Un dado recuperado llega al montón de los perdidos, no encima de los que quedan.
      if (recovered && s) at.add(s.lostGroup.position);
      else if (recovered && this.myLost) at.x = this.myLost.lostGroup.position.x;
      const [x, y] = this.groundToScreen(at);
      const box = this.renderer.domElement.getBoundingClientRect();
      return { x: box.left + x, y: box.top + y };
    }

    _placeMyDice() {
      const L = this.layout;
      // En filas de a tres, igual que los dados de los demás.
      const offs = this._gridOffsets(this.myDice.length);
      this.myDice.forEach((d, i) => {
        d.position.set(offs[i][0] * L.die * 1.2, 0, L.myZ + offs[i][1] * L.die * L.myPitchZ);
      });
    }

    // ── Animaciones ──
    // `layer`: 'fx' si solo mueve emojis; entonces la mesa no se vuelve a dibujar.
    _tween(duration, delay, step, done, layer = 'table') {
      this.tweens.push({ start: performance.now() + delay, duration, step, done, layer });
      this._wake();
    }

    // Cada dado entra desde el borde de la mesa del jugador, girando, y cae en su lugar.
    // Antes de salir no se ve: si no, quedaba flotando inmóvil a la espera de su turno.
    _rollMyDice() {
      const T = this.T;
      const spinAxis = new T.Vector3(1, 0, 0);
      this.myDice.forEach((d, i) => {
        const { mesh, shadow, size, value } = d.userData;
        const rollId = d.userData.rollId = (d.userData.rollId || 0) + 1;
        const endQ = this._faceUpQuat(value, (Math.random() - 0.5) * 0.3);
        const startQ = new T.Quaternion().setFromEuler(new T.Euler(
          Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2));
        const spin = new T.Quaternion();
        const fromX = (Math.random() - 0.5) * size;
        const fromZ = size * (1.7 + Math.random() * 0.5);
        const fromY = size * (1.7 + Math.random() * 0.5);
        const shadowSize = size * 1.7;
        d.userData.rolling = true;
        mesh.visible = shadow.visible = false;
        this._tween(620, i * 45, (t) => {
          if (d.userData.rollId !== rollId) return;
          const k = easeOutCubic(t);
          const height = (fromY - size / 2) * (1 - easeOutBounce(t));
          mesh.visible = shadow.visible = true;
          mesh.position.set(fromX * (1 - k), size / 2 + height, fromZ * (1 - k));
          spin.setFromAxisAngle(spinAxis, -(1 - k) * Math.PI * 2.5);
          mesh.quaternion.copy(startQ).slerp(endQ, k).premultiply(spin);
          shadow.position.set(mesh.position.x, 0.002, mesh.position.z);
          shadow.scale.setScalar(shadowSize * (1 - Math.min(0.5, height / size * 0.25)));
        }, () => {
          if (d.userData.rollId !== rollId) return;
          mesh.position.set(0, size / 2, 0);
          mesh.quaternion.copy(endQ);
          shadow.position.set(0, 0.002, 0);
          shadow.scale.setScalar(shadowSize);
          d.userData.rolling = false;
        });
      });
    }

    // Al tirar los dados se ve mi cacho: se agita sobre ellos y sale de la mesa.
    _pourCup(look) {
      const L = this.layout;
      if (reduceMotion || !this.myDice.length) return;
      if (this.myCup) this.scene.remove(this.myCup);
      const cup = this.myCup = new this.T.Mesh(this.geo.cup, this.look(look).leather);
      const size = L.die * 1.35;
      this.scene.add(cup);
      this._tween(760, 0, (t) => {
        const shake = Math.max(0, 1 - t / 0.55), away = easeInOutQuad(Math.max(0, (t - 0.5) / 0.5));
        cup.scale.setScalar(size * Math.max(0.001, 1 - away));
        cup.position.set(Math.sin(t * 46) * size * 0.45 * shake, size * (1.5 + 2.2 * away) + Math.abs(Math.sin(t * 34)) * size * 0.3 * shake, L.myZ);
        cup.rotation.set(-0.5 * away, 0, Math.sin(t * 46) * 0.35 * shake);
      }, () => {
        this.scene.remove(cup);
        if (this.myCup === cup) this.myCup = null;
      });
    }

    _applyCup(s, t) {
      s.liftT = t;
      // Sube y desaparece: dejarlo en la mesa siempre tapaba los dados de alguien.
      const size = s.dieSize * 1.15;
      s.cupPivot.scale.setScalar(size * Math.max(0.001, 1 - t * t));
      s.cupPivot.position.set(0, size * 2.6 * t, 0);
      s.cupPivot.rotation.set(-0.5 * t, 0, 0);
      s.cupPivot.visible = s.shadow.visible = s.hasCup && t < 0.98;
      s.shadow.position.set(0, 0.003, 0);
      s.shadow.scale.setScalar(size * 2.6 * Math.max(0.001, 1 - t));
      s.diceGroup.visible = t > 0.01;
      this._placeTag(s);
      this._placeLost(s);
    }

    _animateCup(s, up, delay) {
      if (!delay && reduceMotion) { this._applyCup(s, up ? 1 : 0); return; }
      const to = up ? 1 : 0;
      // Solo manda la última animación pedida: subir y bajar a la vez hacía temblar el cacho.
      const id = s.cupAnim = (s.cupAnim || 0) + 1;
      let from = null;
      this._tween(up ? 480 : CUP_DOWN_MS, delay, (t) => {
        if (s.cupAnim !== id) return;
        if (from === null) from = s.liftT;
        this._applyCup(s, from + (to - from) * easeInOutQuad(t));
      }, () => {
        if (s.cupAnim !== id) return;
        this._applyCup(s, to);
        if (!up && s.nextDice) this._setSeatDice(s, s.nextDice);
      });
    }

    _shakeCup(s, delay) {
      this._tween(560, delay, (t) => {
        const a = Math.sin(t * Math.PI * 6) * (1 - t) * 0.12;
        s.cup.rotation.set(a, 0, a * 0.7);
        s.cup.position.y = Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t) * 0.12;
      }, () => {
        s.cup.rotation.set(0, 0, 0);
        s.cup.position.y = 0;
      });
    }

    // ── Fantasmas ──
    // Quien pierde su último dado sigue en la mesa como fantasma, en el lugar de su cacho.
    // Estados: 'awake' puede volver a la vida, 'asleep' todavía no, 'idle' solo mira.
    _ghostParts() {
      if (this.ghostGeo) return this.ghostGeo;
      const T = this.T;
      const sheet = new T.LatheGeometry(smoothProfile(T, [[0.74, 0], [0.7, 0.18], [0.64, 0.42], [0.6, 0.75], [0.58, 1.05], [0.53, 1.32],
        [0.42, 1.53], [0.26, 1.67], [0.1, 1.73], [0, 1.74]], 5), 90);
      const pos = sheet.attributes.position;
      // El ruedo de la sábana: cinco ondas que se pierden hacia arriba.
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const k = Math.max(0, 1 - y / 0.75), wave = Math.cos(Math.atan2(x, z) * 5);
        pos.setXYZ(i, x * (1 + 0.13 * wave * k), y - 0.15 * wave * k * k, z * (1 + 0.13 * wave * k));
      }
      sheet.computeVertexNormals();
      sheet.rotateY(Math.PI); // la costura queda atrás
      const ball = new T.LatheGeometry(Array.from({ length: 25 }, (_, i) => {
        const a = -Math.PI / 2 + i / 24 * Math.PI;
        return new T.Vector2(Math.max(0, Math.cos(a)), Math.sin(a));
      }), 36);
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
      g.addColorStop(0, 'rgba(190,160,255,.95)');
      g.addColorStop(0.5, 'rgba(160,120,255,.4)');
      g.addColorStop(1, 'rgba(150,110,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const glow = new T.CanvasTexture(c);
      glow.colorSpace = T.SRGBColorSpace;
      this.ghostGeo = { sheet, ball, glow,
        ink: new T.MeshBasicMaterial({ color: 0x1b1430 }),
        glint: new T.MeshBasicMaterial({ color: 0xffffff }),
        blush: new T.MeshBasicMaterial({ color: 0xff9ec4 }) };
      return this.ghostGeo;
    }

    _setGhost(h, state, size, instant) {
      if (!state) {
        // Si va en pleno susto (acaba de revivir), desaparece al volver.
        if (h.ghost?.flying) h.ghost.leaving = true; else this._dropGhost(h);
        return;
      }
      const isNew = !h.ghost;
      if (isNew) {
        const T = this.T, { sheet, ball, glow, ink, glint, blush } = this._ghostParts();
        const mat = new T.MeshPhongMaterial({ transparent: true, shininess: 30, specular: 0x222233 });
        const root = new T.Group(), body = new T.Group();
        const part = (geo, m, [x, y, z], [sx, sy, sz], parent = body) => {
          const mesh = new T.Mesh(geo, m);
          mesh.position.set(x, y, z);
          mesh.scale.set(sx, sy, sz);
          parent.add(mesh);
          return mesh;
        };
        part(sheet, mat, [0, 0, 0], [1, 1, 1]);
        const eyes = [-1, 1].map((side) => {
          const eye = new T.Group();
          eye.position.set(side * 0.21, 1.17, 0.55);
          part(ball, ink, [0, 0, 0], [0.1, 0.15, 0.05], eye);
          part(ball, glint, [0.03, 0.06, 0.045], [0.034, 0.042, 0.02], eye);
          body.add(eye);
          return eye;
        });
        const mouth = part(ball, ink, [0, 0.87, 0.6], [0.075, 0.09, 0.04]);
        for (const side of [-1, 1]) part(ball, blush, [side * 0.36, 0.98, 0.47], [0.075, 0.045, 0.03]);
        const arms = [-1, 1].map((side) => {
          const arm = new T.Group();
          arm.position.set(side * 0.55, 0.86, 0.16);
          part(ball, mat, [side * 0.13, 0, 0.05], [0.2, 0.115, 0.13], arm);
          body.add(arm);
          return arm;
        });
        body.position.y = -0.87; // gira y se achica desde el centro
        root.add(body);
        const halo = new T.Mesh(this.geo.blob, new T.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false }));
        halo.position.y = 0.004;
        h.group.add(halo, root);
        h.ghost = { root, body, mat, eyes, mouth, arms, halo, phase: Math.random() * 6, busy: 0, grow: 1, x: 0, y: 0, z: 0, roll: 0, spin: 0, boo: 0, fade: 1 };
      }
      const g = h.ghost;
      g.size = size * 1.3;
      g.state = state;
      g.leaving = false;
      g.mat.color.set(state === 'asleep' ? 0xaaa6c8 : 0xffffff);
      g.mat.emissive.set(state === 'awake' ? 0x47309a : state === 'asleep' ? 0x15122c : 0x2a2748);
      this._poseGhost(h);
      if (isNew && !instant) { this._raiseGhost(h); Table3D.onGhostRise?.(); }
      this._floatGhosts();
    }

    _dropGhost(h) {
      const g = h.ghost;
      if (!g) return;
      h.ghost = null;
      h.group.remove(g.root, g.halo);
      g.mat.dispose();
      g.halo.material.dispose();
    }

    // De pie en la pantalla: la cámara mira casi desde arriba y si no solo se le vería la cabeza.
    _poseGhost(h) {
      const T = this.T, g = h.ghost, now = performance.now() / 1000 + g.phase;
      const still = reduceMotion, asleep = g.state === 'asleep' && !g.busy;
      const slow = asleep ? 0.55 : 1;
      const bob = still ? 0 : Math.sin(now * 1.9 * slow) * 0.07;
      const lift = g.size * (1.12 + bob);
      // Se eleva hacia la cámara: en pantalla queda justo en su puesto.
      const cam = this.camera.position, k = lift / cam.y;
      g.root.position.set(g.x - (h.group.position.x + g.x) * k, lift + g.y, g.z + (cam.z - h.group.position.z - g.z) * k);
      const turn = g.spin || (still ? 0 : Math.sin(now * 0.7 * slow) * 0.24);
      g.root.quaternion.copy(this.camera.quaternion).multiply(
        (this._gq ||= new T.Quaternion()).setFromEuler((this._ge ||= new T.Euler()).set(0, turn, g.roll + (still ? 0 : Math.sin(now * 1.1 * slow) * 0.06))));
      const breathe = still ? 0 : Math.sin(now * 1.9 * slow + 1) * 0.025;
      const s = g.size * Math.max(0.001, g.grow);
      g.root.scale.set(s * (1 - breathe), s * (1 + breathe), s);
      // Pestañea; dormido, los ojos son dos rayitas.
      const blink = !still && now % 3.7 < 0.13 ? 0.12 : 1;
      for (const e of g.eyes) e.scale.set(1 + g.boo * 0.35, (asleep ? 0.13 : blink) * (1 + g.boo * 0.5), 1);
      g.mouth.scale.set(0.075 * (1 + g.boo * 1.5), (asleep ? 0.045 : 0.07) * (1 + g.boo * 2.4), 0.04);
      g.arms.forEach((a, i) => {
        const side = i ? 1 : -1;
        a.rotation.z = side * (asleep ? -0.7 : -0.15 + (still ? 0 : Math.sin(now * 2.3 + i) * 0.2) + g.boo * 1.2);
      });
      g.mat.opacity = (asleep ? 0.62 : g.state === 'awake' ? 0.93 : 0.82) * g.fade;
      const pulse = still ? 0 : Math.sin(now * 2.4) * 0.12;
      g.halo.position.set(g.x, 0.004, g.z);
      g.halo.scale.setScalar(g.size * 3.1 * (1 + pulse * 0.3) * Math.max(0.001, g.grow));
      g.halo.material.opacity = (g.state === 'awake' ? 0.8 + pulse : asleep ? 0.16 : 0.34) * g.fade;
    }

    // Silueta en pantalla, para que nada quede encima ni debajo.
    _ghostShape(h) {
      const g = h.ghost, at = h.group.position;
      const [x, y] = this._toPx(at.x, 0, at.z);
      const px = this._toPx(at.x + g.size, 0, at.z)[0] - x;
      const w = px * 0.86, t = px * 1.06;
      return [[x - w, y - t], [x + w, y - t], [x + w, y + t], [x - w, y + t]];
    }

    _ghostHolders() {
      return [...this.seats.values(), this.me].filter((h) => h?.ghost);
    }

    _floatGhosts() {
      if (this.ghostTimer || reduceMotion || this.lost || this.disposed || !this._ghostHolders().length) return;
      // Con la pestaña oculta requestAnimationFrame no corre, así que esto también se detiene.
      this.ghostTimer = setTimeout(() => {
        this.ghostTimer = 0;
        if (this.disposed) return;
        for (const h of this._ghostHolders()) this._poseGhost(h);
        this.requestRender();
      }, this.fx?.live ? GHOST_FRAME_MS * 3 : GHOST_FRAME_MS);
    }

    // Anima un fantasma. Solo manda la última animación pedida.
    _ghostAct(h, ms, step, done) {
      const g = h.ghost, id = g.act = (g.act || 0) + 1;
      g.busy = 1;
      this._tween(ms, 0, (t) => {
        if (h.ghost !== g || g.act !== id) return;
        step(g, t);
        this._poseGhost(h);
      }, () => {
        if (h.ghost !== g || g.act !== id) return;
        Object.assign(g, { busy: 0, flying: false, grow: 1, x: 0, y: 0, z: 0, roll: 0, spin: 0, boo: 0, fade: 1 });
        if (g.leaving) this._dropGhost(h); else this._poseGhost(h);
        done?.();
      });
    }

    // Sale del paño girando, donde estaba el cacho.
    _raiseGhost(h) {
      this._ghostAct(h, 1300, (g, t) => {
        const k = easeOutCubic(Math.min(1, t * 1.35));
        g.grow = k * (1 + 0.22 * Math.sin(Math.min(1, t * 1.35) * Math.PI));
        g.spin = (1 - k) * Math.PI * 3 || 0.0001;
        g.y = g.size * 0.9 * Math.sin(t * Math.PI) * (1 - t);
        g.fade = Math.min(1, t * 2.5);
        g.boo = 0.6 * Math.max(0, Math.sin((t - 0.45) / 0.4 * Math.PI)) * (t > 0.45 && t < 0.85 ? 1 : 0);
      });
    }

    // Le tiran algo: da una vuelta entera, sorprendido.
    _ghostHit(h) {
      if (!h?.ghost || h.ghost.busy) return;
      this._ghostAct(h, 700, (g, t) => {
        g.spin = easeOutCubic(t) * Math.PI * 2 || 0.0001;
        g.boo = Math.sin(t * Math.PI) * 0.7;
        g.y = g.size * 0.35 * Math.sin(t * Math.PI);
      });
    }

    // Falló en secreto: dice que no con la cabeza. Solo se llama para el propio fantasma.
    ghostFail() {
      if (reduceMotion || !this.me?.ghost) return;
      this._ghostAct(this.me, 900, (g, t) => {
        g.spin = Math.sin(t * Math.PI * 6) * 0.7 * (1 - t) || 0.0001;
        g.grow = 1 - 0.18 * Math.sin(t * Math.PI);
        g.fade = 1 - 0.4 * Math.sin(t * Math.PI);
      });
    }

    // Se destapa un fallo: toma aire, intenta el susto y sale disparado como un globo.
    ghostFizzle(pid) {
      const h = pid === null ? this.me : this.seats.get(pid);
      if (reduceMotion || !h?.ghost) return false;
      const size = h.ghost.size;
      this._ghostAct(h, 2600, (g, t) => {
        const up = easeOutCubic(Math.min(1, t / 0.3));
        const leak = Math.min(1, Math.max(0, (t - 0.38) / 0.4));
        const back = easeInOutQuad(Math.max(0, (t - 0.8) / 0.2));
        const wild = Math.sin(leak * Math.PI);
        g.grow = back ? 0.35 + 0.65 * back : (1 + 0.55 * up) * (1 - leak) + 0.35 * leak;
        g.boo = t > 0.18 && t < 0.38 ? Math.sin((t - 0.18) / 0.2 * Math.PI) : 0;
        g.x = Math.sin(leak * Math.PI * 7) * size * 0.8 * wild;
        g.z = Math.cos(leak * Math.PI * 5) * size * 0.45 * wild;
        g.y = size * 0.9 * wild;
        g.roll = Math.sin(leak * Math.PI * 9) * 1.3 * wild + (leak >= 1 ? 1.5 * (1 - back) : 0);
        g.spin = leak * Math.PI * 8 * (leak < 1) || 0.0001;
      });
      return true;
    }

    // El fantasma de `from` vuela hasta `to`, lo asusta y vuelve. false: no se pudo (versión 2D).
    ghostScare(from, to, { onHit } = {}) {
      const h = from === null ? this.me : this.seats.get(from);
      const target = to === null ? this.me : this.seats.get(to);
      if (reduceMotion || !h?.ghost || !target || h === target) return false;
      const a = h.group.position, b = target.group.position, size = h.ghost.size;
      const dx = b.x - a.x, dz = b.z - a.z, dist = Math.hypot(dx, dz) || 1;
      // Frena justo antes de su víctima: no le tapa los dados.
      const reach = Math.max(0, dist - size * 1.3 - (to === null ? this.layout.die * 2 : target.dieSize * 1.5)) / dist;
      let struck = false;
      h.ghost.flying = true;
      this._ghostAct(h, 2300, (g, t) => {
        const go = t < 0.12 ? 0 : t < 0.4 ? easeInOutQuad((t - 0.12) / 0.28) : t < 0.66 ? 1 : 1 - easeInOutQuad((t - 0.66) / 0.34);
        g.x = dx * reach * go;
        g.z = dz * reach * go;
        g.y = size * 0.9 * Math.sin(go * Math.PI);
        const lean = Math.sign(dx || 1) * -0.35;
        g.roll = t < 0.4 ? lean * Math.sin(Math.min(1, t / 0.4) * Math.PI) : t > 0.66 ? -lean * Math.sin((t - 0.66) / 0.34 * Math.PI) : 0;
        g.spin = 0.0001;
        const boo = t < 0.4 || t > 0.68 ? 0 : Math.sin((t - 0.4) / 0.28 * Math.PI);
        g.boo = Math.min(1, boo * 1.6);
        g.grow = (t < 0.12 ? 1 - 0.18 * Math.sin(t / 0.12 * Math.PI) : 1) + 0.42 * Math.min(1, boo * 1.5);
        if (boo) g.x += Math.sin(t * 190) * size * 0.05;
        if (!struck && t >= 0.43) {
          struck = true;
          this._jolt(to === null ? null : target, new this.T.Vector3(dz / dist, 0, -dx / dist));
          onHit?.();
        }
      });
      return true;
    }

    // ── Gestos ──
    // Un puñetazo en la mesa: todo salta, primero lo más cercano. `pid` null: yo.
    knock(pid, { avoid = [], onHit } = {}) {
      const T = this.T, L = this.layout;
      const seat = pid === null ? this.me : this.seats.get(pid);
      const fx = this.fxFailed || reduceMotion || !L || !seat ? null : this._emojiLayer();
      if (!fx) return false;
      const size = L.die * 1.4, from = seat.group.position;
      const spot = this._landingSpot(from, pid === null ? L.die : seat.dieSize, size * 1.3, avoid);
      const fist = this._emojiMesh('✊');
      const ringMat = new T.MeshBasicMaterial({ color: 0xffd58a, transparent: true, side: T.DoubleSide, depthWrite: false });
      this.ringGeo ||= new T.LatheGeometry([new T.Vector2(0.94, 0), new T.Vector2(1, 0)], 96);
      const waves = [0, 1].map(() => {
        const m = new T.Mesh(this.ringGeo, ringMat);
        m.visible = false;
        m.position.set(spot.x, 0.007, spot.z);
        this.scene.add(m);
        return m;
      });
      fx.scene.add(fist);
      fx.live++;
      fx.canvas.hidden = false;
      const total = 1150, HITS = [260, 620];
      let hits = 0;
      this._tween(total, 0, (p) => {
        const ms = p * total;
        // Sube, cae, vuelve a subir y cae otra vez.
        const up = ms < HITS[0] ? 1 - (ms / HITS[0]) ** 3 : ms < HITS[1] ? Math.sin((ms - HITS[0]) / (HITS[1] - HITS[0]) * Math.PI) * 0.7 : 0;
        const grow = Math.min(1, ms / 120) * (1 - easeInOutQuad(Math.max(0, (ms - 850) / 300)));
        const s = size * Math.max(0.001, grow);
        fist.scale.set(s, s, s);
        fist.quaternion.copy(this.camera.quaternion);
        // Sube hacia la cámara: así en el borde de la pantalla no se sale.
        const y = size * (0.55 + up * 1.7), k = y / this.camera.position.y;
        fist.position.set(spot.x * (1 - k), y, spot.z);
        while (hits < 2 && ms >= HITS[hits]) {
          this._ripple(spot, hits ? 1 : 0.7);
          onHit?.(hits);
          hits++;
        }
        waves.forEach((m, i) => {
          const t = (ms - HITS[i]) / 520;
          m.visible = t > 0 && t < 1;
          m.scale.setScalar(size * (0.6 + 2.8 * easeOutCubic(Math.max(0, Math.min(1, t)))));
        });
        const t = (ms - HITS[hits > 1 ? 1 : 0]) / 520;
        ringMat.opacity = 0.75 * Math.max(0, Math.min(1, 1 - t));
        this.dirty = true;
      }, () => {
        for (const m of waves) this.scene.remove(m);
        ringMat.dispose();
        fx.scene.remove(fist);
        fx.live--;
      }, 'fx');
      return true;
    }

    // Lo que está sobre la mesa salta con el golpe, más tarde mientras más lejos.
    _ripple(from, force) {
      const L = this.layout;
      const hop = (x, z, size, move) => {
        const far = Math.hypot(x - from.x, z - from.z) / L.rx;
        this._tween(330, far * 170, (t) => move(Math.sin(t * Math.PI) * size * 0.5 * force * Math.max(0.35, 1 - far * 0.5)), () => move(0));
      };
      for (const s of this.seats.values()) {
        const { x, z } = s.group.position;
        if (s.hasCup) hop(x, z, s.dieSize, (y) => { s.cup.position.y = y / (s.dieSize * 1.15); });
        for (const d of [...s.dice, ...s.lost]) hop(x, z, s.dieSize, (y) => { d.position.y = y; });
        this._ghostHit(s);
      }
      for (const d of [...this.myDice, ...(this.myLost?.lost || [])]) hop(0, L.myZ, L.die, (y) => { d.position.y = y; });
      this._ghostHit(this.me);
    }

    // Agita su cacho; los míos, a la vista, dan una vuelta y caen en el mismo número.
    rattle(pid) {
      const seat = pid === null ? null : this.seats.get(pid);
      if (reduceMotion || (pid !== null && !seat?.hasCup) || (pid === null && !this.myDice.length)) return false;
      if (seat) {
        const id = seat.joltId = (seat.joltId || 0) + 1;
        this._tween(900, 0, (t) => {
          if (seat.joltId !== id) return;
          const calm = Math.min(1, t * 6) * Math.min(1, (1 - t) * 4);
          seat.cup.rotation.set(Math.sin(t * 44) * 0.17 * calm, 0, Math.cos(t * 37) * 0.17 * calm);
          seat.cup.position.y = Math.abs(Math.sin(t * Math.PI * 5)) * 0.2 * calm;
        }, () => {
          if (seat.joltId !== id) return;
          seat.cup.rotation.set(0, 0, 0);
          seat.cup.position.y = 0;
        });
        return true;
      }
      const T = this.T, spin = new T.Quaternion(), axis = new T.Vector3(1, 0, 0);
      this.myDice.forEach((d, i) => {
        const { mesh, shadow, size } = d.userData;
        if (d.userData.rolling) return;
        const base = mesh.quaternion.clone(), id = d.userData.rollId = (d.userData.rollId || 0) + 1;
        d.userData.rolling = true;
        this._tween(560, i * 55, (t) => {
          if (d.userData.rollId !== id) return;
          mesh.position.y = size / 2 + Math.sin(t * Math.PI) * size * 1.1;
          mesh.quaternion.copy(base).premultiply(spin.setFromAxisAngle(axis, -easeInOutQuad(t) * Math.PI * 2));
          shadow.scale.setScalar(size * 1.7 * (1 - 0.35 * Math.sin(t * Math.PI)));
        }, () => {
          if (d.userData.rollId !== id) return;
          mesh.position.y = size / 2;
          mesh.quaternion.copy(base);
          shadow.scale.setScalar(size * 1.7);
          d.userData.rolling = false;
        });
      });
      return true;
    }

    // Dos ojos caen al lado de alguien y se quedan mirándolo.
    // En un duelo cada par de ojos va junto a su dueño mirando al rival, y quien pierde pestañea.
    stare(from, to, { avoid = [], onHit, duel = false, loses = false } = {}) {
      const T = this.T, L = this.layout;
      const target = to === null ? this.me : this.seats.get(to);
      const source = from === null ? this.me : this.seats.get(from);
      const fx = this.fxFailed || reduceMotion || !L || !target ? null : this._emojiLayer();
      if (!fx) return false;
      if (duel && !source) return false;
      const at = target.group.position, size = L.die * (isCompact() ? 1.5 : 1.6);
      const near = duel ? source : target;
      const spot = this._landingSpot(near.group.position, near === this.me ? L.die : near.dieSize, size * 1.4, avoid);
      const rest = this._above(spot, size * 0.4);
      const start = (source ? source.group.position : new T.Vector3(0, 0, L.cz + L.rz)).clone().setY(L.die * 1.5);
      const { ball, ink, glint } = this._ghostParts();
      this.lidGeo ||= new T.LatheGeometry(Array.from({ length: 17 }, (_, i) =>
        new T.Vector2(Math.max(0, Math.cos(i / 32 * Math.PI)), Math.sin(i / 32 * Math.PI))), 48);
      this.eyeMats ||= {
        white: new T.MeshPhongMaterial({ color: 0xffffff, shininess: 90, specular: 0x555555 }),
        iris: new T.MeshPhongMaterial({ color: 0x2f7fd6, shininess: 60, specular: 0x222222 }),
        iris2: new T.MeshPhongMaterial({ color: 0xc2703a, shininess: 60, specular: 0x222222 }),
        lid: new T.MeshPhongMaterial({ color: 0xd99a6c, shininess: 20, specular: 0x111111, side: T.DoubleSide }),
      };
      const pair = new T.Group();
      const eyes = [-1, 1].map((side) => {
        const eye = new T.Group(), look = new T.Group();
        const put = (mat, z, s, parent, x = 0, y = 0) => {
          const m = new T.Mesh(ball, mat);
          m.position.set(x, y, z);
          m.scale.set(...s);
          parent.add(m);
          return m;
        };
        put(this.eyeMats.white, 0, [0.27, 0.31, 0.27], eye);
        put(loses ? this.eyeMats.iris2 : this.eyeMats.iris, 0.2, [0.15, 0.17, 0.1], look);
        put(ink, 0.255, [0.085, 0.1, 0.062], look);
        put(glint, 0.3, [0.03, 0.035, 0.03], look, 0.035, 0.05);
        // Media esfera que gira sobre el ojo: mirando atrás está abierto, al frente cerrado.
        const lid = new T.Mesh(this.lidGeo, this.eyeMats.lid);
        lid.scale.set(0.3, 0.335, 0.335);
        eye.add(lid);
        eye.add(look);
        eye.position.x = side * 0.29;
        pair.add(eye);
        return { look, lid };
      });
      // Hacia dónde está su víctima, visto en pantalla.
      const [sx, sy] = this._toPx(spot.x, 0, spot.z), [tx, ty] = this._toPx(at.x, 0, at.z);
      const len = Math.hypot(tx - sx, ty - sy) || 1, gx = (tx - sx) / len, gy = (ty - sy) / len;
      fx.scene.add(pair);
      fx.live++;
      fx.canvas.hidden = false;
      const total = duel ? 3700 : 2700, FLY = 480;
      let landed = false;
      this._tween(total, 0, (p) => {
        const ms = p * total, t = Math.min(1, ms / FLY), stay = ms - FLY;
        pair.position.copy(start).lerp(rest, easeInOutQuad(t));
        pair.position.y += L.die * 9 * t * (1 - t) * 0.6 + (stay > 0 ? Math.abs(Math.sin(Math.min(1, stay / 260) * Math.PI)) * size * 0.18 : 0);
        pair.quaternion.copy(this.camera.quaternion);
        if (t >= 1 && !landed) { landed = true; onHit?.(); }
        const out = 1 - easeInOutQuad(Math.max(0, (ms - (total - 260)) / 260));
        pair.scale.setScalar(size * Math.max(0.001, Math.min(1, 0.3 + t) * out));
        // Mira al frente, pestañea y recién ahí clava la vista.
        const lock = easeInOutQuad(Math.max(0, Math.min(1, (stay - 420) / 180)));
        const blink = Math.max(0, 1 - Math.abs(stay - 400) / 110, duel ? 0 : 1 - Math.abs(stay - 1500) / 90);
        const strain = duel ? Math.max(0, Math.min(1, (stay - 700) / 1500)) : 0, lost = loses && stay > 2250;
        const squint = lost ? 0.55 + 0.45 * Math.abs(Math.cos((stay - 2250) / 85)) : lock * (duel ? 0.18 + strain * 0.12 * (1 + Math.sin(ms / 45)) : 0.3);
        if (strain && !lost) pair.position.x += Math.sin(ms / 19) * strain * size * 0.025;
        if (duel && !loses && stay > 2250) pair.scale.multiplyScalar(1.15);
        for (const e of eyes) {
          e.look.rotation.set(gy * 0.72 * lock, gx * 0.72 * lock, 0);
          const shut = Math.max(blink, squint);
          e.lid.visible = shut > 0.02;
          e.look.visible = shut < 0.85; // el brillo asomaba por el párpado
          e.lid.rotation.x = (shut - 0.5) * Math.PI;
        }
      }, () => {
        fx.scene.remove(pair);
        fx.live--;
      }, 'fx');
      return true;
    }

    // ── Sentido de la ronda ──
    // Una flecha dorada da una vuelta sobre el paño. Va a ras: dados y cachos quedan por encima.
    showDirection(clockwise) {
      const L = this.layout;
      if (reduceMotion || !L) return false;
      const T = this.T, sign = clockwise ? 1 : -1, SEGMENTS = 240, RADIAL = 4;
      const compact = isCompact();
      const rx = L.rx * (compact ? 0.6 : 0.62), rz = L.rz * 0.62, y = L.die * 0.05, thick = L.die * 0.1;
      // Parte delante de mí. Vista desde arriba, z crece hacia abajo.
      const at = (a) => new T.Vector3(-Math.sin(a) * rx * sign, y, L.cz + Math.cos(a) * rz);
      // Vuelta y media: así el tramo visible nunca se corta al pasar por el inicio.
      const pts = Array.from({ length: 145 }, (_, i) => at(i / 144 * Math.PI * 3));
      const curve = new T.CatmullRomCurve3(pts);
      const mat = new T.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.9 });
      const tail = new T.Mesh(new T.TubeGeometry(curve, SEGMENTS, thick, RADIAL, false), mat);
      tail.scale.y = 0.4;
      const head = new T.Mesh(new T.CylinderGeometry(0, thick * 3.4, thick * 7, 4).rotateX(Math.PI / 2), mat);
      head.scale.y = 0.25;
      this.scene.add(tail, head);
      const ahead = new T.Vector3();
      const perSegment = RADIAL * 6;
      this._tween(1500, 0, (t) => {
        const u = easeInOutQuad(t) * (2 / 3);           // una vuelta
        const length = 0.16 * Math.sin(Math.min(1, t * 1.15) * Math.PI);
        const from = Math.max(0, Math.floor((u - length) * SEGMENTS)), to = Math.max(from + 1, Math.floor(u * SEGMENTS));
        tail.geometry.setDrawRange(from * perSegment, (to - from) * perSegment);
        curve.getPointAt(u, head.position);
        head.lookAt(curve.getPointAt(Math.min(1, u + 0.01), ahead));
        mat.opacity = 0.9 * Math.min(1, t * 8, (1 - t) * 6);
      }, () => {
        this.scene.remove(tail, head);
        tail.geometry.dispose();
        head.geometry.dispose();
        mat.dispose();
      });
      return true;
    }

    // Anillo dorado en el paño, alrededor del cacho de quien juega.
    _setTurn(pid) {
      const s = pid ? this.seats.get(pid) : null;
      if (!s || !s.hasCup) {
        if (this.ring) this.ring.visible = false;
        this.ringPid = null;
        return;
      }
      const T = this.T;
      if (!this.ring) {
        this.ring = new T.Mesh(
          new T.LatheGeometry([new T.Vector2(1.2, 0), new T.Vector2(1.38, 0)], 80),
          new T.MeshBasicMaterial({ color: 0xffd58a, side: T.DoubleSide, transparent: true, depthWrite: false }));
        this.scene.add(this.ring);
      }
      const size = s.dieSize * 1.15, ring = this.ring;
      ring.visible = true;
      ring.position.set(s.group.position.x, 0.008, s.group.position.z);
      if (this.ringPid === pid || reduceMotion) {
        if (this.ringPid !== pid) ring.material.opacity = 0.85;
        this.ringPid = pid;
        ring.scale.setScalar(size);
        return;
      }
      this.ringPid = pid;
      // Se cierra sobre el cacho y ahí queda quieto: sin nada que mover, no se gasta batería.
      this._tween(380, 0, (t) => {
        if (this.ringPid !== pid) return;
        ring.scale.setScalar(size * (1 + 0.6 * (1 - easeOutCubic(t))));
        ring.material.opacity = 0.85 * t;
      });
    }

    // Letrero bordado en el paño: la modalidad del obligado, mientras dure la ronda.
    _setLabel(text) {
      if (text === (this.labelText || '')) { if (text) this._placeLabel(); return; }
      this.labelText = text;
      if (this.label) {
        this.scene.remove(this.label);
        this.label.material.map.dispose();
        this.label.material.dispose();
        this.label.geometry.dispose();
        this.label = null;
      }
      if (!text) return;
      const T = this.T, W = 512, H = 128;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      ctx.font = '700 58px Cinzel, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f0cf8e';
      ctx.fillText(text.toUpperCase(), W / 2, H / 2, W - 20);
      const map = new T.CanvasTexture(c);
      map.colorSpace = T.SRGBColorSpace;
      const mat = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.85 });
      this.label = new T.Mesh(new T.PlaneGeometry(1, 0.25).rotateX(-Math.PI / 2), mat);
      this.scene.add(this.label);
      this._placeLabel();
    }

    // Nombres y dados (con los perdidos, que van hacia el centro) que cruzan esa franja.
    _labelObstacles(top, bottom) {
      const { W } = this, box = this.renderer.domElement.getBoundingClientRect(), out = [];
      for (const { zone: z, cardBox: c } of this.snapshot.seats) {
        if (c) out.push({ left: c.left - box.left, right: c.right - box.left, top: c.top - box.top, bottom: c.bottom - box.top });
        if (!z) continue;
        const side = z.x < W * 0.4 ? 1 : z.x > W * 0.6 ? -1 : 0;
        out.push({
          left: z.x - z.die * (side < 0 ? 3.6 : 2), right: z.x + z.die * (side > 0 ? 3.6 : 2),
          top: z.y - z.die * 1.6, bottom: z.y + z.die * (side ? 1.6 : 2.6),
        });
      }
      return out.filter(o => o.top < bottom && o.bottom > top);
    }

    // Justo sobre la apuesta en vertical; a su izquierda donde sobra ancho.
    _placeLabel() {
      const { W, H } = this, L = this.layout;
      const bid = this.snapshot?.bidBox, box = this.renderer.domElement.getBoundingClientRect();
      if (!this.label || !L || !bid) return;
      const beside = W > H;
      const y = beside ? (bid.top + bid.bottom) / 2 - box.top : bid.top - box.top - W * 0.045;
      let px = Math.min(190, W * 0.34), x = W / 2;
      if (beside) {
        const right = bid.left - box.left - 12;
        const left = Math.max(W * 0.09, ...this._labelObstacles(y - 14, y + 14).filter(o => o.left < right).map(o => o.right + 8));
        px = Math.min(px, right - left);
        x = (left + right) / 2;
      } else if (this._labelObstacles(y - 9, y + 9).some(o => o.left < x + px / 2 && o.right > x - px / 2)) {
        px = 0;
      }
      // Sin un hueco libre no se escribe: la modalidad ya sale en el texto del turno.
      this.label.visible = px > 60;
      if (!this.label.visible) return;
      const a = this.screenToGround(x, y), b = this.screenToGround(x + px, y);
      if (!a || !b) return;
      this.label.position.set(a.x, 0.006, a.z);
      this.label.scale.setScalar(a.distanceTo(b));
    }

    // ── Celebración ──
    // Los dados de quien gana saltan y sale papel picado desde su puesto. `pid` null: yo.
    celebrate(pid) {
      const L = this.layout, seat = pid ? this.seats.get(pid) : null;
      if (reduceMotion || !L || (pid && !seat)) return;
      const T = this.T;
      const dice = seat ? seat.dice : this.myDice;
      const size = L.die, x = seat ? seat.group.position.x : 0, z = seat ? seat.group.position.z : L.myZ;
      dice.forEach((d, i) => {
        const mesh = d.userData.mesh, base = mesh.position.y;
        this._tween(1500, i * 90, (t) => {
          mesh.position.y = base + Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t) * size * 1.1;
        }, () => { mesh.position.y = base; });
      });
      const geo = new T.PlaneGeometry(size * 0.34, size * 0.2);
      const mats = [0xffd58a, 0xfff6e0, 0xe8b86d, 0x7ee2a8].map((color) =>
        new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true }));
      const bits = Array.from({ length: 72 }, (_, i) => {
        const mesh = new T.Mesh(geo, mats[i % mats.length]);
        const a = Math.random() * Math.PI * 2, r = size * (1 + Math.random() * 4.2);
        mesh.userData = { dx: Math.cos(a) * r, dz: Math.sin(a) * r, up: size * (3 + Math.random() * 4), spin: 4 + Math.random() * 9, late: Math.random() * 0.12 };
        this.scene.add(mesh);
        return mesh;
      });
      this._tween(2300, 0, (p) => {
        for (const m of bits) {
          const u = m.userData, t = Math.max(0, Math.min(1, (p - u.late) / (1 - u.late)));
          const out = 1 - (1 - t) * (1 - t);
          m.position.set(x + u.dx * out, size * 0.6 + u.up * 4 * t * (1 - t) - size * 0.5 * t, z + u.dz * out);
          m.rotation.set(t * u.spin, t * u.spin * 0.7, t * u.spin * 0.4);
        }
        for (const m of mats) m.opacity = Math.min(1, (1 - p) * 4);
      }, () => {
        for (const m of bits) this.scene.remove(m);
        for (const m of mats) m.dispose();
        geo.dispose();
      });
    }

    // ── Emojis lanzados ──
    // Van en un canvas propio, por encima de las cartas y la apuesta, con su propio dibujante.
    // Así la mesa no se vuelve a dibujar en cada cuadro ni hay que copiar una imagen a otra,
    // que en los teléfonos bajaba mucho los cuadros por segundo.
    _emojiLayer() {
      const T = this.T;
      if (!this.fx) {
        const scene = new T.Scene();
        scene.add(new T.HemisphereLight(0xfff8ee, 0x6b6455, 2.4));
        const sun = new T.DirectionalLight(0xffffff, 1.8);
        sun.position.set(4, 12, 6);
        scene.add(sun);
        let renderer;
        try {
          renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
        } catch {
          this.fxFailed = true;
          return null;
        }
        renderer.setClearColor(0x000000, 0);
        const canvas = renderer.domElement;
        canvas.className = 'table3d-fx';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.hidden = true;
        // Sin este canvas los emojis siguen, en su versión 2D.
        canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.fxFailed = true; canvas.hidden = true; });
        // Se mueven rápido: en celulares no se nota que tengan menos resolución.
        this.fx = { scene, canvas, renderer, models: new Map(), live: 0, slow: 0, lastAt: 0,
          ratio: Math.min(window.devicePixelRatio || 1, isCompact() ? 1.5 : 2) };
        this._sizeEmojis();
      }
      if (!this.fx.canvas.isConnected) this.host.append(this.fx.canvas);
      return this.fx;
    }

    _sizeEmojis() {
      if (!this.fx) return;
      this.fx.renderer.setPixelRatio(this.fx.ratio);
      this.fx.renderer.setSize(this.W, this.H, false);
    }

    // Deja listos los emojis de a uno, en ratos libres: prepararlos al lanzarlos daba un tirón.
    warmEmojis(list) {
      if (reduceMotion || this.warming) return;
      this.warming = true;
      const queue = [...list];
      const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 250);
      const next = () => {
        if (this.disposed || this.lost || this.fxFailed || !queue.length) return;
        if (this.tweens.length || this.fx?.live) { setTimeout(() => idle(next), 400); return; }
        const fx = this._emojiLayer();
        if (!fx) return;
        const mesh = this._emojiMesh(queue.shift());
        // Un cuadro que nadie ve: sube la textura y compila el material.
        fx.scene.add(mesh);
        fx.renderer.render(fx.scene, this.camera);
        fx.scene.remove(mesh);
        fx.renderer.clear();
        idle(next);
      };
      idle(next);
    }

    // Una figura cerrada: la cara de adelante y la de atrás, en una sola malla.
    _emojiGeometry(canvas, n, least) {
      const T = this.T;
      const h = inflate(canvas, n);
      const top = h.reduce((a, b) => Math.max(a, b), 0) || 1;
      // Los de trazo fino no engordaban nada y de lado casi no se veían.
      const depth = Math.max(0.62 * top, least / 2) / top;
      const geo = new T.PlaneGeometry(1, 1, n, n);
      const { position, uv } = geo.attributes;
      const Attr = position.constructor;
      const pos = [], uvs = [], index = [];
      for (const sign of [1, -1]) {
        for (let i = 0; i < position.count; i++) {
          pos.push(position.getX(i), position.getY(i), sign * h[i] * depth);
          uvs.push(uv.getX(i), uv.getY(i));
        }
      }
      const front = geo.index.array;
      for (const i of front) index.push(i);
      for (let i = 0; i < front.length; i += 3) index.push(front[i] + position.count, front[i + 2] + position.count, front[i + 1] + position.count);
      geo.setAttribute('position', new Attr(pos, 3));
      geo.setAttribute('uv', new Attr(uvs, 2));
      geo.setIndex(index);
      geo.computeVertexNormals();
      return { geo, thick: top * depth * 2 };
    }

    // 💤: tres zetas de bloque. Las del sistema son un trazo tan fino que en 3D no se ven.
    _zzzModel() {
      const T = this.T;
      const pos = [], colors = [];
      // Caras claras y cantos oscuros: así se leen las letras aunque vayan girando.
      const FACE = [0.6, 0.82, 1], EDGE = [0.015, 0.1, 0.5];
      const quad = (color, a, b, c, d) => {
        pos.push(...a, ...b, ...c, ...a, ...c, ...d);
        for (let i = 0; i < 6; i++) colors.push(...color);
      };
      const letter = (cx, cy, s, depth, tilt) => {
        const w = s * 0.5, hh = s * 0.52, bar = s * 0.29, cut = s * 0.36;
        // Contorno en sentido antihorario.
        const pts = [[-w, hh], [-w, hh - bar], [w - cut - s * 0.06, hh - bar], [-w, -hh + bar * 0.9], [-w, -hh],
          [w, -hh], [w, -hh + bar], [-w + cut + s * 0.06, -hh + bar], [w, hh - bar * 0.9], [w, hh]]
          .map(([x, y]) => [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
        const F = (i) => [...pts[i], depth / 2], B = (i) => [...pts[i], -depth / 2];
        // Barra de arriba, diagonal y barra de abajo.
        for (const [a, b, c, d] of [[0, 1, 2, 9], [9, 2, 8, 8], [2, 3, 7, 8], [3, 4, 7, 7], [4, 5, 6, 7]]) {
          quad(FACE, F(a), F(b), F(c), F(d));
          quad(FACE, B(d), B(c), B(b), B(a));
        }
        pts.forEach((_, i) => { const j = (i + 1) % pts.length; quad(EDGE, F(j), F(i), B(i), B(j)); });
      };
      letter(-0.24, -0.2, 0.62, 0.34, 0.1);
      letter(0.24, 0.13, 0.4, 0.28, -0.08);
      letter(0.5, 0.45, 0.27, 0.22, 0.12);
      const geo = new T.PlaneGeometry(1, 1);
      const Attr = geo.attributes.position.constructor;
      geo.setIndex(null);
      geo.deleteAttribute('uv');
      geo.setAttribute('position', new Attr(pos, 3));
      geo.setAttribute('color', new Attr(colors, 3));
      geo.deleteAttribute('normal');
      geo.computeVertexNormals();
      return { geo, bit: geo, thick: 0.34, mat: new T.MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x222222 }) };
    }

    // `bit`: versión liviana para los pedacitos del golpe.
    _emojiMesh(emoji, bit = false) {
      const T = this.T;
      const group = new T.Group();
      // El dado es un dado de esta mesa.
      if (emoji === '🎲') {
        // Azulado, para que nunca se confunda con los que están en juego.
        this.mats.dieThrown ||= this.mats.die.map((m) => { const c = m.clone(); c.color.set(0x7fb2ff); return c; });
        const die = new T.Mesh(this.geo.die, this.mats.dieThrown);
        die.scale.setScalar(0.8);
        group.add(die);
        group.userData.thick = 0.8;
        return group;
      }
      const { models } = this._emojiLayer();
      let model = models.get(emoji);
      if (!model) {
        if (emoji === '💤') {
          model = this._zzzModel();
        } else {
          const canvas = paintEmoji(emoji);
          const { geo, thick } = this._emojiGeometry(canvas, 72, 0.34);
          const map = new T.CanvasTexture(canvas);
          map.colorSpace = T.SRGBColorSpace;
          model = {
            geo, thick,
            bit: this._emojiGeometry(canvas, 22, 0.34).geo,
            mat: new T.MeshPhongMaterial({ map, alphaTest: 0.5, side: T.DoubleSide, shininess: 55, specular: 0x3a3a3a }),
          };
        }
        models.set(emoji, model);
      }
      group.add(new T.Mesh(bit ? model.bit : model.geo, model.mat));
      group.userData.thick = model.thick;
      return group;
    }

    // Lugar libre del paño cerca del golpeado: el emoji no puede quedar sobre dados,
    // perdidos, nombres ni la apuesta. `avoid`: rectángulos de la interfaz, en pantalla.
    _landingSpot(at, die, size, avoid) {
      const L = this.layout;
      const box = this.renderer.domElement.getBoundingClientRect();
      const rects = avoid.map((r) => [r.left - box.left, r.top - box.top, r.right - box.left, r.bottom - box.top]);
      for (const { zone: z } of this.snapshot?.seats || []) {
        if (z) rects.push([z.x - z.die * 2, z.y - z.die * 1.6, z.x + z.die * 2, z.y + z.die * 1.6]);
      }
      for (const seat of this.seats.values()) {
        const { near, far } = seat.lostPlan || {};
        for (const plan of near ? [near, far] : []) {
          for (const q of plan.dice) {
            const pts = this._dieShape(seat.group.position.x + q.x, seat.group.position.z + q.z, seat.dieSize * 0.62, plan.yaw);
            const xs = pts.map((v) => v[0]), ys = pts.map((v) => v[1]);
            rects.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
          }
        }
      }
      if (this.myDice.length || this.me?.ghost) {
        const c = new this.T.Vector3(0, 0, L.myZ);
        const [mx, my] = this.groundToScreen(c);
        c.x = L.die;
        const px = this.groundToScreen(c)[0] - mx;
        rects.push([mx - px * 1.9, my - px * 1.5, mx + px * 3.4, my + px * 1.5]);
      }
      let best = null;
      const p = new this.T.Vector3();
      for (let ring = 0; ring < 14; ring++) {
        for (let i = 0; i < 32; i++) {
          const a = (i / 32) * Math.PI * 2;
          const d = die * (2.4 + ring * 0.4);
          p.set(at.x + Math.cos(a) * d, 0, at.z + Math.sin(a) * d);
          if (Math.hypot(p.x / L.rx, (p.z - L.cz) / L.rz) > 0.9) continue;
          const [x, y] = this.groundToScreen(p);
          const r = Math.abs(this.groundToScreen(new this.T.Vector3(p.x + size / 2, 0, p.z))[0] - x);
          if (x < r || y < r || x > this.W - r || y > this.H - r) continue;
          let over = 0;
          for (const [l, t, rr, b] of rects) {
            over += Math.max(0, Math.min(rr, x + r) - Math.max(l, x - r)) * Math.max(0, Math.min(b, y + r) - Math.max(t, y - r));
          }
          // Manda no tapar nada; a igualdad, lo más cerca.
          const cost = over + ring * r * r * 0.02;
          if (!best || cost < best.cost) best = { cost, over, x: p.x, z: p.z };
        }
      }
      return best || { x: at.x, z: at.z };
    }

    // Lo que se levanta de la mesa se ve más afuera: acercarlo al centro lo mantiene en pantalla.
    _above(spot, y) {
      const { x, y: top, z } = this.camera.position, k = y / top;
      return new this.T.Vector3(spot.x + (x - spot.x) * k, y, spot.z + (z - spot.z) * k);
    }

    // Ofrece algo (un brindis, la mano) junto a alguien y lo deja un rato esperando respuesta.
    offer(key, emoji, from, to, { avoid = [], onHit } = {}) {
      const T = this.T, L = this.layout;
      const target = to === null ? this.me : this.seats.get(to), source = from === null ? this.me : this.seats.get(from);
      const fx = this.fxFailed || reduceMotion || !L || !target ? null : this._emojiLayer();
      if (!fx) return false;
      const size = L.die * 1.5, at = target.group.position;
      const spot = this._landingSpot(at, to === null ? L.die : target.dieSize, size * 1.2, avoid);
      const start = (source ? source.group.position : new T.Vector3(0, 0, L.cz + L.rz)).clone().setY(L.die * 1.5);
      const end = this._above(spot, size * 0.45);
      const mesh = this._emojiMesh(emoji), turn = new T.Quaternion(), up = new T.Vector3(0, 1, 0), front = new T.Vector3(0, 0, 1);
      const mine = { gone: false };
      this.offers ||= new Map();
      const old = this.offers.get(key);
      if (old) old.gone = true;
      this.offers.set(key, mine);
      fx.scene.add(mesh);
      fx.live++;
      fx.canvas.hidden = false;
      const side = start.x > spot.x ? 0 : Math.PI, total = 4200;
      let landed = false;
      this._tween(total, 0, (p) => {
        const ms = p * total, go = easeInOutQuad(Math.min(1, ms / 480)), wait = Math.max(0, ms - 480);
        if (wait && !landed) { landed = true; onHit?.(); }
        mesh.visible = !mine.gone;
        // Se cansa de esperar y baja.
        const tired = easeInOutQuad(Math.max(0, Math.min(1, (ms - 3400) / 600)));
        mesh.position.copy(start).lerp(end, go);
        mesh.position.y += L.die * 9 * go * (1 - go) * 0.6 + Math.abs(Math.sin(wait / 260)) * size * 0.1 * (1 - tired);
        mesh.quaternion.copy(this.camera.quaternion)
          .multiply(turn.setFromAxisAngle(up, side + Math.sin(wait / 300) * 0.4))
          .multiply(turn.setFromAxisAngle(front, Math.sin(wait / 140) * 0.16 * (1 - tired) - tired * 1.1));
        mesh.scale.setScalar(size * Math.max(0.001, Math.min(1, 0.3 + go) * Math.min(1, (total - ms) / 240)));
      }, () => {
        fx.scene.remove(mesh);
        fx.live--;
        if (this.offers.get(key) === mine) this.offers.delete(key);
      }, 'fx');
      return true;
    }

    // La respuesta: dos iguales se encuentran junto a quien ofreció.
    meet(key, emoji, from, to, { avoid = [], onHit } = {}) {
      const T = this.T, L = this.layout;
      const waiting = this.offers?.get(key);
      if (waiting) waiting.gone = true;
      const seats = [from, to].map((pid) => (pid === null ? this.me : this.seats.get(pid)));
      const fx = this.fxFailed || reduceMotion || !L || !seats[0] || !seats[1] ? null : this._emojiLayer();
      if (!fx) return false;
      const size = L.die * (isCompact() ? 1.15 : 1.5);
      const spot = this._landingSpot(seats[1].group.position, to === null ? L.die : seats[1].dieSize, size * 2.15, avoid);
      const mid = this._above(spot, size * 0.6);
      const pair = seats.map((s) => ({ start: s.group.position.clone().setY(L.die * 1.5), mesh: this._emojiMesh(emoji) }))
        .sort((a, b) => a.start.x - b.start.x);
      for (const p of pair) fx.scene.add(p.mesh);
      fx.live++;
      fx.canvas.hidden = false;
      const turn = new T.Quaternion(), up = new T.Vector3(0, 1, 0), front = new T.Vector3(0, 0, 1), end = new T.Vector3();
      const total = 1750, HIT = 680;
      let hit = false;
      this._tween(total, 0, (p) => {
        const ms = p * total, go = easeInOutQuad(Math.min(1, ms / 450)), back = easeInOutQuad(Math.max(0, Math.min(1, (ms - 1300) / 450)));
        const slam = Math.max(0, Math.min(1, (ms - 570) / 110)) ** 2, away = ms > HIT ? Math.sin(Math.min(1, (ms - HIT) / 260) * Math.PI) * 0.3 : 0;
        if (ms >= HIT && !hit) {
          hit = true;
          this._burst('✨', mid, size);
          onHit?.();
        }
        pair.forEach(({ start, mesh }, i) => {
          const side = i ? 1 : -1;
          end.copy(mid);
          end.x += side * size * (0.95 - 0.53 * slam + away);
          mesh.position.copy(start).lerp(end, go * (1 - back));
          mesh.position.y += L.die * 9 * go * (1 - go) * 0.6;
          mesh.quaternion.copy(this.camera.quaternion)
            .multiply(turn.setFromAxisAngle(up, (i ? 0 : Math.PI) - side * (1 - go) * 2.5))
            .multiply(turn.setFromAxisAngle(front, 0.42 * slam - 0.24 * go - away * 0.7));
          mesh.scale.setScalar(size * Math.max(0.001, (0.3 + 0.7 * go) * (1 - back)));
        });
      }, () => {
        for (const p of pair) fx.scene.remove(p.mesh);
        fx.live--;
      }, 'fx');
      return true;
    }

    // Cachipún: tres sacudidas con el puño y las dos manos se abren a la vez.
    rps(key, from, to, { hands, winner, avoid = [], onHit } = {}) {
      const T = this.T, L = this.layout;
      const waiting = this.offers?.get(key);
      if (waiting) waiting.gone = true;
      const seats = [from, to].map((pid) => (pid === null ? this.me : this.seats.get(pid)));
      const fx = this.fxFailed || reduceMotion || !L || !seats[0] || !seats[1] ? null : this._emojiLayer();
      if (!fx) return false;
      const size = L.die * (isCompact() ? 1.15 : 1.5);
      const spot = this._landingSpot(seats[0].group.position, from === null ? L.die : seats[0].dieSize, size * 2.6, avoid);
      const mid = this._above(spot, size * 0.6);
      const pair = seats.map((s, i) => ({ i, start: s.group.position.clone().setY(L.die * 1.5), fist: this._emojiMesh('✊'), hand: this._emojiMesh(hands[i]) }));
      const order = pair[0].start.x > pair[1].start.x ? [...pair].reverse() : pair;
      for (const p of pair) fx.scene.add(p.fist, p.hand);
      fx.live++;
      fx.canvas.hidden = false;
      const turn = new T.Quaternion(), up = new T.Vector3(0, 1, 0), front = new T.Vector3(0, 0, 1), end = new T.Vector3();
      const total = 3200;
      let shown = false;
      this._tween(total, 0, (q) => {
        const ms = q * total, go = easeInOutQuad(Math.min(1, ms / 430)), back = easeInOutQuad(Math.max(0, Math.min(1, (ms - 2750) / 450)));
        const bob = ms > 430 && ms < 1350 ? Math.abs(Math.sin((ms - 430) / 920 * Math.PI * 3)) : 0;
        if (ms >= 1350 && !shown) {
          shown = true;
          this._burst('✨', mid, size);
          onHit?.();
        }
        const grow = easeInOutQuad(Math.max(0, Math.min(1, (ms - 1600) / 300)));
        order.forEach((p, k) => {
          const side = k ? 1 : -1, won = winner === p.i, lost = winner !== null && !won;
          end.copy(mid);
          end.x += side * size * 0.75;
          end.y += bob * size * 0.45;
          for (const mesh of [p.fist, p.hand]) {
            mesh.visible = (mesh === p.hand) === shown;
            mesh.position.copy(p.start).lerp(end, go * (1 - back));
            mesh.position.y += L.die * 9 * go * (1 - go) * 0.6;
            mesh.quaternion.copy(this.camera.quaternion)
              .multiply(turn.setFromAxisAngle(up, k ? 0 : Math.PI))
              .multiply(turn.setFromAxisAngle(front, lost ? -0.45 * grow : bob * 0.35));
            mesh.scale.setScalar(size * Math.max(0.001, (0.3 + 0.7 * go) * (1 - back) * (1 + (won ? 0.45 : lost ? -0.3 : 0) * grow)));
          }
        });
      }, () => {
        for (const p of pair) fx.scene.remove(p.fist, p.hand);
        fx.live--;
      }, 'fx');
      return true;
    }

    // Tréboles que suben girando alrededor de su cacho (o de mis dados).
    luck(pid) {
      const T = this.T, L = this.layout, seat = pid === null ? this.me : this.seats.get(pid);
      const fx = this.fxFailed || reduceMotion || !L || !seat ? null : this._emojiLayer();
      if (!fx) return false;
      const { x, z } = seat.group.position, die = pid === null ? L.die : seat.dieSize, n = 7;
      const wide = die * (pid === null ? 2.5 : 1.7), deep = die * (pid === null ? 1.65 : 1.4);
      const bits = Array.from({ length: n }, (_, i) => this._emojiMesh(i % 3 === 2 ? '✨' : '🍀', true));
      const turn = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
      fx.scene.add(...bits);
      fx.live++;
      fx.canvas.hidden = false;
      this._tween(1900, 0, (t) => bits.forEach((m, i) => {
        const k = Math.max(0, Math.min(1, t * 1.25 - i * 0.03)), a = i / n * Math.PI * 2 + easeInOutQuad(k) * Math.PI * 2.4;
        m.position.set(x + Math.cos(a) * wide, die * (0.2 + 0.6 * k), z + Math.sin(a) * deep);
        m.quaternion.copy(this.camera.quaternion).multiply(turn.setFromAxisAngle(up, k * 9 + i));
        m.scale.setScalar(Math.max(0.001, L.die * 0.62 * Math.min(1, Math.sin(k * Math.PI) * 1.8)));
      }), () => {
        fx.scene.remove(...bits);
        fx.live--;
      }, 'fx');
      return true;
    }

    // `from` y `to`: id del jugador, null para mí, undefined para quien no está en la mesa.
    throwEmoji(from, to, emoji, { avoid = [], onHit } = {}) {
      const T = this.T, L = this.layout;
      const target = to === null ? null : this.seats.get(to);
      if (reduceMotion || !L || target === undefined || (to === null && !this.myDice.length && !this.me?.ghost)) return false;
      const source = from === null ? null : this.seats.get(from);
      const fx = this.fxFailed ? null : this._emojiLayer();
      if (!fx) return false;
      const size = L.die * 1.4;

      const cupTop = (s) => (s.hasCup && s.liftT < 0.5 ? s.dieSize * 1.67 : s.dieSize);
      const start = source
        ? source.group.position.clone().setY(cupTop(source))
        : new T.Vector3(0, L.die, from === null ? L.myZ + L.die * 1.6 : L.cz + L.rz);
      const hit = target
        ? target.group.position.clone().setY(cupTop(target) + size * 0.35)
        : new T.Vector3(0, L.die + size * 0.35, L.myZ);
      const body = this._emojiMesh(emoji);
      // En celulares queda más chico al posarse: con seis jugadores sobra poco paño.
      const small = isCompact() ? 0.72 : 1;
      const spot = this._landingSpot(hit, target ? target.dieSize : L.die, size * small, avoid);
      const land = new T.Vector3(spot.x, body.userData.thick * size * small / 2, spot.z);

      const shadow = new T.Mesh(this.geo.blob, this.mats.blob);
      // Solo se ve cuando baja al paño: en el aire caería sobre las cartas.
      shadow.visible = false;
      fx.scene.add(shadow, body);
      fx.live++;
      fx.canvas.hidden = false;

      // Gira de punta a cabo hacia donde vuela, golpea de frente y cae boca arriba.
      const axisFor = (a, b) => {
        const v = new T.Vector3(b.z - a.z, 0, a.x - b.x);
        return v.length() > 0.001 ? v.normalize() : v.set(1, 0, 0);
      };
      const flyAxis = axisFor(start, hit), hopAxis = axisFor(hit, land);
      const turns = Math.PI * 2 * (1.4 + Math.random() * 0.8);
      const facing = this.camera.quaternion.clone();
      const flat = emoji === '🎲'
        ? this._faceUpQuat(1 + Math.floor(Math.random() * 6), (Math.random() - 0.5) * 0.8)
        : new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, (Math.random() - 0.5) * 0.5));
      const arc = Math.max(L.die * 2.5, Math.min(L.die * 6, start.distanceTo(hit) * 0.42));
      const spin = new T.Quaternion();
      const style = { bounce: 0.3, splat: 0, ...THROW_STYLE[emoji] };
      const { fly, hop, settle, rest, out } = { ...THROW_MS, ...style };
      const total = fly + hop + settle + rest + out;
      let struck = false;

      this._tween(total, 0, (p) => {
        let ms = p * total;
        let scale = 1, squash = 0;
        if (ms < fly) {
          const t = ms / fly;
          body.position.copy(start).lerp(hit, t);
          body.position.y += 4 * arc * t * (1 - t);
          body.quaternion.copy(facing).premultiply(spin.setFromAxisAngle(flyAxis, -(1 - t) * turns));
          scale = Math.min(1, 0.25 + t * 5);
        } else {
          if (!struck) {
            struck = true;
            this._jolt(target, hopAxis);
            this._burst(emoji, hit, size);
            onHit?.();
          }
          ms -= fly;
          if (ms < hop) {
            const t = ms / hop;
            body.position.copy(hit).lerp(land, t);
            body.position.y += 4 * L.die * 1.3 * t * (1 - t);
            body.quaternion.copy(facing).slerp(flat, t).premultiply(spin.setFromAxisAngle(hopAxis, t * Math.PI * 2));
            scale = 1 + (small - 1) * t + 0.22 * Math.sin(Math.min(1, t * 3) * Math.PI);
          } else {
            ms -= hop;
            const t = Math.min(1, ms / settle);
            body.position.copy(land);
            body.position.y += 4 * L.die * style.bounce * t * (1 - t);
            body.quaternion.copy(flat);
            squash = style.splat * easeOutCubic(Math.min(1, t * 2));
            scale = small * (1 - easeInOutQuad(Math.max(0, Math.min(1, (ms - settle - rest) / out))));
          }
        }
        const s = size * Math.max(0.001, scale);
        // Acostado, su grosor es el eje z: aplastarse es perder grosor y ganar ancho.
        body.scale.set(s * (1 + squash * 0.5), s * (1 + squash * 0.5), s * (1 - squash));
        body.position.y -= squash * land.y;
        shadow.position.set(body.position.x, 0.004, body.position.z);
        const landing = Math.max(0, Math.min(1, ((p * total - fly) / hop - 0.35) / 0.65));
        shadow.visible = landing > 0;
        shadow.scale.setScalar(Math.max(0.001, s * 1.5 * landing));
      }, () => {
        fx.scene.remove(body, shadow);
        fx.live--;
      }, 'fx');
      return true;
    }

    // Pedacitos que saltan con el golpe: copias diminutas del mismo emoji.
    _burst(emoji, at, size) {
      const T = this.T, { fx } = this;
      const bits = Array.from({ length: 6 }, (_, i) => {
        const mesh = this._emojiMesh(emoji, true);
        const a = (i + Math.random() * 0.7) / 6 * Math.PI * 2;
        const reach = size * (0.9 + Math.random() * 0.6);
        const axis = new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        fx.scene.add(mesh);
        return { mesh, dx: Math.cos(a) * reach, dz: Math.sin(a) * reach, up: size * (0.5 + Math.random() * 0.6), axis };
      });
      const spin = new T.Quaternion();
      this._tween(430, 0, (t) => {
        const k = easeOutCubic(t);
        for (const b of bits) {
          b.mesh.position.set(at.x + b.dx * k, Math.max(size * 0.1, at.y + b.up * 4 * t * (1 - t) - at.y * t * t), at.z + b.dz * k);
          b.mesh.quaternion.copy(this.camera.quaternion).premultiply(spin.setFromAxisAngle(b.axis, t * 5));
          b.mesh.scale.setScalar(size * 0.27 * Math.max(0.001, 1 - t * t));
        }
      }, () => { for (const b of bits) fx.scene.remove(b.mesh); }, 'fx');
    }

    // El golpe: el cacho se ladea y vuelve; los dados a la vista dan un saltito.
    _jolt(seat, axis) {
      const dice = seat ? seat.dice : this.myDice;
      const id = seat ? (seat.joltId = (seat.joltId || 0) + 1) : 0;
      this._ghostHit(seat || this.me);
      this._tween(420, 0, (t) => {
        const wave = Math.sin(t * Math.PI * 3) * (1 - t);
        if (seat && seat.joltId === id) seat.cup.rotation.set(axis.x * wave * 0.32, 0, axis.z * wave * 0.32);
        dice.forEach((d, i) => {
          const k = Math.max(0, Math.min(1, t * 1.5 - i * 0.06));
          d.position.y = d.userData.size * 0.45 * Math.sin(k * Math.PI);
        });
      }, () => {
        if (seat && seat.joltId === id) seat.cup.rotation.set(0, 0, 0);
        for (const d of dice) d.position.y = 0;
      });
    }

    _renderEmojis() {
      const { fx } = this;
      if (!fx || this.fxFailed || fx.canvas.hidden) return;
      if (!fx.live) { fx.canvas.hidden = true; fx.lastAt = 0; return; }
      // Si el equipo no da abasto, menos resolución antes que menos cuadros.
      const now = performance.now();
      const gap = fx.lastAt ? now - fx.lastAt : 0;
      fx.lastAt = now;
      fx.slow = gap > 24 && gap < 400 ? fx.slow + 1 : Math.max(0, fx.slow - 1);
      if (fx.slow > 6 && fx.ratio > 0.75) {
        fx.slow = 0;
        fx.ratio = Math.max(0.75, fx.ratio * 0.7);
        this._sizeEmojis();
      }
      fx.renderer.render(fx.scene, this.camera);
    }

    // ── Bucle de dibujo: solo corre mientras hay animaciones ──
    requestRender() {
      this.dirty = true;
      this._wake();
    }

    _wake() {
      if (!this.raf && !this.lost) this.raf = requestAnimationFrame(() => this._frame());
    }

    _frame() {
      this.raf = 0;
      if (this.lost) return;
      const now = performance.now();
      const pending = [];
      for (const tw of this.tweens) {
        if (now < tw.start) { pending.push(tw); continue; }
        const t = Math.min(1, (now - tw.start) / tw.duration);
        tw.step(t);
        if (tw.layer === 'table') this.dirty = true; // también el último cuadro, cuando ya no quedan animaciones
        if (t >= 1) tw.done?.(); else pending.push(tw);
      }
      // Las que nacieron en este mismo cuadro (el golpe de un emoji) quedaron al final de la lista.
      this.tweens = pending;
      this._renderEmojis();
      if (this.dirty) {
        this.renderer.render(this.scene, this.camera);
        this.dirty = false;
      }
      if (this.tweens.length) this.raf = requestAnimationFrame(() => this._frame());
      this._floatGhosts();
    }

    dispose() {
      clearTimeout(this.ghostTimer);
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.disposed = true;
      this.resizeObs.disconnect();
      this.renderer.dispose();
      this.renderer.domElement.remove();
      if (this.fx) {
        this.fx.canvas.remove();
        this.fx.renderer.dispose();
        this.fx.renderer.forceContextLoss();
      }
    }
  }

  // ── API pública para app.js ──────────────────────────────────────────────
  const Table3D = {
    supported: webglAvailable(),
    enabled: loadPref(),
    onChange: null,   // (activa: boolean) => void
    onGhostRise: null, // sale un fantasma nuevo
    _host: null,
    _scene: null,
    _loading: null,
    _pending: null,

    isActive() {
      return !!(this._scene && !this._scene.lost && this._host);
    },

    show(host) {
      this._host = host;
      if (!this.supported || !this.enabled) return;
      if (this._scene) {
        if (!this._scene.renderer.domElement.isConnected) host.prepend(this._scene.renderer.domElement);
        this._notify();
        return;
      }
      this._load(host);
    },

    hide() {
      this._host = null;
      if (this._scene) {
        this._scene.dispose();
        this._scene = null;
      }
      this._notify();
    },

    // Centro en pantalla de los dados de un jugador, o null si no hay mesa 3D.
    dicePoint(pid, recovered = false) {
      return this.isActive() ? this._scene.dicePoint(pid, recovered) : null;
    },

    // Lanza un emoji sobre la mesa. Devuelve false si no se puede (se usa la versión 2D).
    throwEmoji(from, to, emoji, opts) {
      return this.isActive() && this._scene.throwEmoji(from, to, emoji, opts);
    },

    // ¿Esta capa muestra los dados que se pierden y se recuperan?
    movesDice() { return this.isActive() && !reduceMotion; },

    // Muestra hacia dónde gira la ronda. false: no se pudo (se usa la versión 2D).
    showDirection(clockwise) { return this.isActive() && this._scene.showDirection(clockwise); },

    // Baja el motor 3D mientras se espera en la sala: la mesa aparece de inmediato al empezar.
    preload() {
      if (this.supported && this.enabled) import(THREE_URL).catch(() => { /* se reintenta al jugar */ });
    },

    showsLabel() { return this.isActive() && !!this._scene.label?.visible; },

    celebrate(pid) { if (this.isActive()) this._scene.celebrate(pid); },

    // Gestos y fantasmas. Devuelven false si no se pueden ver aquí (se usa la versión 2D).
    fizzle(pid) { return this.isActive() && this._scene.ghostFizzle(pid); },
    scare(from, to, opts) { return this.isActive() && this._scene.ghostScare(from, to, opts); },
    offer(key, emoji, from, to, opts) { return this.isActive() && this._scene.offer(key, emoji, from, to, opts); },
    meet(key, emoji, from, to, opts) { return this.isActive() && this._scene.meet(key, emoji, from, to, opts); },
    rps(key, from, to, opts) { return this.isActive() && this._scene.rps(key, from, to, opts); },
    luck(pid) { return this.isActive() && this._scene.luck(pid); },
    ghostFail() { if (this.isActive()) this._scene.ghostFail(); },
    knock(pid, opts) { return this.isActive() && this._scene.knock(pid, opts); },
    rattle(pid) { return this.isActive() && this._scene.rattle(pid); },
    stare(from, to, opts) { return this.isActive() && this._scene.stare(from, to, opts); },

    table: null,
    setTable(table) {
      this.table = table;
      if (this.isActive()) this._scene.setTable(table);
    },


    warmEmojis(list) { if (this.isActive()) this._scene.warmEmojis(list); },

    sync(snapshot, opts) {
      this._pending = snapshot;
      if (this.isActive()) this._scene.sync(snapshot, opts);
    },

    toggle() {
      this.enabled = !this.enabled;
      savePref(this.enabled);
      const host = this._host;
      if (this.enabled && host) {
        this.show(host);
      } else if (this._scene) {
        this._scene.dispose();
        this._scene = null;
        this._notify();
      }
      return this.enabled;
    },

    _notify() {
      try { this.onChange?.(this.isActive()); } catch (e) { console.error(e); }
    },

    async _load(host) {
      if (this._loading) return this._loading;
      this._loading = (async () => {
        try {
          const THREE = await import(THREE_URL);
          if (this._host !== host || !this.enabled) return;
          const scene = new Table3DScene(THREE, host);
          host.prepend(scene.renderer.domElement);
          scene.onLost = () => {
            this.supported = false;
            scene.dispose();
            if (this._scene === scene) this._scene = null;
            this._notify();
          };
          this._scene = scene;
          if (this._pending) scene.sync(this._pending, { instant: true });
          this._notify();
        } catch (e) {
          console.warn('Mesa 3D no disponible, se usa la mesa 2D:', e);
          this.supported = false;
          this._notify();
        } finally {
          this._loading = null;
        }
      })();
      return this._loading;
    },
  };

  window.Table3D = Table3D;
})();
