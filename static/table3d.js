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

  function paintDieFace(value, match) {
    const S = 128;
    const c = makeCanvas(S, TEX_SCALE);
    const ctx = c.getContext('2d');
    ctx.scale(TEX_SCALE, TEX_SCALE);
    // Borde más oscuro: simula el canto redondeado del dado.
    ctx.fillStyle = '#cfc6b6';
    ctx.fillRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#fffdf8');
    g.addColorStop(1, '#ece6db');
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

    const step = (S - 2 * 30) / 2;
    const r = value === 1 ? 15 : 11;
    for (const [row, col] of PIPS[value]) {
      const x = 30 + col * step;
      const y = 30 + row * step;
      if (match) {
        ctx.shadowColor = 'rgba(232,184,109,0.9)';
        ctx.shadowBlur = 10 * TEX_SCALE;
        ctx.fillStyle = '#d99a2b';
      } else {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#1c2b3a';
      }
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return c;
  }

  function paintFelt() {
    const S = 1024;
    const c = makeCanvas(S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, '#2e8a52');
    g.addColorStop(0.45, '#226b40');
    g.addColorStop(0.85, '#18532f');
    g.addColorStop(1, '#123f24');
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

  function paintLeather() {
    const W = 256, H = 128;
    const c = document.createElement('canvas');
    c.width = W * TEX_SCALE; c.height = H * TEX_SCALE;
    const ctx = c.getContext('2d');
    ctx.scale(TEX_SCALE, TEX_SCALE);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#7a4a26');
    g.addColorStop(1, '#4d2b15');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
      ctx.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5);
    }
    // Costuras (v de la LatheGeometry va de la boca a la base del cacho).
    ctx.strokeStyle = 'rgba(232,184,109,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    for (const y of [H * 0.14, H * 0.72]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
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
  // Lanzamiento de un emoji: vuelo, rebote en el cacho, bote en el paño, pausa y salida.
  // Cómo cae cada uno: `bounce`, alto del último bote; `splat`, cuánto se aplasta.
  const THROW_STYLE = { '⚽': { bounce: 1.1, settle: 340 }, '💩': { bounce: 0, splat: 0.55 }, '🎲': { bounce: 0.6 } };
  const THROW_MS = { fly: 720, hop: 380, settle: 200, rest: 320, out: 240 };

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
      const tex = (canvas) => {
        const t = new T.CanvasTexture(canvas);
        t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        return t;
      };
      const faceMats = (match, lost) => {
        const byValue = {};
        for (let v = 1; v <= 6; v++) {
          byValue[v] = new T.MeshPhongMaterial({
            map: tex(paintDieFace(v, match)),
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
        dieHidden: Array(6).fill(new T.MeshPhongMaterial({ map: tex(paintDieFace(0, false)), shininess: 40, specular: 0x333333 })),
        felt: new T.MeshLambertMaterial({ map: tex(paintFelt()) }),
        wood: new T.MeshPhongMaterial({ color: 0x3d2413, shininess: 30, specular: 0x221100 }),
        gold: new T.MeshPhongMaterial({ color: 0xe8b86d, shininess: 60, specular: 0x665533 }),
        leather: new T.MeshLambertMaterial({ map: tex(paintLeather()), side: T.DoubleSide }),
        blob: new T.MeshBasicMaterial({ map: tex(paintBlob()), transparent: true, depthWrite: false }),
      };
      this.geo = {
        die: new T.BoxGeometry(1, 1, 1),
        blob: new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        // Cacho boca abajo: radio 1 en la boca, alto ~1.45. Se escala según el dado del rival.
        cup: new T.LatheGeometry([
          new T.Vector2(1.0, 0.0),
          new T.Vector2(1.03, 0.06),
          new T.Vector2(0.98, 0.14),
          new T.Vector2(0.9, 0.8),
          new T.Vector2(0.84, 1.32),
          new T.Vector2(0.7, 1.42),
          new T.Vector2(0.0, 1.45),
        ], 48),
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

      const felt = new T.Mesh(new T.CircleGeometry(1, 96).rotateX(-Math.PI / 2), this.mats.felt);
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
      g.add(new T.Mesh(new T.TubeGeometry(ellipse(rx + rim * 0.7, rz + rim * 0.7, rim * 0.35), 160, rim, 10, true), this.mats.wood));
      g.add(new T.Mesh(new T.TubeGeometry(ellipse(rx - rim * 0.45, rz - rim * 0.45, rim * 0.08), 160, rim * 0.12, 6, true), this.mats.gold));

      const apron = new T.Mesh(new T.CylinderGeometry(1, 0.96, 1, 96, 1, true), this.mats.wood);
      apron.scale.set(rx + rim * 1.2, rim * 6, rz + rim * 1.2);
      apron.position.y = -rim * 3;
      g.add(apron);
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
      die.userData.mesh.material = !v ? this.mats.dieHidden
        : isMatch(v, face, this.acesWild) ? this.mats.dieMatch : this.mats.die;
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
      const seats = [...this.seats.values()];
      const diceOf = (s) => this._gridOffsets(s.count).map(([c, r]) => this._dieShape(
        s.group.position.x + c * s.dieSize * s.pitch.x, s.group.position.z + r * s.dieSize * s.pitch.z, s.dieSize, 0));
      const body = new Map(seats.map((s) => [s, {
        cup: s.hasCup ? [this._cupShape(s.group.position, s.dieSize)] : [],
        dice: s.count ? diceOf(s) : [],
      }]));
      // Se llama seguido durante la partida: si nada se movió, vale lo ya calculado.
      const key = JSON.stringify([this.W, this.H, ui, mine, seats.map((s) => [
        s.group.position.x, s.group.position.z, s.dieSize, s.count, s.lost.length, s.hasCup])],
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
    _setLostDice(holder, count, size) {
      if (holder.lost.length !== count) {
        for (const d of holder.lost) holder.lostGroup.remove(d);
        holder.lost = Array.from({ length: count }, (_, i) => {
          const d = this._makeDie(1 + ((i * 3 + 2) % 6), size, PILE_YAW[i]);
          d.userData.mesh.material = this.mats.dieLost;
          holder.lostGroup.add(d);
          return d;
        });
      }
      holder.lost.forEach((d, i) => {
        d.userData.mesh.scale.setScalar(size);
        d.userData.mesh.position.y = size / 2;
        d.userData.shadow.scale.setScalar(size * 1.7);
        const [x, z] = PILES[count][i];
        d.position.set(x * size * PILE_GAP, 0, z * size * PILE_GAP);
      });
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

      const alive = new Set();
      snap.seats.forEach((seat, idx) => {
        const hasCup = seat.diceCount > 0 || !!seat.revealed?.length;
        const lostCount = Math.max(0, Math.min(6, seat.lost || 0));
        if (!hasCup && !lostCount) return;
        alive.add(seat.pid);
        let s = this.seats.get(seat.pid);
        if (!s) { s = this._makeSeat(); this.seats.set(seat.pid, s); }

        const zone = this._zoneOnTable(seat.zone);
        if (!zone) return;
        const size = s.dieSize = zone.die;
        s.pitch = zone.pitch;
        s.group.position.set(zone.x, 0, zone.z);

        s.hasCup = hasCup;
        s.count = seat.revealed?.length || seat.diceCount;
        s.cupPivot.visible = s.shadow.visible = hasCup;
        // Los perdidos quedan siempre a la vista, al lado del cacho.
        this._setLostDice(s, lostCount, size * 0.62);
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
        for (const d of s.dice) this._setDieMatch(d, face);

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
      });
      for (const [pid, s] of this.seats) {
        if (!alive.has(pid)) {
          this.scene.remove(s.group);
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
        if (opts.rollMine && !instant) this._rollMyDice();
      } else {
        for (const d of this.myDice) {
          d.userData.size = L.die;
          d.userData.mesh.scale.setScalar(L.die);
          if (!d.userData.rolling) d.userData.mesh.position.y = L.die / 2;
          d.userData.shadow.scale.setScalar(L.die * 1.7);
        }
        this._placeMyDice();
        if (opts.rollMine && !instant) this._rollMyDice();
      }
      for (const d of this.myDice) this._setDieMatch(d, face);

      // Mis dados perdidos, a la derecha de mi fila.
      if (!this.myLost) {
        this.myLost = { lostGroup: new this.T.Group(), lost: [] };
        this.myGroup.add(this.myLost.lostGroup);
      }
      const myLost = snap.isSpectator ? 0 : Math.max(0, Math.min(6, snap.myLost || 0));
      this._setLostDice(this.myLost, myLost, L.oppDie * 0.8);
      // Pegados a los que me quedan.
      const myHalf = mine.length ? Math.max(...this.myDice.map((d) => d.position.x)) + L.die * 0.55 : 0;
      this.myLost.lostGroup.position.set(myHalf + L.oppDie * 0.8, 0, L.myZ);
      this._planLost(snap);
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
    _tween(duration, delay, step, done) {
      this.tweens.push({ start: performance.now() + delay, duration, step, done });
      this.requestRender();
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

    // ── Emojis lanzados ──
    // Van en una escena aparte que se copia a un canvas por encima de las cartas y la
    // apuesta: en el de la mesa pasarían por detrás. La sombra sí va sobre el paño.
    _emojiLayer() {
      const T = this.T;
      if (!this.fx) {
        const scene = new T.Scene();
        scene.add(new T.HemisphereLight(0xfff8ee, 0x6b6455, 2.4));
        const sun = new T.DirectionalLight(0xffffff, 1.8);
        sun.position.set(4, 12, 6);
        scene.add(sun);
        const canvas = document.createElement('canvas');
        canvas.className = 'table3d-fx';
        canvas.setAttribute('aria-hidden', 'true');
        this.fx = { scene, canvas, models: new Map(), live: 0 };
      }
      if (!this.fx.canvas.isConnected) this.host.append(this.fx.canvas);
      return this.fx;
    }

    _emojiMesh(emoji) {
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
        const N = 48;
        const canvas = paintEmoji(emoji);
        const h = inflate(canvas, N);
        const map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        const side = (sign) => {
          const geo = new T.PlaneGeometry(1, 1, N, N);
          const pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++) pos.setZ(i, sign * h[i] * 0.62);
          geo.computeVertexNormals();
          return geo;
        };
        model = {
          sides: [side(1), side(-1)],
          mat: new T.MeshPhongMaterial({ map, alphaTest: 0.5, side: T.DoubleSide, shininess: 55, specular: 0x3a3a3a }),
          thick: h.reduce((a, b) => Math.max(a, b), 0) * 1.24,
        };
        models.set(emoji, model);
      }
      for (const geo of model.sides) group.add(new T.Mesh(geo, model.mat));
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
      if (this.myDice.length) {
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

    // `from` y `to`: id del jugador, null para mí, undefined para quien no está en la mesa.
    throwEmoji(from, to, emoji, { avoid = [], onHit } = {}) {
      const T = this.T, L = this.layout;
      const target = to === null ? null : this.seats.get(to);
      if (reduceMotion || !L || target === undefined || (to === null && !this.myDice.length)) return false;
      const source = from === null ? null : this.seats.get(from);
      const fx = this._emojiLayer();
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
      this.scene.add(shadow);
      fx.scene.add(body);
      fx.live++;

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
        shadow.scale.setScalar(s * 1.5 * (1 - Math.min(0.55, body.position.y / (L.die * 12))));
      }, () => {
        fx.scene.remove(body);
        this.scene.remove(shadow);
        fx.live--;
      });
      return true;
    }

    // Pedacitos que saltan con el golpe: copias diminutas del mismo emoji.
    _burst(emoji, at, size) {
      const T = this.T, { fx } = this;
      const bits = Array.from({ length: 6 }, (_, i) => {
        const mesh = this._emojiMesh(emoji);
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
      }, () => { for (const b of bits) fx.scene.remove(b.mesh); });
    }

    // El golpe: el cacho se ladea y vuelve; los dados a la vista dan un saltito.
    _jolt(seat, axis) {
      const dice = seat ? seat.dice : this.myDice;
      const id = seat ? (seat.joltId = (seat.joltId || 0) + 1) : 0;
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
      if (!fx?.canvas.isConnected) return;
      const src = this.renderer.domElement, { canvas } = fx;
      if (!fx.live) { canvas.remove(); return; }
      if (canvas.width !== src.width || canvas.height !== src.height) {
        canvas.width = src.width;
        canvas.height = src.height;
      }
      this.renderer.render(fx.scene, this.camera);
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(src, 0, 0);
    }

    // ── Bucle de dibujo: solo corre mientras hay animaciones ──
    requestRender() {
      this.dirty = true;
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
        this.dirty = true; // también el último cuadro, cuando ya no quedan animaciones
        if (t >= 1) tw.done?.(); else pending.push(tw);
      }
      this.tweens = pending;
      if (this.dirty || this.tweens.length) {
        this._renderEmojis(); // antes que la mesa: ambas usan el mismo canvas
        this.renderer.render(this.scene, this.camera);
        this.dirty = false;
      }
      if (this.tweens.length) this.raf = requestAnimationFrame(() => this._frame());
    }

    dispose() {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.resizeObs.disconnect();
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.fx?.canvas.remove();
    }
  }

  // ── API pública para app.js ──────────────────────────────────────────────
  const Table3D = {
    supported: webglAvailable(),
    enabled: loadPref(),
    onChange: null,   // (activa: boolean) => void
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
