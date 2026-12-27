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
  const OVAL = { cx: 0.50, cy: 0.47, rx: 0.41, ry: 0.31 };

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

  // ── Escena ───────────────────────────────────────────────────────────────
  const CUP_DOWN_MS = 380;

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
            color: lost ? 0x8a8478 : 0xffffff,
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
        // Cacho boca abajo: radio 1 en la boca, alto ~1.45. Se escala a 1.6 dados de rival.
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
      const portrait = W < H;
      this.camera.position.set(0, portrait ? 15 : 13, portrait ? 8 : 11);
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
      const { W, H } = this;
      const far = this.screenToGround(W * OVAL.cx, H * (OVAL.cy - OVAL.ry));
      const near = this.screenToGround(W * OVAL.cx, H * (OVAL.cy + OVAL.ry));
      const left = this.screenToGround(W * (OVAL.cx - OVAL.rx), H * OVAL.cy);
      const right = this.screenToGround(W * (OVAL.cx + OVAL.rx), H * OVAL.cy);
      if (!far || !near || !left || !right) return;
      const cz = (far.z + near.z) / 2;
      const rz = (near.z - far.z) / 2;
      const rx = (right.x - left.x) / 2;

      // Tamaño de dado propio: 7,5% del lado corto de la pantalla, entre 30 y 58 px.
      const targetPx = Math.max(30, Math.min(58, Math.min(W, H) * 0.075));
      const myRowY = H * (OVAL.cy + OVAL.ry * 0.74);
      const a = this.screenToGround(W / 2, myRowY);
      const b = this.screenToGround(W / 2 + targetPx, myRowY);
      const die = a && b ? a.distanceTo(b) : rx * 0.08;

      this.layout = { cz, rx, rz, die, oppDie: die * 0.45, myZ: a ? a.z : cz + rz * 0.74 };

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
    _makeDie(value, size) {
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
      mesh.quaternion.copy(this._faceUpQuat(value, Math.random() * Math.PI * 2));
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

    // Dados perdidos: apagados, sueltos sobre el paño fuera del cacho.
    _setLostDice(holder, count, size) {
      if (holder.lost.length !== count) {
        for (const d of holder.lost) holder.lostGroup.remove(d);
        holder.lost = Array.from({ length: count }, (_, i) => {
          const d = this._makeDie(1 + ((i * 3 + 2) % 6), size);
          d.userData.mesh.material = this.mats.dieLost;
          holder.lostGroup.add(d);
          return d;
        });
      }
      const offs = this._clusterOffsets(count);
      holder.lost.forEach((d, i) => {
        d.userData.mesh.scale.setScalar(size);
        d.userData.mesh.position.y = size / 2;
        d.userData.shadow.scale.setScalar(size * 1.7);
        d.position.set(offs[i][0] * size, 0, offs[i][1] * size);
      });
    }

    // Posiciones de n dados bajo un cacho, en unidades de "dado".
    _clusterOffsets(n) {
      const s = 1.18;
      const layouts = {
        1: [[0, 0]],
        2: [[-0.55, 0], [0.55, 0]],
        3: [[-0.55, 0.45], [0.55, 0.45], [0, -0.5]],
        4: [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]],
        5: [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62], [0, 0]],
        6: [[-1.1, -0.55], [0, -0.55], [1.1, -0.55], [-1.1, 0.55], [0, 0.55], [1.1, 0.55]],
      };
      return (layouts[Math.min(6, Math.max(1, n))] || []).map(([x, z]) => [x * s, z * s]);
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

      // Rivales: cacho en el ángulo de su carta, a ~60% del radio de la mesa,
      // o más adentro si alguna carta (DOM) taparía el cacho o los perdidos.
      const alive = new Set();
      const rects = snap.seats.filter((x) => x.w && x.h).map((x) => ({
        x0: x.x - x.w / 2 - 6, x1: x.x + x.w / 2 + 6, y0: x.y - x.h / 2 - 6, y1: x.y + x.h / 2 + 6,
      }));
      // Zonas fijas (no dependen de la ronda) para que los cachos no salten de lugar:
      // el cuadro central de apuesta y reveal, y la fila de mis dados.
      if (snap.center) rects.push(snap.center);
      const mineMax = (snap.myDice || []).length + (snap.myLost || 0);
      if (mineMax) {
        const cols = mineMax > 5 && this.W < this.H ? Math.ceil(mineMax / 2) : mineMax;
        const rows = Math.ceil(mineMax / cols);
        const half = (cols / 2) * L.die * 1.32;
        const [x0] = this.groundToScreen(new this.T.Vector3(-half, 0, L.myZ));
        const [x1, y1] = this.groundToScreen(new this.T.Vector3(half, 0, L.myZ + L.die * 0.6));
        const [, y0] = this.groundToScreen(new this.T.Vector3(0, L.die, L.myZ - (rows - 0.5) * L.die * 1.32));
        rects.push({ x0, x1, y0, y1 });
      }
      const probe = new this.T.Vector3();
      const covered = (x, y, z) => {
        probe.set(x, y, z);
        const [sx, sy] = this.groundToScreen(probe);
        return rects.some((c) => sx > c.x0 && sx < c.x1 && sy > c.y0 && sy < c.y1);
      };
      snap.seats.forEach((seat, idx) => {
        const hasCup = seat.diceCount > 0 || !!seat.revealed?.length;
        const lostCount = Math.max(0, Math.min(6, seat.lost || 0));
        if (!hasCup && !lostCount) return;
        alive.add(seat.pid);
        let s = this.seats.get(seat.pid);
        if (!s) { s = this._makeSeat(); this.seats.set(seat.pid, s); }

        const p = this.screenToGround(seat.x, seat.y);
        let ux = p ? p.x / L.rx : 0;
        let uz = p ? (p.z - L.cz) / L.rz : -1;
        const len = Math.hypot(ux, uz) || 1;
        ux /= len; uz /= len;
        const r = L.oppDie * 1.6;
        let tx = -uz, tz = ux;
        if (tz < 0 || (tz === 0 && tx < 0)) { tx = -tx; tz = -tz; }
        const side = r + L.oppDie * 1.9;
        // Prueba lugares cerca de su carta (más adentro o corridos por el borde) y se queda
        // con el que menos tapan las cartas, el cuadro central y mis dados.
        const k0 = snap.isSpectator ? 0.62 : 0.6;
        const angle = Math.atan2(uz, ux);
        let k = k0, best = Infinity;
        for (let tryK = k0 + 0.12; tryK > 0.37; tryK -= 0.04) {
          for (const turn of [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36]) {
            const vx = Math.cos(angle + turn), vz = Math.sin(angle + turn);
            const gx = vx * L.rx * tryK, gz = L.cz + vz * L.rz * tryK;
            const pts = [
              [gx + vx * r * 1.05, 0, gz + vz * r * 1.05],
              [gx + vx * r * 0.85, r * 1.45, gz + vz * r * 0.85],
              [gx, r * 1.45, gz], [gx, 0, gz],
              [gx + r, 0, gz], [gx - r, 0, gz],
            ];
            // Siempre se reserva el lugar de los perdidos: si dependiera de cuántos hay,
            // el cacho saltaría de sitio al perder el primero.
            const lx = gx + tx * side, lz = gz + tz * side, e = L.oppDie * 1.3;
            pts.push([lx, 0, lz], [lx + e, 0, lz], [lx - e, 0, lz]);
            const hidden = pts.filter((q) => covered(q[0], q[1], q[2])).length;
            const score = hidden * 10 + Math.abs(turn) * 4 + Math.abs(tryK - k0) * 6;
            if (score < best) { best = score; k = tryK; ux = vx; uz = vz; }
          }
        }
        s.group.position.set(ux * L.rx * k, 0, L.cz + uz * L.rz * k);
        s.out = { x: ux, z: uz };

        s.cupPivot.scale.setScalar(r);
        s.shadow.scale.setScalar(r * 2.6);
        s.cupPivot.visible = s.shadow.visible = hasCup;

        // Los perdidos van al costado del cacho (hacia el frente de la mesa),
        // porque el cacho se levanta hacia afuera y el centro es de la apuesta.
        this._setLostDice(s, lostCount, L.oppDie);
        s.lostGroup.position.set(tx * side, 0, tz * side);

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
            d.userData.mesh.scale.setScalar(L.oppDie);
            d.userData.mesh.position.y = L.oppDie / 2;
            d.userData.shadow.scale.setScalar(L.oppDie * 1.7);
          }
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
      this._setLostDice(this.myLost, myLost, L.oppDie);
      const rowHalf = mine.length ? ((mine.length - 1) / 2) * L.die * 1.32 + L.die / 2 : 0;
      this.myLost.lostGroup.position.set(mine.length ? rowHalf + L.oppDie * 2.4 : 0, 0, L.myZ);
    }

    _setSeatDice(s, values) {
      const size = this.layout.oppDie;
      s.diceKey = values.join(',');
      s.nextDice = null;
      for (const d of s.dice) s.diceGroup.remove(d);
      const offs = this._clusterOffsets(values.length);
      s.dice = values.map((v, i) => {
        const d = this._makeDie(v || 1 + ((i * 2) % 6), size);
        d.position.set(offs[i][0] * size, 0, offs[i][1] * size);
        s.diceGroup.add(d);
        return d;
      });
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
      const n = this.myDice.length;
      const gap = L.die * 1.32;
      // En vertical, 6 dados en una fila quedarían bajo las cartas vecinas: van en dos.
      const cols = n > 5 && this.W < this.H ? Math.ceil(n / 2) : n;
      this.myDice.forEach((d, i) => {
        const row = Math.floor(i / cols);
        d.position.set((i % cols - (cols - 1) / 2) * gap, 0, L.myZ - row * gap);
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
        const endQ = this._faceUpQuat(value, (Math.random() - 0.5) * 0.6);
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
      const out = s.out || { x: 0, z: -1 };
      const r = s.cupPivot.scale.x;
      // Se levanta y se inclina hacia afuera de la mesa, dejando ver los dados.
      s.cupPivot.position.set(out.x * r * 1.3 * t, r * 1.5 * Math.sin(t * Math.PI / 2), out.z * r * 1.3 * t);
      s.cupPivot.rotation.set(out.z * 0.55 * t, 0, -out.x * 0.55 * t);
      s.shadow.position.set(out.x * r * 1.3 * t, 0.003, out.z * r * 1.3 * t);
      s.diceGroup.visible = t > 0.01;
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
        if (t >= 1) tw.done?.(); else pending.push(tw);
      }
      this.tweens = pending;
      if (this.dirty || this.tweens.length) {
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
