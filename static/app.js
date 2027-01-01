'use strict';

// ══════════════════════════════════  DICE  ══════════════════════════════════
// 3×3 grid positions (row,col) where dots appear for each face value
const PIPS = {
  1: [[1,1]],
  2: [[0,2],[2,0]],
  3: [[0,2],[1,1],[2,0]],
  4: [[0,0],[0,2],[2,0],[2,2]],
  5: [[0,0],[0,2],[1,1],[2,0],[2,2]],
  6: [[0,0],[0,2],[1,0],[1,2],[2,0],[2,2]],
};

/**
 * Build a CSS die element.
 * @param {number|null} value  1-6, or null/0 for face-down
 * @param {object}      opts   { size:'sm'|'lg'|null, matchFace:number|null }
 */
function makeDie(value, opts = {}) {
  const el = document.createElement('div');
  el.className = 'die' + (opts.size ? ` die-${opts.size}` : '');

  if (!value) {
    el.classList.add('die-down');
    return el;
  }

  const layout = PIPS[value] || PIPS[1];
  const active = new Set(layout.map(([r,c]) => r*3+c));
  const isMatch = opts.matchFace != null && (value === opts.matchFace || value === 1 && opts.matchFace !== 1);
  if (value === 1) el.classList.add('die-one');
  if (isMatch) el.classList.add('die-match');

  for (let i = 0; i < 9; i++) {
    const pip = document.createElement('div');
    if (active.has(i)) {
      pip.className = 'pip' + (isMatch ? ' match' : '');
    } else {
      pip.className = 'pip empty';
    }
    el.appendChild(pip);
  }
  return el;
}

/**
 * Construye un div con dados dispuestos en filas escalonadas:
 * 5→(3,2)  4→(2,2)  3→(2,1)  2→(2)  1→(1)
 * diceOrCount: número (dado boca abajo) o array de valores (dado revelado)
 */
function buildDiceRows(diceOrCount, { size = 'sm', matchFace = null, revealed = false } = {}) {
  const isArr  = Array.isArray(diceOrCount);
  const count  = isArr ? diceOrCount.length : diceOrCount;
  const values = isArr ? diceOrCount : Array(count).fill(null);

  const wrap = document.createElement('div');
  wrap.className = 'dice-rows';

  if (count <= 2) {
    const row = document.createElement('div');
    row.className = 'dice-row-inner';
    values.forEach((val, i) => {
      const d = makeDie(val, { size, matchFace });
      if (revealed) { d.classList.add('revealed'); d.style.animationDelay = `${i * 60}ms`; }
      row.appendChild(d);
    });
    wrap.appendChild(row);
  } else {
    const top = Math.ceil(count / 2);
    [values.slice(0, top), values.slice(top)].forEach((chunk, ri) => {
      const row = document.createElement('div');
      row.className = 'dice-row-inner';
      chunk.forEach((val, ci) => {
        const d = makeDie(val, { size, matchFace });
        if (revealed) { d.classList.add('revealed'); d.style.animationDelay = `${(ri === 0 ? ci : top + ci) * 60}ms`; }
        row.appendChild(d);
      });
      wrap.appendChild(row);
    });
  }
  return wrap;
}

// Lugar de un dado perdido: siempre visible, para saber de un vistazo cuántos le quedan a cada uno.
function makeLostSlot() {
  const el = document.createElement('div');
  el.className = 'die die-sm die-lost-slot';
  el.setAttribute('aria-hidden', 'true');
  return el;
}

// Dados de una carta: los que siguen en juego (tapados, o con su valor en el reveal) y los perdidos.
function buildCardDice(dice, lostCount, { matchFace = null, revealed = false } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'player-card-dice';
  const values = Array.isArray(dice) ? dice : Array(Math.max(0, dice)).fill(null);
  values.forEach((value, i) => {
    const die = makeDie(value, { size: 'sm', matchFace });
    if (revealed) { die.classList.add('revealed'); die.style.animationDelay = `${i * 60}ms`; }
    wrap.appendChild(die);
  });
  for (let i = 0; i < lostCount; i++) wrap.appendChild(makeLostSlot());
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', `${values.length} dados en juego, ${lostCount} perdidos`);
  return wrap;
}

function animateRoll(container) {
  const dice = container.querySelectorAll('.die');
  dice.forEach((d, i) => {
    setTimeout(() => {
      d.classList.add('rolling');
      d.addEventListener('animationend', () => d.classList.remove('rolling'), { once: true });
    }, i * 80);
  });
}

// Centro en pantalla de un elemento, o null si no se está mostrando.
function visibleCenter(el) {
  const r = el?.getBoundingClientRect();
  return r && r.width && r.height ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}

// Dónde están los dados de un jugador. Con la mesa 3D los del DOM existen pero están
// ocultos y miden 0: usarlos mandaba las animaciones a la esquina de la pantalla.
function diceScreenPoint(pid, recovered = false) {
  const isMe = pid === S.playerId;
  const in3D = window.Table3D?.dicePoint(isMe ? null : pid, recovered);
  if (in3D) return in3D;
  const card = isMe ? document.getElementById('self-card')
    : document.querySelector(`.player-card[data-pid="${pid}"]`);
  return visibleCenter(card?.querySelector(isMe ? '#my-dice-row' : '.player-card-dice')) || visibleCenter(card);
}

// En el último resultado la fase ya es game_over, pero la mesa todavía lo muestra.
function isShowingResult() {
  return S.phase === 'reveal' || (S.phase === 'game_over' && document.body.classList.contains('is-revealing'));
}

// Quién perdió o recuperó un dado: el dado se mueve y su nombre queda marcado hasta la próxima ronda.
function showDieDelta(pid, delta) {
  const in3D = !!window.Table3D?.movesDice();
  const round = S.roundNum;
  setTimeout(() => {
    if (!isShowingResult() || S.roundNum !== round) return;
    // En 3D el dado que se mueve es el de la mesa.
    if (!in3D) animateDieCup(pid, delta < 0 ? 'exit' : 'enter');
    S.dieDelta[pid] = delta;
    renderDieDeltas(pid);
  }, in3D ? 900 : delta < 0 ? 400 : 750);
}

// `fresh`: el que acaba de cambiar, para que solo ese aparezca con animación.
function renderDieDeltas(fresh = null) {
  document.querySelectorAll('.die-delta').forEach(el => el.remove());
  document.querySelectorAll('.lost-die, .gained-die').forEach(el => el.classList.remove('lost-die', 'gained-die'));
  if (!isShowingResult()) return;
  for (const [pid, delta] of Object.entries(S.dieDelta)) {
    const card = pid === S.playerId ? document.getElementById('self-card')
      : document.querySelector(`.player-card[data-pid="${CSS.escape(pid)}"]`);
    if (!card) continue;
    card.classList.add(delta < 0 ? 'lost-die' : 'gained-die');
    const tag = document.createElement('span');
    tag.className = `die-delta${pid === fresh ? ' is-fresh' : ''}`;
    tag.textContent = delta < 0 ? '−1' : '+1';
    tag.setAttribute('aria-label', delta < 0 ? 'Perdió un dado' : 'Recuperó un dado');
    card.appendChild(tag);
    // Va por fuera del nombre; si ahí se sale de la mesa, por el otro lado.
    const table = document.querySelector('.game-table')?.getBoundingClientRect();
    if (table && card.getBoundingClientRect().right + 26 > table.right) tag.classList.add('at-left');
  }
}

/**
 * Anima un dado saliendo (exit) o entrando (enter) desde/hacia el punto de los dados del jugador,
 * viajando hacia/desde el centro de la mesa.
 * @param {string} pid   id del jugador
 * @param {'exit'|'enter'} type
 */
function animateDieCup(pid, type) {
  const isMe = pid === S.playerId;
  const origin = diceScreenPoint(pid, type === 'enter');
  if (!origin) return;
  const { x: cx, y: cy } = origin;

  // Centro de la mesa
  const table = document.querySelector('.game-table');
  const tableRect = table ? table.getBoundingClientRect()
    : { left: 0, top: 0, width: 1280, height: 800 };
  const tcx = tableRect.left + tableRect.width  / 2;
  const tcy = tableRect.top  + tableRect.height / 2;

  // Vector normalizado
  const dx = tcx - cx;
  const dy = tcy - cy;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;

  const travel = Math.min(dist * 0.85, 260);

  const face = Math.ceil(Math.random() * 6);
  const size = isMe ? null : 'sm';
  const die = makeDie(face, { size });

  Object.assign(die.style, {
    position:      'fixed',
    left:          `${cx}px`,
    top:           `${cy}px`,
    margin:        '0',
    zIndex:        '9999',
    pointerEvents: 'none',
    transition:    'none',
  });

  document.body.appendChild(die);

  const tx = nx * travel;
  const ty = ny * travel;

  // `f`: fracción del recorrido entre los dados del jugador (0) y el centro (1).
  const at = (f, scale, deg) =>
    `translate(calc(-50% + ${tx * f}px), calc(-50% + ${ty * f}px)) scale(${scale}) rotate(${deg}deg)`;
  const lost = type === 'exit';
  die.style.boxShadow = lost
    ? '0 0 14px rgba(192,57,43,0.85), 0 0 28px rgba(192,57,43,0.4)'
    : '0 0 16px rgba(46,204,113,0.9), 0 0 32px rgba(46,204,113,0.5)';
  // La curva va en cada tramo: sobre el total, una con rebote se pasa del último cuadro.
  const keyframes = lost ? [
    { transform: at(0, 0.6, 0),      opacity: 0,   offset: 0,    easing: 'ease-out' },
    { transform: at(0.12, 1.12, -10), opacity: 1,  offset: 0.22, easing: 'ease-in-out' },
    { transform: at(0.65, 0.8, 26),  opacity: 0.8, offset: 0.7,  easing: 'ease-in' },
    { transform: at(1, 0.3, 55),     opacity: 0,   offset: 1 },
  ] : [
    { transform: at(1, 0.3, -45),    opacity: 0,   offset: 0,    easing: 'ease-out' },
    { transform: at(0.45, 0.95, 8),  opacity: 1,   offset: 0.35, easing: 'ease-in-out' },
    { transform: at(0, 1.12, -4),    opacity: 1,   offset: 0.65, easing: 'ease-in-out' },
    { transform: at(0, 1, 0),        opacity: 1,   offset: 0.8,  easing: 'ease-in' },
    { transform: at(0, 0.7, 0),      opacity: 0,   offset: 1 },
  ];
  const options = { duration: 1100, fill: 'both' };

  const anim = die.animate(keyframes, options);
  anim.onfinish = () => die.remove();
  setTimeout(() => { if (die.parentNode) die.remove(); }, 3600); // safety
}

// ══════════════════════════════════  STATE  ═══════════════════════════════════
const S = {
  ws:             null,
  playerId:       null,
  playerName:     '',
  playerAvatar:   '🎲',
  lastMoves:      {},     // pid → {quantity, face} en esta ronda, o null si pasó
  anonId:         null,
  roomId:         '',
  hostId:         null,
  isHost:         false,
  isSpectator:    false,
  isReady:        false,
  rules:          null,

  // Game
  phase:          'lobby',
  players:        {},   // id → {id, name, dice_count, connected, ready}
  playerOrder:    [],
  myDice:         [],
  myDiceHidden:   false, // obligado: no ves tus propios dados
  obligado:       null,  // {player_id, mode, see_own} en la ronda de obligado
  obligadoDice:   {},    // póker indio: dados ajenos visibles (pid → valores)
  currentPid:     null,
  currentBid:     null,
  activePaso:     null,  // {player_id, player_name} si la acción activa es un paso
  fastForward:    false, // los bots están terminando a velocidad rápida
  hasPassed:      false, // si yo ya pasé en esta ronda
  ghostCooldown:  0,     // rondas restantes para gavilán fantasma
  ghostFailures:  0,     // fallos fantasma acumulados
  initialTotalDice: 0,   // dados totales al inicio (para ratio fantasma)
  roundNum:       0,
  totalDice:      0,
  revealDice:       {},    // pid → dice[] durante la fase de reveal
  revealBidFace:    null,  // cara apostada para resaltar coincidencias
  lastActionPlayerId: null,
  lastActionType:     null, // 'dudo' | 'calzo'
  direction:           1,   // 1 = horario, -1 = antihorario
  roundFirstPlayer:    '',
  hasFirstAction:      false,
  lastLossPlayerId:    null,
  dieDelta:            {},   // pid → −1 o +1 en el resultado que se está mostrando
  pendingStats: {
    dudoOk: 0,
    dudoFail: 0,
    calzoOk: 0,
    calzoFail: 0,
  },
  // Streaks: dudo/calzo correctos consecutivos
  streaks: {},        // pid → current streak count
  bestStreaks: {},     // pid → best streak this game

  // UI bid inputs
  bidQty:         null,
  bidFace:        null,

  // Reconnect
  manualClose:    false,
  reconnectTimer: null,
  reconnectAttempt: 0,
  pendingKickTargetId: null,
  pendingKickTargetName: '',
  gameOverTimer: null,
  spectatorCount: 0,
  maxPlayers: 6,                 // lo confirma el servidor al conectar
  challengeGuardMs: 500,         // ms tras apuesta/paso (evita accion accidental)
  challengeConsecutiveMs: 300,   // ms tras dudo/calzo (limita consecutivos)
  _lastChallengeAt: 0,           // timestamp del último bid/paso
  _lastDudoAt: 0,                // timestamp del último dudo/calzo
};

// Después del último valor se sigue reintentando a ese ritmo: el servidor guarda el
// asiento varios minutos, así que rendirse antes solo hace perder la partida.
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15000];
const JOIN_TIMEOUT_MS = 10000;
const BASE_TITLE = document.title || 'Dudo';
const TURN_ALERT_TITLE = '⚡ ¡TU TURNO! — Dudo';
const TURN_IDLE_TITLE = 'Dudo';

let titleBlinkTimer = null;
let titleBlinkState = false;
let notificationPrompted = false;
let turnCountdownTimer = null;
let _activeNotification = null;
let turnCountdownDeadline = 0;
let _challengeCooldownTimer = null;

const NOTIF_PREF_STORAGE_KEY = 'dudoNotifPref';

function loadNotificationPref() {
  try { return localStorage.getItem(NOTIF_PREF_STORAGE_KEY) || ''; } catch (_) { return ''; }
}

function saveNotificationPref(value) {
  try { localStorage.setItem(NOTIF_PREF_STORAGE_KEY, value); } catch (_) {}
}

async function requestTurnNotificationPermission() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch (_) {}
  }
  updateNotificationButton();
}

function updateNotificationButton() {
  const btn = document.getElementById('btn-notif');
  if (!btn) return;
  if (!('Notification' in window)) {
    btn.style.display = 'none';
    return;
  }
  const pref = loadNotificationPref();
  const show = Notification.permission !== 'granted' && (pref === 'rejected' || Notification.permission === 'denied');
  btn.style.display = show ? 'inline-flex' : 'none';
}

function openNotificationModal() {
  if (!('Notification' in window)) return;
  const modal = document.getElementById('notif-modal');
  if (modal) modal.style.display = 'flex';
}

function closeNotificationModal() {
  const modal = document.getElementById('notif-modal');
  if (modal) modal.style.display = 'none';
}

function acceptNotificationPrompt() {
  saveNotificationPref('accepted');
  closeNotificationModal();
  requestTurnNotificationPermission();
}

function rejectNotificationPrompt() {
  saveNotificationPref('rejected');
  closeNotificationModal();
  updateNotificationButton();
}

function maybeShowNotificationIntro() {
  if (notificationPrompted) return;
  notificationPrompted = true;
  if (!('Notification' in window)) return;
  if (Notification.permission === 'granted') return;
  const pref = loadNotificationPref();
  if (pref === 'accepted') {
    requestTurnNotificationPermission();
    return;
  }
  if (pref === 'rejected') {
    updateNotificationButton();
    return;
  }
  openNotificationModal();
}

function startTurnTitleBlink() {
  if (titleBlinkTimer) return;
  titleBlinkState = false;
  titleBlinkTimer = setInterval(() => {
    titleBlinkState = !titleBlinkState;
    document.title = titleBlinkState ? TURN_ALERT_TITLE : TURN_IDLE_TITLE;
  }, 700);
}

function stopTurnTitleBlink() {
  if (titleBlinkTimer) {
    clearInterval(titleBlinkTimer);
    titleBlinkTimer = null;
  }
  document.title = BASE_TITLE;
}

function notifyTurnIfHidden() {
  if (!document.hidden) {
    stopTurnTitleBlink();
    return;
  }
  startTurnTitleBlink();
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    if (_activeNotification) { _activeNotification.close(); }
    const n = new Notification('¡Tu turno en Dudo!', { icon: '/static/favicon.svg' });
    n.onclick = () => { window.focus(); n.close(); _activeNotification = null; };
    _activeNotification = n;
  } catch (_) {}
}

const DEFAULT_RULES = {
  elimination_mode: 'winner',
  allow_gavilan: true,
  calzo_recovers_on_turn: false,
  turn_timeout_seconds: 0,
  allow_throwable_emojis: true,
  bot_chat_enabled: true,
  allow_ghost_gavilan: true,
  obligado_modes: ['ciego', 'indio'],
  initial_dice: 5,
};

// Modalidades de obligado: id del servidor → nombre visible
const OBLIGADO_MODE_NAMES = { ciego: 'Nadie ve', indio: 'Póker indio' };

// Fuente de verdad: /static/face_names.json (compartido con el servidor)
// Índice 0 = cara 1 (As), índice 5 = cara 6 (Cena)
let FACE_NAMES = [];
fetch('/static/face_names.json')
  .then(r => r.json())
  .then(data => { FACE_NAMES = data; })
  .catch(() => {});

// ══════════════════════════════════  LEVELS  ══════════════════════════════════
// Fuente de verdad: /static/avatars.json (compartido con el servidor)
let AVATAR_LEVEL_MAP = [];
let AVATAR_OPTIONS = [];

const _avatarsReady = fetch('/static/avatars.json')
  .then(r => r.json())
  .then(data => {
    AVATAR_LEVEL_MAP = data;
    AVATAR_OPTIONS = data.map(e => e.emoji);
  })
  .catch(() => {
    AVATAR_LEVEL_MAP = [{ emoji: '🎲', level: 1 }];
    AVATAR_OPTIONS = ['🎲'];
  });

// Fuente de verdad: /static/levels.json (compartido con el backend, game/config.py)
// Umbrales de XP por nivel (índice = nivel - 1). Nivel 1 empieza en 0 XP.
let LEVEL_XP_THRESHOLDS = [0, 50, 120, 210, 320, 450, 600, 780, 990, 1230]; // fallback mientras carga/si falla
let MAX_LEVEL = LEVEL_XP_THRESHOLDS.length;

fetch('/static/levels.json')
  .then(r => r.json())
  .then(data => {
    if (Array.isArray(data) && data.length > 0) {
      LEVEL_XP_THRESHOLDS = data;
      MAX_LEVEL = LEVEL_XP_THRESHOLDS.length;
    }
  })
  .catch(() => { /* se queda con el fallback */ });

const LEVEL_STORAGE_KEY = 'dudoLevel';

const EMPTY_LEVEL_DATA = { xp: 0, level: 1 };

function loadLevelData() {
  try {
    const raw = localStorage.getItem(LEVEL_STORAGE_KEY);
    return raw ? { ...EMPTY_LEVEL_DATA, ...JSON.parse(raw) } : { ...EMPTY_LEVEL_DATA };
  } catch (_) { return { ...EMPTY_LEVEL_DATA }; }
}

function saveLevelData(data) {
  try { localStorage.setItem(LEVEL_STORAGE_KEY, JSON.stringify(data)); } catch (_) {}
}

// Estilo de cada persona (looks.js). Su cacho y sus dados los ve toda la mesa; la mesa, solo ella.
// Juegos listos para partir de uno: /static/dice-sets.json (compartido con el servidor)
let DICE_SETS = [];
const _diceSetsReady = Promise.all([
  Looks.ready,
  fetch('/static/dice-sets.json').then(r => r.json()).then(data => { DICE_SETS = data; }),
]).catch(() => { /* queda el estilo clásico */ });
const FELTS = [
  { id: 'verde', name: 'Verde', color: '#226b40' }, { id: 'azul', name: 'Azul', color: '#22557c' },
  { id: 'grafito', name: 'Grafito', color: '#444b51' }, { id: 'morado', name: 'Morado', color: '#513774' },
  { id: 'vino', name: 'Vino', color: '#7a2638' }, { id: 'arena', name: 'Arena', color: '#8a6f45' },
];
const LOOK_KEY = 'dudo_look';

function presetLook(id) {
  const set = DICE_SETS.find(s => s.id === id);
  if (!set || id === 'clasico') return Looks.normalize({});
  return Looks.normalize({ die: { color: set.die[1], pip: set.pip }, cup: { color: set.cup[0] } });
}

function myLook() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOOK_KEY));
    if (saved) return Looks.normalize(saved);
    // Lo que se había elegido antes de que todo fuera personalizable.
    const look = presetLook(localStorage.getItem('dudo_dice_set'));
    const felt = FELTS.find(f => f.id === localStorage.getItem('dudo_felt'));
    if (felt) look.table.color = felt.color;
    return look;
  } catch { return Looks.normalize({}); }
}

// Lo que viaja al servidor: la mesa es solo mía.
const publicLook = () => { const { die, cup } = myLook(); return { die, cup }; };

function saveLook(look) {
  try { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); } catch { /* sin almacenamiento */ }
  applyTableLook();
  if (S.roomId && S.playerId && !S.isSpectator) send({ type: 'dice_set', look: publicLook() });
}

// Estilo de alguien de la sala.
function lookOf(pid) {
  const p = S.players[pid];
  return p?.look ? Looks.normalize(p.look) : presetLook(p?.dice_set);
}

function applyTableLook() {
  const { table } = myLook();
  window.Table3D?.setTable(table);
  // La mesa 2D: mismos colores y pegatinas.
  const el = document.querySelector('.game-table');
  if (!el) return;
  const custom = table.color !== Looks.DEFAULTS.table.color;
  Looks.feltColors(table.color).forEach((c, i) => {
    if (custom) el.style.setProperty(`--table-${i}`, c); else el.style.removeProperty(`--table-${i}`);
  });
  let layer = el.querySelector('.table-stickers');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'table-stickers';
    layer.setAttribute('aria-hidden', 'true');
    el.prepend(layer);
  }
  layer.replaceChildren(...table.stickers.map(st => {
    const i = document.createElement('i');
    i.textContent = st.e;
    i.style.cssText = `left:${50 + st.x * 38}%;top:${47 + st.y * 36}%;--s:${st.s};--r:${st.r}deg`;
    return i;
  }));
}

function onPlayerDiceSet(msg) {
  const p = S.players[msg.player_id];
  if (!p) return;
  p.dice_set = msg.dice_set;
  p.look = msg.look;
  if (S.phase === 'lobby') return renderLobbyPlayers();
  if (S.phase !== 'playing' && S.phase !== 'reveal') return;
  if (msg.player_id === S.playerId) renderMyDice();
  renderOtherPlayers();
}

function xpToLevel(xp) {
  let level = 1;
  for (let i = LEVEL_XP_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= LEVEL_XP_THRESHOLDS[i]) { level = i + 1; break; }
  }
  return Math.min(level, MAX_LEVEL);
}

function xpForNextLevel(level) {
  if (level >= MAX_LEVEL) return null;
  return LEVEL_XP_THRESHOLDS[level]; // index = level (next level threshold)
}

function isAvatarUnlocked(emoji) {
  const entry = AVATAR_LEVEL_MAP.find(e => e.emoji === emoji);
  if (!entry) return false;
  const { level } = loadLevelData();
  return level >= entry.level;
}

/**
 * Add XP immediately and persist it. Returns { xpGained, oldLevel, newLevel, newXp, unlockedEmojis }.
 * Safe to call multiple times during a game — each call commits to localStorage right away.
 */
function addXp(amount) {
  if (amount === 0) return null;
  const data = loadLevelData();
  const oldLevel = data.level;
  const newXp = data.xp + amount;
  const newLevel = xpToLevel(newXp);
  saveLevelData({ xp: newXp, level: newLevel });
  const unlockedEmojis = AVATAR_LEVEL_MAP
    .filter(e => e.level > oldLevel && e.level <= newLevel)
    .map(e => e.emoji);
  return { xpGained: amount, oldLevel, newLevel, newXp, unlockedEmojis };
}

/**
 * Called on reveal: award XP for dudo/calzo outcome immediately.
 * Always grants at least 1 XP — actions that fail give less, never negative.
 *   dudo/calzo correcto: +5 XP
 *   dudo/calzo fallado:  +1 XP
 */
function awardActionXp(action, success) {
  const xp = success ? 5 : 1;
  return addXp(xp);
}

/**
 * Called on new_round: award a small XP bonus for surviving the round.
 */
function awardRoundXp() {
  return addXp(1);
}

/**
 * Called on game_over: award base XP + win bonus.
 * Action XP was already saved during reveals, so we only add the game-completion portion.
 * Returns { xpGained, oldLevel, newLevel, newXp, unlockedEmojis }.
 */
function awardGameOverXp({ won }) {
  let xp = 10; // base for finishing a game
  if (won) xp += 20;
  return addXp(xp);
}

function renderLevelBadge() {
  const badge = document.getElementById('level-badge');
  if (!badge) return;
  const { level, xp } = loadLevelData();
  const nextThreshold = xpForNextLevel(level);
  const prevThreshold = LEVEL_XP_THRESHOLDS[level - 1] || 0;
  let progressHtml = '';
  if (nextThreshold !== null) {
    const range = nextThreshold - prevThreshold;
    const progress = xp - prevThreshold;
    const pct = Math.min(100, Math.round((progress / range) * 100));
    progressHtml = `
      <div class="level-xp-bar-wrap" title="${xp} XP · siguiente nivel en ${nextThreshold} XP">
        <div class="level-xp-bar" style="width:${pct}%"></div>
      </div>
      <span class="level-xp-text">${xp} / ${nextThreshold} XP</span>`;
  } else {
    progressHtml = `<span class="level-xp-text">${xp} XP · ¡Nivel máximo!</span>`;
  }
  badge.innerHTML = `<span class="level-num">Nv. ${level}</span>${progressHtml}`;
}

// ─────────────────────────────────────────────────────────────────────────────
const AVATAR_VISIBLE_LIMIT = 8;
let avatarPickerExpanded = false;
let renameAvatarPickerExpanded = false;
let renameSelectedAvatar = '🎲';

function orderedAvatars(selected) {
  const picked = AVATAR_OPTIONS.includes(selected) ? selected : '🎲';
  return [picked, ...AVATAR_OPTIONS.filter(a => a !== picked)];
}

function persistLobbyIdentity(name) {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
      ...loadSession(),
      name,
      avatar: S.playerAvatar || '🎲',
    }));
  } catch (_) {}
}

function selectAvatar(avatar) {
  if (!AVATAR_OPTIONS.includes(avatar)) return;
  if (!isAvatarUnlocked(avatar)) return; // locked avatars can't be selected
  S.playerAvatar = avatar;
  const name = document.getElementById('inp-name')?.value?.trim() || S.playerName || '';
  persistLobbyIdentity(name);
  renderAvatarPicker();
}

function toggleAvatarPicker() {
  avatarPickerExpanded = !avatarPickerExpanded;
  renderAvatarPicker();
}

function renderAvatarPicker() {
  const row = document.getElementById('avatar-picker');
  const toggle = document.getElementById('btn-avatar-toggle');
  if (!row || !toggle) return;

  row.innerHTML = '';
  row.scrollLeft = 0;
  const ordered = orderedAvatars(S.playerAvatar);
  ordered.forEach((avatar, idx) => {
    const unlocked = isAvatarUnlocked(avatar);
    const entry = AVATAR_LEVEL_MAP.find(e => e.emoji === avatar);
    const btn = document.createElement('button');
    btn.type = 'button';
    let cls = 'avatar-chip';
    if (avatar === S.playerAvatar) cls += ' selected';
    if (!unlocked) cls += ' locked';
    if (!avatarPickerExpanded && idx >= AVATAR_VISIBLE_LIMIT) cls += ' hidden-chip';
    btn.className = cls;
    if (unlocked) {
      btn.textContent = avatar;
      btn.setAttribute('aria-label', `Seleccionar avatar ${avatar}`);
      btn.onclick = () => selectAvatar(avatar);
    } else {
      btn.innerHTML = `<span class="avatar-locked-emoji">${avatar}</span><span class="avatar-lock-icon">🔒</span>`;
      btn.setAttribute('aria-label', `Avatar ${avatar} bloqueado hasta nivel ${entry ? entry.level : '?'}`);
      btn.title = `Se desbloquea en nivel ${entry ? entry.level : '?'}`;
      btn.disabled = true;
    }
    row.appendChild(btn);
  });

  row.classList.toggle('expanded', avatarPickerExpanded);
  toggle.textContent = avatarPickerExpanded ? 'Contraer' : 'Ver todos';
}

function openRenameModal() {
  const p = S.players[S.playerId];
  if (!p) return;
  renameSelectedAvatar = p.avatar || '🎲';
  renameAvatarPickerExpanded = false;
  const inp = document.getElementById('rename-inp-name');
  if (inp) inp.value = p.name || '';
  renderRenameAvatarPicker();
  const modal = document.getElementById('rename-modal');
  if (modal) modal.style.display = 'flex';
}

function closeRenameModal() {
  const modal = document.getElementById('rename-modal');
  if (modal) modal.style.display = 'none';
}

function renderRenameAvatarPicker() {
  const row = document.getElementById('rename-avatar-picker');
  const toggle = document.getElementById('rename-btn-avatar-toggle');
  if (!row || !toggle) return;
  row.innerHTML = '';
  row.scrollLeft = 0;
  const ordered = orderedAvatars(renameSelectedAvatar);
  ordered.forEach((avatar, idx) => {
    const unlocked = isAvatarUnlocked(avatar);
    const entry = AVATAR_LEVEL_MAP.find(e => e.emoji === avatar);
    const btn = document.createElement('button');
    btn.type = 'button';
    let cls = 'avatar-chip';
    if (avatar === renameSelectedAvatar) cls += ' selected';
    if (!unlocked) cls += ' locked';
    if (!renameAvatarPickerExpanded && idx >= AVATAR_VISIBLE_LIMIT) cls += ' hidden-chip';
    btn.className = cls;
    if (unlocked) {
      btn.textContent = avatar;
      btn.setAttribute('aria-label', `Seleccionar avatar ${avatar}`);
      btn.onclick = () => selectRenameAvatar(avatar);
    } else {
      btn.innerHTML = `<span class="avatar-locked-emoji">${avatar}</span><span class="avatar-lock-icon">🔒</span>`;
      btn.setAttribute('aria-label', `Avatar ${avatar} bloqueado hasta nivel ${entry ? entry.level : '?'}`);
      btn.title = `Se desbloquea en nivel ${entry ? entry.level : '?'}`;
      btn.disabled = true;
    }
    row.appendChild(btn);
  });
  row.classList.toggle('expanded', renameAvatarPickerExpanded);
  toggle.textContent = renameAvatarPickerExpanded ? 'Contraer' : 'Ver todos';
}

function toggleRenameAvatarPicker() {
  renameAvatarPickerExpanded = !renameAvatarPickerExpanded;
  renderRenameAvatarPicker();
}

function selectRenameAvatar(avatar) {
  if (!AVATAR_OPTIONS.includes(avatar)) return;
  if (!isAvatarUnlocked(avatar)) return;
  renameSelectedAvatar = avatar;
  renderRenameAvatarPicker();
}

function submitRename() {
  const inp = document.getElementById('rename-inp-name');
  const name = (inp?.value || '').trim();
  if (!name) { inp?.focus(); return; }
  send({ type: 'rename', name, avatar: renameSelectedAvatar });
  S.playerName = name;
  S.playerAvatar = renameSelectedAvatar;
  persistLobbyIdentity(name);
  closeRenameModal();
}

// ══════════════════════════════  LOGROS  ══════════════════════════════════════

const ACHIEVEMENTS_STORAGE_KEY = 'dudoAchievements';

const ACHIEVEMENTS_CATALOG = [
  { id: 'first_dudo',      emoji: '🎯', name: 'Primer dudo',        desc: 'Acertar un dudo por primera vez.' },
  { id: 'first_calzo',     emoji: '🔒', name: 'Calzo perfecto',     desc: 'Acertar un calzo por primera vez.' },
  { id: 'survivor',        emoji: '🏃', name: 'Sobreviviente',      desc: 'Ganar una partida sin perder ningún dado.' },
  { id: 'streak5',         emoji: '🔥', name: 'En llamas',          desc: 'Alcanzar una racha de 5 dudo/calzo correctos consecutivos.' },
  { id: 'veteran',         emoji: '🎲', name: 'Veterano',           desc: 'Jugar 10 partidas.' },
  { id: 'champion',        emoji: '🏆', name: 'Campeón',            desc: 'Ganar 5 partidas.' },
  { id: 'gavilan_win',     emoji: '🦅', name: 'Gavilán certero',    desc: 'Gavilán exitoso (dudo fuera de turno correcto).' },
  { id: 'last_die_win',    emoji: '💀', name: 'Al filo',            desc: 'Ganar una partida con un solo dado.' },
  { id: 'three_dudos',     emoji: '⚡', name: 'Certero',            desc: 'Acertar 3 dudos en una misma partida.' },
  { id: 'calzo_one_die',   emoji: '🧊', name: 'Imperturbable',      desc: 'Calzo exitoso teniendo solo 1 dado.' },
  { id: 'lucky',           emoji: '🍀', name: 'Con estrella',       desc: 'Terminar una partida con la mejor suerte de la mesa.' },
  // Logros vs bots
  { id: 'beat_bot_easy',      emoji: '🤖', name: 'Debut digital',       desc: 'Ganar una partida contra el bot fácil.' },
  { id: 'beat_bot_medium',    emoji: '🎮', name: 'Jugador de verdad',    desc: 'Ganar una partida contra el bot medio.' },
  { id: 'beat_bot_hard',      emoji: '💪', name: 'Domador de bots',      desc: 'Ganar una partida contra el bot difícil.' },
  { id: 'beat_bot_expert', emoji: '🧠', name: 'Maestro del dudo',     desc: 'Ganar una partida contra el bot experto.' },
  { id: 'beat_5_expert',   emoji: '👑', name: 'Rey de las máquinas',  desc: 'Ganar una partida contra 5 bots en nivel experto.' },
  { id: 'gavilan_vs_expert',  emoji: '🦅', name: 'Gavilán experto',      desc: 'Gavilán exitoso contra un bot experto.' },
];

function loadAchievements() {
  try {
    const raw = localStorage.getItem(ACHIEVEMENTS_STORAGE_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch (_) { return new Set(); }
}

function saveAchievements(set) {
  try { localStorage.setItem(ACHIEVEMENTS_STORAGE_KEY, JSON.stringify([...set])); } catch (_) {}
}

function unlockAchievement(id) {
  const unlocked = loadAchievements();
  if (unlocked.has(id)) return; // ya desbloqueado
  unlocked.add(id);
  saveAchievements(unlocked);
  const def = ACHIEVEMENTS_CATALOG.find(a => a.id === id);
  if (def) showToast(`${def.emoji} Logro desbloqueado: ${def.name}`);
}

function checkAchievements(context) {
  // context: { action, isGavilan, dudoSuccess, calzoSuccess, myDiceCount,
  //            isGameOver, won, noDiceLost, dudoOkThisGame, stats,
  //            bidPlayerDifficulty, botOpponentDifficulties }
  if (context.dudoSuccess)                         unlockAchievement('first_dudo');
  if (context.calzoSuccess)                         unlockAchievement('first_calzo');
  if (context.calzoSuccess && context.myDiceCount === 1) unlockAchievement('calzo_one_die');
  if (context.isGavilan && context.dudoSuccess)     unlockAchievement('gavilan_win');
  if (context.isGavilan && context.dudoSuccess && context.bidPlayerDifficulty === 'expert')
                                                    unlockAchievement('gavilan_vs_expert');
  if (context.dudoOkThisGame >= 3)                  unlockAchievement('three_dudos');
  if ((S.streaks[S.playerId] || 0) >= 5)            unlockAchievement('streak5');
  if (context.isGameOver) {
    const stats = context.stats || loadStats();
    if (stats.gamesPlayed >= 10)                    unlockAchievement('veteran');
    if (context.won) {
      if (stats.gamesWon >= 5)                      unlockAchievement('champion');
      if (context.noDiceLost)                       unlockAchievement('survivor');
      if (context.myDiceCount === 1)                unlockAchievement('last_die_win');
      const diffs = context.botOpponentDifficulties || [];
      if (diffs.includes('easy'))                   unlockAchievement('beat_bot_easy');
      if (diffs.includes('medium'))                 unlockAchievement('beat_bot_medium');
      if (diffs.includes('hard'))                   unlockAchievement('beat_bot_hard');
      if (diffs.includes('expert'))              unlockAchievement('beat_bot_expert');
      if (diffs.length >= 5 && diffs.every(d => d === 'expert'))
                                                    unlockAchievement('beat_5_expert');
    }
  }
}

function renderAchievementsModal() {
  const body = document.getElementById('achievements-body');
  if (!body) return;
  const unlocked = loadAchievements();
  body.innerHTML = '';
  for (const a of ACHIEVEMENTS_CATALOG) {
    const div = document.createElement('div');
    const isUnlocked = unlocked.has(a.id);
    div.className = 'achievement-row' + (isUnlocked ? ' achievement-row--unlocked' : '');
    div.innerHTML = `<span class="ach-emoji">${isUnlocked ? a.emoji : '🔒'}</span><div class="ach-info"><span class="ach-name">${a.name}</span><span class="ach-desc">${a.desc}</span></div>`;
    body.appendChild(div);
  }
}

function openAchievementsModal() {
  renderAchievementsModal();
  const modal = document.getElementById('achievements-modal');
  if (modal) modal.style.display = 'flex';
}

function closeAchievementsModal() {
  const modal = document.getElementById('achievements-modal');
  if (modal) modal.style.display = 'none';
}
const AUDIO_STORAGE_KEY    = 'dudoMuted';
const AUDIO_VOLUME_KEY     = 'dudoVolume';
const RULES_STORAGE_KEY    = 'dudoRules';
const RULES_STORAGE_VERSION = 2;
const STATS_STORAGE_KEY    = 'dudoStats';
const GAME_LOG_STORAGE_KEY = 'dudoGameLog_v1';
const ANON_ID_KEY       = 'dudoAnonId';
// LEVEL_STORAGE_KEY is defined above in the LEVELS section

const EMPTY_STATS = {
  gamesPlayed: 0,
  gamesWon: 0,
  roundsPlayed: 0,
  dudoOk: 0,
  dudoFail: 0,
  calzoOk: 0,
  calzoFail: 0,
};

function saveRulesToStorage(rules) {
  try { localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify({ ...rules, v: RULES_STORAGE_VERSION })); } catch (_) {}
}

// `room`: reglas que ya tiene la sala, para lo que no esté guardado.
function loadRulesFromStorage(room) {
  try {
    const saved = JSON.parse(localStorage.getItem(RULES_STORAGE_KEY));
    if (!saved) return null;
    // Hasta la v1 se guardaba «sin fantasma» aunque nadie lo hubiera elegido: manda la sala.
    if (!saved.v) delete saved.allow_ghost_gavilan;
    return normalizeRules({ ...room, ...saved });
  } catch (_) { return null; }
}

// ── Sesión de sala ─────────────────────────────────────────────────────────────
const SESSION_STORAGE_KEY = 'dudoSession';

function saveSession() {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
      room: S.roomId,
      name: S.playerName,
      avatar: S.playerAvatar,
      playerId: S.playerId,
    }));
  } catch (_) {}
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

function clearSession() {
  try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
  setTabRoom(null);
}

// Sala abierta en esta pestaña: sobrevive a una recarga, pero no a cerrar la pestaña.
const TAB_ROOM_KEY = 'dudoTabRoom';

function setTabRoom(room) {
  try {
    if (room) sessionStorage.setItem(TAB_ROOM_KEY, room);
    else sessionStorage.removeItem(TAB_ROOM_KEY);
  } catch (_) {}
}

function getTabRoom() {
  try { return sessionStorage.getItem(TAB_ROOM_KEY); } catch (_) { return null; }
}

/**
 * Retorna un ID anónimo persistente en sessionStorage para identificar
 * al jugador humano entre partidas (sin requerir registro).
 * El ID se genera una sola vez y se guarda en localStorage.
 */
function getOrCreateAnonId() {
  try {
    let id = localStorage.getItem(ANON_ID_KEY);
    if (!id) {
      // Genera un UUID v4 simplificado
      id = 'anon-' + ([1e7]+-1e3+-4e3+-8e3+-1e11).toString()
        .replace(/[018]/g, c =>
          (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
        );
      localStorage.setItem(ANON_ID_KEY, id);
    }
    return id;
  } catch (_) {
    return null;
  }
}

/**
 * Fetch persistent stats from the server and merge them into localStorage,
 * always preferring the server's values (they are the authoritative source).
 * Called once after joining a room.
 */
async function syncStatsFromServer() {
  const anonId = getOrCreateAnonId();
  if (!anonId) return;
  try {
    const res = await fetch(`/api/player/${encodeURIComponent(anonId)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.found) return;

    // Merge level / XP (server wins)
    const levelData = loadLevelData();
    if (data.xp > levelData.xp) {
      saveLevelData({ xp: data.xp, level: xpToLevel(data.xp) });
      renderLevelBadge();
      renderAvatarPicker();
    }

    // Merge game stats (server wins for games_played / games_won;
    // keep local counters for per-session detail that server doesn't track yet)
    const stats = loadStats();
    let changed = false;
    if (data.games_played > stats.gamesPlayed) { stats.gamesPlayed = data.games_played; changed = true; }
    if (data.games_won   > stats.gamesWon)    { stats.gamesWon    = data.games_won;    changed = true; }
    if (changed) saveStats(stats);
  } catch (_) {
    // Network or parse error — silently ignore, local data stays
  }
}

function loadStats() {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    return raw ? { ...EMPTY_STATS, ...JSON.parse(raw) } : { ...EMPTY_STATS };
  } catch (_) {
    return { ...EMPTY_STATS };
  }
}

function saveStats(stats) {
  try { localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats)); } catch (_) {}
}

function ratio(ok, fail) {
  const total = ok + fail;
  if (!total) return '0%';
  return `${Math.round((ok / total) * 100)}%`;
}

function renderStatsModal() {
  const body = document.getElementById('stats-table-body');
  if (!body) return;
  const s = loadStats();
  const rate = (ok, fail) => ok + fail ? `${ok} de ${ok + fail} (${ratio(ok, fail)})` : '—';
  const rows = [
    ['Partidas ganadas', rate(s.gamesWon, Math.max(0, s.gamesPlayed - s.gamesWon))],
    ['Dudos acertados', rate(s.dudoOk, s.dudoFail)],
    ['Calzos acertados', rate(s.calzoOk, s.calzoFail)],
    ['Rondas jugadas', String(s.roundsPlayed)],
  ];
  body.replaceChildren(...rows.map(([label, value]) => {
    const tr = document.createElement('tr');
    for (const text of [label, value]) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.appendChild(td);
    }
    return tr;
  }));
}

// Los calcula y guarda el servidor (game/highlights.py, RECORD_KINDS).
const RECORDS = {
  bluff:   ['🎭', 'Mayor mentira sobrevivida'],
  dudo:    ['🦸', 'Dudo más heroico'],
  calzo:   ['🎯', 'Calzo más improbable'],
  streak:  ['🔥', 'Mejor racha'],
  taken:   ['⚔️', 'Más dados quitados'],
  fastest: ['⚡', 'Victoria más rápida'],
  ghost:   ['👻', 'Regreso más largo'],
  luck:    ['🍀', 'Partida con más suerte'],
};

function recordItem({ kind, detail, date }) {
  const [emoji, title] = RECORDS[kind];
  const li = document.createElement('li');
  li.className = 'record';
  const add = (parent, tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    parent.appendChild(el);
    return el;
  };
  add(li, 'span', 'record-emoji', emoji).setAttribute('aria-hidden', 'true');
  const body = document.createElement('div');
  add(body, 'strong', 'record-title', title);
  add(body, 'span', 'record-detail', detail);
  li.appendChild(body);
  if (date) {
    const [y, m, d] = date.split('-').map(Number);
    add(li, 'span', 'record-date', new Date(y, m - 1, d).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }));
  }
  return li;
}

async function renderRecords() {
  const list = document.getElementById('records-list');
  const note = document.getElementById('records-note');
  if (!list || !note) return;
  const show = (text, items = []) => {
    note.textContent = text;
    note.style.display = text ? '' : 'none';
    list.replaceChildren(...items);
  };
  show('Cargando…');
  try {
    const res = await fetch(`/api/player/${encodeURIComponent(getOrCreateAnonId() || '')}`);
    if (!res.ok) throw new Error(res.status);
    const saved = (await res.json()).records || {};
    const items = Object.keys(RECORDS).filter(k => saved[k]).map(k => recordItem({ kind: k, ...saved[k] }));
    show(items.length ? '' : 'Termina una partida y aquí quedarán tus mejores jugadas.', items);
  } catch (_) {
    show('No se pudieron cargar tus récords. Intenta más tarde.');
  }
}

function openStatsModal() {
  renderStatsModal();
  renderRecords();
  const modal = document.getElementById('stats-modal');
  if (modal) modal.style.display = 'flex';
}

function closeStatsModal() {
  const modal = document.getElementById('stats-modal');
  if (modal) modal.style.display = 'none';
}
const AudioState = {
  ctx: null,
  masterGain: null,
  muted: localStorage.getItem(AUDIO_STORAGE_KEY) === '1',
  volume: parseFloat(localStorage.getItem(AUDIO_VOLUME_KEY) ?? '0.7'),
};

const VOICE_CMDS = {
  dudo: ['dudo', 'digo', 'judi', 'gudo', 'boda', 'duo'], // fuzzy 1 cubre duro/juro/judo
  calzo: ['calzo', 'falso'],                       // fuzzy 1 cubre calso/calce/kalso
  paso: ['paso'],                         // fuzzy 1 cubre pazo/baso
};

const VOICE_NUMS = {
  'un': 1, 'una': 1, 'uno': 1,
  'unas': 1, 'unos': 1, 'muy': 1,
  'dos': 2, 'do': 2,
  'tres': 3, 'tre': 3,
  'cuatro': 4, 'cuatr': 4, 'cuato': 4,
  'cinco': 5, 'sinc': 5, 'cinq': 5, 'zinco': 5,
  'seis': 6, 'sei': 6, 'sey': 6, 'seix': 6, 'soy': 6,
  'siete': 7, 'siet': 7,
  'ocho': 8, 'och': 8,
  'nueve': 9, 'nuev': 9,
  'diez': 10, 'dies': 10,
};

const VOICE_FACES = {
  1: [
    'as', 'ases', 'has', 'hases', 'aces',
    'ase', 'ace', 'az',
    'taza', 'tazas',
  ],
  2: [
    'tonto', 'tontos', 'tonta', 'tontas', 'tanto', 'tantos',
  ],
  3: [
    'tren', 'trenes', 'trens',
  ],
  4: [
    'cuadra', 'cuadras', 'cuadro', 'cuadros',
    'cuadrada', 'cuadradas',
    'cuarta', 'cuartas', 'cuarto', 'cuartos',
    'cuata',
  ],
  5: [
    'quina', 'quinas', 'kina', 'kinas', 'quino', 'quinos',
    'quinta', 'quintas', 'quinto', 'quintos',
    'kinta',
    'kg', 'kilos', 'esquina', 'esquinas',
  ],
  6: [
    'cena', 'cenas', 'sena', 'senas', 'scena', 'siena', 'zena',
    'sexta', 'sextas', 'sexto', 'sextos',
    'sesta', 'sestas', 'cesta', 'cestas', 'escena', 'escenas',
  ],
};

const _SPEECH_SUPPORTED = !!(window.SpeechRecognition || window.webkitSpeechRecognition);

const VOICE_STORAGE_KEY = 'dudoVoice';

function loadVoicePref() {
  try {
    const v = localStorage.getItem(VOICE_STORAGE_KEY);
    return v === '1';
  } catch (_) { return false; }
}

function saveVoicePref(val) {
  try { localStorage.setItem(VOICE_STORAGE_KEY, val ? '1' : '0'); } catch (_) {}
}

const VoiceState = {
  recognition: null,
  active: loadVoicePref(),
  isListening: false,
  _micGranted: false,
  _finalTimeout: null,
};

function ensureAudioCtx() {
  if (AudioState.ctx) return AudioState.ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  AudioState.ctx = new AC();
  AudioState.masterGain = AudioState.ctx.createGain();
  AudioState.masterGain.gain.value = AudioState.muted ? 0 : AudioState.volume;
  AudioState.masterGain.connect(AudioState.ctx.destination);
  return AudioState.ctx;
}

function unlockAudio() {
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function playTone(freq, duration = 0.08, opts = {}) {
  if (AudioState.muted) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;

  const when = ctx.currentTime + (opts.delay || 0);
  const gain = ctx.createGain();
  const osc = ctx.createOscillator();

  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(freq, when);

  const volume = opts.volume ?? 0.05;
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(volume, when + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);

  osc.connect(gain);
  const pan = opts.pan ?? 0;
  const dest = AudioState.masterGain || ctx.destination;
  if (pan !== 0 && ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    gain.connect(panner);
    panner.connect(dest);
  } else {
    gain.connect(dest);
  }
  osc.start(when);
  osc.stop(when + duration + 0.02);
}

function playSweep(startFreq, endFreq, duration = 0.12, opts = {}) {
  if (AudioState.muted) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  const when = ctx.currentTime + (opts.delay || 0);
  const gain = ctx.createGain();
  const osc = ctx.createOscillator();
  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(startFreq, when);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), when + duration);
  const volume = opts.volume ?? 0.05;
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(volume, when + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  osc.connect(gain);
  const pan = opts.pan ?? 0;
  const dest = AudioState.masterGain || ctx.destination;
  if (pan !== 0 && ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    gain.connect(panner);
    panner.connect(dest);
  } else {
    gain.connect(dest);
  }
  osc.start(when);
  osc.stop(when + duration + 0.02);
}

function playNoiseBurst(duration = 0.12, opts = {}) {
  if (AudioState.muted) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  const when = ctx.currentTime + (opts.delay || 0);
  const sampleRate = ctx.sampleRate;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = opts.freq || 1200;
  filter.Q.value = opts.q || 1.4;
  const gain = ctx.createGain();
  const volume = opts.volume ?? 0.045;
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(volume, when + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  source.connect(filter);
  filter.connect(gain);
  const pan = opts.pan ?? 0;
  if (pan !== 0 && ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    gain.connect(panner);
    panner.connect(AudioState.masterGain || ctx.destination);
  } else {
    gain.connect(AudioState.masterGain || ctx.destination);
  }
  source.start(when);
}

const SFX = {
  click() {
    playTone(620, 0.05, { type: 'square', volume: 0.03 });
  },
  bid(pan = 0) {
    playTone(420, 0.07, { type: 'triangle', volume: 0.045, pan });
    playTone(540, 0.08, { type: 'triangle', delay: 0.06, volume: 0.04, pan });
  },
  paso(pan = 0) {
    playTone(260, 0.12, { type: 'sine', volume: 0.04, pan });
  },
  yourTurn() {
    playTone(740, 0.08, { type: 'square', volume: 0.05 });
    playTone(980, 0.12, { type: 'square', delay: 0.09, volume: 0.045 });
  },
  reveal(pan = 0) {
    playTone(360, 0.09, { type: 'triangle', volume: 0.04, pan });
    playTone(280, 0.12, { type: 'triangle', delay: 0.08, volume: 0.035, pan });
  },
  win() {
    playTone(650, 0.1, { type: 'triangle', volume: 0.055 });
    playTone(860, 0.12, { type: 'triangle', delay: 0.1, volume: 0.05 });
    playTone(1080, 0.16, { type: 'triangle', delay: 0.2, volume: 0.045 });
  },
  lose() {
    playTone(420, 0.1, { type: 'sawtooth', volume: 0.045 });
    playTone(320, 0.16, { type: 'sawtooth', delay: 0.1, volume: 0.04 });
  },
  error() {
    playTone(220, 0.08, { type: 'sawtooth', volume: 0.045 });
    playTone(180, 0.12, { type: 'sawtooth', delay: 0.07, volume: 0.04 });
  },
  roll() {
    playNoiseBurst(0.13, { freq: 980, q: 1.2, volume: 0.05 });
    playNoiseBurst(0.1, { freq: 620, q: 1.1, delay: 0.03, volume: 0.04 });
  },
  gavilan(pan = 0) {
    playSweep(900, 1800, 0.11, { type: 'triangle', volume: 0.04, pan });
  },
  eliminated(pan = 0) {
    playTone(420, 0.16, { type: 'sawtooth', volume: 0.05, pan });
    playTone(300, 0.2, { type: 'sawtooth', delay: 0.14, volume: 0.045, pan });
    playTone(210, 0.24, { type: 'sawtooth', delay: 0.32, volume: 0.04, pan });
  },
  reconnect() {
    playTone(880, 0.06, { type: 'sine', volume: 0.035 });
    playTone(1040, 0.1, { type: 'triangle', delay: 0.06, volume: 0.03 });
  },
  tick() {
    playTone(1450, 0.03, { type: 'square', volume: 0.025 });
  },
  // Fantasma: un «uuuh» que sube y baja.
  boo(pan = 0) {
    playSweep(260, 620, 0.32, { type: 'sine', volume: 0.06, pan });
    playSweep(620, 180, 0.6, { type: 'sine', delay: 0.3, volume: 0.055, pan });
    playSweep(265, 640, 0.32, { type: 'triangle', volume: 0.02, pan });
  },
  rise(pan = 0) {
    playSweep(140, 560, 0.7, { type: 'sine', volume: 0.05, pan });
    playSweep(280, 1120, 0.7, { type: 'sine', delay: 0.12, volume: 0.025, pan });
  },
  knock(pan = 0) {
    playSweep(150, 46, 0.16, { type: 'sine', volume: 0.16, pan });
    playNoiseBurst(0.07, { freq: 260, q: 0.8, volume: 0.09, pan });
  },
  rattle(pan = 0) {
    for (let i = 0; i < 7; i++) playNoiseBurst(0.045, { freq: 1500 + (i % 3) * 420, q: 2.2, delay: i * 0.1, volume: 0.05, pan });
  },
  stare(pan = 0) {
    playTone(330, 0.12, { type: 'triangle', volume: 0.045, pan });
    playTone(311, 0.3, { type: 'triangle', delay: 0.16, volume: 0.04, pan });
  },
  blink(pan = 0) {
    playTone(520, 0.07, { type: 'triangle', volume: 0.05, pan });
    playTone(390, 0.16, { type: 'triangle', delay: 0.09, volume: 0.045, pan });
  },
  offer(pan = 0) {
    playTone(494, 0.07, { type: 'sine', volume: 0.045, pan });
    playTone(659, 0.1, { type: 'sine', delay: 0.08, volume: 0.045, pan });
  },
  // Dos vasos que chocan: agudos que quedan sonando.
  clink(pan = 0) {
    playTone(2350, 0.4, { type: 'sine', volume: 0.05, pan });
    playTone(3140, 0.3, { type: 'sine', delay: 0.015, volume: 0.03, pan });
    playNoiseBurst(0.03, { freq: 4200, q: 1.5, volume: 0.04, pan });
  },
  clap(pan = 0) {
    playNoiseBurst(0.09, { freq: 1500, q: 0.7, volume: 0.16, pan });
    playNoiseBurst(0.05, { freq: 700, q: 0.8, delay: 0.008, volume: 0.1, pan });
  },
  luck(pan = 0) {
    [784, 988, 1175, 1568].forEach((f, i) => playTone(f, 0.14, { type: 'sine', delay: i * 0.09, volume: 0.032, pan }));
  },
  emojiHit(pan = 0) {
    // Sonido al recibir un emoji: "pop" suave con dos tonos cortos
    playTone(800, 0.04, { type: 'sine', volume: 0.04, pan });
    playTone(1100, 0.05, { type: 'sine', delay: 0.04, volume: 0.03, pan });
  },
};

function playSfx(name) {
  unlockAudio();
  const fx = SFX[name];
  if (fx) fx();
}

/**
 * Calcula el valor de pan estéreo (-1 a +1) para un jugador dado su pid.
 * Usa la posición CSS de su carta en la mesa para determinar su ángulo.
 * Retorna 0 (centrado) si no se encuentra la carta o es el propio jugador.
 */
function panForPid(pid) {
  if (!pid || pid === S.playerId) return 0;
  const card = document.querySelector(`.player-card[data-pid="${pid}"]`);
  if (!card) return 0;
  const table = document.querySelector('.game-table');
  if (!table) return 0;
  const cx = table.clientWidth  * 0.50;
  const cy = table.clientHeight * 0.47;
  const x = parseFloat(card.style.left);
  const y = parseFloat(card.style.top);
  if (isNaN(x) || isNaN(y)) return 0;
  // cos(ángulo): -1 = izquierda, 0 = centro (arriba/abajo), +1 = derecha
  return Math.cos(Math.atan2(y - cy, x - cx));
}

/**
 * Reproduce un SFX con pan estéreo basado en la posición del jugador en la mesa.
 * Los sonidos del propio jugador o eventos de mesa suenan centrados (pan=0).
 */
function playSfxFor(name, pid = null) {
  unlockAudio();
  const fx = SFX[name];
  if (!fx) return;
  const pan = pid ? panForPid(pid) : 0;
  fx(pan);
}

function updateSoundButton() {
  const btn = document.getElementById('btn-sound');
  const slider = document.getElementById('volume-slider');
  if (!btn) return;
  const effectiveMuted = AudioState.muted || AudioState.volume === 0;
  btn.classList.toggle('muted', effectiveMuted);
  btn.innerHTML = effectiveMuted
    ? '<i class="fa-solid fa-volume-xmark" aria-hidden="true"></i>'
    : AudioState.volume < 0.4
      ? '<i class="fa-solid fa-volume-low" aria-hidden="true"></i>'
      : '<i class="fa-solid fa-volume-high" aria-hidden="true"></i>';
  btn.setAttribute('aria-pressed', effectiveMuted ? 'true' : 'false');
  const label = effectiveMuted ? 'Activar sonido' : 'Silenciar sonido';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  if (slider) {
    slider.value = AudioState.muted ? 0 : Math.round(AudioState.volume * 100);
  }
  if (AudioState.masterGain) {
    AudioState.masterGain.gain.value = effectiveMuted ? 0 : AudioState.volume;
  }
  updateNotificationButton();
  updateVoiceButton();
}

function updateVoiceButton() {
  const btn = document.getElementById('btn-voice');
  if (!btn) return;
  if (!_SPEECH_SUPPORTED) {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = 'inline-flex';
  const on = VoiceState.active;
  btn.classList.toggle('active', on);
  btn.innerHTML = on
    ? '<i class="fa-solid fa-microphone" aria-hidden="true"></i>'
    : '<i class="fa-solid fa-microphone-slash" aria-hidden="true"></i>';
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  const label = on ? 'Desactivar control por voz' : 'Activar control por voz';
  btn.title = label;
  btn.setAttribute('aria-label', label);

  const indicator = document.getElementById('voice-indicator');
  if (indicator) {
    if (on && !S.isSpectator && S.phase === 'playing') {
      indicator.style.display = 'flex';
    } else {
      indicator.style.display = 'none';
    }
  }
}

function _initVoiceRecognition() {
  if (!_SPEECH_SUPPORTED || VoiceState.recognition) return;
  const STT = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new STT();
  rec.lang = 'es-ES';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  rec.onresult = (e) => {
    let finalText = '';
    let interimText = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        finalText += r[0].transcript;
      } else {
        interimText += r[0].transcript;
      }
    }
    const txtEl = document.getElementById('voice-indicator-text');
    if (txtEl) {
      txtEl.textContent = finalText + interimText;
    }
    if (finalText) {
      console.log('[voz] oído:', finalText.trim());
      _scheduleVoiceCommand(finalText.trim());
    }
  };

  rec.onerror = () => {
    // Silently recover - restart if still active
    if (VoiceState.isListening) {
      try { rec.stop(); } catch (_) {}
      setTimeout(() => { if (VoiceState.isListening) _startVoiceRaw(); }, 300);
    }
  };

  rec.onend = () => {
    VoiceState.isListening = false;
    if (VoiceState.active) {
      const isMe = S.currentPid === S.playerId && !S.isSpectator && S.phase === 'playing';
      if (isMe) {
        setTimeout(() => { if (VoiceState.active && !VoiceState.isListening) _startVoiceRaw(); }, 100);
      }
    }
  };

  VoiceState.recognition = rec;
}

async function _requestMicPermission() {
  if (VoiceState._micGranted) return true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(t => t.stop());
    VoiceState._micGranted = true;
    return true;
  } catch {
    VoiceState._micGranted = false;
    VoiceState.active = false;
    saveVoicePref(false);
    updateVoiceButton();
    showToast('Permiso de micrófono denegado', true);
    return false;
  }
}

function _startVoiceRaw() {
  if (!VoiceState.recognition) _initVoiceRecognition();
  if (!VoiceState.recognition) return;
  try {
    VoiceState.recognition.start();
    VoiceState.isListening = true;
  } catch (_) {}
}

function startVoice() {
  if (!VoiceState._micGranted) return;
  _initVoiceRecognition();
  if (!VoiceState.recognition) return;
  if (VoiceState.isListening) return;
  _startVoiceRaw();
  const icon = document.getElementById('voice-indicator-icon');
  if (icon) icon.textContent = '🎤';
  const indicator = document.getElementById('voice-indicator');
  if (indicator) indicator.style.display = 'flex';
  const txtEl = document.getElementById('voice-indicator-text');
  if (txtEl) txtEl.textContent = 'Escuchando...';
}

function stopVoice() {
  if (VoiceState.recognition) {
    try { VoiceState.recognition.stop(); } catch (_) {}
  }
  VoiceState.isListening = false;
  if (VoiceState._finalTimeout) {
    clearTimeout(VoiceState._finalTimeout);
    VoiceState._finalTimeout = null;
  }
  const indicator = document.getElementById('voice-indicator');
  if (indicator) indicator.style.display = 'none';
}

function _scheduleVoiceCommand(text) {
  if (!text) return;
  const isMe = S.currentPid === S.playerId && !S.isSpectator && S.phase === 'playing';
  if (!isMe) return;
  if (_challengeOnCooldown()) return;
  if (processVoiceCommand(text)) {
    const icon = document.getElementById('voice-indicator-icon');
    if (icon) icon.textContent = '✅';
  }
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]) + 1;
    }
  }
  return dp[m][n];
}

function fuzzyMatch(word, candidates, maxDist = 1) {
  if (word.length <= 3) return null;
  let best = null, bestDist = Infinity;
  for (const c of candidates) {
    const d = levenshtein(word, c);
    if (d < bestDist || (d === bestDist && c.length < (best ? best.length : Infinity))) {
      bestDist = d;
      best = c;
    }
  }
  return bestDist <= maxDist ? { value: best, distance: bestDist } : null;
}

function _buildFaceMap() {
  const m = {};
  for (const [face, aliases] of Object.entries(VOICE_FACES))
    for (const a of aliases)
      m[a] = parseInt(face, 10);
  return m;
}

function _normalizeText(s) {
  return s.toLowerCase().trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function _matchNumber(word) {
  if (word in VOICE_NUMS) return VOICE_NUMS[word];
  if (word.length <= 2) {
    const digit = parseInt(word, 10);
    if (!isNaN(digit) && digit >= 1 && digit <= 99) return digit;
    return null;
  }
  const digit = parseInt(word, 10);
  if (!isNaN(digit) && digit >= 1 && digit <= 99) return digit;
  return null;
}

function parseVoiceBid(tokens) {
  const faceMap = _buildFaceMap();
  const faceCandidates = Object.keys(faceMap);

  // Scan right-to-left: find face first (last mention wins)
  for (let i = tokens.length - 1; i >= 0; i--) {
    const tok = tokens[i];

    // Exact face match
    if (tok in faceMap) {
      const face = faceMap[tok];
      // Look left for quantity (must find one)
      for (let j = i - 1; j >= 0; j--) {
        const n = _matchNumber(tokens[j]);
        if (n !== null) return { quantity: n, face };
        if (tokens[j] === 'una' || tokens[j] === 'unas' || tokens[j] === 'unos')
          return { quantity: 1, face };
      }
    }

    // Merged num+face (e.g. "dostrenes" -> "dos"+"trenes")
    for (const [numStr, numVal] of Object.entries(VOICE_NUMS)) {
      if (tok.startsWith(numStr) && tok.length > numStr.length) {
        const rest = tok.slice(numStr.length);
        if (rest in faceMap) return { quantity: numVal, face: faceMap[rest] };
      }
    }
  }

  // No exact face: try fuzzy from the right (>3 chars)
  for (let i = tokens.length - 1; i >= 0; i--) {
    const tok = tokens[i];
    const fm = fuzzyMatch(tok, faceCandidates, 1);
    if (fm) {
      const face = faceMap[fm.value];
      for (let j = i - 1; j >= 0; j--) {
        const n = _matchNumber(tokens[j]);
        if (n !== null) return { quantity: n, face };
        if (tokens[j] === 'una' || tokens[j] === 'unas' || tokens[j] === 'unos')
          return { quantity: 1, face };
      }
    }
  }

  return null;
}

function processVoiceCommand(text) {
  const t = _normalizeText(text);
  if (!t) return false;

  const isMe = S.currentPid === S.playerId && !S.isSpectator && S.phase === 'playing';
  if (!isMe) return false;

  const tokens = t.split(/[\s,;.:!?]+/).filter(w => w.length > 0);

  // --- Try bid first ---
  const bid = parseVoiceBid(tokens);
  if (bid && bid.quantity > 0 && bid.face >= 1 && bid.face <= 6) {
    const min = minQtyForFace(bid.face);
    if (bid.quantity >= min && bid.quantity <= (S.totalDice || 99)) {
      console.log('[jugada]: %d %s', bid.quantity, FACE_NAMES[bid.face - 1]?.plural || bid.face);
      S.bidQty = bid.quantity;
      S.bidFace = bid.face;
      sendBid();
      return true;
    }
    const pluralFace = FACE_NAMES[bid.face - 1]?.plural || String(bid.face);
    showToast(`Apuesta inválida: mínimo ${min} ${pluralFace}`, true);
    return false;
  }

  // --- Try commands ---
  for (const tok of tokens) {
    // Exact match
    let action = null;
    if (VOICE_CMDS.dudo.includes(tok)) action = 'dudo';
    else if (VOICE_CMDS.calzo.includes(tok)) action = 'calzo';
    else if (VOICE_CMDS.paso.includes(tok)) action = 'paso';

    // Fuzzy match (>3 chars only)
    if (!action) {
      for (const [act, list] of Object.entries(VOICE_CMDS)) {
        const fm = fuzzyMatch(tok, list, 1);
        if (fm) { action = act; break; }
      }
    }

    if (!action) continue;

    if (action === 'dudo' && (S.currentBid || S.activePaso)) {
      console.log('[jugada]: dudo');
      sendDudo();
      return true;
    }
    if (action === 'calzo' && S.currentBid) {
      console.log('[jugada]: calzo');
      sendCalzo();
      return true;
    }
    if (action === 'paso' && !S.hasPassed) {
      console.log('[jugada]: paso');
      sendPaso();
      return true;
    }
    return false; // command recognized but not valid now — don't check further tokens
  }

  return false;
}

async function toggleVoice() {
  VoiceState.active = !VoiceState.active;
  saveVoicePref(VoiceState.active);
  if (VoiceState.active) {
    const ok = await _requestMicPermission();
    if (!ok) return;
    const isMe = S.currentPid === S.playerId && !S.isSpectator && S.phase === 'playing';
    if (isMe) startVoice();
  } else {
    stopVoice();
  }
  updateVoiceButton();
  if (VoiceState.active) playSfx('click');
}

function toggleSound() {
  AudioState.muted = !AudioState.muted;
  localStorage.setItem(AUDIO_STORAGE_KEY, AudioState.muted ? '1' : '0');
  updateSoundButton();
  if (!AudioState.muted) playSfx('click');
}

function onVolumeChange(val) {
  const v = parseInt(val, 10) / 100;
  AudioState.volume = v;
  localStorage.setItem(AUDIO_VOLUME_KEY, String(v));
  if (v === 0) {
    AudioState.muted = true;
    localStorage.setItem(AUDIO_STORAGE_KEY, '1');
  } else if (AudioState.muted) {
    AudioState.muted = false;
    localStorage.setItem(AUDIO_STORAGE_KEY, '0');
  }
  updateSoundButton();
}

// ══════════════════════════════════  WEBSOCKET  ════════════════════════════════
function connect(roomId) {
  S.manualClose = false;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  if (S.reconnectTimer) {
    clearTimeout(S.reconnectTimer);
    S.reconnectTimer = null;
  }
  if (S.ws) dropSocket(S.ws);
  const ws = new WebSocket(`${proto}://${location.host}/ws/${encodeURIComponent(roomId)}`);
  S.ws = ws;
  startHeartbeat();

  S.ws.onopen = () => {
    if (S.reconnectAttempt > 0) {
      showToast('Reconectado');
      playSfx('reconnect');
    }
    hideReconnectBanner();
    S.reconnectAttempt = 0;
    log('Conectado al servidor', 'system');
  };
  S.ws.onclose = () => {
    stopHeartbeat();
    log('Desconectado', 'system');
    if (!S.manualClose && S.roomId) {
      scheduleReconnect();
      return;
    }
    showToast('Conexión cerrada', true);
  };
  S.ws.onerror   = () => showToast('Error de conexión', true);
  S.ws.onmessage = (e) => {
    Heartbeat.lastSeen = Date.now();
    const msg = JSON.parse(e.data);
    if (msg.type !== 'pong') handleMsg(msg);
  };
}

// ── Latido ──
// Al bloquear el teléfono o cambiar de red, el socket puede morir sin que el navegador
// avise: sigue "abierto" y las jugadas se pierden. Un ping sin respuesta lo delata.
const HEARTBEAT_MS = 10000;
const PONG_TIMEOUT_MS = 5000;
const Heartbeat = { interval: null, timeout: null, lastSeen: 0 };

function startHeartbeat() {
  stopHeartbeat();
  Heartbeat.interval = setInterval(probeConnection, HEARTBEAT_MS);
}

function stopHeartbeat() {
  clearInterval(Heartbeat.interval);
  clearTimeout(Heartbeat.timeout);
  Heartbeat.interval = Heartbeat.timeout = null;
}

function probeConnection() {
  const ws = S.ws;
  if (!ws || ws.readyState === WebSocket.CLOSED || Heartbeat.timeout) return;
  const askedAt = Date.now();
  send({ type: 'ping' });
  Heartbeat.timeout = setTimeout(() => {
    Heartbeat.timeout = null;
    if (S.ws !== ws || Heartbeat.lastSeen >= askedAt) return;
    // Cerrar un socket muerto puede tardar minutos en avisar: se suelta y se reconecta ya.
    stopHeartbeat();
    dropSocket(ws);
    log('Conexión perdida', 'system');
    if (!S.manualClose && S.roomId) scheduleReconnect();
  }, PONG_TIMEOUT_MS);
}

function dropSocket(ws) {
  ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null;
  try { ws.close(); } catch (_) {}
}

function scheduleReconnect() {
  if (S.reconnectTimer) return;

  const step = Math.min(S.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1);
  const delay = RECONNECT_DELAYS_MS[step];
  S.reconnectAttempt += 1;
  const struggling = S.reconnectAttempt >= RECONNECT_DELAYS_MS.length;
  showReconnectBanner(
    navigator.onLine === false ? 'Sin internet. Volverás a la partida apenas haya conexión.'
      : struggling ? 'Cuesta reconectar. Seguimos intentando…'
      : 'Reconectando…',
    struggling,
  );

  S.reconnectTimer = setTimeout(() => {
    S.reconnectTimer = null;
    connect(S.roomId);
  }, delay);
}

// Al volver a la pestaña o recuperar internet, reintentar ya en vez de esperar el turno.
function reconnectNow() {
  if (!S.roomId) return;
  if (!S.reconnectTimer) { probeConnection(); return; }
  clearTimeout(S.reconnectTimer);
  S.reconnectTimer = null;
  connect(S.roomId);
}

// ── Estado "entrando a la sala" (desde el click hasta que el servidor responde) ──
let _joinTimer = null;

function setJoining(on) {
  if (_joinTimer) { clearTimeout(_joinTimer); _joinTimer = null; }
  const form = document.getElementById('lobby-form');
  if (!form) return;
  form.classList.toggle('is-joining', on);
  form.setAttribute('aria-busy', String(on));
  form.querySelectorAll('.btn-join-main, .btn-join-secondary').forEach(btn => { btn.disabled = on; });
  if (!on) return;
  _joinTimer = setTimeout(() => {
    abandonJoin();
    showToast('El servidor no responde. Intenta de nuevo.', true);
  }, JOIN_TIMEOUT_MS);
}

function abandonJoin() {
  S.manualClose = true;
  if (S.reconnectTimer) { clearTimeout(S.reconnectTimer); S.reconnectTimer = null; }
  if (S.ws) { S.ws.onclose = null; S.ws.close(); }
  S.roomId = '';
  S.practiceBots = 0;
  setTabRoom(null);
  S.reconnectAttempt = 0;
  hideReconnectBanner();
  setJoining(false);
}

function showReconnectBanner(text, isError = false) {
  const el = document.getElementById('reconnect-banner');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('error', !!isError);
  el.style.display = 'block';
}

function hideReconnectBanner() {
  const el = document.getElementById('reconnect-banner');
  if (!el) return;
  el.style.display = 'none';
  el.classList.remove('error');
}

function send(obj) {
  if (S.ws && S.ws.readyState === WebSocket.OPEN)
    S.ws.send(JSON.stringify(obj));
}

// ══════════════════════════════════  HANDLERS  ════════════════════════════════
function handleMsg(msg) {
  const H = {
    connected:          onConnected,
    joined:             onJoined,
    reconnected:        onReconnected,
    player_joined:      onPlayerJoined,
    player_ready:       onPlayerReady,
    player_disconnected:onPlayerDisc,
    player_reconnected: onPlayerReconnected,
    host_changed:       onHostChanged,
    all_ready:          onAllReady,
    rules_updated:      onRulesUpdated,
    game_started:       onGameStarted,
    your_dice:          onYourDice,
    turn:               onTurn,
    bid_made:           onBidMade,
    paso_made:          onPasoMade,
    direction_set:      onDirectionSet,
    reveal:             onReveal,
    new_round:          onNewRound,
    player_eliminated:  onEliminated,
    game_over:          onGameOver,
    joined_spectator:   onJoinedSpectator,
    spectator_state:    onSpectatorState,
    spectator_joined:   onSpectatorJoined,
    spectator_left:     onSpectatorLeft,
    became_spectator:   onBecameSpectator,
    became_player:      onBecamePlayer,
    player_kicked:      onPlayerKicked,
    player_left:        onPlayerLeft,
    player_renamed:     onPlayerRenamed,
    reordered:          onReordered,
    kicked:             onKicked,
    error:              onError,
    emoji_thrown:       onEmojiThrown,
    umbrella:           onUmbrella,
    ghost_bet_ok:       onGhostBetOk,
    gesture:            onGesture,
    quick_chat:         onQuickChat,
    audio_clip:         onAudioClip,
    audio_clips_updated:onAudioClipsUpdated,
    ghost_failed:       onGhostFailed,
    obligado_choose:    onObligadoChoose,
    obligado_set:       onObligadoSet,
    fast_forward:       onFastForward,
    player_dice_set:    onPlayerDiceSet,
    reveal_seen:        onRevealSeen,
    new_records:        onNewRecords,
  };
  const fn = H[msg.type];
  if (msg.type === 'joined' || msg.type === 'reconnected' || msg.type === 'joined_spectator') {
    setJoining(false);
    setTabRoom(S.roomId);
  }
  if (fn) fn(msg);
}

function onGhostFailed(msg) {
  S.ghostCooldown = msg.ghost_cooldown;
  S.ghostFailures = msg.ghost_failures;
  updateEliminatedGhostUI();
  window.Table3D?.ghostFail();
  // Se desinfla un momento. Solo yo lo veo.
  document.querySelector('#self-card .ghost-chip')?.animate?.({ scale: ['1', '1.25 0.55', '0.7 1.2', '1'], rotate: ['0deg', '-14deg', '12deg', '0deg'] }, { duration: 900, easing: 'ease-out' });
  syncTable3D();
  showToast('👻 Fallaste: nadie se entera hasta que termine la ronda', true);
}

function onConnected(msg) {
  S.playerId = msg.player_id;
  S.roomId   = msg.room_id;
  if (msg.max_players) S.maxPlayers = msg.max_players;
  if (msg.challenge_guard_ms !== undefined) S.challengeGuardMs = msg.challenge_guard_ms;
  if (msg.challenge_consecutive_ms !== undefined) S.challengeConsecutiveMs = msg.challenge_consecutive_ms;
  // Enviar join con posible reconnect_id si la sala coincide
  const session = loadSession();
  if (session?.avatar && AVATAR_OPTIONS.includes(session.avatar)) {
    S.playerAvatar = session.avatar;
  }
  const reconnect_id = (session && session.room === S.roomId) ? session.playerId : null;
  const anon_id = getOrCreateAnonId();
  S.anonId = anon_id;
  send({ type: 'join', name: S.playerName, avatar: S.playerAvatar, look: publicLook(), reconnect_id, anon_id });
}

function onJoined(msg) {
  window.Table3D?.preload();
  S.isSpectator = false;
  // Siempre se entra al lobby: descartar lo que quede de una partida en otra sala.
  S.phase       = 'lobby';
  S.isReady     = false;
  S.myDice      = [];
  S.myDiceHidden = false;
  S.obligado    = null;
  S.obligadoDice = {};
  S.currentPid  = null;
  S.currentBid  = null;
  updateReadyButton(false);
  S.hostId      = msg.host_id || msg.player_order?.[0] || null;
  S.isHost      = msg.is_host;
  S.players     = msg.players;
  S.playerOrder = msg.player_order;
  S.rules       = normalizeRules(msg.rules);
  S.playerAvatar = S.players[S.playerId]?.avatar || S.playerAvatar;
  S.spectatorCount = msg.spectator_count ?? 0;
  if (msg.challenge_guard_ms !== undefined) S.challengeGuardMs = msg.challenge_guard_ms;
  if (msg.challenge_consecutive_ms !== undefined) S.challengeConsecutiveMs = msg.challenge_consecutive_ms;
  updateSpectatorCount();
  saveSession();

  // Sync persistent stats from server (non-blocking)
  syncStatsFromServer();

  document.getElementById('disp-room-code').textContent = S.roomId;
  document.getElementById('lobby-form').style.display = 'none';
  document.getElementById('lobby-room').style.display = 'flex';

  renderLobbyPlayers();

  if (S.isHost) {
    document.getElementById('btn-start').style.display = 'inline-flex';
    updateStartButton();
    // Restaurar reglas guardadas en localStorage y aplicarlas a la sala
    const saved = loadRulesFromStorage(S.rules);
    if (saved) {
      S.rules = saved;
      send({ type: 'set_rules', rules: S.rules });
    }
  }
  renderLobbyRules();
  applySpectatorMode();
  renderLobbySpectatorControls();
  renderAudioManagerModal();
  refreshQuickAudioClips();
  log(`Unido a la sala ${S.roomId}`, 'system');
  if (S.practiceBots && S.isHost) setupPracticeRoom(S.practiceBots);
  S.practiceBots = 0;
}

// ── Práctica contra bots (se lanza desde el final del manual) ──
const SOLO_LEVEL_KEY = 'dudo_solo_level';
function startSoloGame() {
  const level = document.querySelector('input[name="solo-level"]:checked')?.value || 'easy';
  try { localStorage.setItem(SOLO_LEVEL_KEY, level); } catch { /* sin almacenamiento */ }
  startPracticeGame(3, level);
}

function restoreSoloLevel() {
  let level = null;
  try { level = localStorage.getItem(SOLO_LEVEL_KEY); } catch { /* sin almacenamiento */ }
  const input = [...document.querySelectorAll('input[name="solo-level"]')].find(el => el.value === level);
  if (input) input.checked = true;
}
restoreSoloLevel();

function startPracticeGame(bots = 2, difficulty = 'easy') {
  if (S.roomId) { showToast('Ya estás en una sala'); return false; }
  const name = document.getElementById('inp-name').value.trim();
  if (!name) { flagMissingField('inp-name', 'Escribe tu nombre para jugar'); return false; }
  S.practiceBots = bots;
  S.practiceLevel = difficulty;
  createRoom();
  return true;
}

function setupPracticeRoom(bots) {
  for (let i = 0; i < bots; i++) send({ type: 'add_bot', difficulty: S.practiceLevel || 'easy' });
  // El servidor limita la frecuencia de mensajes (set_rules/ready): esperar un poco
  // y recién entonces marcarse listo; onAllReady arranca la partida.
  setTimeout(() => {
    if (S.phase !== 'lobby' || !S.isHost) return;
    S.autoStartPending = true;
    if (!S.isReady) toggleReady();
  }, 600);
}

function onJoinedSpectator(msg) {
  S.isSpectator = true;
  S.phase = msg.phase || 'playing';
  S.hostId = msg.host_id || null;
  S.players = msg.players || {};
  S.playerOrder = msg.player_order || [];
  S.rules = normalizeRules(msg.rules || S.rules);
  S.roundNum = msg.round_number || 0;
  S.totalDice = msg.total_dice || 0;
  S.myDice = [];
  if (msg.challenge_guard_ms !== undefined) S.challengeGuardMs = msg.challenge_guard_ms;
  if (msg.challenge_consecutive_ms !== undefined) S.challengeConsecutiveMs = msg.challenge_consecutive_ms;
  if (msg.turn) onTurn(msg.turn);
  showScreen('game');
  applySpectatorMode();
  renderOtherPlayers();
  if (!S.isSpectator) renderMyDice();
  maybeInitEmojiHover();
  updateBidDisplay();
  document.getElementById('disp-round').textContent = S.roundNum;
  document.getElementById('disp-total').textContent = S.totalDice;
  renderAudioManagerModal();
  refreshQuickAudioClips();
  log(`${msg.spectator_name || 'Espectador'} está observando la partida`, 'system');
}

function onSpectatorState(msg) {
  if (!S.isSpectator) return;
  S.phase = msg.phase || S.phase;
  S.players = msg.players || S.players;
  S.playerOrder = msg.player_order || S.playerOrder;
  S.rules = normalizeRules(msg.rules || S.rules);
  S.roundNum = msg.round_number || S.roundNum;
  S.totalDice = msg.total_dice || S.totalDice;
  S.spectatorCount = msg.spectator_count ?? S.spectatorCount;
  updateSpectatorCount();
  if (msg.turn) onTurn(msg.turn);
  renderOtherPlayers();
  if (!S.isSpectator) renderMyDice();
  updateBidDisplay();
  document.getElementById('disp-round').textContent = S.roundNum;
  document.getElementById('disp-total').textContent = S.totalDice;
}

function onSpectatorJoined(msg) {
  if (msg.spectator_count !== undefined) {
    S.spectatorCount = msg.spectator_count;
    updateSpectatorCount();
  }
  log(`${msg.spectator_name} se unió como espectador`, 'system');
}

function onSpectatorLeft(msg) {
  if (msg.spectator_count !== undefined) {
    S.spectatorCount = msg.spectator_count;
    updateSpectatorCount();
  }
  log(`${msg.spectator_name} dejó de observar`, 'system');
}

function updateSpectatorCount() {
  const el = document.getElementById('spectator-count');
  if (!el) return;
  if (S.spectatorCount > 0) {
    el.textContent = `👁 ${S.spectatorCount}`;
    el.style.display = 'inline-flex';
  } else {
    el.style.display = 'none';
  }
}

function onPlayerKicked(msg) {
  delete S.players[msg.player_id];
  S.playerOrder = S.playerOrder.filter(pid => pid !== msg.player_id);
  if (S.currentPid === msg.player_id) S.currentPid = null;
  renderLobbyPlayers();
  renderOtherPlayers();
  updateStartButton();
  if (msg.became_spectator) {
    log(`${msg.player_name} se convirtió en espectador`, 'system');
  } else {
    log(`${msg.player_name} fue expulsado por ${msg.kicked_by_name}`, 'system');
  }
}

function onBecameSpectator(msg) {
  // Yo me convertí en espectador en el lobby
  S.isSpectator   = true;
  S.hostId        = msg.host_id || null;
  // El host conserva su liderazgo aunque pase a espectador
  S.isHost        = S.playerId === S.hostId;
  S.players       = msg.players || {};
  S.playerOrder   = msg.player_order || [];
  S.spectatorCount = msg.spectator_count ?? S.spectatorCount;
  updateSpectatorCount();
  renderLobbyPlayers();
  updateStartButton();
  renderLobbySpectatorControls();
  renderAudioManagerModal();
  refreshQuickAudioClips();
  stopVoice();
  log('Ahora eres espectador', 'system');
}

function onBecamePlayer(msg) {
  // Yo me convertí en jugador desde espectador en el lobby
  S.isSpectator   = false;
  S.playerId      = msg.player_id;
  S.hostId        = msg.host_id || null;
  S.isHost        = msg.is_host || false;
  S.players       = msg.players || {};
  S.playerOrder   = msg.player_order || [];
  S.rules         = normalizeRules(msg.rules || S.rules);
  S.spectatorCount = msg.spectator_count ?? S.spectatorCount;
  S.isReady       = false;
  updateSpectatorCount();
  updateReadyButton(false);
  const startBtn = document.getElementById('btn-start');
  if (startBtn) startBtn.style.display = S.isHost ? 'inline-flex' : 'none';
  renderLobbyPlayers();
  renderLobbyRules();
  updateStartButton();
  renderLobbySpectatorControls();
  renderAudioManagerModal();
  refreshQuickAudioClips();
  saveSession();
  log('Ahora eres jugador', 'system');
}

function onKicked(msg) {
  showToast(msg.message || 'Fuiste expulsado de la sala', true);
  log(msg.message || 'Fuiste expulsado de la sala', 'system');
  closeKickConfirm();
  clearSession();
  S.manualClose = true;
  if (S.ws && S.ws.readyState === WebSocket.OPEN) S.ws.close();
  S.roomId = '';
  S.players = {};
  S.playerOrder = [];
  clearQuickAudioClips();
  showScreen('lobby');
  const form = document.getElementById('lobby-form');
  const room = document.getElementById('lobby-room');
  if (form) form.style.display = 'flex';
  if (room) room.style.display = 'none';
}

function onReconnected(msg) {
  // El backend reasignó el WS al player_id original
  S.isSpectator = false;
  S.playerId    = msg.player_id;
  S.hostId      = msg.host_id || msg.player_order?.[0] || null;
  S.isHost      = msg.is_host;
  S.players     = msg.players;
  S.playerOrder = msg.player_order;
  S.rules       = normalizeRules(msg.rules);
  S.phase       = msg.phase;
  S.spectatorCount = msg.spectator_count ?? S.spectatorCount;
  if (msg.challenge_guard_ms !== undefined) S.challengeGuardMs = msg.challenge_guard_ms;
  if (msg.challenge_consecutive_ms !== undefined) S.challengeConsecutiveMs = msg.challenge_consecutive_ms;
  updateSpectatorCount();
  S.playerAvatar = S.players[S.playerId]?.avatar || S.playerAvatar;
  if (msg.streaks)      S.streaks      = msg.streaks;
  if (msg.best_streaks) S.bestStreaks   = msg.best_streaks;
  saveSession();

  if (S.phase === 'lobby') {
    showScreen('lobby');
    document.getElementById('lobby-form').style.display = 'none';
    document.getElementById('lobby-room').style.display = 'flex';
    document.getElementById('disp-room-code').textContent = S.roomId;
    const startBtn = document.getElementById('btn-start');
    if (startBtn) {
      startBtn.style.display = S.isHost ? 'inline-flex' : 'none';
    }
    S.isReady = S.players[S.playerId]?.ready ?? false;
    updateReadyButton(S.isReady);
    renderLobbyPlayers();
    renderLobbyRules();
    updateStartButton();
    renderLobbySpectatorControls();
    renderAudioManagerModal();
    refreshQuickAudioClips();
    playSfx('reconnect');
    log('Reconectado al lobby', 'system');
    return;
  }

  showScreen('game');
  applySpectatorMode();
  renderOtherPlayers();
  renderStreakBadges();
  maybeInitEmojiHover();
  updateBidDisplay();
  renderAudioManagerModal();
  refreshQuickAudioClips();
  playSfx('reconnect');
  // Restaurar historial del log
  const savedLog = _loadLogEntries();
  if (savedLog.length > 0) {
    const logEl = document.getElementById('game-log');
    if (logEl) {
      logEl.innerHTML = '';
      savedLog.forEach(({ text, type }) => {
        const entry = document.createElement('div');
        entry.className = `log-entry log-${type}`;
        entry.textContent = text;
        logEl.appendChild(entry);
      });
      logEl.scrollTop = logEl.scrollHeight;
    }
  }
  log('— Reconectado —', 'system');
}

function onPlayerReconnected(msg) {
  if (S.players[msg.player_id]) {
    S.players[msg.player_id].connected = true;
  }
  renderOtherPlayers();
  renderLobbyPlayers();
  log(`${msg.player_name} se reconectó`, 'system');
}

function onHostChanged(msg) {
  S.hostId = msg.new_host_id || S.hostId;
  S.isHost = S.playerId === S.hostId;

  const startBtn = document.getElementById('btn-start');
  if (startBtn) {
    startBtn.style.display = S.isHost ? 'inline-flex' : 'none';
  }

  if (S.phase === 'lobby') {
    renderLobbyRules();
    updateStartButton();
    renderLobbyPlayers();
  }

  if (S.isHost) {
    showToast('Ahora eres el anfitrión');
  }
  log(`Nuevo anfitrión: ${msg.new_host_name}`, 'system');
}

function onAllReady() {
  if (S.isHost && S.autoStartPending && S.isReady && S.phase === 'lobby') {
    S.autoStartPending = false;
    log('Todos aceptaron la revancha', 'system');
    startGame();
    return;
  }
  if (S.isHost) showToast('¡Todos listos! Pulsa Iniciar Juego cuando quieras.');
  log('Todos los jugadores están listos', 'system');
}

function onRulesUpdated(msg) {
  S.rules = normalizeRules(msg.rules);
  // El backend reseteó ready de todos; sincronizamos localmente
  if (msg.players) {
    Object.assign(S.players, msg.players);
  }
  S.isReady = false;
  S.autoStartPending = false;
  updateReadyButton(false);
  renderLobbyPlayers();
  updateStartButton();
  renderLobbyRules();
  log('Reglas actualizadas — estado listo reiniciado', 'system');
}

function onPlayerJoined(msg) {
  S.players[msg.player.id] = msg.player;
  S.playerOrder.push(msg.player.id);
  renderLobbyPlayers();
  updateStartButton();
  log(`${msg.player.name} se unió`, 'system');
}

function onPlayerLeft(msg) {
  delete S.players[msg.player_id];
  S.playerOrder = msg.player_order || S.playerOrder.filter(pid => pid !== msg.player_id);
  renderLobbyPlayers();
  updateStartButton();
  log(`${msg.player_name} salió de la sala`, 'system');
}

function onReordered(msg) {
  S.playerOrder = msg.player_order;
  renderLobbyPlayers();
}

function onPlayerRenamed(msg) {
  const p = S.players[msg.player_id];
  if (!p) return;
  p.name = msg.name;
  p.avatar = msg.avatar;
  if (msg.player_id === S.playerId) {
    S.playerName = msg.name;
    S.playerAvatar = msg.avatar;
  }
  renderLobbyPlayers();
}

function onPlayerReady(msg) {
  if (S.players[msg.player_id])
    S.players[msg.player_id].ready = msg.ready;
  renderLobbyPlayers();
  updateStartButton();
}

function onPlayerDisc(msg) {
  if (S.players[msg.player_id])
    S.players[msg.player_id].connected = false;
  renderLobbyPlayers();
  renderOtherPlayers();
  log(`${msg.player_name} se desconectó`, 'system');
}

function onGameStarted(msg) {
  if (S.gameOverTimer !== null) { clearTimeout(S.gameOverTimer); S.gameOverTimer = null; }
  document.getElementById('game-over-overlay').style.display = 'none';
  applyEliminatedMode(false);
  S.isSpectator = !msg.player_order.includes(S.playerId);
  S.phase       = 'playing';
  S.isReady     = false;
  S.autoStartPending = false;
  S.playerOrder = msg.player_order;
  S.rules       = normalizeRules(msg.rules || S.rules);
  S.currentBid      = null;
  S.activePaso      = null;
  S.hasPassed       = false;
  S.revealDice      = {};
  S.revealBidFace   = null;
  S.lastActionPlayerId = null;
  S.lastActionType = null;
  S.direction         = 1;
  S.roundFirstPlayer  = '';
  S.hasFirstAction    = false;
  S.lastLossPlayerId = null;
  S.pendingStats = { dudoOk: 0, dudoFail: 0, calzoOk: 0, calzoFail: 0 };
  S.streaks = {};
  S.bestStreaks = {};
  S.currentPid = null;
  S.fastForward = false;
  S.lastMoves = {};
  document.getElementById('toast').classList.remove('show'); // los avisos de la sala ya no vienen al caso
  resetBidInputs();
  showScreen('game');
  applySpectatorMode();
  renderOtherPlayers();
  maybeInitEmojiHover();
  updateBidDisplay();
  // Limpiar log de partidas anteriores
  _clearLogEntries();
  const logEl = document.getElementById('game-log');
  if (logEl) logEl.innerHTML = '';
  // Mostrar reglas activas al inicio del registro
  const rules = normalizeRules(S.rules);
  log('⚙ Reglas de esta partida:', 'system');
  const modeLabel = rules.elimination_mode === 'loser'
    ? 'Modo perdedor (termina al primer eliminado)'
    : 'Modo ganador (gana el último con dados)';
  log(`  • ${modeLabel}`, 'system');
  log(`  • Dados por jugador: ${rules.initial_dice}`, 'system');
  log(`  • Gavilán: ${rules.allow_gavilan ? 'activado' : 'desactivado'}`, 'system');
  log(`  • Calzo recupera en turno: ${rules.calzo_recovers_on_turn ? 'sí' : 'no'}`, 'system');
  log(`  • Tiempo por turno: ${rules.turn_timeout_seconds > 0 ? `${rules.turn_timeout_seconds}s` : 'sin límite'}`, 'system');
  log(`  • Obligado: ${rules.obligado_modes.length ? rules.obligado_modes.map(m => OBLIGADO_MODE_NAMES[m]).join(', ') : 'no'}`, 'system');
  log('─── Juego iniciado ───', 'round');
  playSfx('roll');
}

function onYourDice(msg) {
  S.myDice    = msg.dice;
  S.myDiceHidden = !!msg.dice_hidden;
  S.obligado     = msg.obligado || null;
  S.obligadoDice = msg.visible_dice || {};
  S.roundNum  = msg.round_number;
  S.totalDice = msg.total_dice;
  S.initialTotalDice = msg.initial_total_dice ?? 0;
  if (msg.has_passed !== undefined) S.hasPassed = msg.has_passed;
  if (msg.ghost_cooldown !== undefined) S.ghostCooldown = msg.ghost_cooldown;
  if (msg.ghost_failures !== undefined) S.ghostFailures = msg.ghost_failures;

  // Merge updated player counts
  Object.assign(S.players, msg.players);

  // Toggle eliminated panel based on dice count after ghost revival
  applyEliminatedMode(myDiceCount() === 0);

  renderMyDice(true);
  renderOtherPlayers();
  document.getElementById('disp-round').textContent = S.roundNum;
  document.getElementById('disp-total').textContent = S.totalDice;
  document.getElementById('my-name-disp').textContent = S.playerName;
  if (S.playerAvatar) {
    document.getElementById('my-name-disp').textContent = `${S.playerAvatar} ${S.playerName}`;
  }
}

function onTurn(msg) {
  S.currentPid       = msg.player_id;
  S.currentBid       = msg.current_bid;
  S.activePaso       = msg.active_paso || null;
  S.direction        = msg.direction ?? 1;
  S.roundFirstPlayer = msg.round_first_player ?? '';
  S.hasFirstAction   = msg.has_first_action ?? false;
  S.obligado         = msg.obligado || null;
  S.lastMoves        = msg.last_moves || {};
  S.phase            = 'playing';
  closeObligadoModal();

  const timeoutSeconds = Number(msg.turn_timeout_seconds || 0);
  if (timeoutSeconds > 0) {
    startTurnCountdown(timeoutSeconds);
  } else {
    stopTurnCountdown();
  }

  const isMe = S.currentPid === S.playerId;
  const name = S.players[S.currentPid]?.name || msg.player_name;

  const banner  = document.getElementById('turn-banner');
  const myArea  = document.querySelector('.my-area');
  const bidPanel = document.getElementById('bid-panel');

  banner.textContent = isMe ? '¡Tu turno!' : `Turno de ${name}`;

  if (isMe && !S.isSpectator) {
    banner.classList.remove('my-turn', 'my-turn-entry');
    // Trigger reflow para reiniciar la animación de entrada
    void banner.offsetWidth;
    banner.classList.add('my-turn', 'my-turn-entry');
    banner.addEventListener('animationend', () => {
      banner.classList.remove('my-turn-entry');
    }, { once: true });

    myArea?.classList.add('my-turn');
    bidPanel?.classList.add('my-turn');
  } else {
    banner.classList.remove('my-turn', 'my-turn-entry');
    myArea?.classList.remove('my-turn');
    bidPanel?.classList.remove('my-turn');
  }

  updateBidDisplay();
  updateDirectionIndicator();
  updateControls();
  renderOtherPlayers();
  updateFastForward();

  if (isMe && !S.isSpectator) {
    playSfx('yourTurn');
    if ('vibrate' in navigator) navigator.vibrate([150, 80, 150]);
    resetBidInputs();
    notifyTurnIfHidden();
    if (VoiceState.active) { startVoice(); }
  } else {
    resetBidInputs(); // dibuja las cantidades ya, para que nada se corra cuando me toque
    stopTurnTitleBlink();
    stopVoice();
  }
}

function onBidMade(msg) {
  _applyChallengeCooldown();
  playSfxFor('bid', msg.bid?.player_id);
  hideTimeoutActionHint();
  S.currentBid = msg.bid;
  S.activePaso = null;  // la apuesta reemplaza al paso como acción activa
  S.hasFirstAction = true;
  const b = msg.bid;
  const name = S.players[b.player_id]?.name || b.player_name;
  log(`${name}: ${b.quantity} × ${faceName(b.face)}`, 'bid');
  updateBidDisplay();
  updateDirectionIndicator();
  updateControls();
}

function onPasoMade(msg) {
  _applyChallengeCooldown();
  playSfxFor('paso', msg.passer_id);
  hideTimeoutActionHint();
  S.activePaso = { player_id: msg.passer_id, player_name: msg.passer_name };
  if (msg.passer_id === S.playerId) S.hasPassed = true;
  S.hasFirstAction = true;
  const name = S.players[msg.passer_id]?.name || msg.passer_name;
  log(`${name}: PASO`, 'paso');
  updateBidDisplay();
  updateDirectionIndicator();
  updateControls();
}

function onDirectionSet(msg) {
  S.direction = msg.direction === 'cw' ? 1 : -1;
  const arrow = msg.direction === 'cw' ? '↻' : '↺';
  const name  = S.players[msg.player_id]?.name || msg.player_name;
  log(`${name} eligió sentido ${arrow}`, 'system');
  updateDirectionIndicator();
  updateControls();
  showDirectionEffect(msg.direction);
}

function showDirectionEffect(dir) {
  // En 3D una flecha da la vuelta por el paño, sin tapar nada.
  if (window.Table3D?.showDirection(dir === 'cw')) return;
  const overlay = document.getElementById('direction-overlay');
  if (!overlay) return;
  const icon = overlay.querySelector('.dir-icon i');
  if (icon) {
    icon.className = dir === 'cw' ? 'fa-solid fa-rotate-right' : 'fa-solid fa-rotate-left';
  }
  // Centrada en la mesa, no en la ventana (que incluye el panel lateral).
  const table = document.querySelector('.game-table')?.getBoundingClientRect();
  if (table?.width) {
    Object.assign(overlay.style, {
      left: `${table.left}px`, top: `${table.top}px`,
      width: `${table.width}px`, height: `${table.height}px`, right: 'auto', bottom: 'auto',
    });
  }
  overlay.style.display = '';
  // Reiniciar animación re-clonando
  const wrapper = overlay.querySelector('.dir-icon');
  if (wrapper) {
    const clone = wrapper.cloneNode(true);
    wrapper.replaceWith(clone);
  }
  // Ocultar al terminar la animación (1s)
  clearTimeout(overlay._hideTimer);
  overlay._hideTimer = setTimeout(() => { overlay.style.display = 'none'; }, 1000);
}

function onReveal(msg) {
  const odds = challengeOdds(msg); // antes de tocar los dados en juego
  playSfxFor('reveal', msg.challenger_id);
  stopTurnCountdown();
  S.phase = 'reveal';
  S._lastChallengeAt = 0;
  S._lastDudoAt = 0;
  if (_challengeCooldownTimer) { clearTimeout(_challengeCooldownTimer); _challengeCooldownTimer = null; }
  S.lastLossPlayerId = msg.loser_id || null;
  S.dieDelta = {};
  if (msg.action === 'dudo' || msg.action === 'calzo') {
    S.lastActionPlayerId = msg.challenger_id || null;
    S.lastActionType = msg.action;
  } else {
    S.lastActionPlayerId = null;
    S.lastActionType = null;
  }
  // Actualizar racha del retador según éxito/fracaso del dudo o calzo
  // Las animaciones se difieren hasta después de todos los renderOtherPlayers()
  let _streakGainCid = null, _streakLoseRect = null, _streakLoseLoserRect = null;
  if (msg.challenger_id && (msg.action === 'dudo' || msg.action === 'calzo' || msg.action === 'paso')) {
    const challengerWon = msg.action === 'calzo' ? !!msg.calzo_success
      : msg.action === 'dudo' ? !msg.bid_holds
      : !msg.paso_valid; // paso: gavilán exitoso = correcto
    const cid = msg.challenger_id;
    const prevStreak = S.streaks[cid] || 0;
    // Capturar rect del badge ANTES de re-renderizar (para animación de pérdida)
    if (!challengerWon && prevStreak >= 2)
      _streakLoseRect = _getStreakBadgeEl(cid)?.getBoundingClientRect() ?? null;
    if (challengerWon) {
      S.streaks[cid] = prevStreak + 1;
      if (S.streaks[cid] > (S.bestStreaks[cid] || 0)) S.bestStreaks[cid] = S.streaks[cid];
      if (S.streaks[cid] >= 2) _streakGainCid = cid;
      // Also reset the loser's streak (bidder/passer correctly duded)
      const lid = msg.loser_id;
      if (lid && lid !== cid) {
        const loserPrev = S.streaks[lid] || 0;
        if (loserPrev >= 2)
          _streakLoseLoserRect = _getStreakBadgeEl(lid)?.getBoundingClientRect() ?? null;
        S.streaks[lid] = 0;
      }
    } else {
      S.streaks[cid] = 0;
    }
    renderStreakBadges();
  }
  // El fantasma que acertó vuela sobre su víctima antes de volver a tener dados.
  if (msg.ghost_revival) {
    const victim = msg.loser_id && msg.loser_id !== msg.challenger_id ? msg.loser_id : msg.bid?.player_id || msg.passer_id;
    if (victim) showScare(msg.challenger_id, victim);
  }
  // Los gavilanes fantasma fallidos eran secretos: se destapan junto con los dados.
  (msg.ghost_fails || []).forEach((f, i) => setTimeout(() => showGhostFizzle(f.player_id), 900 + i * 500));
  // Después de los dados, para que las fichas caigan en las tarjetas ya redibujadas.
  if (msg.bets?.length) setTimeout(() => showBets(msg.bets), 700);
  document.getElementById('ghost-bet')?.remove();
  // Guardar dados revelados para mostrarlos en la mesa
  S.revealDice    = msg.all_dice || {};
  S.revealBidFace = (msg.action === 'paso') ? null : (msg.bid?.face ?? null);
  hideControls();
  // Quitar indicadores de turno activo
  const banner = document.getElementById('turn-banner');
  if (banner) {
    banner.classList.remove('my-turn', 'my-turn-entry');
    banner.textContent = msg.action === 'calzo' ? '¡Calzo!' : '¡Dudo!';
  }
  if (!S.isSpectator) document.getElementById('wait-msg').textContent = 'Se destapan los dados';
  updateBidButton();
  updateBidProb();
  document.querySelector('.my-area')?.classList.remove('my-turn');
  document.getElementById('bid-panel')?.classList.remove('my-turn');
  // Mostrar dados revelados en la mesa
  renderMyDice();
  renderOtherPlayers();
  renderMyActionBadge();
  showReveal(msg);
  // Animar dado saliendo del cacho (pérdida)
  if (msg.loser_id) showDieDelta(msg.loser_id, -1);
  if (msg.loser_id && S.players[msg.loser_id]) {
    S.players[msg.loser_id].dice_count = Math.max(0, (S.players[msg.loser_id].dice_count || 0) - 1);
    renderOtherPlayers();
  }
  // Actualizar conteo y animar dado entrando al cacho (recuperación)
  if (msg.challenger_gained && msg.challenger_id) {
    if (S.players[msg.challenger_id]) {
      S.players[msg.challenger_id].dice_count += 1;
      renderOtherPlayers();
      if (msg.challenger_id === S.playerId) {
        renderMyDice();
      }
    }
    showDieDelta(msg.challenger_id, 1);
  }

  // Animaciones de racha: ahora que todos los renders terminaron, el badge está en su estado final
  if (_streakGainCid) animateStreakGain(_streakGainCid);
  if (_streakLoseRect) animateStreakLose(_streakLoseRect);
  if (_streakLoseLoserRect) animateStreakLose(_streakLoseLoserRect);

  const bid = msg.bid || null;

  if (msg.challenger_id === S.playerId) {
    let actionSuccess = false;
    if (msg.action === 'calzo') {
      actionSuccess = !!msg.calzo_success;
      if (actionSuccess) S.pendingStats.calzoOk += 1;
      else S.pendingStats.calzoFail += 1;
    } else if (msg.action === 'dudo') {
      actionSuccess = !msg.bid_holds;
      if (actionSuccess) S.pendingStats.dudoOk += 1;
      else S.pendingStats.dudoFail += 1;
    } else if (msg.action === 'paso') {
      actionSuccess = !msg.paso_valid;
      if (actionSuccess) S.pendingStats.dudoOk += 1;
      else S.pendingStats.dudoFail += 1;
    }
    // Save XP immediately — always positive, just more if correct
    const actionXpResult = awardActionXp(msg.action, actionSuccess);
    if (actionXpResult && actionXpResult.unlockedEmojis.length > 0) {
      showToast(`¡Desbloqueaste: ${actionXpResult.unlockedEmojis.join(', ')}! (Nv. ${actionXpResult.newLevel})`);
    }
    // Check achievements for this action
    checkAchievements({
      dudoSuccess: msg.action === 'dudo' && actionSuccess,
      calzoSuccess: msg.action === 'calzo' && actionSuccess,
      isGavilan: !!msg.is_gavilan && msg.action === 'dudo' && actionSuccess,
      myDiceCount: S.myDice.length || (S.players[S.playerId]?.dice_count ?? 5),
      dudoOkThisGame: S.pendingStats.dudoOk,
      bidPlayerDifficulty: S.players[msg.bid?.player_id]?.bot_difficulty ?? null,
    });
  }

  if (msg.is_gavilan) {
    playSfxFor('gavilan', msg.challenger_id);
  }

  const eventType = msg.action === 'paso' ? 'GAVILAN' : msg.action === 'calzo' ? 'CALZO' : 'DUDO';
  const bidder_name = bid ? (S.players[bid.player_id]?.name || bid.player_name) : null;
  const { result, effects, message: resultText } = resolveGameEvent({
    type:             eventType,
    challenger_name:  msg.challenger_name,
    passer_name:      msg.passer_name,
    bidder_name,
    bid:              bid ? { quantity: bid.quantity, face: bid.face } : { quantity: 0, face: 0 },
    actual_count:     msg.actual_count,
    paso_valid:       !!msg.paso_valid,
    challenger_gained: !!msg.challenger_gained,
    is_gavilan:       !!msg.is_gavilan,
  });
  const resultClass = result.endsWith('_CORRECTO') ? 'win' : 'lose';

  renderRevealResult(msg, odds);

  log(resultText, resultClass);

  if (msg.ghost_revival) {
    log(`👻 ¡${msg.challenger_name} revivió con Gavilán Fantasma!`, 'win');
  }

  for (const f of msg.ghost_fails || []) {
    log(`👻 ${f.player_id === S.playerId ? 'Fallaste' : `${f.name} falló`} un Gavilán Fantasma`, 'lose');
  }

  if (resultClass === 'win') playSfx('win');
  if (resultClass === 'lose') playSfx('lose');

  startRevealCountdown(Number(msg.reveal_seconds || 7));
}

function onNewRound(msg) {
  stopTurnCountdown();
  // 1 XP por sobrevivir la ronda anterior: solo a quien sigue con dados.
  if (S.roundNum > 0 && !S.isSpectator && (S.players[S.playerId]?.dice_count ?? 0) > 0) {
    awardRoundXp();
  }
  S.roundNum      = msg.round_number;
  S.currentBid       = null;
  S.activePaso       = null;
  S._lastChallengeAt = 0;
  S._lastDudoAt = 0;
  if (_challengeCooldownTimer) { clearTimeout(_challengeCooldownTimer); _challengeCooldownTimer = null; }
  S.hasPassed        = false;
  S.revealDice       = {};
  S.revealBidFace    = null;
  S.lastActionPlayerId = null;
  S.lastActionType = null;
  S.roundFirstPlayer   = '';
  S.hasFirstAction     = false;
  S.lastLossPlayerId   = null;
  S.obligado           = msg.obligado || null;
  S.obligadoDice       = {};
  S.phase              = 'playing';
  hideReveal();
  updateDirectionIndicator();
  updateBidDisplay();
  log(`─── Ronda ${S.roundNum}${S.obligado ? ' (obligada)' : ''} ───`, 'round');
  playSfx('roll');
  renderOtherPlayers();
  renderMyActionBadge();
}

function renderStreakBadges() {
  renderOtherPlayers();
  const myStreak = S.streaks[S.playerId] || 0;
  const nameEl = document.getElementById('my-name-disp');
  if (nameEl) {
    nameEl.textContent = S.playerAvatar ? `${S.playerAvatar} ${S.playerName}` : S.playerName;
  }
  const streakBadge = document.getElementById('my-streak-badge');
  if (streakBadge) {
    if (myStreak >= 2) {
      streakBadge.textContent = `🔥${myStreak}`;
      streakBadge.title = `${myStreak} dudo/calzo correctos consecutivos`;
      streakBadge.style.display = '';
    } else {
      streakBadge.style.display = 'none';
    }
  }
}

function _getStreakBadgeEl(pid) {
  if (pid === S.playerId) return document.getElementById('my-streak-badge');
  const card = document.querySelector(`[data-pid="${pid}"]`);
  return card ? card.querySelector('.streak-badge') : null;
}

function animateStreakGain(pid) {
  // Preferir el badge; si no está disponible (rival = elemento dinámico), usar la carta como destino
  const badgeEl = _getStreakBadgeEl(pid);
  const isBadgeVisible = badgeEl && badgeEl.isConnected && badgeEl.style.display !== 'none';
  let targetEl;
  if (isBadgeVisible) {
    targetEl = badgeEl;
  } else if (pid !== S.playerId) {
    targetEl = document.querySelector(`[data-pid="${pid}"]`);
  } else {
    return; // propio badge ocultado explícitamente (racha < 2)
  }
  if (!targetEl) return;

  const rect = targetEl.getBoundingClientRect();
  if (!rect.width && !rect.height) return;

  const targetX = rect.left + rect.width / 2;
  const targetY = rect.top + rect.height / 2;
  const startX  = window.innerWidth * 0.5;
  const startY  = window.innerHeight * 0.45;

  const flame = document.createElement('span');
  flame.textContent = '🔥';
  flame.className = 'streak-gain-flame';
  flame.style.left = '50vw';
  flame.style.top  = '45vh';
  flame.style.transform = 'translate(-50%, -50%) scale(0.4)';
  flame.style.opacity   = '0';
  document.body.appendChild(flame);

  const dx = targetX - startX;
  const dy = targetY - startY;

  // Double-rAF: el primero confirma estado inicial al compositor, el segundo dispara la transición
  requestAnimationFrame(() => requestAnimationFrame(() => {
    flame.style.transition = 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease-out';
    flame.style.transform  = 'translate(-50%, -50%) scale(1.15)';
    flame.style.opacity    = '0.92';
  }));

  setTimeout(() => {
    flame.style.transition = 'transform 0.65s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.4s ease-in 0.25s';
    flame.style.transform  = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.22)`;
    flame.style.opacity    = '0';
  }, 450);

  // Re-consultar el badge al momento del pulse (el DOM puede haber sido reconstruido)
  setTimeout(() => {
    const badge = _getStreakBadgeEl(pid);
    if (badge && badge.isConnected) {
      badge.classList.add('streak-badge--pulse');
      setTimeout(() => badge.classList.remove('streak-badge--pulse'), 550);
    }
  }, 980);

  setTimeout(() => flame.remove(), 1250);
}

function animateStreakLose(rect) {
  if (!rect) return;
  const ghost = document.createElement('span');
  ghost.className = 'streak-badge streak-lose-anim';
  ghost.textContent = '🔥';
  ghost.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;` +
    `width:${rect.width}px;height:${rect.height}px;pointer-events:none;z-index:9999;box-sizing:border-box;`;
  document.body.appendChild(ghost);
  setTimeout(() => ghost.remove(), 600);
}

function renderMyActionBadge() {
  const badge = document.getElementById('my-action-badge');
  const selfCard = document.getElementById('self-card');
  if (!badge) return;
  if (S.lastActionPlayerId === S.playerId && S.lastActionType) {
    badge.className = `player-action-badge action-${S.lastActionType}`;
    badge.textContent = S.lastActionType === 'dudo' ? '🎲 ¡DUDO!' : '🔒 ¡CALZO!';
    badge.style.display = '';
    if (selfCard) {
      selfCard.classList.remove('action-dudo', 'action-calzo');
      selfCard.classList.add(`action-${S.lastActionType}`);
    }
  } else {
    badge.style.display = 'none';
    if (selfCard) selfCard.classList.remove('action-dudo', 'action-calzo');
  }
}

function onEliminated(msg) {  if (S.players[msg.player_id])
    S.players[msg.player_id].dice_count = 0;
  playSfxFor('eliminated', msg.player_id);
  log(`${msg.player_name} fue eliminado`, 'elim');
  renderOtherPlayers();
  if (msg.player_id === S.playerId) applyEliminatedMode(true);
}

// Suma la partida terminada a mis estadísticas, logros y XP.
function recordFinishedGame(msg, won) {
  const stats = loadStats();
  stats.gamesPlayed += 1;
  stats.roundsPlayed += Math.max(1, S.roundNum || 0);
  if (won) stats.gamesWon += 1;
  for (const key of ['dudoOk', 'dudoFail', 'calzoOk', 'calzoFail']) stats[key] += S.pendingStats[key];
  saveStats(stats);

  const lost = msg.player_stats?.[S.playerId]?.dice_lost ?? 0;
  checkAchievements({
    isGameOver: true,
    won,
    noDiceLost: lost === 0, // recuperarlos no cuenta: hay que no perder ninguno
    myDiceCount: S.myDice.length || (S.players[S.playerId]?.dice_count ?? 0),
    dudoOkThisGame: S.pendingStats.dudoOk,
    stats,
    botOpponentDifficulties: Object.values(S.players)
      .filter(p => p.is_bot && p.id !== S.playerId)
      .map(p => p.bot_difficulty),
  });

  // Lo de cada desafío ya se sumó en el reveal: aquí va lo de terminar y ganar.
  return awardGameOverXp({ won });
}

// Récords propios superados en la partida que acaba de terminar (llegan tras guardarse).
function onNewRecords(msg) {
  const section = document.getElementById('go-records');
  const list = (msg.records || []).filter(r => RECORDS[r.kind]);
  if (!section || !list.length) return;
  section.querySelector('ul').replaceChildren(...list.map(recordItem));
  section.style.display = '';
}

// ── GAME-OVER: standings / stats / achievements ──
function onGameOver(msg) {
  stopTurnCountdown();
  S.phase = 'game_over';
  const countdown = document.getElementById('reveal-countdown');
  if (countdown.textContent) countdown.textContent = revealCountdownText();
  document.getElementById('toast').classList.remove('show'); // un aviso de la ronda ya no viene al caso
  // Se reinicia ahora y no al cerrar el overlay: mientras tanto otros pueden aceptar la revancha.
  for (const p of Object.values(S.players)) if (!p.is_bot) p.ready = false;
  renderMoments(msg);
  document.getElementById('go-records').style.display = 'none';
  const isLoserMode = msg.result_mode === 'loser';
  S.winnerId = isLoserMode ? null : msg.winner_id;
  // Después de que se vio irse el último dado.
  if (S.winnerId) setTimeout(() => {
    if (S.phase !== 'game_over' || S.winnerId !== msg.winner_id) return;
    syncTable3D();
    if (window.Table3D?.isActive()) window.Table3D.celebrate(S.winnerId === S.playerId && !S.isSpectator ? null : S.winnerId);
    else window.Gestures2D?.celebrate(cardOf(S.winnerId));
  }, 2700);
  const titleText = isLoserMode
    ? `═══ ${msg.loser_name} PERDIÓ ═══`
    : `═══ ${msg.winner_name} GANÓ ═══`;
  log(titleText, isLoserMode ? 'lose' : 'win');

  const isWinner = !isLoserMode && msg.winner_id === S.playerId;
  const isLoser = isLoserMode && msg.loser_id === S.playerId;
  const won = isLoserMode ? !isLoser : isWinner;
  // Mirar no es jugar: un espectador no suma partidas, logros ni XP.
  const xpResult = S.isSpectator ? null : recordFinishedGame(msg, won);
  if (!S.isSpectator && msg.titles?.some(t => t.emoji === '🍀' && t.player_id === S.playerId)) unlockAchievement('lucky');
  // Preparar el overlay ya, pero mostrarlo al terminar el countdown de reveal (7 s)
  const overlay = document.getElementById('game-over-overlay');
  if (isLoserMode) {
    document.getElementById('go-title').textContent = isLoser ? 'Perdiste' : 'Fin de la partida';
    document.getElementById('go-winner').textContent = `${msg.loser_name} quedó como perdedor`;
  } else {
    document.getElementById('go-title').textContent = isWinner ? '¡Ganaste!' : 'Fin de la partida';
    document.getElementById('go-winner').textContent = isWinner && msg.standings?.length > 1
      ? `Le ganaste a ${msg.standings.length - 1} ${msg.standings.length === 2 ? 'rival' : 'rivales'}`
      : `${msg.winner_name} es el ganador`;
  }

  // Build XP summary to show in overlay
  let xpLines = xpResult ? `+${xpResult.xpGained} XP` : '';
  if (xpResult && xpResult.newLevel > xpResult.oldLevel) {
    xpLines += ` · ¡Subiste al nivel ${xpResult.newLevel}!`;
  }
  if (xpResult?.unlockedEmojis.length > 0) {
    xpLines += ` · Desbloqueaste: ${xpResult.unlockedEmojis.join(', ')}`;
  }
  const goXp = document.getElementById('go-xp');
  if (goXp) goXp.textContent = xpLines;

  // Build standings table with stats
  const goTbody = document.querySelector('#go-standings tbody');
  if (goTbody && Array.isArray(msg.standings) && msg.standings.length > 1) {
    goTbody.innerHTML = '';
    msg.standings.forEach((entry, i) => {
      const pos = i + 1;
      const tr = document.createElement('tr');
      tr.className = 'go-standing-row';
      const isSelf = entry.id === S.playerId;
      if (isSelf) tr.classList.add('go-standing-row--self');

      const ps = msg.player_stats?.[entry.id] || {};
      const streak = ps.streak || 0;
      const hd = ps.hardest_dudo || null;
      const gav = ps.gavilanes || null;
      const gho = ps.ghost || null;

      tr.innerHTML =
        `<td class="go-pos">${pos}</td>` +
        `<td class="go-player"><span class="go-avatar">${entry.avatar}</span><span class="go-sname">${escapeHtml(entry.name)}</span></td>` +
        `<td class="stat-cell">${streak >= 2 ? streak : '—'}</td>` +
        `<td class="stat-cell">${ps.pasos || '—'}</td>` +
        `<td class="stat-cell"${gav ? ` data-tooltip="Gavilanes ${gav}"` : ''}>${gav || '—'}</td>` +
        `<td class="stat-cell"${gho ? ` data-tooltip="Fantasma ${gho}"` : ''}>${gho || '—'}</td>` +
        `<td class="stat-cell"${hd ? ` data-tooltip="Dudo a ${escapeHtml(hd)}"` : ''}>${hd ? escapeHtml(hd) : '—'}</td>` +
        `<td class="stat-cell">${ps.dice_lost || '—'}</td>` +
        `<td class="stat-cell calzo-col">${ps.calzo_gains || '—'}</td>` +
        `<td class="stat-cell">${ps.dice_taken || '—'}</td>`;
      goTbody.appendChild(tr);
    });
    const showCalzo = !!(msg.rules?.calzo_recovers_on_turn);
    document.getElementById('go-standings').classList.toggle('show-calzo', showCalzo);
    document.getElementById('go-standings').style.display = '';
    hideEmptyStatColumns(document.getElementById('go-standings'));
  } else if (goTbody) {
    document.getElementById('go-standings').style.display = 'none';
  }

  // Los espectadores no juegan la revancha: solo vuelven al lobby.
  const canRematch = !S.isSpectator;
  const rematchBtn = document.getElementById('btn-rematch');
  if (rematchBtn) rematchBtn.style.display = canRematch ? '' : 'none';
  const rematchHint = document.getElementById('go-rematch-hint');
  if (rematchHint) rematchHint.style.display = canRematch ? '' : 'none';

  const revealSeconds = Number(msg.reveal_seconds || 7);
  S.showGameOver = () => {
    clearTimeout(S.gameOverTimer);
    S.gameOverTimer = S.showGameOver = null;
    hideReveal();
    const endSfx = isLoserMode ? (isLoser ? 'lose' : 'win') : (isWinner ? 'win' : 'lose');
    playSfx(endSfx);
    overlay.style.display = 'flex';
  };
  S.gameOverTimer = setTimeout(() => S.showGameOver?.(), Math.max(0, revealSeconds) * 1000);
  stopVoice();
}

// Una columna sin datos solo ocupa espacio (en el celular empujaba fuera a las que sí tienen).
function hideEmptyStatColumns(table) {
  const rows = [...table.querySelectorAll('tbody tr')];
  table.querySelectorAll('thead th').forEach((th, i) => {
    if (!th.classList.contains('stat-cell')) return;
    const empty = rows.every(r => r.cells[i].textContent === '—');
    [th, ...rows.map(r => r.cells[i])].forEach(cell => cell.classList.toggle('stat-empty', empty));
  });
}

// Momentos destacados y títulos de la partida (los calcula el servidor).
function renderMoments(msg) {
  const card = (item, cls) => {
    const el = document.createElement('li');
    el.className = `go-moment ${cls}` + (item.player_id === S.playerId ? ' go-moment--self' : '');
    const add = (tag, className, text) => {
      const node = document.createElement(tag);
      node.className = className;
      node.textContent = text;
      return node;
    };
    const body = document.createElement('div');
    body.append(
      add('span', 'go-moment-title', item.title),
      add('strong', 'go-moment-player', item.player_name),
      add('span', 'go-moment-detail', item.round ? `${item.detail} · ronda ${item.round}` : item.detail),
    );
    const emoji = add('span', 'go-moment-emoji', item.emoji);
    emoji.setAttribute('aria-hidden', 'true');
    el.append(emoji, body);
    return el;
  };
  const fill = (id, items, cls) => {
    const section = document.getElementById(id);
    if (!section) return;
    const list = Array.isArray(items) ? items : [];
    section.style.display = list.length ? '' : 'none';
    section.querySelector('ul').replaceChildren(...list.map(item => card(item, cls)));
  };
  fill('go-highlights', msg.highlights, 'go-moment--highlight');
  fill('go-titles', msg.titles, 'go-moment--title');
}

function closeGameOver() {
  if (S.gameOverTimer !== null) { clearTimeout(S.gameOverTimer); S.gameOverTimer = null; }
  stopTurnCountdown();
  document.getElementById('game-over-overlay').style.display = 'none';
  S.phase = 'lobby';
  for (const p of Object.values(S.players)) {
    p.dice_count = initialDice();
  }
  S.isReady = false;
  showScreen('lobby');
  document.getElementById('lobby-form').style.display = 'none';
  document.getElementById('lobby-room').style.display = 'flex';
  renderLobbyPlayers();
  renderAvatarPicker(); // refresh locked/unlocked state after XP gain
  renderLevelBadge();
  applySpectatorMode();
  renderLobbySpectatorControls();
  renderLobbyRules();
  updateStartButton();
  updateReadyButton(false);
  document.getElementById('btn-ready').classList.remove('btn-start');
}

// Revancha: volver al lobby ya listo. Si el anfitrión la pidió, la partida
// arranca sola apenas todos estén listos (ver onAllReady).
function rematch() {
  closeGameOver();
  if (S.isSpectator) return;
  S.autoStartPending = true;
  if (!S.isReady) toggleReady();
  showToast(S.isHost
    ? 'Revancha: empieza sola cuando todos estén listos'
    : 'Listo para la revancha. Esperando al resto…');
}

function onError(msg) {
  playSfx('error');
  showToast(msg.message, true);
}

// ══════════════════════════════════  EMOJI  ════════════════════════════════════

// Fuente de verdad: /static/emojis.json  (compartido con el servidor)
// Se carga una sola vez al inicio; vacío hasta que resuelva el fetch.
let THROWABLE_EMOJIS = [];
fetch('/static/emojis.json')
  .then(r => r.json())
  .then(data => { THROWABLE_EMOJIS = data; })
  .catch(() => { /* si falla, el array queda vacío y los emojis simplemente no aparecen */ });

// Cuántos emojis se muestran en la primera fila (sin expandir)
const EMOJI_ROW_SIZE = 5;

function throwEmoji(targetPid, emoji) {
  if (!S.ws || S.ws.readyState !== WebSocket.OPEN) return;
  if (!S.rules?.allow_throwable_emojis) return;
  send({ type: 'emoji', target_id: targetPid, emoji });
}

// ══════════════════════════════  QUICK CHAT  ═══════════════════════════════════

// Fuente de verdad: /static/quick_phrases.json (compartido con el backend, game/manager.py _BOT_PHRASES / ALLOWED_QUICK_PHRASES)
// Frases rápidas. El frontend solo usa `text`; `categories` es para los bots.
let QUICK_PHRASES = [
  { text: '¡Dudo!',          categories: ['truth_dudo'] },
  { text: '¿Seguro?',        categories: ['confusion', 'taunt'] },
  { text: 'No te creo',      categories: ['truth_dudo', 'bluff'] },
  { text: 'Buen bluff',      categories: ['bluff', 'taunt'] },
  { text: 'No compro',       categories: ['truth_dudo', 'confusion'] },
  { text: 'Qué cara',        categories: ['taunt'] },
  { text: 'Bien jugado',     categories: ['truth_bid', 'taunt'] },
  { text: 'Era obvio',       categories: ['taunt'] },
  { text: 'Todo calculado',  categories: ['taunt', 'bluff'] },
  { text: 'Interesante...',  categories: ['confusion'] },
  { text: 'Qué confianza',   categories: ['taunt'] },
  { text: 'Te salió buena',  categories: ['taunt', 'confusion'] },
  { text: 'GG',              categories: ['truth_bid'] },
];

fetch('/static/quick_phrases.json')
  .then(r => r.json())
  .then(data => {
    if (Array.isArray(data) && data.length > 0 && data.every(p => typeof p.text === 'string'))
      QUICK_PHRASES = data;
  })
  .catch(() => { /* se queda con el fallback */ });

let QUICK_AUDIO_CLIPS = [];
let SYSTEM_AUDIO_CLIPS = [];
let PLAYER_EXTRA_AUDIO_CLIPS = [];
let OWN_PLAYER_AUDIO_CLIPS = [];
const QUICK_AUDIO_BY_ID = new Map();
const QUICK_AUDIO_PLAYERS = new Map();
const QUICK_AUDIO_PANNERS = new Map();
let PLAYER_AUDIO_MAX_SLOTS = 3;
let PLAYER_AUDIO_MAX_SECONDS = 7;

/**
 * Cantidad de slots de audio desbloqueados para un nivel dado: 0 en el nivel
 * mínimo, PLAYER_AUDIO_MAX_SLOTS en MAX_LEVEL, proporcional entre medio.
 * Debe coincidir exactamente con `max_audio_slots_for_level` en game/audio_clips.py.
 */
function maxAudioSlotsForLevel(level) {
  const lvl = Math.max(1, Math.min(level || 1, MAX_LEVEL));
  return Math.round((lvl / MAX_LEVEL) * PLAYER_AUDIO_MAX_SLOTS);
}

/** Nivel mínimo necesario para desbloquear un slot (1..PLAYER_AUDIO_MAX_SLOTS). */
function audioSlotUnlockLevel(slot) {
  for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
    if (maxAudioSlotsForLevel(lvl) >= slot) return lvl;
  }
  return MAX_LEVEL;
}

function audioClipKey(clip) {
  if (!clip) return '';
  return `${clip.kind || 'player'}:${clip.id}`;
}

function audioClipKeyFromMsg(kind, id) {
  return `${kind || 'player'}:${id}`;
}

function rebuildQuickAudioCatalog() {
  QUICK_AUDIO_CLIPS = [...SYSTEM_AUDIO_CLIPS, ...PLAYER_EXTRA_AUDIO_CLIPS];
  QUICK_AUDIO_BY_ID.clear();
  QUICK_AUDIO_CLIPS.forEach(item => QUICK_AUDIO_BY_ID.set(audioClipKey(item), item));
  QUICK_AUDIO_PLAYERS.clear();
  _disconnectQuickAudioPanners();
}

function normalizeAudioEmoji(value) {
  return (typeof value === 'string' && value.trim()) ? value.trim() : '🎵';
}

function normalizeAudioColor(value) {
  if (typeof value !== 'string') return null;
  const color = value.trim();
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color) ? color.toLowerCase() : null;
}

function _hexToRgb(hexColor) {
  const hex = hexColor.replace('#', '');
  const normalized = hex.length === 3
    ? hex.split('').map(c => c + c).join('')
    : hex;
  const int = parseInt(normalized, 16);
  return {
    r: (int >> 16) & 255,
    g: (int >> 8) & 255,
    b: int & 255,
  };
}

function _rgba(hexColor, alpha) {
  const { r, g, b } = _hexToRgb(hexColor);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function applyAudioButtonTheme(btn, clip) {
  const color = normalizeAudioColor(clip?.color);
  if (!color) return;
  btn.style.setProperty('--audio-btn-bg', _rgba(color, 0.14));
  btn.style.setProperty('--audio-btn-border', _rgba(color, 0.5));
  btn.style.setProperty('--audio-btn-bg-hover', _rgba(color, 0.26));
  btn.style.setProperty('--audio-btn-border-hover', _rgba(color, 0.75));
  btn.style.setProperty('--audio-btn-icon', color);
}

/**
 * Construye el botón visual de un audio (icono + nombre). La identificación
 * del dueño (para audios de jugador) NO va dentro del botón: se muestra como
 * encabezado del grupo al que pertenece (ver `_renderAudioBoard`).
 */
function _buildAudioClipButtonEl(clip) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ef-audio-btn';
  btn.title = 'Escuchar';
  const icon = document.createElement('span');
  icon.className = 'ef-audio-icon';
  icon.textContent = normalizeAudioEmoji(clip.emoji);
  const label = document.createElement('span');
  label.className = 'ef-audio-label';
  label.textContent = clip.label;
  btn.append(icon, label);
  applyAudioButtonTheme(btn, clip);
  return btn;
}

/**
 * Renderiza una lista de clips dentro de `container`: los de sistema van
 * sueltos en una fila (sin encabezado, no tienen dueño); los de jugador se
 * agrupan por dueño con un encabezado discreto tipo:
 *
 *     Ana
 *     ─────────────
 *     [audio1] [audio2]
 *
 *     Beto
 *     ─────────────
 *     [audio3]
 *
 * `onClipClick(clip, event)` se llama al hacer click en cualquier botón.
 */
function _renderAudioBoard(container, clips, onClipClick) {
  container.innerHTML = '';

  const makeRow = (list) => {
    if (list.length === 0) return null;
    const row = document.createElement('div');
    row.className = 'ef-audio-row';
    list.forEach(clip => {
      const btn = _buildAudioClipButtonEl(clip);
      btn.addEventListener('click', (e) => onClipClick(clip, e));
      row.appendChild(btn);
    });
    return row;
  };

  const allClips = clips || [];
  const systemClips = allClips.filter(c => c.kind !== 'player');
  if (systemClips.length > 0) {
    container.appendChild(makeRow(systemClips));
  }

  const groups = new Map();
  const groupOrder = [];
  const playerClips = allClips.filter(c => c.kind === 'player');
  playerClips.forEach(clip => {
    const key = clip.ownerAnonId || `clip-${clip.id}`;
    if (!groups.has(key)) {
      groups.set(key, {
        isOwn: !!(clip.ownerAnonId && S.anonId && clip.ownerAnonId === S.anonId),
        ownerName: clip.ownerName || 'Jugador',
        clips: [],
      });
      groupOrder.push(key);
    }
    groups.get(key).clips.push(clip);
  });

  // Ensure own group exists when in a room, even without clips
  if (S.roomId && S.anonId) {
    const ownKey = S.anonId;
    if (!groups.has(ownKey)) {
      groups.set(ownKey, { isOwn: true, ownerName: 'Tú', clips: [] });
      groupOrder.push(ownKey);
    }
  }

  groupOrder.sort((a, b) => (groups.get(b).isOwn ? 1 : 0) - (groups.get(a).isOwn ? 1 : 0));

  groupOrder.forEach(key => {
    const group = groups.get(key);
    const wrap = document.createElement('div');
    wrap.className = 'ef-audio-group';
    const name = document.createElement('div');
    name.className = 'ef-audio-group-name';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = group.isOwn ? 'Tú' : group.ownerName;
    name.appendChild(nameSpan);
    if (group.isOwn) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'ef-audio-group-edit';
      editBtn.innerHTML = '<i class="fa-solid fa-pen"></i>';
      editBtn.title = 'Gestionar tus audios';
      editBtn.addEventListener('click', (e) => { e.stopPropagation(); openAudioManagerModal(); });
      name.appendChild(editBtn);
    }
    const row = makeRow(group.clips);
    if (row) {
      wrap.append(name, row);
    } else {
      const emptyHint = document.createElement('div');
      emptyHint.className = 'ef-audio-empty-hint';
      emptyHint.textContent = group.isOwn ? 'Aún no tienes audios. Usa el lápiz para subir uno.' : 'Sin audios';
      wrap.append(name, emptyHint);
    }
    container.appendChild(wrap);
  });
}

function clearQuickAudioClips() {
  QUICK_AUDIO_CLIPS = [];
  SYSTEM_AUDIO_CLIPS = [];
  PLAYER_EXTRA_AUDIO_CLIPS = [];
  OWN_PLAYER_AUDIO_CLIPS = [];
  QUICK_AUDIO_BY_ID.clear();
  QUICK_AUDIO_PLAYERS.clear();
  _disconnectQuickAudioPanners();
  if (_efPopup) _efBuildPopup();
  renderSpectatorAudioButtons();
  renderAudioManagerModal();
}

async function refreshQuickAudioClips() {
  if (!S.roomId) {
    clearQuickAudioClips();
    return;
  }

  const anonId = S.anonId || getOrCreateAnonId();
  if (!anonId) {
    clearQuickAudioClips();
    return;
  }

  try {
    const systemRes = await fetch('/api/audio_clips/system');
    if (!systemRes.ok) throw new Error('system_audio_fetch_failed');
    const systemPayload = await systemRes.json();
    SYSTEM_AUDIO_CLIPS = (Array.isArray(systemPayload?.clips) ? systemPayload.clips : [])
      .map(item => {
        if (!item || typeof item.id !== 'string' || typeof item.stream_url !== 'string') return null;
        return {
          kind: 'system',
          id: item.id,
          label: (typeof item.label === 'string' && item.label.trim()) ? item.label.trim() : item.id,
          emoji: normalizeAudioEmoji(item.emoji),
          color: normalizeAudioColor(item.color),
          streamUrl: item.stream_url,
        };
      })
      .filter(Boolean);

    const connectedHumans = Object.values(S.players || {})
      .filter(p => p && p.id !== S.playerId && !p.is_bot && p.connected && p.anon_id);
    const anonToName = new Map(connectedHumans.map(p => [p.anon_id, p.name || 'Jugador']));
    const presentAnonIds = [...new Set(connectedHumans.map(p => p.anon_id))];
    if (!presentAnonIds.includes(anonId)) {
      presentAnonIds.push(anonId);
      anonToName.set(anonId, S.playerName || 'Tú');
    }

    const ownClips = [];
    const extras = [];
    for (const ownerAnonId of presentAnonIds) {
      const res = await fetch(`/api/player/${encodeURIComponent(ownerAnonId)}/audio_clips?room_id=${encodeURIComponent(S.roomId)}`);
      if (!res.ok) continue;
      const payload = await res.json();
      if (ownerAnonId === anonId) {
        PLAYER_AUDIO_MAX_SLOTS = Number.isInteger(payload?.max_slots) ? payload.max_slots : 2;
        PLAYER_AUDIO_MAX_SECONDS = Number.isFinite(payload?.max_seconds) ? payload.max_seconds : 7;
      }
      const rows = Array.isArray(payload?.clips) ? payload.clips : [];
      rows.forEach(item => {
        const id = Number(item?.id);
        if (!Number.isInteger(id) || typeof item.stream_url !== 'string') return;
        const ownerName = anonToName.get(ownerAnonId) || 'Jugador';
        const clip = {
          kind: 'player',
          id,
          ownerAnonId,
          ownerName,
          slot: Number.isInteger(item.slot) ? item.slot : null,
          label: (typeof item.label === 'string' && item.label.trim()) ? item.label.trim() : `Audio ${id}`,
          emoji: normalizeAudioEmoji(item.emoji),
          color: normalizeAudioColor(item.color),
          durationSeconds: Number.isFinite(item.duration_seconds) ? item.duration_seconds : null,
          streamUrl: item.stream_url,
        };
        extras.push(clip);
        if (ownerAnonId === anonId) ownClips.push(clip);
      });
    }

    OWN_PLAYER_AUDIO_CLIPS = ownClips.sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99));
    PLAYER_EXTRA_AUDIO_CLIPS = extras;
    rebuildQuickAudioCatalog();

    if (_efPopup) _efBuildPopup();
    renderSpectatorAudioButtons();
    renderAudioManagerModal();
  } catch (_) {
    clearQuickAudioClips();
  }
}

function sendQuickChat(phrase) {
  if (!S.ws || S.ws.readyState !== WebSocket.OPEN) return;
  send({ type: 'quick_chat', phrase });
}

function sendAudioClip(kind, clipId) {
  if (!S.ws || S.ws.readyState !== WebSocket.OPEN) return;
  const normalizedKind = kind === 'system' ? 'system' : 'player';
  if (!QUICK_AUDIO_BY_ID.has(audioClipKeyFromMsg(normalizedKind, clipId))) return;
  send({ type: 'audio_clip', clip_kind: normalizedKind, clip_id: clipId });
}

function getAudioClipMeta(kind, clipId) {
  return QUICK_AUDIO_BY_ID.get(audioClipKeyFromMsg(kind, clipId)) || null;
}

/**
 * Conecta (una sola vez por elemento) un <audio> al grafo de Web Audio a
 * través de un StereoPannerNode, para poder ubicarlo espacialmente según la
 * posición del jugador que lo disparó. El volumen se sigue controlando con
 * `audio.volume` (no se enruta por masterGain, para no atenuar dos veces);
 * el panner solo agrega el balance izquierda/derecha.
 */
function _panForAudioElement(audio, key, pan) {
  const ctx = ensureAudioCtx();
  if (!ctx || !ctx.createStereoPanner) return;
  let panner = QUICK_AUDIO_PANNERS.get(key);
  if (!panner) {
    try {
      const source = ctx.createMediaElementSource(audio);
      panner = ctx.createStereoPanner();
      source.connect(panner);
      panner.connect(ctx.destination);
      QUICK_AUDIO_PANNERS.set(key, panner);
    } catch (_) {
      return; // el elemento ya estaba conectado o el navegador no soporta esto: se reproduce sin pan
    }
  }
  panner.pan.value = Math.max(-1, Math.min(1, pan || 0));
}

function _disconnectQuickAudioPanners() {
  QUICK_AUDIO_PANNERS.forEach(panner => { try { panner.disconnect(); } catch (_) {} });
  QUICK_AUDIO_PANNERS.clear();
}

function playAudioClipById(kind, clipId, fallbackUrl = null, pid = null) {
  unlockAudio();
  const meta = getAudioClipMeta(kind, clipId);
  const src = meta?.streamUrl || fallbackUrl;
  if (!src) return null;
  let audio = QUICK_AUDIO_PLAYERS.get(src);
  if (!audio) {
    audio = new Audio(src);
    audio.preload = 'auto';
    QUICK_AUDIO_PLAYERS.set(src, audio);
  }
  audio.currentTime = 0;
  audio.volume = AudioState.muted ? 0 : AudioState.volume;
  _panForAudioElement(audio, src, pid ? panForPid(pid) : 0);
  audio.play().catch(() => {});
  return audio;
}

function onAudioClip(msg) {
  const isSelf = msg.from_id === S.playerId;
  const actorLabel = isSelf ? 'Tú' : msg.from_name;
  const clipMeta = getAudioClipMeta(msg.clip_kind, msg.clip_id);
  const clipLabel = msg.clip_label || clipMeta?.label || msg.clip_id;
  const clipEmoji = normalizeAudioEmoji(msg.clip_emoji || clipMeta?.emoji);
  const bubbleText = `${clipEmoji} ${clipLabel}`;
  log(`${msg.from_avatar} ${actorLabel}: ${bubbleText}`, 'chat');
  const audioEl = playAudioClipById(msg.clip_kind, msg.clip_id, msg.clip_url || null, msg.from_id);
  const isPlayer = isSelf || !!document.querySelector(`#other-players .player-card[data-pid="${msg.from_id}"]`);
  if (isPlayer) {
    _showQuickChatBubble(msg.from_id, bubbleText, audioEl);
  } else {
    showSpectatorQcDisplay(`${msg.from_avatar} ${msg.from_name}: ${bubbleText}`);
  }
}

function onAudioClipsUpdated(msg) {
  void msg;
  refreshQuickAudioClips();
}


function onQuickChat(msg) {
  const isSelf = msg.from_id === S.playerId;
  const label = isSelf ? 'Tú' : msg.from_name;
  log(`${msg.from_avatar} ${label}: ${msg.phrase}`, 'chat');
  // Si el emisor es un espectador (no tiene carta en la mesa) → mostrar en el display central
  const isPlayer = isSelf || !!document.querySelector(`#other-players .player-card[data-pid="${msg.from_id}"]`);
  if (isPlayer) {
    _showQuickChatBubble(msg.from_id, msg.phrase);
  } else {
    showSpectatorQcDisplay(`${msg.from_avatar} ${msg.from_name}: ${msg.phrase}`);
  }
}

// Las cartas laterales quedan pegadas al borde: correr el globo para que no se corte.
function keepBubbleOnScreen(bubble) {
  // En 2D, si arriba chocaría con los botones de la mesa, sale bajo la carta.
  const table = bubble.closest('.game-table');
  if (table && !table.classList.contains('table-3d')) {
    bubble.classList.toggle('below', bubble.getBoundingClientRect().top < table.getBoundingClientRect().top + 44);
  }
  bubble.style.marginLeft = bubble.style.marginBottom = '';
  // offset* no dependen de la animación de entrada.
  const card = bubble.parentElement;
  const box = card.getBoundingClientRect();
  const width = bubble.offsetWidth;
  const left = box.left + bubble.offsetLeft - (card.classList.contains('seat-top') ? 0 : width / 2);
  const shift = Math.max(0, 8 - left) - Math.max(0, left + width - (window.innerWidth - 8));
  if (shift) bubble.style.marginLeft = `${shift}px`;
  const top = box.top + bubble.offsetTop;
  if (top < 4) bubble.style.marginBottom = `${top - 4}px`;
}

function _showQuickChatBubble(fromId, phrase, audioEl = null) {
  const card = fromId === S.playerId
    ? document.getElementById('self-card')
    : document.querySelector(`#other-players .player-card[data-pid="${fromId}"]`);
  if (!card) return;
  const existing = card.querySelector('.qc-bubble');
  if (existing) existing.remove();
  const bubble = document.createElement('div');
  bubble.className = 'qc-bubble';
  bubble.textContent = phrase;
  card.appendChild(bubble);
  keepBubbleOnScreen(bubble);
  if (audioEl) {
    const startedAt = Date.now();
    const removeBubble = () => { if (bubble.parentNode) bubble.remove(); };
    const MIN_MS = 3000;
    audioEl.addEventListener('ended', () => {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= MIN_MS) {
        removeBubble();
      } else {
        setTimeout(removeBubble, MIN_MS - elapsed);
      }
    }, { once: true });
    audioEl.addEventListener('error', removeBubble, { once: true });
    const d = audioEl.duration;
    const safeMs = (d && isFinite(d) && d > 0) ? Math.max(Math.round(d * 1000) + 1000, MIN_MS) : 10000;
    setTimeout(removeBubble, safeMs);
  } else {
    setTimeout(() => bubble.remove(), 3000);
  }
}

let _spectatorQcTimer = null;
function showSpectatorQcDisplay(phrase) {
  const el = document.getElementById('spectator-qc-display');
  if (!el) return;
  if (_spectatorQcTimer) { clearTimeout(_spectatorQcTimer); _spectatorQcTimer = null; }
  el.textContent = phrase;
  el.style.display = 'block';
  el.classList.remove('spectator-qc-fadeout');
  // Forzar reflow para reiniciar animación
  void el.offsetWidth;
  _spectatorQcTimer = setTimeout(() => {
    el.classList.add('spectator-qc-fadeout');
    setTimeout(() => { el.style.display = 'none'; el.classList.remove('spectator-qc-fadeout'); }, 400);
    _spectatorQcTimer = null;
  }, 3000);
}

function renderSpectatorAudioButtons() {
  const label = document.getElementById('spectator-audios-label');
  const grid = document.getElementById('spectator-audios-grid');
  if (!grid) return;

  if (label) label.style.display = '';
  grid.style.display = 'flex';
  _renderAudioBoard(grid, QUICK_AUDIO_CLIPS, (clip) => {
    sendAudioClip(clip.kind, clip.id);
    showSpectatorQcDisplay(`${normalizeAudioEmoji(clip.emoji)} ${clip.label}`);
  });
}

/**
 * Construye la tarjeta de un slot de audio del jugador: bloqueada (con el
 * motivo/nivel requerido), vacía (con formulario de subida) u ocupada (con
 * datos del clip + reproducir/borrar + formulario para reemplazar).
 */
function _buildAudioSlotCard(slot, clip, level) {
  const unlockedSlots = maxAudioSlotsForLevel(level);
  const locked = slot > unlockedSlots;

  const card = document.createElement('div');
  card.className = 'audio-slot-card' + (locked ? ' audio-slot-card--locked' : '');

  const header = document.createElement('div');
  header.className = 'audio-slot-header';
  const title = document.createElement('span');
  title.className = 'audio-slot-title';
  title.textContent = `Slot ${slot}`;
  header.appendChild(title);

  const badge = document.createElement('span');
  if (locked) {
    badge.className = 'audio-slot-badge audio-slot-badge--locked';
    badge.innerHTML = '<i class="fa-solid fa-lock" aria-hidden="true"></i> Bloqueado';
  } else if (clip) {
    badge.className = 'audio-slot-badge audio-slot-badge--filled';
    badge.textContent = 'Ocupado';
  } else {
    badge.className = 'audio-slot-badge audio-slot-badge--empty';
    badge.textContent = 'Vacío';
  }
  header.appendChild(badge);
  card.appendChild(header);

  if (locked) {
    const reason = document.createElement('p');
    reason.className = 'audio-slot-reason';
    reason.textContent = `Se desbloquea en el nivel ${audioSlotUnlockLevel(slot)} (tu nivel actual: ${level}).`;
    card.appendChild(reason);
    return card;
  }

  if (clip) {
    const current = document.createElement('div');
    current.className = 'audio-slot-current';
    const info = document.createElement('span');
    info.className = 'custom-audio-row-info';
    info.textContent = `${normalizeAudioEmoji(clip.emoji)} ${clip.label}${clip.durationSeconds ? ` · ${clip.durationSeconds.toFixed(1)}s` : ''}`;
    const actions = document.createElement('span');
    actions.className = 'custom-audio-row-actions';
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'audio-manager-row-btn';
    playBtn.title = 'Escuchar';
    playBtn.innerHTML = '<i class="fa-solid fa-play" aria-hidden="true"></i>';
    playBtn.addEventListener('click', () => playAudioClipById('player', clip.id, clip.streamUrl));
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'audio-manager-row-btn audio-manager-row-btn--danger';
    delBtn.title = 'Borrar este audio';
    delBtn.innerHTML = '<i class="fa-solid fa-trash" aria-hidden="true"></i>';
    delBtn.addEventListener('click', () => deleteCustomAudioClip(slot));
    actions.append(playBtn, delBtn);
    current.append(info, actions);
    card.appendChild(current);
  }

  const form = document.createElement('div');
  form.className = 'audio-slot-form';

  const nameInp = document.createElement('input');
  nameInp.type = 'text';
  nameInp.maxLength = 28;
  nameInp.placeholder = 'Nombre del botón';
  nameInp.className = 'lp-audio-input';
  nameInp.value = clip ? clip.label : '';

  const emojiInp = document.createElement('input');
  emojiInp.type = 'text';
  emojiInp.maxLength = 8;
  emojiInp.placeholder = '🎵';
  emojiInp.className = 'lp-audio-input lp-audio-input-emoji';
  emojiInp.value = clip ? normalizeAudioEmoji(clip.emoji) : '';

  const colorInp = document.createElement('input');
  colorInp.type = 'color';
  colorInp.className = 'lp-audio-input lp-audio-input-color';
  colorInp.value = (clip && normalizeAudioColor(clip.color)) ? clip.color : '#22c55e';

  const fileInp = document.createElement('input');
  fileInp.type = 'file';
  fileInp.accept = 'audio/*';
  fileInp.className = 'lp-audio-input';

  const uploadBtn = document.createElement('button');
  uploadBtn.type = 'button';
  uploadBtn.className = 'btn btn-sm';
  uploadBtn.innerHTML = `<i class="fa-solid fa-upload" aria-hidden="true"></i> ${clip ? 'Reemplazar' : 'Subir'}`;

  const inputs = { nameInp, emojiInp, colorInp, fileInp, uploadBtn };
  uploadBtn.addEventListener('click', () => uploadAudioSlot(slot, inputs));

  form.append(nameInp, emojiInp, colorInp, fileInp, uploadBtn);
  card.appendChild(form);

  return card;
}

/**
 * Administrador de audios: modal in-game (accesible desde el botón fijo
 * junto al control de sonido). Muestra los audios de siempre (sistema,
 * fijos) y, como extra, hasta PLAYER_AUDIO_MAX_SLOTS audios personalizados
 * del jugador — cada slot se desbloquea según su nivel (ver
 * `maxAudioSlotsForLevel`); los bloqueados informan en qué nivel se abren.
 */
function renderAudioManagerModal() {
  if (!S.roomId) {
    closeAudioManagerModal();
    const systemList = document.getElementById('audio-manager-system-list');
    const list = document.getElementById('audio-manager-list');
    if (systemList) systemList.innerHTML = '';
    if (list) list.innerHTML = '';
    return;
  }

  const systemList = document.getElementById('audio-manager-system-list');
  const list = document.getElementById('audio-manager-list');
  const maxEl = document.getElementById('audio-manager-max-seconds');
  const progressEl = document.getElementById('audio-manager-slots-progress');
  if (maxEl) maxEl.textContent = `${PLAYER_AUDIO_MAX_SECONDS}`;

  if (systemList) {
    if (SYSTEM_AUDIO_CLIPS.length === 0) {
      systemList.innerHTML = '';
      const hint = document.createElement('p');
      hint.className = 'audio-manager-empty-hint';
      hint.textContent = 'No hay audios predeterminados configurados.';
      systemList.appendChild(hint);
    } else {
      _renderAudioBoard(systemList, SYSTEM_AUDIO_CLIPS, (clip) => playAudioClipById(clip.kind, clip.id, clip.streamUrl));
    }
  }

  const { level } = loadLevelData();
  const unlockedSlots = maxAudioSlotsForLevel(level);

  if (progressEl) {
    progressEl.textContent = `Nivel ${level} · ${unlockedSlots} de ${PLAYER_AUDIO_MAX_SLOTS} audios desbloqueados`;
  }

  if (list) {
    list.innerHTML = '';
    for (let slot = 1; slot <= PLAYER_AUDIO_MAX_SLOTS; slot++) {
      const clip = OWN_PLAYER_AUDIO_CLIPS.find(c => c.slot === slot);
      list.appendChild(_buildAudioSlotCard(slot, clip, level));
    }
  }
}

function openAudioManagerModal() {
  if (!S.roomId) {
    showToast('Debes estar dentro de una sala para gestionar audios', true);
    return;
  }
  renderAudioManagerModal();
  const modal = document.getElementById('audio-manager-modal');
  if (modal) {
    modal.style.display = 'flex';
    modal.addEventListener('click', _onAudioManagerOverlayClick);
  }
  refreshQuickAudioClips();
}

function _onAudioManagerOverlayClick(e) {
  const modal = document.getElementById('audio-manager-modal');
  if (e.target === modal) closeAudioManagerModal();
}

function _audioManagerHasUnsavedFiles() {
  const list = document.getElementById('audio-manager-list');
  if (!list) return false;
  const fileInputs = list.querySelectorAll('.audio-slot-form input[type="file"]');
  return Array.from(fileInputs).some(inp => inp.files.length > 0);
}

function closeAudioManagerModal() {
  if (_audioManagerHasUnsavedFiles()) {
    if (!confirm('Tienes archivos de audio seleccionados sin subir. ¿Seguro que quieres cerrar?')) return;
  }
  const modal = document.getElementById('audio-manager-modal');
  if (modal) {
    modal.style.display = 'none';
    modal.removeEventListener('click', _onAudioManagerOverlayClick);
  }
}

async function deleteCustomAudioClip(slot) {
  const anonId = S.anonId || getOrCreateAnonId();
  if (!anonId || !S.roomId) {
    showToast('Debes estar dentro de una sala para borrar audios', true);
    return;
  }
  try {
    const res = await fetch(`/api/player/${encodeURIComponent(anonId)}/audio_clips/${slot}?room_id=${encodeURIComponent(S.roomId)}`, {
      method: 'DELETE',
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(payload?.detail || 'No se pudo borrar el audio', true);
      return;
    }
    showToast(`Audio ${slot} borrado`);
    await refreshQuickAudioClips();
  } catch (_) {
    showToast('Error de conexión al borrar audio', true);
  }
}

async function _readAudioDurationFromFile(file) {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio');
    const objectUrl = URL.createObjectURL(file);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const duration = Number(audio.duration);
      URL.revokeObjectURL(objectUrl);
      resolve(Number.isFinite(duration) ? duration : null);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('audio_metadata_error'));
    };
    audio.src = objectUrl;
  });
}

async function uploadAudioSlot(slot, { nameInp, emojiInp, colorInp, fileInp, uploadBtn }) {
  const anonId = S.anonId || getOrCreateAnonId();
  if (!anonId || !S.roomId) {
    showToast('Debes estar dentro de una sala para subir audios', true);
    return;
  }

  const label = (nameInp?.value || '').trim();
  const emoji = (emojiInp?.value || '').trim();
  const color = colorInp?.value || '';
  const file = fileInp?.files?.[0];

  if (!label) {
    showToast('Ingresa un nombre para el audio', true);
    return;
  }
  if (!file) {
    showToast('Selecciona un archivo de audio', true);
    return;
  }

  try {
    const duration = await _readAudioDurationFromFile(file);
    if (duration == null) {
      showToast('No se pudo leer la duración del audio', true);
      return;
    }
    if (duration > PLAYER_AUDIO_MAX_SECONDS + 0.05) {
      showToast(`El audio no puede durar más de ${PLAYER_AUDIO_MAX_SECONDS}s`, true);
      return;
    }
  } catch (_) {
    showToast('Archivo de audio inválido', true);
    return;
  }

  const formData = new FormData();
  formData.append('room_id', S.roomId);
  formData.append('slot', String(slot));
  formData.append('label', label);
  formData.append('emoji', emoji || '🎵');
  formData.append('color', color || '');
  formData.append('display_name', S.playerName || '');
  formData.append('level', String(loadLevelData().level));
  formData.append('file', file);

  if (uploadBtn) uploadBtn.disabled = true;
  try {
    const res = await fetch(`/api/player/${encodeURIComponent(anonId)}/audio_clips`, {
      method: 'POST',
      body: formData,
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(payload?.detail || 'No se pudo guardar el audio', true);
      return;
    }
    showToast(`Audio ${slot} guardado`);
    if (fileInp) fileInp.value = '';
    await refreshQuickAudioClips();
  } catch (_) {
    showToast('Error de conexión al subir audio', true);
  } finally {
    if (uploadBtn) uploadBtn.disabled = false;
  }
}



// ══════════════════════════════  GESTOS Y FANTASMAS  ══════════════════════════
// Quien no está en la mesa es undefined y yo soy null: así los nombra la mesa 3D.
const seatOf = (pid) => (pid === S.playerId && !S.isSpectator ? null : pid);
const tableAvoid = () => [...document.querySelectorAll('.game-table .player-card, .bid-area, .my-label')].map((el) => el.getBoundingClientRect());
const GESTURE_COOLDOWN_MS = 2600;
let _gestureAt = -Infinity;

function sendGesture(kind, targetId = null, extra = {}) {
  if (S.isSpectator || performance.now() - _gestureAt < GESTURE_COOLDOWN_MS) return;
  _gestureAt = performance.now();
  send({ type: 'gesture', kind, target_id: targetId, ...extra });
}

const cardOf = (pid) => (pid === S.playerId && !S.isSpectator
  ? document.getElementById('self-card') : document.querySelector(`.player-card[data-pid="${pid}"]`));

// La mesa 3D dibuja sus gestos y fantasmas; en 2D lo hace gestures.js.
function playGesture(name, args3d, args2d, opts) {
  if (window.Table3D?.isActive()) return Table3D[name](...args3d, { avoid: tableAvoid(), ...opts });
  return !!window.Gestures2D?.[name](...args2d, opts);
}

function showScare(fromId, targetId) {
  const onHit = () => {
    playSfxFor('boo', fromId);
    triggerHitEffect(targetId);
    if (targetId === S.playerId && 'vibrate' in navigator) navigator.vibrate([60, 40, 90]);
  };
  if (!playGesture('scare', [seatOf(fromId), seatOf(targetId)], [cardOf(fromId), cardOf(targetId)], { onHit })) onHit();
}

// El gavilán fantasma fallido: se infla, intenta asustar y se desinfla.
const _fizzlingUntil = new Map(); // mientras tanto ese fantasma no puede salir a asustar

function showGhostFizzle(pid) {
  if (S.phase === 'lobby') return;
  _fizzlingUntil.set(pid, performance.now() + 2800);
  playSfxFor('boo', pid);
  playGesture('fizzle', [seatOf(pid)], [cardOf(pid)]);
}

// Los que se responden devolviéndolos: qué se dibuja, qué dice el botón y qué queda en el registro.
const REPLY_GESTURES = {
  stare: { icon: '👀', answer: 'Sostener la mirada', offered: 'te mira fijo' },
  toast: { icon: '🍺', answer: '¡Salud!', offered: 'brinda contigo', done: 'brindan', sfx: 'clink' },
  five: { icon: '✋', answer: 'Chocar', offered: 'te ofrece la mano', done: 'chocan los cinco', sfx: 'clap' },
  rps: { icon: '✊', offered: 'te reta a un cachipún' },
};
const RPS = [['rock', '✊', 'Piedra'], ['paper', '✋', 'Papel'], ['scissors', '✌️', 'Tijera']];
const rpsIcon = (choice) => RPS.find(([id]) => id === choice)?.[1] || '✊';
const REPLY_MS = 8000; // el servidor espera 9 s

function onGesture(msg) {
  const { kind, from_id: from, target_id: target } = msg;
  if (S.phase !== 'playing' && S.phase !== 'reveal') return;
  const one = [[seatOf(from)], [cardOf(from)]];
  const two = [[seatOf(from), seatOf(target)], [cardOf(from), cardOf(target)]];
  const sound = (name) => ({ onHit: () => playSfxFor(name, from) });
  const nameOf = (pid) => (pid === S.playerId && !S.isSpectator ? 'Tú' : S.players[pid]?.name || msg.from_name);
  const gesture = REPLY_GESTURES[kind];
  if (kind === 'scare') {
    if (!(_fizzlingUntil.get(from) > performance.now())) showScare(from, target);
  } else if (kind === 'knock') {
    if (!playGesture('knock', ...one, sound('knock'))) playSfxFor('knock', from);
  } else if (kind === 'rattle' || kind === 'luck') {
    playSfxFor(kind, from);
    playGesture(kind, ...one);
  } else if (gesture && msg.reply) {
    hideGestureReply(target);
    if (kind === 'rps') {
      showRps(msg, nameOf);
    } else if (kind === 'stare') {
      const loser = msg.loser_id;
      const blinked = loser === S.playerId && !S.isSpectator ? '¡Pestañeaste!' : `¡${nameOf(loser)} pestañeó!`;
      window.Gestures2D?.stare(cardOf(from), cardOf(target), {
        duel: true, loses: loser === from ? 'from' : 'to', label: '👀 Duelo de miradas', verdict: blinked, ...sound('stare') });
      setTimeout(() => {
        if (S.phase !== 'playing' && S.phase !== 'reveal') return;
        playSfxFor('blink', loser);
        log(`👀 Duelo de miradas: ${loser === S.playerId && !S.isSpectator ? 'pestañeaste' : `${nameOf(loser)} pestañeó`} primero`, 'chat');
        if (S.phase === 'playing') _showQuickChatBubble(loser, '¡Pestañeé!');
      }, 2800);
    } else {
      const key = `${target}>${from}:${kind}`;
      playGesture('meet', [key, gesture.icon, ...two[0]], [key, gesture.icon, ...two[1]], sound(gesture.sfx));
      const mine = !S.isSpectator && (from === S.playerId || target === S.playerId);
      const other = from === S.playerId ? target : from;
      log(`${gesture.icon} ${mine ? `Tú y ${nameOf(other)}` : `${nameOf(target)} y ${nameOf(from)}`} ${gesture.done}`, 'chat');
    }
  } else if (gesture) {
    if (kind === 'stare') {
      const me = (pid) => pid === S.playerId && !S.isSpectator;
      const label = me(from) ? `👀 Miras fijo a ${nameOf(target)}` : `👀 ${nameOf(from)} ${me(target) ? 'te mira' : `mira a ${nameOf(target)}`} fijo`;
      window.Gestures2D?.stare(cardOf(from), cardOf(target), { label, ...sound('stare') });
    } else {
      const key = `${from}>${target}:${kind}`;
      playGesture('offer', [key, gesture.icon, ...two[0]], [key, gesture.icon, ...two[1]], sound('offer'));
    }
    if (target === S.playerId && !S.isSpectator) {
      log(`${gesture.icon} ${msg.from_name} ${gesture.offered}`, 'chat');
      showGestureReply(kind, from);
    }
  }
}

// El cachipún: las dos manos se agitan, se abren a la vez y la ganadora crece.
function showRps(msg, nameOf) {
  const { from_id: from, target_id: target, winner_id: winner, choices } = msg;
  // Se dibuja en orden: quien retó (el destino de la respuesta) y quien contestó.
  const ids = [target, from];
  const hands = ids.map((id) => rpsIcon(choices[id]));
  const won = winner ? ids.indexOf(winner) : null;
  const key = `${target}>${from}:rps`;
  const opts = { hands, winner: won, onHit: () => playSfxFor(winner ? 'clap' : 'blink', winner || from) };
  playGesture('rps', [key, ...ids.map(seatOf)], [key, ...ids.map(cardOf)], opts);
  setTimeout(() => {
    if (S.phase !== 'playing' && S.phase !== 'reveal') return;
    const me = (id) => id === S.playerId && !S.isSpectator;
    const result = !winner ? 'empate' : me(winner) ? 'ganaste tú' : `gana ${nameOf(winner)}`;
    log(`✊ Cachipún: ${hands[0]} contra ${hands[1]}, ${result}`, 'chat');
    if (winner && S.phase === 'playing') _showQuickChatBubble(winner, '¡Gané!');
  }, 2700);
}

// Botones de respuesta: van sobre mi nombre, donde no tapan la mesa ni los controles.
let _replyTimer = null;
function showReplyButtons(fromId, buttons, ms) {
  hideGestureReply();
  const label = document.querySelector('#self-card .my-label')?.getBoundingClientRect();
  if (!label?.width) return;
  const box = document.createElement('div');
  box.id = 'gesture-reply';
  box.className = 'gesture-replies';
  box.dataset.from = fromId;
  for (const { icon, text, title, onPick } of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gesture-reply';
    btn.style.setProperty('--ms', `${ms}ms`);
    btn.innerHTML = `<span aria-hidden="true">${icon}</span> ${text}`;
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      hideGestureReply();
      onPick();
    });
    box.appendChild(btn);
  }
  // Con las tarjetas 2D mis dados van justo debajo: el botón se corre hacia arriba para no pisarlos.
  const dice = window.Table3D?.isActive() ? null : document.querySelector('#my-dice-row .die')?.getBoundingClientRect();
  box.style.top = `${Math.min(label.top + label.height / 2, dice ? dice.top - 23 : Infinity)}px`;
  document.body.appendChild(box);
  const half = box.offsetWidth / 2 + 6;
  box.style.left = `${Math.min(window.innerWidth - half, Math.max(half, label.left + label.width / 2))}px`;
  _replyTimer = setTimeout(hideGestureReply, ms);
}

// Las tres manos del cachipún; `pick` recibe la elegida.
function showRpsChoice(rivalId, pick) {
  const rival = S.players[rivalId]?.name || '';
  showReplyButtons(rivalId, RPS.map(([id, icon, text]) => (
    { icon, text, title: `${text} contra ${rival}`, onPick: () => pick(id) })), REPLY_MS);
}

function showGestureReply(kind, fromId) {
  const reply = (extra) => send({ type: 'gesture', kind, target_id: fromId, ...extra });
  if (kind === 'rps') {
    showRpsChoice(fromId, (choice) => reply({ choice }));
    return;
  }
  const { icon, answer, offered } = REPLY_GESTURES[kind];
  showReplyButtons(fromId, [{ icon, text: answer, title: `${answer}: ${S.players[fromId]?.name || ''} ${offered}`, onPick: () => reply() }], REPLY_MS);
}

// Un emoji que me tiran se puede devolver; no le quita el lugar a un ofrecimiento pendiente.
function showEmojiReturn(fromId, emoji) {
  if (S.isSpectator || fromId === S.playerId || !S.players[fromId]) return;
  const current = document.getElementById('gesture-reply');
  if (current && !current.dataset.emoji) return;
  showReplyButtons(fromId, [{ icon: emoji, text: 'Devolver', title: `Devolver ${emoji} a ${S.players[fromId].name}`, onPick: () => throwEmoji(fromId, emoji) }], 5000);
  const box = document.getElementById('gesture-reply');
  if (box) box.dataset.emoji = emoji;
}

function hideGestureReply(onlyFrom = null) {
  const box = document.getElementById('gesture-reply');
  if (!box || (typeof onlyFrom === 'string' && box.dataset.from !== onlyFrom)) return;
  clearTimeout(_replyTimer);
  box.remove();
}
window.addEventListener('resize', () => hideGestureReply());

// En 2D el fantasma se levanta de la tarjeta la primera vez que aparece.
const _hadGhost = new Map();
function noteGhost(pid, card) {
  const now = !!card?.querySelector('.ghost-chip');
  if (now && _hadGhost.get(pid) === false && S.phase !== 'lobby' && !window.Table3D?.isActive()) {
    window.Gestures2D?.rise(card);
    playSfxFor('rise', pid);
  }
  _hadGhost.set(pid, now);
}

// Cómo está el fantasma de alguien: ver _ghostParts en table3d.js.
function ghostStateOf(pid) {
  const p = S.players[pid];
  if (!p || p.dice_count > 0) return null;
  if (!S.rules?.allow_ghost_gavilan || !S.rules?.allow_gavilan) return 'idle';
  const wait = pid === S.playerId ? S.ghostCooldown : p.ghost_cooldown;
  return !wait && S.totalDice > Math.floor(S.initialTotalDice * 0.2) ? 'awake' : 'asleep';
}

// El fantasma de las tarjetas 2D.
function makeGhostChip(state) {
  const el = document.createElement('span');
  el.className = `ghost-chip ghost-chip--${state}`;
  el.innerHTML = window.Gestures2D?.ghostSvg() || '👻';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', { awake: 'Fantasma: puede volver', asleep: 'Fantasma dormido', idle: 'Fantasma' }[state]);
  return el;
}

// Los que ensucian la pantalla: vuelan lento y dan tiempo de abrir el paraguas.
const SPLATTY = ['🍅', '🥚', '💩'];
const LOB_MS = 1500;
const _incoming = new Map(); // «quien>a quien» → lanzamiento en el aire
let _umbrellaRound = -1;

function onEmojiThrown(msg) {
  const { from_id: from, target_id: target, emoji, rebound = false } = msg;
  const lob = SPLATTY.includes(emoji) && !rebound;
  const flying = { blocked: false };
  const meNow = target === S.playerId;
  if (lob) _incoming.set(`${from}>${target}`, flying);
  // El sonido va con el golpe, no con el lanzamiento.
  const onHit = () => {
    if (lob) _incoming.delete(`${from}>${target}`);
    if (flying.blocked) {
      playSfxFor('knock', target);
      onEmojiThrown({ from_id: target, target_id: from, emoji, rebound: true });
      return;
    }
    triggerHitEffect(target);
    if (meNow) {
      playSfxFor('emojiHit', from);
      showEmojiReturn(from, emoji);
      window.Gestures2D?.splat(emoji);
    } else {
      window.Gestures2D?.stain(cardOf(target), emoji);
    }
  };
  if (lob && meNow && !S.isSpectator && from !== S.playerId && _umbrellaRound !== S.roundNum) showUmbrellaButton(from, emoji);
  const opts = { avoid: tableAvoid(), onHit, flight: lob ? LOB_MS : undefined, blocked: () => flying.blocked };
  if (window.Table3D?.throwEmoji(seatOf(from), seatOf(target), emoji, opts)) return;
  animateEmojiThrow(from, target, emoji, onHit, opts);
}

// El botón dura un poco menos que el vuelo: si se ve, todavía alcanza.
function showUmbrellaButton(fromId, emoji) {
  showReplyButtons(fromId, [{ icon: '☂️', text: '¡Paraguas!', title: `Tapar ${emoji} con el paraguas (uno por ronda)`,
    onPick: () => send({ type: 'umbrella' }) }], LOB_MS - 200);
  const box = document.getElementById('gesture-reply');
  if (box) box.dataset.emoji = emoji;
}

function onUmbrella(msg) {
  const { by_id: by, from_id: from } = msg;
  const flying = _incoming.get(`${from}>${by}`);
  if (flying) flying.blocked = true;
  const mine = !S.isSpectator && by === S.playerId;
  if (mine) { _umbrellaRound = S.roundNum; hideGestureReply(); }
  if (!window.Table3D?.umbrella(seatOf(by))) window.Gestures2D?.umbrella(cardOf(by));
  log(`☂️ ${mine ? 'Abriste el paraguas' : `${S.players[by]?.name || 'Alguien'} abrió el paraguas`}`, 'chat');
}

// ── Apuestas de quien ya no juega ──
let _bet = { round: -1, target: null };

function renderGhostBet() {
  let box = document.getElementById('ghost-bet');
  const out = S.isSpectator || (S.players[S.playerId]?.dice_count ?? 1) <= 0;
  const home = S.isSpectator ? document.getElementById('bid-panel') : document.getElementById('eliminated-panel');
  if (!out || S.phase !== 'playing' || !home) { box?.remove(); return; }
  const alive = (S.playerOrder || []).filter((pid) => S.players[pid]?.dice_count > 0);
  const chosen = _bet.round === S.roundNum ? _bet.target : null;
  const key = `${S.roundNum}:${chosen}:${alive.join()}`;
  if (box?.dataset.key === key && box.parentElement === home) return;
  box?.remove();
  box = document.createElement('div');
  box.id = 'ghost-bet';
  box.className = 'ghost-bet';
  box.dataset.key = key;
  const title = document.createElement('p');
  title.className = 'ghost-bet-title';
  title.textContent = chosen ? `🔮 Apostaste: pierde ${S.players[chosen]?.name}` : '🔮 ¿Quién pierde esta ronda?';
  const row = document.createElement('div');
  row.className = 'ghost-bet-row';
  for (const pid of alive) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost-bet-btn';
    btn.textContent = S.players[pid].name;
    btn.disabled = !!chosen;
    btn.classList.toggle('is-chosen', pid === chosen);
    btn.addEventListener('click', () => send({ type: 'ghost_bet', target_id: pid }));
    row.appendChild(btn);
  }
  box.append(title, row);
  // Debajo del gavilán fantasma, que corre contra el reloj; el espectador lo ve antes de las frases.
  if (S.isSpectator) home.insertBefore(box, document.getElementById('spectator-phrases'));
  else home.appendChild(box);
}

function onGhostBetOk(msg) {
  _bet = { round: S.roundNum, target: msg.target_id };
  renderGhostBet();
}

// Al destapar: cuántos apostaron por cada uno y quién acertó.
function showBets(bets) {
  const me = S.playerId;
  const by = new Map();
  for (const b of bets) by.set(b.target_id, [...(by.get(b.target_id) || []), b]);
  for (const [pid, list] of by) {
    window.Gestures2D?.crystal(cardOf(pid), `🔮 ${list.length}${list[0].hit ? ' ✓' : ''}`, list[0].hit);
  }
  for (const b of bets) {
    const who = b.id === me ? 'Tú' : b.name;
    log(`🔮 ${who}: ${b.hit ? (b.id === me ? 'acertaste' : 'acertó') : (b.id === me ? 'fallaste' : 'falló')} (${b.hits} de ${b.total})`, b.hit ? 'win' : 'chat');
  }
}

function betLine(bets) {
  const mine = bets.find((b) => b.id === S.playerId);
  const others = bets.filter((b) => b.hit && b !== mine).map((b) => b.name);
  if (mine) {
    return `🔮 ${mine.hit ? '¡Acertaste tu apuesta!' : 'Fallaste tu apuesta'} (${mine.hits} de ${mine.total})${others.length ? ` · también ${others.join(', ')}` : ''}`;
  }
  return others.length ? `🔮 Acertaron la apuesta: ${others.join(', ')}` : '🔮 Nadie acertó la apuesta';
}

/**
 * Sistema de popup de emojis.
 * El popup vive en document.body (position:fixed) para escapar cualquier
 * stacking context. Show/hide se maneja con dos flags booleanos sin timers:
 * _efOverCard y _efOverPopup. Se oculta solo cuando ambos son false.
 */

let _efPopup        = null;
let _efPid          = null;
let _efHideTimer    = null;

function _efHide() {
  if (_efPopup) {
    _efPopup.classList.remove('ef-popup--visible');
    _efPopup.classList.remove('ef-popup--expanded');
    const ch = _efPopup.querySelector('.ef-chevron');
    if (ch) ch.textContent = '›';
    _efPopup.style.top  = '';
    _efPopup.style.left = '';
  }
  _efPid = null;
  _efHideTimer = null;
}

function _efScheduleHide() {
  if (_efHideTimer) return;
  _efHideTimer = setTimeout(_efHide, 400);
}

function _efCancelHide() {
  clearTimeout(_efHideTimer);
  _efHideTimer = null;
}

// Comprueba si el punto (x,y) está dentro del rect de un elemento, con margen opcional
function _efHitTest(el, x, y, margin = 0) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return x >= r.left - margin && x <= r.right + margin && y >= r.top - margin && y <= r.bottom + margin;
}

function _efPosition(card) {
  if (!_efPopup || !card) return;
  // Asegurarse de que el popup está renderizado para medir
  _efPopup.style.top  = '-9999px';
  _efPopup.style.left = '-9999px';
  _efPopup.classList.add('ef-popup--visible');

  const cr = card.getBoundingClientRect();
  const pw = _efPopup.offsetWidth  || 180;
  const ph = _efPopup.offsetHeight || 40;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let top = cr.bottom;
  if (top + ph > vh - 8) top = cr.top - ph;
  top = Math.max(8, Math.min(top, vh - ph - 8));

  let left = cr.left + cr.width / 2 - pw / 2;
  left = Math.max(8, Math.min(left, vw - pw - 8));

  _efPopup.style.top  = `${top}px`;
  _efPopup.style.left = `${left}px`;
}

function _efShow(pid, card) {
  _efCancelHide();
  _efPid = pid;
  _efEnsurePopup();
  _efRefreshPopupLocks();
  _efPosition(card);
}

function _efBuildPopup() {
  if (_efPopup) { _efPopup.remove(); _efPopup = null; }

  const popup = document.createElement('div');
  popup.className = 'ef-popup';

  const row = document.createElement('div');
  row.className = 'ef-row';

  // Crear todos los botones (desbloqueados e bloqueados), se actualizan al mostrar
  THROWABLE_EMOJIS.slice(0, EMOJI_ROW_SIZE).forEach(item => row.appendChild(_efMakeBtn(item)));

  const chevron = document.createElement('button');
  chevron.type = 'button';
  chevron.className = 'ef-chevron';
  chevron.setAttribute('aria-label', 'Más emojis');
  chevron.textContent = '›';
  chevron.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const open = popup.classList.toggle('ef-popup--expanded');
    chevron.textContent = open ? '‹' : '›';
  });
  row.appendChild(chevron);

  const extra = document.createElement('div');
  extra.className = 'ef-extra';
  THROWABLE_EMOJIS.slice(EMOJI_ROW_SIZE).forEach(item => extra.appendChild(_efMakeBtn(item)));

  popup.appendChild(row);
  popup.appendChild(extra);

  // Separador + frases rápidas
  const sep = document.createElement('div');
  sep.className = 'ef-phrases-sep';
  popup.appendChild(sep);

  const phrases = document.createElement('div');
  phrases.className = 'ef-phrases';
  QUICK_PHRASES.forEach(({ text, meaning }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ef-phrase-btn';
    btn.textContent = text;
    btn.dataset.meaning = meaning;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sendQuickChat(text);
      _efHide();
    });
    phrases.appendChild(btn);
  });
  popup.appendChild(phrases);

  {
    const audioSep = document.createElement('div');
    audioSep.className = 'ef-audios-sep';
    popup.appendChild(audioSep);

    const audios = document.createElement('div');
    audios.className = 'ef-audios';
    _renderAudioBoard(audios, QUICK_AUDIO_CLIPS, (clip) => {
      sendAudioClip(clip.kind, clip.id);
      _efHide();
    });
    popup.appendChild(audios);
  }

  // Gestos: sobre un rival, los que van dirigidos; sobre mí, los de toda la mesa.
  const gestures = document.createElement('div');
  gestures.className = 'ef-gestures';
  for (const [kind, icon, label] of [['stare', '👀', 'Mirar fijo'], ['toast', '🍺', 'Brindar'], ['five', '✋', 'Chocar los cinco'], ['rps', '✌️', 'Cachipún'], ['scare', '👻', 'Asustar'],
    ['knock', '✊', 'Golpear la mesa'], ['rattle', '🎲', 'Agitar mi cacho'], ['luck', '🍀', 'Pedir suerte']]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ef-gesture';
    btn.dataset.kind = kind;
    btn.innerHTML = `<span aria-hidden="true">${icon}</span> ${label}`;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const aimed = kind in REPLY_GESTURES || kind === 'scare';
      const rival = _efPid;
      _efHide();
      if (kind === 'rps') showRpsChoice(rival, (choice) => sendGesture(kind, rival, { choice }));
      else sendGesture(kind, aimed ? rival : null);
    });
    gestures.appendChild(btn);
  }
  row.after(gestures);

  // Solo para el anfitrión: aquí y no junto al nombre, donde se tocaba sin querer.
  const kick = document.createElement('button');
  kick.type = 'button';
  kick.className = 'ef-kick';
  kick.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const pid = _efPid;
    _efHide();
    if (pid && S.players[pid]) openKickConfirm(pid, S.players[pid].name);
  });
  popup.appendChild(kick);

  document.body.appendChild(popup);
  _efPopup = popup;
  return popup;
}

function _efMakeBtn(item) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.emojiLevel = item.level;
  btn.dataset.emoji = item.emoji;
  btn.className = 'ef-btn';
  btn.textContent = item.emoji;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const pid = _efPid;
    if (pid) throwEmoji(pid, item.emoji);
  });
  return btn;
}


// Actualiza el estado bloqueado/desbloqueado de cada botón según el nivel actual
function _efRefreshPopupLocks() {
  if (!_efPopup) return;
  const { level } = loadLevelData();
  const isSelf = _efPid === S.playerId;
  // Emojis lanzables: solo sobre oponentes
  const row = _efPopup.querySelector('.ef-row');
  const extra = _efPopup.querySelector('.ef-extra');
  const sep = _efPopup.querySelector('.ef-phrases-sep');
  const phrases = _efPopup.querySelector('.ef-phrases');
  const audioSep = _efPopup.querySelector('.ef-audios-sep');
  const audios = _efPopup.querySelector('.ef-audios');
  if (row) row.style.display = isSelf ? 'none' : '';
  if (extra) { if (isSelf) { extra.style.display = 'none'; _efPopup.classList.remove('ef-popup--expanded'); } else { extra.style.display = ''; } }
  // Frases rápidas + audios: solo sobre la propia carta
  if (sep)      sep.style.display      = isSelf ? '' : 'none';
  if (phrases)  phrases.style.display  = isSelf ? '' : 'none';
  if (audioSep) audioSep.style.display = isSelf ? '' : 'none';
  if (audios)   audios.style.display   = isSelf ? '' : 'none';
  const alive = (S.players[S.playerId]?.dice_count ?? 0) > 0;
  const allowed = { stare: !isSelf, toast: !isSelf, five: !isSelf, rps: !isSelf, scare: !isSelf && !alive, knock: isSelf, rattle: isSelf && alive, luck: isSelf && alive };
  const canGesture = !S.isSpectator && !!S.rules?.allow_throwable_emojis;
  _efPopup.querySelectorAll('.ef-gesture').forEach((b) => { b.style.display = canGesture && allowed[b.dataset.kind] ? '' : 'none'; });
  const kick = _efPopup.querySelector('.ef-kick');
  if (kick) {
    kick.style.display = S.isHost && !isSelf ? '' : 'none';
    kick.textContent = `Expulsar a ${S.players[_efPid]?.name || 'este jugador'}`;
  }
  _efPopup.querySelectorAll('.ef-btn[data-emoji-level]').forEach(btn => {
    const needed = parseInt(btn.dataset.emojiLevel, 10);
    const locked = level < needed;
    btn.disabled = locked;
    btn.classList.toggle('ef-btn--locked', locked);
    btn.title = locked ? `Se desbloquea en nivel ${needed}` : '';
    if (locked) {
      btn.innerHTML = `<span class="ef-btn-emoji">${btn.dataset.emoji}</span><span class="ef-btn-lock">🔒</span>`;
    } else {
      btn.textContent = btn.dataset.emoji;
    }
  });
}

function _efEnsurePopup() {
  if (_efPopup) return _efPopup;
  return _efBuildPopup();
}

function buildEmojiBar(targetPid) {
  const trigger = document.createElement('div');
  trigger.className = 'emoji-bar-trigger';
  trigger.dataset.pid = targetPid;
  if (!S.rules?.allow_throwable_emojis) {
    trigger.style.display = 'none';
  }
  return trigger;
}

function attachEmojiHoverToCard(card) {
  // No usar mouseenter/mouseleave — son poco fiables con elementos superpuestos.
  // En su lugar, mousemove global detecta si el puntero está sobre card o popup.
}

// Listener global de mousemove — única fuente de verdad para show/hide
let _efMoveInited = false;
function maybeInitEmojiHover() {
  if (_efMoveInited) return;
  _efMoveInited = true;

  document.addEventListener('mousemove', (e) => {
    if (S.phase !== 'playing' && S.phase !== 'reveal') {
      if (_efPid) _efHide();
      return;
    }

    // El botón para responder un gesto va sobre mi tarjeta: tocarlo no abre este menú.
    if (e.target.closest?.('#gesture-reply')) return;

    const x = e.clientX, y = e.clientY;

    // ¿Está sobre el popup activo? (margen de 16px para cubrir el gap card→popup)
    if (_efPopup && _efPopup.classList.contains('ef-popup--visible')) {
      if (_efHitTest(_efPopup, x, y, 16)) {
        _efCancelHide();
        return;
      }
    }

    // ¿Está sobre alguna card de rival?
    const cards = document.querySelectorAll('#other-players .player-card[data-pid]');
    for (const card of cards) {
      if (_efHitTest(card, x, y)) {
        const pid = card.dataset.pid;
        if (pid !== _efPid) {
          _efShow(pid, card);
        } else {
          _efCancelHide();
        }
        return;
      }
    }

    // ¿Está sobre la propia carta? (solo frases rápidas, sin emojis lanzables)
    const selfCard = document.getElementById('self-card');
    if (selfCard && _efHitTest(selfCard, x, y)) {
      if (S.playerId !== _efPid) {
        _efShow(S.playerId, selfCard);
      } else {
        _efCancelHide();
      }
      return;
    }

    // Fuera de todo — programar ocultamiento
    if (_efPid) _efScheduleHide();
  });

  document.addEventListener('mouseleave', _efHide);
}

function resetEmojiPopup() {
  _efHide();
}



/**
 * Anima un emoji con trayectoria parabólica hacia el receptor,
 * luego cae al "piso" (bottom del viewport) y da un bote con dirección dinámica.
 */
function animateEmojiThrow(fromId, targetId, emoji, onHit, { flight = 700, blocked } = {}) {
  const getCardCenter = pid => visibleCenter(pid === S.playerId && !S.isSpectator
    ? document.getElementById('self-card')
    : document.querySelector(`.player-card[data-pid="${pid}"]`));

  const from = getCardCenter(fromId);
  const to   = getCardCenter(targetId);

  // Los espectadores no tienen carta: sus emojis salen del centro de la mesa.
  const center = visibleCenter(document.querySelector('.game-table'))
    || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const { x: x0, y: y0 } = from || center;
  const { x: x1, y: y1 } = to || center;

  // Punto de control de Bézier cuadrática: arco hacia arriba proporcional a la distancia
  const dist   = Math.hypot(x1 - x0, y1 - y0);
  const arcH   = Math.min(dist * 0.55, 260);   // altura del arco
  const cpx    = (x0 + x1) / 2;
  const cpy    = Math.min(y0, y1) - arcH;       // siempre por encima del origen

  // Rotación total: para pulgares siempre termina derecho (múltiplo de 360°)
  // para el resto es aleatoria
  const UPRIGHT_EMOJIS = ['👍', '👎'];
  const totalRot = UPRIGHT_EMOJIS.includes(emoji)
    ? (Math.random() < 0.5 ? 1 : -1) * 360 * (1 + Math.floor(Math.random() * 2))
    : (Math.random() < 0.5 ? 1 : -1) * (360 + Math.random() * 360);

  const el = document.createElement('div');
  el.className = 'emoji-projectile';
  el.textContent = emoji;
  Object.assign(el.style, { left: '0px', top: '0px' });
  document.body.appendChild(el);

  // ── Fase 1: vuelo parabólico (Bézier cuadrática) ─────────────────────────
  const FLIGHT_MS = flight;
  let startTs = null;

  function bézier(t, p0, p1, p2) {
    // B(t) = (1-t)²·p0 + 2(1-t)t·p1 + t²·p2
    return (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * p1 + t * t * p2;
  }

  function flyFrame(ts) {
    if (!startTs) startTs = ts;
    let t = Math.min((ts - startTs) / FLIGHT_MS, 1);

    // ease-in-out para el progreso horizontal; aceleración gravitacional en y
    const tEase = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

    const bx = bézier(tEase, x0, cpx, x1);
    const by = bézier(t,     y0, cpy, y1);   // t sin ease → caída natural

    // Escala: crece al salir, se mantiene, se agranda al impactar
    // font-size base es 3rem; escala max = 1.0 para evitar upscaling y pixelado
    const scale = t < 0.1  ? 0.27 + t * 4.6
                : t < 0.85 ? 0.73
                :             0.73 + (t - 0.85) * 1.8; // llega a ~1.0 al impactar

    const rot = totalRot * t;
    const opacity = t < 0.08 ? t / 0.08 : 1;

    el.style.transform = `translate(calc(${bx}px - 50%), calc(${by}px - 50%)) scale(${scale}) rotate(${rot}deg)`;
    el.style.opacity   = opacity;

    if (t < 1) {
      requestAnimationFrame(flyFrame);
    } else {
      // Impacto sobre el receptor. Si abrió el paraguas, aquí se acaba este y sale el rebote.
      if (blocked?.()) { el.remove(); onHit(); return; }
      onHit();
      // Pausa en el punto de impacto para que se vea bien, luego fase 2
      setTimeout(() => bounceFall(el, x1, y1, totalRot), 100);
    }
  }

  requestAnimationFrame(flyFrame);

  // ── Fase 2: caída corta + bote suave (animación de muerte, baja prioridad) ──
  function bounceFall(el, ix, iy, rot) {
    // Bajar z-index: es decorativo, no debe tapar nada importante
    el.style.zIndex = '100';
    el.style.filter = 'none';

    const FALL_DIST = 180 + Math.random() * 40;   // ~180-220px, no hasta el fondo
    // Si el piso cae fuera de la pantalla (mi carta está abajo), rebota en el borde.
    const floorY    = Math.max(iy + 20, Math.min(iy + FALL_DIST, window.innerHeight - 24));

    // Lateral aleatorio puro, lado variable
    const side    = Math.random() < 0.5 ? 1 : -1;
    const lateral = side * (30 + Math.random() * 50);
    const bounceH = 18 + Math.random() * 22;       // bote pequeño: 18-40px

    const FALL_MS   = 260;
    const BOUNCE_MS = 300;

    let fallStart = null;

    function fallFrame(ts) {
      if (!fallStart) fallStart = ts;
      const t = Math.min((ts - fallStart) / FALL_MS, 1);
      const by    = iy + (floorY - iy) * t * t;         // gravedad t²
      const scale = 1 - t * 0.4;                   // parte del tamaño del impacto
      const r     = rot + 25 * t * side;
      const op    = 1 - t * 0.3;
      el.style.transform = `translate(calc(${ix}px - 50%), calc(${by}px - 50%)) scale(${scale}) rotate(${r}deg)`;
      el.style.opacity   = op;

      if (t < 1) {
        requestAnimationFrame(fallFrame);
      } else {
        // Squash mínimo al tocar "piso"
        const r2 = rot + 25 * side;
        el.style.transform = `translate(calc(${ix}px - 50%), calc(${floorY}px - 50%)) scale(0.72, 0.46) rotate(${r2}deg)`;
        setTimeout(() => bounceUp(el, ix, floorY, r2, lateral, bounceH, BOUNCE_MS), 40);
      }
    }

    requestAnimationFrame(fallFrame);
  }

  function bounceUp(el, ix, floorY, rot, lateral, bounceH, dur) {
    let bounceStart = null;

    function bounceFrame(ts) {
      if (!bounceStart) bounceStart = ts;
      const t  = Math.min((ts - bounceStart) / dur, 1);
      const arcY   = floorY - bounceH * 4 * t * (1 - t);
      const bx     = ix + lateral * t;
      const scale  = 0.6 - 0.15 * t;
      const r      = rot + 60 * t * (lateral > 0 ? 1 : -1);
      const opacity = 0.7 * (1 - t);

      el.style.transform = `translate(calc(${bx}px - 50%), calc(${arcY}px - 50%)) scale(${scale}) rotate(${r}deg)`;
      el.style.opacity   = opacity;

      if (t < 1) {
        requestAnimationFrame(bounceFrame);
      } else {
        el.remove();
      }
    }

    requestAnimationFrame(bounceFrame);
  }
}

// Destello en la carta de quien recibe el emoji.
function triggerHitEffect(targetId) {
  const hitEl = targetId === S.playerId
    ? document.getElementById('self-card')
    : document.querySelector(`.player-card[data-pid="${targetId}"]`);
  if (!hitEl) return;
  hitEl.classList.remove('emoji-hit');
  void hitEl.offsetWidth;
  hitEl.classList.add('emoji-hit');
  hitEl.addEventListener('animationend', () => hitEl.classList.remove('emoji-hit'), { once: true });
}


// ══════════════════════════════════  REVEAL UI  ════════════════════════════════
function showReveal(msg) {
  renderRevealCount(msg);
  document.getElementById('reveal-overlay').style.display = 'flex';
  document.body.classList.add('is-revealing');
}

// Backlog #18: resumen grande "Había N × pinta (se apostaron M)" con desglose pinta + ases.
function renderRevealCount(msg) {
  const el = document.getElementById('reveal-count');
  if (!el) return;
  const bid = msg.bid;
  if (!bid || msg.action === 'paso' || typeof msg.actual_count !== 'number') {
    el.style.display = 'none';
    el.replaceChildren();
    return;
  }
  let natural = 0, aces = 0;
  for (const dice of Object.values(msg.all_dice || {})) {
    for (const d of dice || []) {
      if (d === bid.face) natural++;
      else if (d === 1 && bid.face !== 1 && !S.obligado) aces++;
    }
  }
  const main = document.createElement('div');
  main.className = 'rc-main';
  const label = document.createElement('span');
  label.className = 'rc-label';
  label.textContent = 'Había';
  const num = document.createElement('span');
  num.className = 'rc-num';
  num.textContent = msg.actual_count;
  const x = document.createElement('span');
  x.className = 'rc-x';
  x.textContent = '×';
  main.append(label, num, x, makeDie(bid.face, { size: 'sm' }));

  const sub = document.createElement('div');
  sub.className = 'rc-sub';
  const parts = [`se apostaron ${bid.quantity}`];
  if (aces) { // sin ases no hay nada que desglosar
    parts.push(`${natural} ${faceName(bid.face, natural !== 1)} + ${aces} ${faceName(1, aces !== 1)}`);
  }
  sub.textContent = parts.join(' · ');

  const diff = msg.actual_count - bid.quantity;
  el.className = 'reveal-count ' + (diff === 0 ? 'rc-exact' : diff > 0 ? 'rc-over' : 'rc-under');
  el.replaceChildren(main, sub);
  el.style.display = '';
}

// Qué pasó y qué significa para mí: "Dudaste a Sísifo y fallaste" / "Pierdes un dado".
function renderRevealResult(msg, odds = '') {
  const el = document.getElementById('reveal-result');
  if (!el) return;
  const me = S.isSpectator ? null : S.playerId;
  const nameOf = (id, fallback) => S.players[id]?.name || fallback || '';
  const iChallenge = msg.challenger_id === me;
  const challenger = nameOf(msg.challenger_id, msg.challenger_name);
  const ok = msg.action === 'calzo' ? !!msg.calzo_success
    : msg.action === 'paso' ? !msg.paso_valid : !msg.bid_holds;

  let what;
  if (msg.action === 'paso') {
    const mine = !!msg.passer_id && msg.passer_id === me;
    what = `${iChallenge ? 'Dudaste' : `${challenger} dudó`} ${mine ? 'tu paso' : `el paso de ${msg.passer_name}`}`;
  } else {
    const calzo = msg.action === 'calzo';
    const mine = !!msg.bid?.player_id && msg.bid.player_id === me;
    const verb = iChallenge ? (calzo ? 'Calzaste' : 'Dudaste') : (calzo ? 'calzó' : 'dudó');
    const bidder = nameOf(msg.bid?.player_id, msg.bid?.player_name);
    what = iChallenge ? `${verb} a ${bidder}`
      : mine ? `${challenger} te ${verb}` : `${challenger} ${verb} a ${bidder}`;
  }
  what += iChallenge ? (ok ? ' y acertaste' : ' y fallaste') : (ok ? ' y acertó' : ' y falló');
  if (msg.is_gavilan && !msg.ghost_revival) what = `Gavilán: ${iChallenge ? what[0].toLowerCase() + what.slice(1) : what}`;

  const effects = [];
  if (msg.loser_id) {
    const last = (S.players[msg.loser_id]?.dice_count ?? 1) <= 0;
    const mine = msg.loser_id === me;
    effects.push({
      text: `${mine ? 'Pierdes' : `${nameOf(msg.loser_id, 'El rival')} pierde`} ${last ? (mine ? 'tu último dado' : 'su último dado') : 'un dado'}`,
      tone: mine ? 'lose' : '',
    });
  }
  if (msg.challenger_gained) {
    const text = msg.ghost_revival ? (iChallenge ? '👻 ¡Vuelves a la vida!' : `👻 ${challenger} vuelve a la vida`)
      : `${iChallenge ? 'Recuperas' : `${challenger} recupera`} un dado`;
    effects.push({ text, tone: iChallenge ? 'win' : '' });
  }
  if (!effects.length) effects.push({ text: 'Nadie pierde dados', tone: '' });

  const line = (className, text) => {
    const div = document.createElement('div');
    div.className = className;
    div.textContent = text;
    return div;
  };
  const fails = (msg.ghost_fails || []).map((f) => (f.player_id === me ? 'tú' : nameOf(f.player_id, f.name)));
  el.className = 'reveal-result';
  el.replaceChildren(
    line('rr-what', what),
    ...effects.map(e => line(`rr-effect${e.tone ? ` rr-${e.tone}` : ''}`, e.text)),
    ...(fails.length ? [line('rr-ghost', `👻 Gavilán fantasma fallido: ${fails.join(', ')}`)] : []),
    ...(msg.bets?.length ? [line('rr-ghost', betLine(msg.bets))] : []),
    ...(odds ? [line('rr-odds', odds)] : []),
  );
}

function hideReveal() {
  document.getElementById('reveal-overlay').style.display = 'none';
  clearTimeout(revealNextTimer);
  document.getElementById('btn-reveal-next').style.display = 'none';
  document.body.classList.remove('is-revealing');
  const rc = document.getElementById('reveal-count');
  if (rc) { rc.style.display = 'none'; rc.replaceChildren(); }
  const r = document.getElementById('reveal-result');
  if (r) { r.textContent = ''; r.className = 'reveal-result'; }
}

function animateDieLoss(pid) {
  let diceRow;
  if (pid === S.playerId) {
    diceRow = document.getElementById('my-dice-row');
  } else {
    const card = document.querySelector(`.player-card[data-pid="${pid}"]`);
    diceRow = card?.querySelector('.player-card-dice');
  }
  if (!diceRow) return;
  const dice = Array.from(diceRow.querySelectorAll('.die'));
  if (!dice.length) return;
  // Animar el último dado visible
  const target = dice[dice.length - 1];
  target.classList.add('die-lost');
}

function animateDieGain(pid) {
  let diceRow;
  if (pid === S.playerId) {
    diceRow = document.getElementById('my-dice-row');
  } else {
    const card = document.querySelector(`.player-card[data-pid="${pid}"]`);
    diceRow = card?.querySelector('.player-card-dice');
  }
  if (!diceRow) return;
  const dice = Array.from(diceRow.querySelectorAll('.die'));
  if (!dice.length) return;
  // Animar el último dado (el recién recuperado)
  const target = dice[dice.length - 1];
  target.classList.add('die-gained');
  target.addEventListener('animationend', () => target.classList.remove('die-gained'), { once: true });
}

// «Seguir»: termina el resultado apenas todas las personas en juego lo hayan visto.
let revealNextTimer = null;
function showRevealNext() {
  const btn = document.getElementById('btn-reveal-next');
  clearTimeout(revealNextTimer);
  btn.style.display = 'none';
  // Aparece cuando ya se vio quién perdió el dado; así tampoco se toca sin querer al dudar.
  revealNextTimer = setTimeout(() => {
    const people = Object.values(S.players).filter(p => !p.is_bot && p.connected);
    const someoneAlive = people.some(p => p.dice_count > 0);
    const canSkip = !S.isSpectator && (S.phase === 'game_over' || (S.phase === 'reveal'
      && (!someoneAlive || S.players[S.playerId]?.dice_count > 0)));
    if (!canSkip) return;
    btn.disabled = false;
    btn.textContent = 'Seguir';
    btn.style.display = '';
  }, 1500);
}

function sendRevealSeen() {
  const btn = document.getElementById('btn-reveal-next');
  if (btn.disabled || btn.style.display === 'none') return;
  btn.disabled = true;
  playSfx('click');
  if (S.phase === 'game_over') S.showGameOver?.();
  else send({ type: 'reveal_seen' });
}

function onRevealSeen(msg) {
  const btn = document.getElementById('btn-reveal-next');
  if (S.phase !== 'reveal') return;
  if ((msg.player_ids || []).includes(S.playerId)) {
    btn.textContent = msg.missing === 1 ? 'Falta 1' : `Faltan ${msg.missing}`;
  }
}

let countdownTimer = null;
let revealCountdownText = null;
function startRevealCountdown(seconds) {
  if (countdownTimer) clearInterval(countdownTimer);
  const el = document.getElementById('reveal-countdown');
  let remaining = seconds;
  const short = window.innerHeight <= 500; // al lado va el botón «Seguir»
  const text = revealCountdownText = () => `${S.phase === 'game_over' ? (short ? 'Final' : 'Resultado final') : (short ? 'Ronda' : 'Nueva ronda')} en ${remaining}…`;
  el.textContent = text();
  showRevealNext();
  countdownTimer = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(countdownTimer);
      el.textContent = '';
    } else {
      if (remaining <= 3) playSfx('tick');
      el.textContent = text();
    }
  }, 1000);
}

function stopTurnCountdown() {
  if (turnCountdownTimer) {
    clearInterval(turnCountdownTimer);
    turnCountdownTimer = null;
  }
  const el = document.getElementById('turn-countdown');
  if (!el) return;
  el.style.display = 'none';
  el.textContent = '';
  el.classList.remove('turn-countdown--urgent', 'turn-countdown--critical');
  hideTimeoutActionHint();
}

function _timeoutActionHintText() {
  // Replica la lógica de _run_timeout_action del backend para mostrar qué acción se ejecutará
  if (S.currentPid !== S.playerId) return null;
  if (S.currentBid && !S.hasPassed) return '⏱ Paso automático…';
  const face = S.currentBid ? S.currentBid.face : 2;
  return `⏱ Apuesta automática (${faceName(face)})…`;
}

function hideTimeoutActionHint() {
  const hint = document.getElementById('timeout-action-hint');
  if (hint) { hint.style.display = 'none'; hint.textContent = ''; }
}

function startTurnCountdown(seconds) {
  stopTurnCountdown();
  const el = document.getElementById('turn-countdown');
  if (!el) return;
  turnCountdownDeadline = Date.now() + (seconds * 1000);
  const render = () => {
    const left = Math.max(0, Math.ceil((turnCountdownDeadline - Date.now()) / 1000));
    if (left <= 0 || S.phase !== 'playing') {
      stopTurnCountdown();
      return;
    }
    el.textContent = `⏳ ${left}s`;
    el.style.display = 'inline-flex';
    el.classList.toggle('turn-countdown--urgent',   left <= 10);
    el.classList.toggle('turn-countdown--critical', left <= 5);
    // Aviso de acción automática en los últimos 3s solo si es mi turno
    const hint = document.getElementById('timeout-action-hint');
    if (hint) {
      if (left <= 3) {
        const text = _timeoutActionHintText();
        if (text) { hint.textContent = text; hint.style.display = 'inline-flex'; }
      } else {
        hideTimeoutActionHint();
      }
    }
  };
  render();
  turnCountdownTimer = setInterval(render, 250);
}

// ══════════════════════════════════  RENDER  ══════════════════════════════════

// ── Drag & drop state ──
let _dnd = { dragPid: null };

function _lobbyDragStart(e, pid) {
  _dnd.dragPid = pid;
  e.currentTarget.classList.add('dnd-dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', pid);
}

function _clearDndIndicators() {
  document.querySelectorAll('.lobby-player-row').forEach(r =>
    r.classList.remove('dnd-drop-above', 'dnd-drop-below', 'dnd-dragging'));
}

function _lobbyDragEnd() { _clearDndIndicators(); }

function _rowDragOver(e, rowEl) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const rect = rowEl.getBoundingClientRect();
  document.querySelectorAll('.lobby-player-row').forEach(r =>
    r.classList.remove('dnd-drop-above', 'dnd-drop-below'));
  rowEl.classList.add(e.clientY < rect.top + rect.height / 2 ? 'dnd-drop-above' : 'dnd-drop-below');
}

function _rowDrop(e, rowEl) {
  e.preventDefault();
  const list = document.getElementById('lobby-player-list');
  const rows = [...list.querySelectorAll('.lobby-player-row[data-pid]')];
  const idx = rows.indexOf(rowEl);
  if (idx === -1) return;
  const rect = rowEl.getBoundingClientRect();
  _lobbyZoneDrop(e.clientY < rect.top + rect.height / 2 ? idx : idx + 1);
}

function _lobbyZoneDrop(zoneIdx) {
  _clearDndIndicators();
  if (!_dnd.dragPid) return;
  if (!S.isHost && _dnd.dragPid !== S.playerId) return;

  // Compute fromIdx from current DOM (avoids stale closure indices)
  const list = document.getElementById('lobby-player-list');
  const rows = [...list.querySelectorAll('.lobby-player-row[data-pid]')];
  const fromIdx = rows.findIndex(r => r.dataset.pid === _dnd.dragPid);
  if (fromIdx === -1) return;

  const targetIdx = zoneIdx <= fromIdx ? zoneIdx : zoneIdx - 1;
  _dnd = { dragPid: null };
  if (fromIdx === targetIdx) return;

  const newOrder = [...S.playerOrder];
  const [moved] = newOrder.splice(fromIdx, 1);
  newOrder.splice(targetIdx, 0, moved);
  S.playerOrder = newOrder;

  // FLIP: snapshot before moving the DOM node
  const beforeTops = {};
  rows.forEach(r => { beforeTops[r.dataset.pid] = r.getBoundingClientRect().top; });

  // Move node in-place (no innerHTML clear → animation survives server confirmation)
  const draggedRow = rows[fromIdx];
  if (targetIdx >= rows.length - 1) {
    list.appendChild(draggedRow);
  } else {
    list.insertBefore(draggedRow, rows[targetIdx < fromIdx ? targetIdx : targetIdx + 1]);
  }

  // FLIP animate
  list.querySelectorAll('.lobby-player-row[data-pid]').forEach(el => {
    const delta = beforeTops[el.dataset.pid] - el.getBoundingClientRect().top;
    if (Math.abs(delta) < 1) return;
    el.style.transition = 'none';
    el.style.transform = `translateY(${delta}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.style.transition = 'transform 0.22s cubic-bezier(0.25,0.46,0.45,0.94)';
      el.style.transform = 'translateY(0)';
    }));
  });

  send({ type: 'reorder', order: newOrder });
}

// Quienes jugarían si se empezara ahora: bots y humanos conectados.
function activePlayerCount() {
  return Object.values(S.players).filter(p => p.is_bot || p.connected).length;
}

// Cacho y As de cada quien, en la lista de la sala.
function lobbyLook(pid) {
  const look = lookOf(pid);
  const el = document.createElement('span');
  el.className = 'lobby-look';
  el.setAttribute('aria-hidden', 'true');
  const cup = document.createElement('i');
  cup.className = 'style-cup';
  if (look.cup.stickers[0]) cup.textContent = look.cup.stickers[0].e;
  el.append(cup, makeDie(1, { size: 'sm' }));
  Looks.apply(el, look);
  return el;
}

function renderLobbyPlayers() {
  const list = document.getElementById('lobby-player-list');
  const hostId = S.hostId || S.playerOrder[0];
  const canDrag = S.phase === 'lobby' && !S.isSpectator;

  const countEl = document.getElementById('lobby-player-count');
  if (countEl) {
    const ps = S.playerOrder.map(pid => S.players[pid]).filter(Boolean);
    const humans = ps.filter(p => !p.is_bot && p.connected);
    const ready = humans.filter(p => p.ready).length;
    countEl.textContent = ps.length
      ? `${activePlayerCount()}/${S.maxPlayers} en mesa · ${ready}/${humans.length} listos`
      : '';
  }

  // Guard: if DOM order already matches S.playerOrder, update badges in-place.
  // This prevents server confirmations from clearing the DOM mid-animation.
  const domRows = [...list.querySelectorAll('.lobby-player-row[data-pid]')];
  const domPids = domRows.map(el => el.dataset.pid);
  if (domPids.length > 0 && domPids.length === S.playerOrder.length &&
      S.playerOrder.every((pid, i) => domPids[i] === pid)) {
    domRows.forEach(row => {
      const pid = row.dataset.pid;
      const p = S.players[pid];
      if (!p) return;
      const wasDragging = row.classList.contains('dnd-dragging');
      row.className = 'lobby-player-row' + (hostId === pid ? ' is-host' : '') + (p.connected ? '' : ' inactive');
      if (wasDragging) row.classList.add('dnd-dragging');
      const av = row.querySelector('.player-avatar');
      if (av) { av.textContent = p.avatar || '🎲'; av.style.background = playerColor(pid); }
      const nameEl = row.querySelector('.player-pname');
      if (nameEl) nameEl.textContent = p.name;
      row.querySelector('.lobby-look')?.replaceWith(lobbyLook(pid));
      const badge = row.querySelector('.ready-badge');
      if (badge && !p.is_bot) {
        badge.className = 'ready-badge' + (p.connected ? (p.ready ? ' ready' : '') : ' inactive');
        badge.innerHTML = !p.connected
          ? '<i class="fa-solid fa-plug-circle-xmark" aria-hidden="true"></i> Inactivo'
          : (p.ready
            ? '<i class="fa-solid fa-check" aria-hidden="true"></i> Listo'
            : '<i class="fa-regular fa-clock" aria-hidden="true"></i> Esperando');
      }
    });
    const botControls = document.getElementById('host-bot-controls');
    if (botControls) botControls.style.display = S.isHost && S.phase === 'lobby' ? 'flex' : 'none';
    renderLobbySpectatorControls();
    return;
  }

  // Full rebuild with FLIP (player join/leave, phase change, first render, etc.)
  const beforeTops = {};
  domRows.forEach(el => { beforeTops[el.dataset.pid] = el.getBoundingClientRect().top; });

  list.innerHTML = '';

  S.playerOrder.forEach((pid, idx) => {
    const p = S.players[pid];
    if (!p) return;
    const row = document.createElement('div');
    row.className = 'lobby-player-row' + (hostId === pid ? ' is-host' : '') + (p.connected ? '' : ' inactive') +
      (pid in beforeTops ? '' : ' row-enter'); // solo se anima quien recién llega
    row.dataset.pid = pid;

    const draggable = canDrag && (S.isHost || pid === S.playerId);
    if (draggable) {
      row.draggable = true;
      row.addEventListener('dragstart', e => _lobbyDragStart(e, pid));
      row.addEventListener('dragend',   () => _lobbyDragEnd());
    }
    if (canDrag) {
      row.addEventListener('dragover', e => _rowDragOver(e, row));
      row.addEventListener('drop',     e => _rowDrop(e, row));
    }

    if (draggable) {
      const handle = document.createElement('span');
      handle.className = 'dnd-handle';
      handle.innerHTML = '<i class="fa-solid fa-grip-vertical" aria-hidden="true"></i>';
      handle.title = 'Arrastrar para reordenar';
      row.appendChild(handle);
    }

    const av = document.createElement('div');
    av.className = 'player-avatar';
    av.textContent = p.avatar || '🎲';
    av.style.background = playerColor(pid);

    const name = document.createElement('div');
    name.className = 'player-pname';
    name.textContent = p.name;

    const badge = document.createElement('div');
    if (p.is_bot) {
      const diffLabel = { easy: 'Fácil', medium: 'Medio', hard: 'Difícil', very_hard: 'Muy difícil', expert: 'Experto' }[p.bot_difficulty] || 'Bot';
      const diffClass = `bot-badge--${(p.bot_difficulty || 'medium').replace('_', '-')}`;
      badge.className = `ready-badge ready bot-badge ${diffClass}`;
      badge.innerHTML = `<i class="fa-solid fa-robot" aria-hidden="true"></i> Bot · ${diffLabel}`;
    } else {
      badge.className = 'ready-badge' + (p.connected ? (p.ready ? ' ready' : '') : ' inactive');
      badge.innerHTML = !p.connected
        ? '<i class="fa-solid fa-plug-circle-xmark" aria-hidden="true"></i> Inactivo'
        : (p.ready
          ? '<i class="fa-solid fa-check" aria-hidden="true"></i> Listo'
          : '<i class="fa-regular fa-clock" aria-hidden="true"></i> Esperando');
    }

    row.appendChild(av);
    row.appendChild(name);
    row.appendChild(lobbyLook(pid));
    row.appendChild(badge);

    if (pid === S.playerId && S.phase === 'lobby' && !S.isSpectator) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'edit-btn';
      editBtn.title = 'Editar nombre y avatar';
      editBtn.setAttribute('aria-label', 'Editar nombre y avatar');
      editBtn.innerHTML = '<i class="fa-solid fa-pen" aria-hidden="true"></i>';
      editBtn.onclick = () => openRenameModal();
      row.appendChild(editBtn);
    }

    if (S.isHost && pid !== S.playerId) {
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'kick-btn';
      if (p.is_bot) {
        actionBtn.title = `Quitar bot ${p.name}`;
        actionBtn.setAttribute('aria-label', `Quitar bot ${p.name}`);
        actionBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
        actionBtn.onclick = () => removeBot(pid);
      } else {
        actionBtn.title = `Expulsar a ${p.name}`;
        actionBtn.setAttribute('aria-label', `Expulsar a ${p.name}`);
        actionBtn.innerHTML = '<i class="fa-solid fa-user-xmark" aria-hidden="true"></i>';
        actionBtn.onclick = () => openKickConfirm(pid, p.name);
      }
      row.appendChild(actionBtn);
    }

    list.appendChild(row);
  });

  // FLIP animate (e.g. player joins while another is already in list)
  if (Object.keys(beforeTops).length > 0) {
    list.querySelectorAll('.lobby-player-row[data-pid]').forEach(el => {
      const delta = (beforeTops[el.dataset.pid] ?? null) !== null
        ? beforeTops[el.dataset.pid] - el.getBoundingClientRect().top : 0;
      if (Math.abs(delta) < 1) return;
      el.style.transition = 'none';
      el.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.style.transition = 'transform 0.22s cubic-bezier(0.25,0.46,0.45,0.94)';
        el.style.transform = 'translateY(0)';
      }));
    });
  }

  const botControls = document.getElementById('host-bot-controls');
  if (botControls) botControls.style.display = S.isHost && S.phase === 'lobby' ? 'flex' : 'none';
  renderLobbySpectatorControls();
}

// Lo último que dijo cada rival en la ronda, para no tener que recordarlo.
function buildLastMove(move) {
  const el = document.createElement('div');
  el.className = 'last-move';
  if (!move) {
    el.textContent = 'Pasó';
    return el;
  }
  const qty = document.createElement('span');
  qty.textContent = move.quantity;
  el.append(qty, makeDie(move.face, { size: 'xs' }));
  el.title = `Apostó ${move.quantity} ${faceName(move.face, move.quantity !== 1)}`;
  return el;
}

function renderOtherPlayers() {
  renderGhostBet();
  const container = document.getElementById('other-players');
  // Las cartas se rehacen en cada turno: conservar los globos de chat que siguen vigentes.
  const bubbles = new Map([...container.querySelectorAll('.qc-bubble')]
    .map(b => [b.closest('.player-card')?.dataset.pid, b]));
  container.innerHTML = '';

  // Orden visual fijo (horario): siempre desde el siguiente en S.playerOrder, sin aplicar direction
  const myIdx = S.playerOrder.indexOf(S.playerId);
  const n = S.playerOrder.length;
  const visualOrder = myIdx === -1
    ? [...S.playerOrder]  // espectador: mostrar todos
    : Array.from({ length: n - 1 }, (_, i) => S.playerOrder[(myIdx + 1 + i) % n]);
  for (const pid of visualOrder) {
    const p = S.players[pid];
    if (!p) continue;

    const card = document.createElement('div');
    const actionType = pid === S.lastActionPlayerId ? S.lastActionType : null;
    card.className = 'player-card' +
      (pid === S.currentPid ? ' active-player' : '') +
      (actionType ? ` action-actor action-${actionType}` : '') +
      (p.connected ? '' : ' inactive') +
      (p.dice_count <= 0 ? ' eliminated' : '');
    card.dataset.pid = pid;
    const look = lookOf(pid);
    Looks.apply(card, look);

    const avatarEl = document.createElement('div');
    avatarEl.className = 'player-card-avatar';
    avatarEl.textContent = p.avatar || '🎲';

    const nameEl = document.createElement('div');
    nameEl.className = 'player-card-name';
    nameEl.textContent = p.name;

    const headerEl = document.createElement('div');
    headerEl.className = 'player-card-header';

    const offlineEl = !p.connected ? document.createElement('div') : null;
    if (offlineEl) {
      offlineEl.className = 'player-offline-tag';
      offlineEl.innerHTML = '<i class="fa-solid fa-plug-circle-xmark" aria-hidden="true"></i> INACTIVO';
    }

    const actionBadge = actionType ? document.createElement('div') : null;
    if (actionBadge) {
      actionBadge.className = `player-action-badge action-${actionType}`;
      const icon = document.createElement('span');
      icon.className = 'pab-icon';
      icon.textContent = actionType === 'dudo' ? '🎲 ' : '🔒 ';
      actionBadge.append(icon, actionType === 'dudo' ? '¡DUDO!' : '¡CALZO!');
    }

    // En póker indio (obligado) se ven los dados ajenos sin que haya reveal.
    const shownDice = S.phase === 'reveal' ? S.revealDice[pid] : S.obligadoDice?.[pid];
    // En el reveal el perdido todavía está sobre la mesa: contarlo a partir de los que se ven.
    const inPlay = shownDice || Math.max(0, p.dice_count || 0);
    const lostCount = Math.max(0, initialDice() - (shownDice ? shownDice.length : inPlay));
    const diceRow = buildCardDice(inPlay, lostCount, {
      matchFace: S.phase === 'reveal' ? S.revealBidFace : null,
      revealed: S.phase === 'reveal' && !!shownDice,
    });

    if (pid === S.currentPid && S.phase === 'playing') {
      const arrow = document.createElement('div');
      arrow.className = 'active-turn-arrow';
      arrow.textContent = '▼';
      card.appendChild(arrow);
    }

    // Expulsar está en el menú que se abre al tocar al rival; a la vista solo si se desconectó.
    if (S.isHost && pid !== S.playerId && !p.connected) {
      const kickBtn = document.createElement('button');
      kickBtn.type = 'button';
      kickBtn.className = 'kick-btn';
      kickBtn.title = `Expulsar a ${p.name}`;
      kickBtn.setAttribute('aria-label', `Expulsar a ${p.name}`);
      kickBtn.innerHTML = '<i class="fa-solid fa-user-xmark" aria-hidden="true"></i>';
      kickBtn.onclick = () => openKickConfirm(pid, p.name);
      headerEl.appendChild(kickBtn);
    }

    headerEl.appendChild(nameEl);

    // Badge de bot en mesa: icono coloreado según dificultad
    if (p.is_bot) {
      const botTag = document.createElement('span');
      const diffClass = `bot-tag--${(p.bot_difficulty || 'medium').replace('_', '-')}`;
      botTag.className = `player-bot-tag ${diffClass}`;
      botTag.title = { easy: 'Bot fácil', medium: 'Bot medio', hard: 'Bot difícil', very_hard: 'Bot muy difícil', expert: 'Bot experto' }[p.bot_difficulty] || 'Bot';
      botTag.innerHTML = '<i class="fa-solid fa-robot" aria-hidden="true"></i>';
      headerEl.appendChild(botTag);
    }

    // Streak badge
    const streak = S.streaks[pid] || 0;
    if (streak >= 2) {
      const streakBadge = document.createElement('span');
      streakBadge.className = 'streak-badge';
      streakBadge.textContent = `🔥${streak}`;
      streakBadge.title = `${streak} dudo/calzo correctos consecutivos`;
      headerEl.appendChild(streakBadge);
    }

    // Selector de emoji inline (aparece al hover sobre la card)
    const emojiBar = buildEmojiBar(pid);

    [...diceRow.querySelectorAll('.die-down')].forEach((d, i) => {
      if (look.cup.stickers[i]) d.dataset.sticker = look.cup.stickers[i].e;
    });

    headerEl.prepend(avatarEl);
    card.appendChild(headerEl);
    if (inPlay === 0) {
      avatarEl.after(makeGhostChip(ghostStateOf(pid)));
      // Su brillo ya dice si puede volver; aquí solo cuánto le falta.
      if (p.ghost_cooldown > 0 && S.rules?.allow_ghost_gavilan && S.rules?.allow_gavilan) {
        const wait = document.createElement('span');
        wait.className = 'ghost-wait';
        wait.textContent = `💤 ${p.ghost_cooldown}`;
        wait.title = `Podrá volver en ${p.ghost_cooldown} ronda${p.ghost_cooldown !== 1 ? 's' : ''}`;
        headerEl.appendChild(wait);
      }
    }
    if (offlineEl) card.appendChild(offlineEl);
    card.appendChild(diceRow);
    // En 3D su última jugada va grabada en el cacho.
    if (S.phase === 'playing' && pid in S.lastMoves) card.appendChild(buildLastMove(S.lastMoves[pid]));
    if (actionBadge) card.appendChild(actionBadge);
    card.appendChild(emojiBar);
    const bubble = bubbles.get(pid);
    if (bubble) {
      bubble.style.animation = 'none'; // ya entró; no repetir la aparición
      card.appendChild(bubble);
    }
    container.appendChild(card);
    attachEmojiHoverToCard(card);
  }

  positionPlayers();
  container.querySelectorAll('.player-card').forEach((card) => noteGhost(card.dataset.pid, card));
  renderDieDeltas();
  syncTable3D();
}

function myDiceCount() {
  return S.myDiceHidden ? (S.players[S.playerId]?.dice_count ?? 0) : S.myDice.length;
}

// ══════════════════════════════════  OBLIGADO  ════════════════════════════════
function obligadoFaceLocked() {
  return !!(S.obligado && S.currentBid && myDiceCount() !== 1);
}

function onObligadoChoose(msg) {
  stopTurnCountdown();
  S.obligado = { player_id: msg.player_id, mode: null, see_own: false };
  const isMe = msg.player_id === S.playerId && !S.isSpectator;
  const name = S.players[msg.player_id]?.name || msg.player_name;
  document.getElementById('turn-banner').textContent = isMe
    ? '¡Obligas! Elige la modalidad'
    : `${name} obliga y está eligiendo la modalidad`;
  hideControls();
  if (!isMe) return;
  const modes = msg.modes || [];
  for (const mode of Object.keys(OBLIGADO_MODE_NAMES)) {
    document.querySelectorAll(`.obligado-option[data-mode="${mode}"]`)
      .forEach(btn => { btn.style.display = modes.includes(mode) ? '' : 'none'; });
  }
  document.getElementById('obligado-dice-left').textContent = `Hay ${S.totalDice} dados en la mesa.`;
  const modal = document.getElementById('obligado-modal');
  if (modal) modal.style.display = 'flex';
  if (Number(msg.turn_timeout_seconds) > 0) startTurnCountdown(Number(msg.turn_timeout_seconds));
  playSfx('yourTurn');
}

function sendObligadoMode(mode, seeOwn) {
  playSfx('click');
  send({ type: 'obligado_mode', mode, see_own: seeOwn });
}

function closeObligadoModal() {
  const modal = document.getElementById('obligado-modal');
  if (modal) modal.style.display = 'none';
}

function onObligadoSet(msg) {
  closeObligadoModal();
  const name = S.players[msg.player_id]?.name || msg.player_name;
  const extra = msg.mode === 'ciego' && msg.see_own ? ' (ve su dado)' : '';
  log(`${name} obliga: ${OBLIGADO_MODE_NAMES[msg.mode] || msg.mode}${extra}`, 'system');
  if (S.obligado) Object.assign(S.obligado, { mode: msg.mode, see_own: !!msg.see_own });
  syncTable3D();
  // Quien juega la ve en el texto del turno; un aviso flotante le taparía los botones.
  const inGame = !S.isSpectator && S.players[S.playerId]?.dice_count > 0;
  if (!inGame && !window.Table3D?.showsLabel()) showToast(`Obligado: ${OBLIGADO_MODE_NAMES[msg.mode] || msg.mode}`);
}

function renderMyDice(animate = false) {
  const row = document.getElementById('my-dice-row');
  row.innerHTML = '';
  Looks.apply(row, lookOf(S.playerId));
  const inReveal  = S.phase === 'reveal';
  const matchFace = inReveal ? S.revealBidFace : null;
  const revealed  = inReveal ? S.revealDice[S.playerId] : null;
  // En el obligado los dados propios pueden ir boca abajo
  const shown = revealed || (S.myDiceHidden ? myDiceCount() : S.myDice);
  const wrap = buildDiceRows(shown, { size: null, matchFace, revealed: inReveal });
  row.appendChild(wrap);
  const myGhost = !S.isSpectator && !(revealed || S.myDice).length && !S.myDiceHidden && ghostStateOf(S.playerId);
  if (myGhost) row.appendChild(makeGhostChip(myGhost));
  noteGhost(S.playerId, document.getElementById('self-card'));
  if (animate && !inReveal) animateRoll(row);
  syncTable3D({ rollMine: animate && !inReveal });

  // Mis dados perdidos, junto a mi nombre
  const lostCount = initialDice() - myDiceCount();
  const lostDiceEl = document.getElementById('my-lost-dice');
  lostDiceEl.innerHTML = '';
  for (let i = 0; i < lostCount; i++) lostDiceEl.appendChild(makeLostSlot());
  lostDiceEl.style.display = lostCount > 0 && !S.isSpectator ? '' : 'none';
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function updateBidDisplay() {
  const noMsg    = document.getElementById('no-bid-msg');
  const visual   = document.getElementById('bid-visual');
  const pasoEl   = document.getElementById('paso-indicator');

  // Paso indicator
  if (S.activePaso) {
    const name = S.players[S.activePaso.player_id]?.name || S.activePaso.player_name;
    pasoEl.innerHTML = `<i class="fa-solid fa-forward" aria-hidden="true"></i> PASO de ${escapeHtml(name)}`;
    pasoEl.style.display = 'block';
  } else {
    pasoEl.style.display = 'none';
  }

  if (!S.currentBid) {
    noMsg.style.display = 'block';
    visual.style.display = 'none';
    updateCurrentBidProb(); // borra el porcentaje de la apuesta anterior
    return;
  }

  noMsg.style.display = 'none';
  visual.style.display = 'flex';

  document.getElementById('bv-qty').textContent = S.currentBid.quantity;

  const dieWrap = document.getElementById('bv-die');
  dieWrap.innerHTML = '';
  dieWrap.appendChild(makeDie(S.currentBid.face, { size: 'lg' }));

  updateCurrentBidProb();
}

// ══════════════════════════════════  CONTROLS  ════════════════════════════════
function updateDirectionIndicator() {
  const canChange = S.playerId === S.roundFirstPlayer && !S.hasFirstAction && S.phase === 'playing';

  const icon = S.direction === 1
    ? '<i class="fa-solid fa-rotate-right" aria-hidden="true"></i>'
    : '<i class="fa-solid fa-rotate-left" aria-hidden="true"></i>';
  const label = (S.direction === 1 ? 'Sentido horario' : 'Sentido antihorario')
    + (canChange ? ' (toca para cambiar)' : '');

  // Desktop: indicador en la barra de turno. Móvil: botón junto a las pintas.
  const desktop = document.getElementById('direction-indicator');
  if (desktop) desktop.style.display = 'inline-flex';
  for (const ind of [desktop, document.getElementById('direction-indicator-mobile')]) {
    if (!ind) continue;
    ind.innerHTML = icon;
    ind.title = label;
    ind.setAttribute('aria-label', label);
    ind.classList.toggle('clickable', canChange);
  }
}

function diceValidasParaPaso(dice) {
  if (!dice || dice.length !== 5) return false;
  const counts = {};
  for (const d of dice) counts[d] = (counts[d] || 0) + 1;
  const vals = Object.values(counts);
  if (vals.length === 5 || vals.length === 1) return true;
  if (vals.length === 2 && Math.min(...vals) === 2) return true;
  return false;
}

// Una línea que dice de quién es el turno y qué se puede hacer ahora.
function turnHint({ isMyTurn, canDudo, canCalzo }) {
  if (isMyTurn) {
    if (S.obligado?.mode) return `${OBLIGADO_MODE_NAMES[S.obligado.mode]} · ${S.currentBid ? 'tu turno' : 'abre la ronda'}`;
    if (S.activePaso) return 'Tu turno: apuesta o duda el paso';
    return S.currentBid ? 'Tu turno: sube, duda o calza' : 'Tu turno: abre la ronda';
  }
  const name = S.players[S.currentPid]?.name;
  if (S.phase !== 'playing' || !name) return 'Esperando la próxima jugada…';
  if (S.obligado?.mode) return `${OBLIGADO_MODE_NAMES[S.obligado.mode]} · juega ${name}`;
  if (canDudo && canCalzo) return `Juega ${name}. Puedes dudar o calzar`;
  if (canDudo) return `Juega ${name}. Puedes dudar`;
  return `Juega ${name}…`;
}

function updateControls() {
  renderGhostBet();
  if (S.isSpectator) {
    hideControls();
    // Ocultar bid builder y botones de acción — el espectador no juega
    const bidBuilder = document.querySelector('#bid-panel .bid-builder');
    const actionBtns = document.querySelector('#bid-panel .action-btns');
    const shortcuts = document.querySelector('#bid-panel .bid-shortcuts');
    if (bidBuilder) bidBuilder.style.display = 'none';
    if (actionBtns) actionBtns.style.display = 'none';
    if (shortcuts)  shortcuts.style.display  = 'none';
    document.getElementById('bid-panel').classList.remove('waiting');
    const turnName = S.phase === 'playing' && S.players[S.currentPid]?.name;
    document.getElementById('wait-msg').textContent = turnName ? `Estás mirando · juega ${turnName}` : 'Estás mirando la partida';
    // Mostrar panel de frases/audios integrado
    const sp = document.getElementById('spectator-phrases');
    if (sp) {
      sp.style.display = (S.phase === 'playing' || S.phase === 'reveal') ? 'block' : 'none';
      const grid = document.getElementById('spectator-phrases-grid');
      if (grid && !grid.dataset.built) {
        grid.dataset.built = '1';
        QUICK_PHRASES.forEach(({ text, meaning }) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ef-phrase-btn';
          btn.textContent = text;
          btn.dataset.meaning = meaning;
          btn.addEventListener('click', () => {
            sendQuickChat(text);
            showSpectatorQcDisplay(text);
          });
          grid.appendChild(btn);
        });
      }
      renderSpectatorAudioButtons();
    }
    return;
  }

  // Jugador activo: asegurar que bid-builder y action-btns sean visibles y spectator-phrases oculto
  const _sp = document.getElementById('spectator-phrases');
  if (_sp) _sp.style.display = 'none';
  const _bb = document.querySelector('#bid-panel .bid-builder');
  const _ab = document.querySelector('#bid-panel .action-btns');
  if (_bb) _bb.style.display = '';
  if (_ab) _ab.style.display = '';

  const isMyTurn      = S.currentPid === S.playerId && S.phase === 'playing';
  const playing       = S.phase === 'playing';
  const amEliminated  = (S.players[S.playerId]?.dice_count ?? 1) <= 0;
  const hasActivePaso = S.activePaso != null;
  const myOwnPaso     = S.activePaso?.player_id === S.playerId;
  const hasBid        = S.currentBid != null;
  const myOwnBid      = S.currentBid?.player_id === S.playerId;
  const ghostDiceOk   = S.totalDice > Math.floor(S.initialTotalDice * 0.2);
  const canGhost      = amEliminated && playing && !S.isSpectator
    && S.rules?.allow_gavilan && S.rules?.allow_ghost_gavilan
    && S.ghostCooldown === 0 && ghostDiceOk
    && S.obligado?.mode !== 'indio';
  const canGhostWithAction = canGhost && (
    (hasActivePaso && !myOwnPaso) ||
    (!hasActivePaso && hasBid && !myOwnBid)
  );

  // Gavilán habilita acciones fuera de turno (dudo/calzo).
  const canOutOfTurn = !!S.rules?.allow_gavilan;

  // Dudo: disponible si hay acción activa (paso o apuesta) que no sea propia y no estoy eliminado,
  //         o si soy fantasma con cooldown listo
  const canDudo = (playing && !amEliminated && (
    (hasActivePaso && !myOwnPaso && (isMyTurn || canOutOfTurn)) ||
    (!hasActivePaso && hasBid && !myOwnBid && (isMyTurn || canOutOfTurn))
  )) || canGhostWithAction;

  // Calzo: solo si la acción activa es una apuesta (no paso) y no estoy eliminado,
  //         o si soy fantasma
  const canCalzo = (playing && !amEliminated && !hasActivePaso && hasBid && !myOwnBid && (isMyTurn || canOutOfTurn))
    || (canGhost && hasBid && !myOwnBid && !hasActivePaso);
  // Paso: solo en mi turno y si no he pasado esta ronda
  const canPaso = isMyTurn && !S.hasPassed;
  const pasoValido = canPaso && diceValidasParaPaso(S.myDice);

  document.getElementById('bid-panel').classList.toggle('waiting', !isMyTurn);
  document.getElementById('btn-bid').disabled          = !isMyTurn;
  document.getElementById('btn-paso').disabled         = !canPaso;
  document.getElementById('btn-paso').classList.toggle('paso-valido', pasoValido);
  document.getElementById('btn-dudo').disabled         = !canDudo  || _challengeOnCooldown();
  document.getElementById('btn-calzo').disabled        = !canCalzo || _challengeOnCooldown();
  document.getElementById('wait-msg').textContent = turnHint({ isMyTurn, canDudo, canCalzo });
  updateBidButton();

  // Qty grid y face picker
  document.querySelectorAll('.qty-cell').forEach(b => b.disabled = !isMyTurn);
  document.querySelectorAll('.face-btn').forEach(b => {
    b.disabled = !isMyTurn || (obligadoFaceLocked() && +b.dataset.face !== S.currentBid.face);
  });

  // Ghost buttons
  updateEliminatedGhostUI();
  const ghostDudo = document.getElementById('ghost-btn-dudo');
  const ghostCalzo = document.getElementById('ghost-btn-calzo');
  if (ghostDudo) ghostDudo.disabled = !canGhostWithAction;
  if (ghostCalzo) ghostCalzo.disabled = !(canGhost && hasBid && !myOwnBid && !hasActivePaso);
}

function hideControls() {
  document.getElementById('btn-bid').disabled   = true;
  document.getElementById('btn-paso').disabled  = true;
  document.getElementById('btn-dudo').disabled  = true;
  document.getElementById('btn-calzo').disabled = true;
  document.querySelectorAll('.qty-cell, .face-btn').forEach(b => { b.disabled = true; });
  const ghostDudo = document.getElementById('ghost-btn-dudo');
  const ghostCalzo = document.getElementById('ghost-btn-calzo');
  if (ghostDudo) ghostDudo.disabled = true;
  if (ghostCalzo) ghostCalzo.disabled = true;
}

function openKickConfirm(playerId, playerName) {
  if (!S.isHost || playerId === S.playerId) return;
  S.pendingKickTargetId = playerId;
  S.pendingKickTargetName = playerName || 'este jugador';
  const text = document.getElementById('kick-confirm-text');
  if (text) text.textContent = `¿Seguro que deseas expulsar a ${S.pendingKickTargetName}?`;
  const modal = document.getElementById('kick-confirm-modal');
  if (modal) modal.style.display = 'flex';
}

function closeKickConfirm() {
  S.pendingKickTargetId = null;
  S.pendingKickTargetName = '';
  const modal = document.getElementById('kick-confirm-modal');
  if (modal) modal.style.display = 'none';
}

function openPasoConfirmModal() {
  const modal = document.getElementById('paso-confirm-modal');
  if (modal) modal.style.display = 'flex';
}

function closePasoConfirmModal() {
  const modal = document.getElementById('paso-confirm-modal');
  if (modal) modal.style.display = 'none';
}

function confirmPaso() {
  const skip = document.getElementById('paso-confirm-skip')?.checked;
  if (skip) localStorage.setItem('pasoConfirmSkip', 'true');
  closePasoConfirmModal();
  send({ type: 'paso' });
}

function cancelPaso() {
  closePasoConfirmModal();
}

function openPasoDiceCountModal() {
  const modal = document.getElementById('paso-dicecount-modal');
  if (modal) modal.style.display = 'flex';
}

function closePasoDiceCountModal() {
  const modal = document.getElementById('paso-dicecount-modal');
  if (modal) modal.style.display = 'none';
}

function confirmPasoDiceCount() {
  const skip = document.getElementById('paso-dicecount-skip')?.checked;
  if (skip) localStorage.setItem('pasoDiceCountConfirmSkip', 'true');
  closePasoDiceCountModal();
  send({ type: 'paso' });
}

function cancelPasoDiceCount() {
  closePasoDiceCountModal();
}

function confirmKickPlayer() {
  if (!S.isHost || !S.pendingKickTargetId) return;
  send({ type: 'kick_player', target_id: S.pendingKickTargetId });
  closeKickConfirm();
}

/** Cantidad mínima válida para apostar la cara `face` dado el estado actual. */
function minQtyForFace(face) {
  if (!S.currentBid) return 1;
  const { quantity: q, face: f } = S.currentBid;
  if (S.obligado) return face > f ? q : q + 1;          // Obligado: sin comodines, el as vale 1
  if (f !== 1 && face === 1) return Math.ceil(q / 2);   // Regular → Ases
  if (f === 1 && face !== 1) return q * 2 + 1;           // Ases → Regular
  // Misma categoría
  if (face > f)  return q;       // cara mayor → misma cantidad válida
  if (face === f) return q + 1;  // misma cara → necesita más cantidad
  return q + 1;                  // cara menor → necesita más cantidad
}

function selectFace(face) {
  S.bidFace = face;
  const min = minQtyForFace(face);
  if (S.bidQty === null || S.bidQty < min) {
    S.bidQty = min;
  }
  saveBidSelection();
  refreshBidInputUI();
}

function selectQty(n) {
  S.bidQty = n;
  saveBidSelection();
  refreshBidInputUI();
}

function adjBid(which, delta) {
  if (which === 'q') {
    const min = minQtyForFace(S.bidFace);
    const max = S.totalDice ?? min;
    S.bidQty = Math.min(max, Math.max(min, (S.bidQty ?? min) + delta));
  }
  saveBidSelection();
  refreshBidInputUI();
}

function resetBidInputs() {
  S.bidFace = null;
  S.bidQty  = null;
  refreshBidInputUI();
}

/**
 * Dados que conozco antes del reveal: los míos y, en póker indio, los ajenos.
 * null si no estoy jugando (espectador o eliminado).
 */
function knownDice() {
  if (S.isSpectator || myDiceCount() <= 0) return null;
  const mine = S.myDiceHidden ? [] : S.myDice;
  return [...mine, ...Object.values(S.obligadoDice || {}).flat()];
}

/**
 * Probabilidad de una apuesta según lo que conozco: que haya AL MENOS `qty` dados de
 * `face` o, con `exact`, justo esa cantidad (calzo). Binomial sobre los dados que no veo.
 * Los ases son comodines para las demás pintas, salvo en el obligado.
 */
function bidProbability(qty, face, { exact = false } = {}) {
  const known = knownDice();
  if (!known || S.totalDice <= 0) return null;
  const wild    = !S.obligado && face !== 1;
  const need    = qty - known.filter(d => d === face || (wild && d === 1)).length;
  const unknown = Math.max(0, S.totalDice - known.length);
  const p       = wild ? 2 / 6 : 1 / 6;
  let sum = 0;
  let pmf = (1 - p) ** unknown; // P(X = 0); cada término sale del anterior
  for (let k = 0; k <= unknown; k++) {
    if (exact ? k === need : k >= need) sum += pmf;
    pmf *= ((unknown - k) / (k + 1)) * (p / (1 - p));
  }
  return Math.min(1, sum);
}

function percentText(prob) {
  const pct = prob * 100;
  if (pct <= 0) return '0%';
  if (pct < 1) return 'menos de 1%';
  return pct > 99 && pct < 100 ? 'más de 99%' : `${Math.round(pct)}%`;
}

// Qué tan buena era la jugada con lo que yo sabía antes de destapar.
function challengeOdds(msg) {
  const bid = msg.bid;
  if (!bid || msg.action === 'paso') return '';
  if (msg.challenger_id === S.playerId) {
    const p = bidProbability(bid.quantity, bid.face, { exact: msg.action === 'calzo' });
    return p === null ? '' : `Tenías ${percentText(msg.action === 'calzo' ? p : 1 - p)} de acertar`;
  }
  if (bid.player_id === S.playerId) {
    const p = bidProbability(bid.quantity, bid.face);
    return p === null ? '' : `Tu apuesta tenía ${percentText(p)} de ser cierta`;
  }
  return '';
}

function updateBidProb() {
  const el = document.getElementById('bid-prob');
  if (!el) return;
  const isMyTurn = S.currentPid === S.playerId && S.phase === 'playing';
  if (!isMyTurn || S.bidQty === null || S.bidFace === null) {
    el.style.display = 'none';
    return;
  }
  const prob = bidProbability(S.bidQty, S.bidFace);
  if (prob === null) { el.style.display = 'none'; return; }
  const pct = prob * 100;
  // Color thresholds use rounded value
  const pctRound = Math.round(pct);
  // Format: 2 decimals if <1% or exactly 0, 1 decimal if <10%, otherwise integer
  const pctStr = pct <= 0 ? '0' : pct < 0.1 ? '<0.1' : pct < 1 ? pct.toFixed(1) : pct > 99 && pct < 100 ? '>99' : pct < 10 ? pct.toFixed(1) : String(pctRound);
  el.className = 'bid-prob ' + (pctRound >= 60 ? 'bid-prob-high' : pctRound >= 30 ? 'bid-prob-mid' : 'bid-prob-low');
  el.textContent = `${pctStr}%`;
  el.dataset.tooltip = 'Probabilidad estimada basada en tus dados y el total en juego. Es única para cada jugador pues depende de tu mano actual.';
  el.style.display = 'inline-block';
}

function updateCurrentBidProb() {
  const el = document.getElementById('current-bid-prob');
  if (!el) return;
  if (!S.currentBid) {
    el.textContent = '';
    el.className = 'current-bid-prob';
    return;
  }
  const { quantity: qty, face } = S.currentBid;
  const prob = bidProbability(qty, face);
  if (prob === null) { el.textContent = ''; el.className = 'current-bid-prob'; return; }
  const pctRound = Math.round(prob * 100);
  const pct = prob * 100;
  const pctStr = pct <= 0 ? '0' : pct < 0.1 ? '<0.1' : pct < 1 ? pct.toFixed(1) : pct > 99 && pct < 100 ? '>99' : pct < 10 ? pct.toFixed(1) : String(pctRound);
  el.textContent = `${pctStr}%`;
  el.dataset.tooltip = 'Probabilidad estimada basada en tus dados y el total en juego. Es única para cada jugador pues depende de tu mano actual.';
  el.className = 'current-bid-prob ' + (pctRound >= 60 ? 'bid-prob-high' : pctRound >= 30 ? 'bid-prob-mid' : 'bid-prob-low');
}

function refreshBidInputUI() {
  // Quantity grid
  const grid = document.getElementById('qty-grid');
  if (grid) {
    const total = Math.max(S.totalDice || 6, 6);
    // Sin pinta elegida, se apagan las cantidades que no sirven con ninguna.
    const min   = S.bidFace !== null ? minQtyForFace(S.bidFace)
      : Math.min(...(obligadoFaceLocked() ? [S.currentBid.face] : [1, 2, 3, 4, 5, 6]).map(minQtyForFace));
    grid.innerHTML = '';
    for (let n = 1; n <= total; n++) {
      const cell = document.createElement('button');
      cell.className = 'qty-cell';
      if (n === S.bidQty)  cell.classList.add('selected');
      if (n < min) cell.classList.add('qty-invalid');
      cell.textContent = n;
      cell.disabled = S.currentPid !== S.playerId || S.phase !== 'playing';
      cell.onclick = () => selectQty(n);
      grid.appendChild(cell);
    }
    // Scroll para mostrar la celda seleccionada (diferido para que el layout esté listo)
    requestAnimationFrame(() => {
      const sel = grid.querySelector('.qty-cell.selected') || grid.querySelector('.qty-cell:not(.qty-invalid)');
      if (!sel) return;
      const isMobile = window.innerWidth <= 600 || (window.innerWidth <= 900 && window.innerHeight <= 500);
      if (isMobile) {
        // Horizontal (móvil): centrar la celda seleccionada en el contenedor
        const left = sel.offsetLeft - (grid.offsetWidth / 2) + (sel.offsetWidth / 2);
        grid.scrollLeft = Math.max(0, left);
      } else {
        // Vertical (escritorio): asegurar que la celda quede visible dentro del grid
        sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  }

  // Face picker: render si no está inicializado aún
  const picker = document.getElementById('face-picker');
  if (!picker) return;
  if (!picker.dataset.ready) {
    picker.innerHTML = '';
    for (let f = 1; f <= 6; f++) {
      const btn = document.createElement('button');
      btn.className = 'face-btn';
      btn.dataset.face = f;
      btn.onclick = () => selectFace(f);
      btn.appendChild(makeDie(f, { size: 'sm' }));
      const name = ['As','Tonto','Tren','Cuadra','Quina','Cena'][f-1];
      const lbl = document.createElement('span');
      lbl.className = 'face-btn-name';
      lbl.textContent = name;
      btn.appendChild(lbl);
      picker.appendChild(btn);
    }
    picker.dataset.ready = '1';
  }
  // Marcar seleccionada y deshabilitar inválidas
  picker.querySelectorAll('.face-btn').forEach(btn => {
    const f = +btn.dataset.face;
    btn.classList.toggle('selected', f === S.bidFace);
    // Nunca deshabilitar completamente; solo marcar si la cantidad actual la haría inválida
    btn.classList.toggle('face-invalid', false); // siempre seleccionable, se ajusta al hacer click
    // Obligado: la pinta queda fija salvo para quien tiene un dado
    if (obligadoFaceLocked() && f !== S.currentBid.face) btn.disabled = true;
  });

  updateBidButton();
  updateBidProb();
}

// El botón dice qué se va a apostar o, si no se puede, qué falta.
function updateBidButton() {
  const btn = document.getElementById('btn-bid');
  if (!btn) return;
  const isMyTurn = S.currentPid === S.playerId && S.phase === 'playing';
  let text = 'Apostar', verb = false, invalid = false;
  if (isMyTurn) {
    if (S.bidFace === null || S.bidQty === null) {
      text = 'Elige una pinta';
      invalid = true;
    } else {
      const min = minQtyForFace(S.bidFace);
      invalid = S.bidQty < min;
      text = invalid
        ? `Mínimo ${min} ${faceName(S.bidFace, min !== 1)}`
        : `${S.bidQty} ${faceName(S.bidFace, S.bidQty !== 1)}`;
      verb = !invalid;
    }
  }
  btn.classList.toggle('bid-invalid', invalid);
  const label = document.createElement('span');
  label.textContent = text;
  if (verb) {
    const v = document.createElement('span');
    v.className = 'bid-verb';
    v.textContent = 'Apostar';
    btn.replaceChildren(v, label);
    btn.setAttribute('aria-label', `Apostar ${text}`);
  } else {
    btn.replaceChildren(label);
    btn.removeAttribute('aria-label');
  }
}

// ══════════════════════════════════  ACTIONS  ════════════════════════════════
function saveBidSelection() {
  if (S.isSpectator || !S.currentPid || S.currentPid !== S.playerId) return;
  send({ type: 'select_bid', quantity: S.bidQty, face: S.bidFace });
}

function sendBid() {
  if (S.isSpectator) return;
  if (S.bidFace === null || S.bidQty === null) {
    showToast('Selecciona cantidad y pinta antes de apostar', true);
    return;
  }
  const min = minQtyForFace(S.bidFace);
  if (S.bidQty < min) {
    showToast(`Apuesta inválida: mínimo ${min} para esta pinta`, true);
    return;
  }
  playSfx('click');
  send({ type: 'bid', quantity: S.bidQty, face: S.bidFace });
}

function toggleDirection() {
  if (S.isSpectator) return;
  const canChange = S.playerId === S.roundFirstPlayer && !S.hasFirstAction && S.phase === 'playing';
  if (!canChange) return;
  sendDirection(S.direction === 1 ? 'ccw' : 'cw');
}

function sendDirection(value) {
  if (S.isSpectator) return;
  playSfx('click');
  send({ type: 'direction', value });
}

function sendPaso() {
  if (S.isSpectator) return;
  playSfx('click');
  const isMyTurn = S.currentPid === S.playerId && S.phase === 'playing';
  const canPaso = isMyTurn && !S.hasPassed;
  if (canPaso && !S.myDiceHidden && !diceValidasParaPaso(S.myDice)) {
    const diceCount = S.myDice ? S.myDice.length : 0;
    if (diceCount !== 5) {
      if (localStorage.getItem('pasoDiceCountConfirmSkip') === 'true') {
        send({ type: 'paso' });
        return;
      }
      openPasoDiceCountModal();
      return;
    }
    if (localStorage.getItem('pasoConfirmSkip') === 'true') {
      send({ type: 'paso' });
      return;
    }
    openPasoConfirmModal();
    return;
  }
  send({ type: 'paso' });
}

function _challengeOnCooldown() {
  if (S.challengeGuardMs > 0 && Date.now() - S._lastChallengeAt < S.challengeGuardMs) return true;
  if (S.challengeConsecutiveMs > 0 && Date.now() - S._lastDudoAt < S.challengeConsecutiveMs) return true;
  return false;
}

function _applyChallengeCooldown() {
  if (S.challengeGuardMs <= 0) return;
  S._lastChallengeAt = Date.now();
  document.getElementById('btn-dudo').disabled = true;
  document.getElementById('btn-calzo').disabled = true;
  if (_challengeCooldownTimer) clearTimeout(_challengeCooldownTimer);
  _challengeCooldownTimer = setTimeout(() => {
    _challengeCooldownTimer = null;
    S._lastChallengeAt = 0;
    S._lastDudoAt = 0;
    if (S.phase === 'playing') updateControls();
  }, S.challengeGuardMs);
}

function _applyDudoCooldown() {
  if (S.challengeConsecutiveMs <= 0) return;
  S._lastDudoAt = Date.now();
  document.getElementById('btn-dudo').disabled = true;
  document.getElementById('btn-calzo').disabled = true;
  if (_challengeCooldownTimer) clearTimeout(_challengeCooldownTimer);
  _challengeCooldownTimer = setTimeout(() => {
    _challengeCooldownTimer = null;
    S._lastChallengeAt = 0;
    S._lastDudoAt = 0;
    if (S.phase === 'playing') updateControls();
  }, S.challengeConsecutiveMs);
}

function sendDudo() {
  if (S.isSpectator) return;
  if (_challengeOnCooldown()) return;
  playSfx('click');
  send({ type: 'dudo' });
  _applyDudoCooldown();
}

function sendCalzo() {
  if (S.isSpectator) return;
  if (_challengeOnCooldown()) return;
  playSfx('click');
  send({ type: 'calzo' });
  _applyDudoCooldown();
}

function sendGhostDudo() {
  if (S.isSpectator) return;
  if (_challengeOnCooldown()) return;
  playSfx('click');
  send({ type: 'dudo' });
  _applyDudoCooldown();
}

function sendGhostCalzo() {
  if (S.isSpectator) return;
  if (_challengeOnCooldown()) return;
  playSfx('click');
  send({ type: 'calzo' });
  _applyDudoCooldown();
}

function applySpectatorMode() {
  const badge = document.getElementById('spectator-badge');
  const sidebar = document.querySelector('.sidebar');
  const myArea = document.querySelector('.my-area');
  const myLost = document.getElementById('my-lost-dice');
  if (badge) badge.style.display = S.isSpectator ? 'inline-flex' : 'none';
  sidebar?.classList.toggle('spectator-mode', S.isSpectator);
  if (myArea) myArea.style.display = S.isSpectator ? 'none' : 'flex';
  if (myLost) myLost.style.display = S.isSpectator ? 'none' : '';
}

function applyEliminatedMode(eliminated) {
  const bidPanel  = document.getElementById('bid-panel');
  const elimPanel = document.getElementById('eliminated-panel');
  if (bidPanel)  bidPanel.style.display  = eliminated ? 'none' : '';
  if (elimPanel) elimPanel.style.display = eliminated ? 'flex' : 'none';
  document.getElementById('self-card')?.classList.toggle('is-ghost', !!eliminated);
  if (eliminated) { updateEliminatedGhostUI(); updateFastForward(); }
  document.getElementById('elim-haunt').style.display = S.rules?.allow_throwable_emojis ? '' : 'none';
}

// Sin personas con dados en la mesa, quien mira puede pedir que los bots terminen rápido.
function updateFastForward() {
  const btn = document.getElementById('btn-fast-forward');
  if (!btn) return;
  const alive = Object.values(S.players).filter(p => p.dice_count > 0 && p.connected);
  const possible = !S.isSpectator && alive.length >= 2 && alive.every(p => p.is_bot);
  btn.style.display = possible ? '' : 'none';
  btn.disabled = S.fastForward;
  btn.querySelector('span').textContent = S.fastForward ? 'Terminando rápido…' : 'Terminar rápido';
}

function sendFastForward() {
  playSfx('click');
  send({ type: 'fast_forward' });
}

function onFastForward(msg) {
  S.fastForward = true;
  updateFastForward();
  log(`${S.players[msg.player_id]?.name || 'Un eliminado'} aceleró la partida`, 'system');
}

function updateEliminatedGhostUI() {
  const ghostEnabled = !!(S.rules?.allow_ghost_gavilan && S.rules?.allow_gavilan);
  const diceOk = S.totalDice > Math.floor(S.initialTotalDice * 0.2);

  const cooldownEl = document.getElementById('ghost-cooldown');
  if (cooldownEl) {
    if (ghostEnabled) {
      if (S.ghostCooldown > 0) {
        cooldownEl.textContent = `👻 Fantasma: disponible en ${S.ghostCooldown} ronda${S.ghostCooldown !== 1 ? 's' : ''}`;
        cooldownEl.style.display = '';
      } else if (!diceOk) {
        cooldownEl.textContent = '👻 Muy pocos dados en juego para gavilán fantasma';
        cooldownEl.style.display = '';
      } else {
        cooldownEl.textContent = '👻 Gavilán fantasma disponible';
        cooldownEl.style.display = '';
      }
    } else {
      cooldownEl.style.display = 'none';
    }
  }
  const ghostBtns = document.getElementById('ghost-action-btns');
  if (ghostBtns) {
    ghostBtns.style.display = (ghostEnabled && S.ghostCooldown === 0 && diceOk) ? 'flex' : 'none';
  }
  const icon = document.getElementById('elim-ghost');
  if (icon && !icon.firstElementChild) icon.innerHTML = window.Gestures2D?.ghostSvg() || '👻';
  if (icon) icon.className = `elim-icon ghost-chip ghost-chip--${ghostStateOf(S.playerId) || 'idle'}`;
}

// ══════════════════════════════════  LOBBY ACTIONS  ════════════════════════════
function leaveRoom() {
  playSfx('click');
  send({ type: 'leave' });
  clearSession();
  S.manualClose = true;
  if (S.ws && S.ws.readyState === WebSocket.OPEN) S.ws.close();
  S.roomId = '';
  S.players = {};
  S.playerOrder = [];
  clearQuickAudioClips();
  stopTurnCountdown();
  stopTurnTitleBlink();
  stopVoice();
  hideReveal();
  document.getElementById('obligado-modal').style.display = 'none';
  hideReconnectBanner();
  if (S.reconnectTimer) { clearTimeout(S.reconnectTimer); S.reconnectTimer = null; }
  if (S.gameOverTimer !== null) { clearTimeout(S.gameOverTimer); S.gameOverTimer = null; }
  S.phase = 'lobby';
  showScreen('lobby');
  document.getElementById('lobby-form').style.display = 'flex';
  document.getElementById('lobby-room').style.display = 'none';
}

// Salir en plena partida pide confirmación; un espectador no deja nada pendiente.
function askLeaveGame() {
  if (S.isSpectator) { leaveRoom(); return; }
  document.getElementById('leave-confirm-modal').style.display = 'flex';
}

function closeLeaveConfirm() {
  document.getElementById('leave-confirm-modal').style.display = 'none';
}

function confirmLeaveGame() {
  closeLeaveConfirm();
  leaveRoom();
}

// Los códigos de sala no distinguen mayúsculas (el servidor también normaliza).
function normalizeRoomCode(code) {
  return (code || '').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 20);
}

const ROOM_CODE_WORDS = ['mesa', 'cacho', 'dado', 'calzo', 'pinta', 'tiro'];
const ROOM_CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789'; // sin 0/o, 1/l/i

function generateRoomCode() {
  const word = ROOM_CODE_WORDS[Math.floor(Math.random() * ROOM_CODE_WORDS.length)];
  let suffix = '';
  for (let i = 0; i < 3; i++) {
    suffix += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return `${word}-${suffix}`;
}

function flagMissingField(id, message) {
  const el = document.getElementById(id);
  showToast(message, true);
  if (!el) return;
  el.classList.add('input-error');
  el.setAttribute('aria-invalid', 'true');
  el.focus();
  el.addEventListener('input', () => {
    el.classList.remove('input-error');
    el.removeAttribute('aria-invalid');
  }, { once: true });
}

function createRoom() {
  const name = document.getElementById('inp-name').value.trim();
  if (!name) { flagMissingField('inp-name', 'Primero escribe tu nombre'); return; }
  document.getElementById('inp-room').value = generateRoomCode();
  joinRoom();
}

// Se cerró la pestaña a mitad de partida: el asiento sigue guardado unos minutos.
async function offerReturn(session) {
  const box = document.getElementById('lp-return');
  if (!box || !session?.room || !session.name || !S.anonId) return;
  try {
    const res = await fetch(`/api/room/${encodeURIComponent(session.room)}/seat/${encodeURIComponent(S.anonId)}`);
    const seat = await res.json();
    if (!seat.playing || S.roomId) return;
    document.getElementById('lp-return-text').textContent = seat.dice > 0
      ? `Ronda ${seat.round}, te ${seat.dice === 1 ? 'queda 1 dado' : `quedan ${seat.dice} dados`}`
      : `Ronda ${seat.round}, puedes seguir mirando`;
    document.getElementById('btn-return').onclick = () => {
      box.style.display = 'none';
      document.getElementById('inp-room').value = session.room;
      joinRoom();
    };
    box.style.display = '';
  } catch (_) { /* sin conexión: queda el formulario de siempre */ }
}

function joinRoom() {
  const name = document.getElementById('inp-name').value.trim();
  const roomEl = document.getElementById('inp-room');
  const room = normalizeRoomCode(roomEl.value);
  if (!name) { flagMissingField('inp-name', 'Primero escribe tu nombre'); return; }
  if (!room) { flagMissingField('inp-room', 'Escribe el código de sala o crea una sala nueva'); return; }
  roomEl.value = room;
  S.playerName = name;
  S.playerAvatar = AVATAR_OPTIONS.includes(S.playerAvatar) ? S.playerAvatar : '🎲';
  S.roomId = room;
  // Guardar nombre inmediatamente, antes de conectar
  persistLobbyIdentity(name);
  document.getElementById('lp-return').style.display = 'none';
  playSfx('click');
  setJoining(true);
  connect(room);
}

function addBot(difficulty) {
  playSfx('click');
  send({ type: 'add_bot', difficulty });
}

function removeBot(botId) {
  playSfx('click');
  send({ type: 'remove_bot', target_id: botId });
}

function becomeSpectator() {
  playSfx('click');
  send({ type: 'become_spectator' });
}

function becomePlayer() {
  playSfx('click');
  send({ type: 'become_player', avatar: S.playerAvatar, look: publicLook() });
}

// Muestra u oculta los controles de cambio de rol según el estado actual
function renderLobbySpectatorControls() {
  const btnSpectator = document.getElementById('btn-become-spectator');
  const btnPlayer    = document.getElementById('btn-become-player');
  const btnReady     = document.getElementById('btn-ready');
  const btnStart     = document.getElementById('btn-start');
  const botControls  = document.getElementById('host-bot-controls');

  if (S.isSpectator) {
    // Soy espectador en el lobby: mostrar "Unirme", ocultar lo de jugador
    if (btnSpectator) btnSpectator.style.display = 'none';
    if (btnPlayer)    btnPlayer.style.display    = 'inline-flex';
    if (btnReady)     btnReady.style.display     = 'none';
    // El host-espectador conserva btn-start y controles de bots
    if (btnStart)    btnStart.style.display    = S.isHost ? 'inline-flex' : 'none';
    if (botControls) botControls.style.display = S.isHost ? 'flex'       : 'none';
  } else {
    // Soy jugador en el lobby: mostrar "Ser espectador", ocultar "Unirme"
    if (btnSpectator) btnSpectator.style.display = 'inline-flex';
    if (btnPlayer)    btnPlayer.style.display    = 'none';
    if (btnReady)     btnReady.style.display     = '';
    // btn-start y bot-controls los maneja cada función respectiva
  }
}

function toggleReady() {
  S.isReady = !S.isReady;
  if (!S.isReady) S.autoStartPending = false;
  updateReadyButton(S.isReady);
  playSfx('click');
  send({ type: 'ready' });
  if (S.isHost) renderLobbyRules(); // bloquea/desbloquea controles de reglas
}

function updateReadyButton(isReady) {
  const btn = document.getElementById('btn-ready');
  if (!btn) return;
  btn.innerHTML = isReady
    ? '<i class="fa-solid fa-ban" aria-hidden="true"></i><span>Cancelar</span>'
    : '<i class="fa-solid fa-circle-check" aria-hidden="true"></i><span>¡Listo!</span>';
}

function updateStartButton() {
  const btn = document.getElementById('btn-start');
  if (!btn) return;
  const connectedHumans = Object.values(S.players).filter(p => p.connected && !p.is_bot);
  const bots = Object.values(S.players).filter(p => p.is_bot);
  const active = connectedHumans.length + bots.length;
  const waiting = connectedHumans.filter(p => !p.ready);
  const excess = active - S.maxPlayers;
  const allReady = active >= 2 && excess <= 0 && waiting.length === 0;
  const full = active >= S.maxPlayers;
  document.querySelectorAll('#host-bot-controls .btn-bot').forEach(b => { b.disabled = full; });
  btn.disabled = !allReady;

  // Explicar qué falta para empezar
  let tone = 'wait';
  let html;
  const names = list => list.map(p => `<strong>${escapeHtml(p.name)}</strong>`).join(', ');
  if (active < 2) {
    html = S.isHost
      ? '<i class="fa-solid fa-user-plus" aria-hidden="true"></i> Necesitas al menos 2 jugadores: comparte el enlace o agrega un bot.'
      : '<i class="fa-solid fa-user-plus" aria-hidden="true"></i> Necesitan al menos 2 jugadores: comparte el enlace con tus amigos.';
  } else if (excess > 0) {
    html = `<i class="fa-solid fa-users" aria-hidden="true"></i> Son ${active} y el máximo es ${S.maxPlayers}: `
      + (excess === 1 ? 'alguien debe pasar a espectador.' : `${excess} deben pasar a espectadores.`);
  } else if (waiting.length > 0) {
    const meWaiting = !S.isSpectator && waiting.some(p => p === S.players[S.playerId]);
    const others = waiting.filter(p => p !== S.players[S.playerId]);
    if (meWaiting && others.length === 0) {
      tone = 'you';
      html = '<i class="fa-solid fa-hand-point-down" aria-hidden="true"></i> Solo faltas tú: presiona <strong>¡Listo!</strong>';
    } else if (meWaiting) {
      tone = 'you';
      html = `<i class="fa-solid fa-hand-point-down" aria-hidden="true"></i> Presiona <strong>¡Listo!</strong> cuando estés preparado. También faltan: ${names(others)}`;
    } else {
      html = `<i class="fa-regular fa-clock" aria-hidden="true"></i> Esperando a que estén listos: ${names(waiting)}`;
    }
  } else {
    tone = 'ready';
    const host = S.players[S.hostId || S.playerOrder[0]];
    html = S.isHost
      ? '<i class="fa-solid fa-circle-check" aria-hidden="true"></i> ¡Todos listos! Ya puedes iniciar la partida.'
      : `<i class="fa-solid fa-circle-check" aria-hidden="true"></i> ¡Todos listos! Esperando que ${host ? `<strong>${escapeHtml(host.name)}</strong>` : 'el anfitrión'} inicie.`;
  }
  btn.title = allReady ? 'Iniciar la partida' : 'Aún no se puede iniciar: revisa el mensaje de arriba';

  const status = document.getElementById('lobby-status');
  if (status) {
    status.className = `lp-status lp-status--${tone}`;
    // El ícono a la izquierda y la frase entera en su propia caja: si no, cada trozo es una columna.
    status.innerHTML = html.replace(/^(<i .*?<\/i>) (.*)$/s, '$1<span>$2</span>');
  }
}

function startGame() {
  playSfx('click');
  send({ type: 'start' });
}

function normalizeRules(rules) {
  const src = (rules && typeof rules === 'object') ? rules : {};
  const mode = src.elimination_mode === 'loser' ? 'loser' : 'winner';
  const timeoutRaw = Number(src.turn_timeout_seconds ?? DEFAULT_RULES.turn_timeout_seconds);
  const timeout = [0, 30, 60, 90].includes(timeoutRaw) ? timeoutRaw : DEFAULT_RULES.turn_timeout_seconds;
  return {
    elimination_mode: mode,
    allow_gavilan: !!(src.allow_gavilan ?? DEFAULT_RULES.allow_gavilan),
    calzo_recovers_on_turn: !!(src.calzo_recovers_on_turn ?? DEFAULT_RULES.calzo_recovers_on_turn),
    turn_timeout_seconds: timeout,
    allow_throwable_emojis: !!(src.allow_throwable_emojis ?? DEFAULT_RULES.allow_throwable_emojis),
    bot_chat_enabled: !!(src.bot_chat_enabled ?? DEFAULT_RULES.bot_chat_enabled),
    allow_ghost_gavilan: !!(src.allow_ghost_gavilan ?? DEFAULT_RULES.allow_ghost_gavilan),
    obligado_modes: Array.isArray(src.obligado_modes)
      ? Object.keys(OBLIGADO_MODE_NAMES).filter(m => src.obligado_modes.includes(m))
      : [...DEFAULT_RULES.obligado_modes],
    initial_dice: [3, 4, 5, 6].includes(Number(src.initial_dice)) ? Number(src.initial_dice) : DEFAULT_RULES.initial_dice,
  };
}

function initialDice() {
  return normalizeRules(S.rules).initial_dice;
}

function rulesSummaryItems() {
  const rules = normalizeRules(S.rules);
  return [
    {
      label: `Dados por jugador: ${rules.initial_dice}`,
      detail: 'Con cuántos dados empieza cada uno. También es el máximo al recuperar dados.\nEl paso solo es válido con exactamente 5 dados.',
    },
    {
      label: `Modo de partida: ${rules.elimination_mode === 'loser' ? 'Perdedor' : 'Ganador'}`,
      detail: 'Modo perdedor: termina cuando alguien pierde todos sus dados.\nModo ganador: gana el último jugador con dados.',
    },
    {
      label: `Permitir Gavilán: ${rules.allow_gavilan ? 'Sí' : 'No'}`,
      detail: rules.allow_gavilan
        ? 'Permite dudar o calzar fuera de turno.'
        : 'Solo puedes dudar o calzar en tu turno.',
    },
    {
      label: `Calzo recupera en mi turno: ${rules.calzo_recovers_on_turn ? 'Sí' : 'No'}`,
      detail: rules.calzo_recovers_on_turn
        ? 'Un calzo correcto recupera dado incluso en tu turno.'
        : 'Un calzo correcto solo recupera dado fuera de turno.',
    },
    {
      label: `Tiempo por turno: ${rules.turn_timeout_seconds > 0 ? `${rules.turn_timeout_seconds}s` : 'Sin límite'}`,
      detail: 'Al expirar el tiempo, el servidor ejecuta una acción automática conservadora.',
    },
    {
      label: `Emojis lanzables: ${rules.allow_throwable_emojis ? 'Sí' : 'No'}`,
      detail: rules.allow_throwable_emojis
        ? 'Los jugadores pueden lanzar emojis a otros durante la partida.'
        : 'Los emojis lanzables están desactivados en esta sala.',
    },
    {
      label: `Mensajes de bots: ${rules.bot_chat_enabled ? 'Sí' : 'No'}`,
      detail: rules.bot_chat_enabled
        ? 'Los bots envían mensajes durante la partida (burlas, verdades o bluffs según su dificultad).'
        : 'Los bots no enviarán mensajes en el chat.',
    },
    {
      label: `Gavilán fantasma: ${rules.allow_ghost_gavilan ? 'Sí' : 'No'}`,
      detail: rules.allow_ghost_gavilan
        ? 'Los jugadores eliminados pueden intentar dudo/calzo fantasma para revivir con cooldown progresivo.'
        : 'Los eliminados no pueden hacer gavilán.',
    },
    {
      label: `Obligado: ${rules.obligado_modes.length
        ? rules.obligado_modes.map(m => OBLIGADO_MODE_NAMES[m]).join(', ')
        : 'No'}`,
      detail: rules.obligado_modes.length
        ? 'La primera vez que un jugador queda con un dado, obliga y elige la modalidad de la ronda. La pinta no se cambia, salvo un jugador con un dado.'
        : 'No hay ronda de obligado.',
    },
  ];
}

function renderLobbyRules() {
  const hostControls = document.getElementById('host-rules-controls');
  const summary = document.getElementById('rules-summary');
  if (!hostControls || !summary) return;

  const rules = normalizeRules(S.rules);
  S.rules = rules;
  const hostCanEdit = S.isHost && !S.isReady;
  hostControls.style.display = S.isHost ? 'grid' : 'none';

  const modeEl = document.getElementById('rule-elimination-winner');
  const gavilanEl = document.getElementById('rule-allow-gavilan');
  const calzoEl = document.getElementById('rule-calzo-on-turn');
  const emojiEl = document.getElementById('rule-allow-throwable-emojis');
  const botChatEl = document.getElementById('rule-bot-chat-enabled');
  const ghostGavilanEl = document.getElementById('rule-allow-ghost-gavilan');
  for (const mode of Object.keys(OBLIGADO_MODE_NAMES)) {
    const el = document.getElementById(`rule-obligado-${mode}`);
    if (el) { el.checked = rules.obligado_modes.includes(mode); el.disabled = !hostCanEdit; }
  }
  const timeoutInputs = document.querySelectorAll('#rule-turn-timeout input[name="turn-timeout"]');
  if (modeEl)    { modeEl.checked = rules.elimination_mode === 'winner'; modeEl.disabled = !hostCanEdit; }
  if (gavilanEl) { gavilanEl.checked = rules.allow_gavilan;             gavilanEl.disabled = !hostCanEdit; }
  if (calzoEl)   { calzoEl.checked = rules.calzo_recovers_on_turn;     calzoEl.disabled = !hostCanEdit; }
  if (emojiEl)   { emojiEl.checked = rules.allow_throwable_emojis;     emojiEl.disabled = !hostCanEdit; }
  if (botChatEl) { botChatEl.checked = rules.bot_chat_enabled;         botChatEl.disabled = !hostCanEdit; }
  if (ghostGavilanEl) { ghostGavilanEl.checked = rules.allow_ghost_gavilan; ghostGavilanEl.disabled = !hostCanEdit; }
  document.querySelectorAll('input[name="initial-dice"]').forEach((input) => {
    input.checked = Number(input.value) === rules.initial_dice;
    input.disabled = !hostCanEdit;
  });
  timeoutInputs.forEach((input) => {
    input.checked = Number(input.value) === rules.turn_timeout_seconds;
    input.disabled = !hostCanEdit;
  });

  // Opacidad reducida cuando el anfitrión no puede editar
  hostControls.style.opacity = hostCanEdit ? '1' : '0.45';
  hostControls.style.pointerEvents = hostCanEdit ? '' : 'none';
  const lockedHint = document.getElementById('rules-locked-hint');
  if (lockedHint) lockedHint.style.display = (S.isHost && S.isReady) ? '' : 'none';
  // El anfitrión ya ve los controles; el resumen es para el resto
  summary.style.display = S.isHost ? 'none' : '';

  summary.innerHTML = '';
  for (const item of rulesSummaryItems()) {
    const li = document.createElement('li');
    li.textContent = item.label;
    const help = document.createElement('button');
    help.type = 'button';
    help.className = 'rule-help';
    help.innerHTML = '<i class="fa-regular fa-circle-question" aria-hidden="true"></i>';
    help.setAttribute('data-tooltip', item.detail);
    help.setAttribute('aria-label', `Detalle: ${item.label}`);
    li.appendChild(document.createTextNode(' '));
    li.appendChild(help);
    summary.appendChild(li);
  }
}

function onHostRulesChanged() {
  if (!S.isHost) return;
  const timeoutSelected = document.querySelector('#rule-turn-timeout input[name="turn-timeout"]:checked');
  const next = {
    elimination_mode: document.getElementById('rule-elimination-winner')?.checked ? 'winner' : 'loser',
    allow_gavilan: !!document.getElementById('rule-allow-gavilan')?.checked,
    calzo_recovers_on_turn: !!document.getElementById('rule-calzo-on-turn')?.checked,
    turn_timeout_seconds: Number(timeoutSelected?.value || 0),
    allow_throwable_emojis: !!document.getElementById('rule-allow-throwable-emojis')?.checked,
    bot_chat_enabled: !!document.getElementById('rule-bot-chat-enabled')?.checked,
    allow_ghost_gavilan: !!document.getElementById('rule-allow-ghost-gavilan')?.checked,
    obligado_modes: Object.keys(OBLIGADO_MODE_NAMES)
      .filter(m => document.getElementById(`rule-obligado-${m}`)?.checked),
    initial_dice: Number(document.querySelector('input[name="initial-dice"]:checked')?.value || 5),
  };
  S.rules = normalizeRules(next);
  saveRulesToStorage(S.rules);
  renderLobbyRules();
  send({ type: 'set_rules', rules: S.rules });
}

function roomShareUrl() {
  return `${location.origin}/?sala=${encodeURIComponent(S.roomId)}`;
}

function copyRoomCode() {
  playSfx('click');
  const shareUrl = roomShareUrl();
  const btn = document.getElementById('btn-copy-room');
  const doCheck = () => {
    if (btn) {
      btn.innerHTML = '<i class="fa-solid fa-check" aria-hidden="true"></i><span>¡Copiado!</span>';
      setTimeout(() => {
        btn.innerHTML = '<i class="fa-regular fa-copy" aria-hidden="true"></i><span>Copiar enlace</span>';
      }, 1500);
    }
  };
  if (!navigator.clipboard) { showToast(shareUrl); return; }
  navigator.clipboard.writeText(shareUrl)
    .then(() => { showToast('Enlace de invitación copiado'); doCheck(); })
    .catch(() => showToast(shareUrl));
}

// Para quien está al lado: apunta la cámara y entra, sin escribir el código.
async function openQrModal() {
  playSfx('click');
  const modal = document.getElementById('qr-modal');
  try {
    if (!window.DudoQR) {
      await new Promise((resolve, reject) => {
        const el = document.createElement('script');
        const version = document.querySelector('script[src*="/static/app.js"]')?.src.split('?')[1];
        el.src = `/static/qr.js${version ? `?${version}` : ''}`;
        el.onload = resolve;
        el.onerror = reject;
        document.head.append(el);
      });
    }
    window.DudoQR.draw(document.getElementById('qr-canvas'), roomShareUrl());
  } catch {
    showToast('No se pudo crear el QR. Usa el enlace o el código', true);
    return;
  }
  document.getElementById('qr-room').textContent = S.roomId;
  modal.style.display = 'flex';
  modal.querySelector('button').focus();
}
function closeQrModal() { document.getElementById('qr-modal').style.display = 'none'; }

function shareRoom() {
  playSfx('click');
  if (!navigator.share) { copyRoomCode(); return; }
  navigator.share({
    title: 'Dudo',
    text: `¡Juguemos Dudo! Sala: ${S.roomId}`,
    url: roomShareUrl(),
  }).catch(() => { /* el usuario canceló */ });
}

// ══════════════════════════════════  UTILS  ══════════════════════════════════
function showScreen(name) {
  if (name !== 'game') resetEmojiPopup();
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.remove('active');
    s.style.display = 'none';
  });
  const el = document.getElementById(`${name}-screen`);
  if (el) {
    el.style.display = 'flex';
    el.classList.add('active');
  }
  setScreenAwake(name === 'game');
  if (window.Table3D) {
    if (name === 'game') window.Table3D.show(document.querySelector('.game-table'));
    else window.Table3D.hide();
  }
}

// Mantener la pantalla encendida durante la partida (Screen Wake Lock API).
// El navegador suelta el bloqueo al cambiar de pestaña, así que se pide de nuevo al volver.
let _wakeLock = null;
let _wantAwake = false;
async function setScreenAwake(on) {
  _wantAwake = on;
  if (!('wakeLock' in navigator)) return;
  try {
    if (on && !_wakeLock) {
      _wakeLock = await navigator.wakeLock.request('screen');
      _wakeLock.addEventListener('release', () => { _wakeLock = null; });
    } else if (!on && _wakeLock) {
      await _wakeLock.release();
      _wakeLock = null;
    }
  } catch { /* sin permiso o batería baja: no es crítico */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && _wantAwake) setScreenAwake(true);
});

let toastTimer = null;
function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show' + (isError ? ' error' : '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}

function _logStorageKey() {
  return S.roomId ? `${GAME_LOG_STORAGE_KEY}_${S.roomId}` : null;
}
function _saveLogEntry(text, type) {
  const key = _logStorageKey();
  if (!key) return;
  try {
    const entries = JSON.parse(localStorage.getItem(key) || '[]');
    entries.push({ text, type });
    while (entries.length > 60) entries.shift();
    localStorage.setItem(key, JSON.stringify(entries));
  } catch (_) {}
}
function _loadLogEntries() {
  const key = _logStorageKey();
  if (!key) return [];
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch (_) { return []; }
}
function _clearLogEntries() {
  const key = _logStorageKey();
  if (key) try { localStorage.removeItem(key); } catch (_) {}
}

function log(text, type = 'bid') {
  const logEl = document.getElementById('game-log');
  if (!logEl) return;
  const entry = document.createElement('div');
  entry.className = `log-entry log-${type}`;
  entry.textContent = text;
  logEl.appendChild(entry);
  // Keep last 60 entries
  while (logEl.children.length > 60) logEl.removeChild(logEl.firstChild);
  logEl.scrollTop = logEl.scrollHeight;
  _saveLogEntry(text, type);
}

function faceName(face, plural = false) {
  const entry = FACE_NAMES[face - 1];
  if (!entry) return String(face);
  return plural ? entry.plural : entry.singular;
}

/**
 * Evalúa un evento de juego y retorna resultado, efectos y mensaje para UI.
 *
 * @param {{
 *   type: 'DUDO'|'CALZO'|'GAVILAN',
 *   challenger_name: string,
 *   passer_name?: string,
 *   bidder_name?: string,
 *   bid: {quantity: number, face: number},
 *   actual_count?: number,
 *   paso_valid?: boolean,
 *   challenger_gained?: boolean
 * }} event
 * @returns {{ result: string, effects: Record<string,number>, message: string }}
 */
function resolveGameEvent(event) {
  const { type, challenger_name, passer_name, bidder_name, bid, actual_count,
          paso_valid, challenger_gained, is_gavilan } = event;
  let result, effects, lines;
  const fl = bid ? faceName(bid.face, bid.quantity !== 1) : '';

  if (type === 'DUDO') {
    if (actual_count < bid.quantity) {
      result = 'DUDO_CORRECTO';
      effects = { [bidder_name]: -1 };
      if (challenger_gained) effects[challenger_name] = +1;
      const efectoLine = challenger_gained
        ? `${bidder_name} -1 dado, ${challenger_name} +1 dado`
        : `${bidder_name} -1 dado`;
      lines = [
        is_gavilan ? `¡Gavilán! ${challenger_name} dudó a ${bidder_name} — correcto` : `${challenger_name} dudó a ${bidder_name} — correcto`,
        `Había ${actual_count}, se apostó ${bid.quantity} ${fl}`,
        efectoLine,
      ];
    } else {
      result = 'DUDO_INCORRECTO';
      effects = { [challenger_name]: -1 };
      lines = [
        is_gavilan ? `Gavilán fallido — ${challenger_name} dudó a ${bidder_name} — incorrecto` : `${challenger_name} dudó a ${bidder_name} — incorrecto`,
        `Había ${actual_count}, se apostó ${bid.quantity} ${fl}`,
        `${challenger_name} -1 dado`,
      ];
    }
  } else if (type === 'CALZO') {
    if (actual_count === bid.quantity) {
      result = 'CALZO_CORRECTO';
      effects = challenger_gained ? { [challenger_name]: +1 } : {};
      lines = [
        is_gavilan ? `¡Gavilán! ${challenger_name} calzó a ${bidder_name} — exacto` : `${challenger_name} calzó a ${bidder_name} — exacto`,
        `${actual_count}/${bid.quantity} ${fl}`,
        challenger_gained ? `${challenger_name} +1 dado` : 'Ronda reiniciada',
      ];
    } else {
      result = 'CALZO_INCORRECTO';
      effects = { [challenger_name]: -1 };
      lines = [
        is_gavilan ? `Gavilán fallido — ${challenger_name} calzó a ${bidder_name} — fallido` : `${challenger_name} calzó a ${bidder_name} — fallido`,
        `${actual_count}/${bid.quantity} ${fl}`,
        `${challenger_name} -1 dado`,
      ];
    }
  } else { // GAVILAN (dudo de paso)
    if (!paso_valid) { // paso inválido → challenge correcto
      result = 'GAVILAN_CORRECTO';
      effects = { [passer_name]: -1 };
      if (challenger_gained) effects[challenger_name] = +1;
      lines = [
        is_gavilan
          ? `¡Gavilán! ${challenger_name} dudó el paso de ${passer_name} — válido`
          : `${challenger_name} dudó el paso de ${passer_name} — válido`,
        challenger_gained
          ? `${passer_name} -1 dado, ${challenger_name} +1 dado`
          : `${passer_name} -1 dado`,
      ];
    } else { // paso válido → challenge incorrecto
      result = 'GAVILAN_INCORRECTO';
      effects = { [challenger_name]: -1 };
      lines = [
        is_gavilan
          ? `Gavilán fallido — ${challenger_name} dudó el paso de ${passer_name} — inválido`
          : `${challenger_name} dudó el paso de ${passer_name} — inválido`,
        `${challenger_name} -1 dado`,
      ];
    }
  }

  return { result, effects, message: lines.join('\n') };
}

/**
 * Posiciona las cartas de los oponentes alrededor de una elipse centrada en la mesa.
 * Los jugadores se distribuyen en el arco superior (de derecha a izquierda pasando por arriba).
 */
function positionPlayers() {
  const table = document.querySelector('.game-table');
  if (!table) return;
  const W = table.clientWidth;
  const H = table.clientHeight;
  if (!W || !H) return;

  const cards = Array.from(table.querySelectorAll('.player-card[data-pid]'));
  if (cards.length === 0) return;
  const zone = seatZone(W, H);
  const place = (card, x, y) => {
    // Nunca fuera de la mesa, sea cual sea el tamaño de la carta.
    const labelH = card.offsetHeight;
    const halfW = Math.max(card.offsetWidth, zone?.w ?? 0) / 2 + Math.max(5, W * 0.02);
    const halfH = (labelH + (zone?.h ?? 0)) / 2 + 5;
    const left = Math.max(halfW, Math.min(W - halfW, x));
    let top = Math.max(halfH, Math.min(H - halfH, y));
    if (zone) {
      // El nombre arriba y, debajo, el lugar de su cacho y sus dados sobre la mesa.
      top += labelH / 2 - (labelH + zone.h) / 2;
      // A los lados el cacho va hacia el borde: sus perdidos salen hacia el centro de la mesa.
      const side = Math.abs(left - W / 2) < W * 0.1 ? 0 : left > W / 2 ? -1 : 1;
      card._zone = {
        x: left - side * zone.die * 0.6, y: top + labelH / 2 + zone.h / 2 + zone.die * 0.24,
        die: zone.die,
      };
    } else card._zone = null;
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    // Pegado al borde de arriba, el aviso de su jugada no cabe sobre el nombre.
    card.classList.toggle('seat-top', !!zone && top - labelH / 2 < 22);
  };

  const clear = window.innerHeight <= 500 ? 36 : Math.max(50, H * 0.092);
  if (zone) placeCardsOnOval(cards, W, H, place, clear, zone.h);
  else if (window.innerHeight <= 500) placeCardsInRows(cards, W, H, place, 34, 0.47);
  else if (window.innerWidth < 769) placeCardsInRows(cards, W, H, place, clear, 0.5);
  else placeCardsAround(cards, W, H, place);
}

// Con mesa 3D, espacio que ocupan sobre el paño el cacho, los dados destapados (hasta 3×2)
// y los perdidos de cada rival. null en la vista 2D.
function seatZone(W, H) {
  if (!window.Table3D?.isActive()) return null;
  const die = window.innerHeight <= 500 ? Math.min(W * 0.043, H * 0.062)
    : window.innerWidth < 769 ? Math.min(W * 0.0605, H * 0.055, 40)
    : Math.min(W * 0.045, H * 0.048, 44);
  return { die, w: die * 5.35, h: die * (window.innerWidth < 769 ? 3 : 3.2) };
}

// Mesa 3D: siguiendo el óvalo. El del medio va bien arriba, entre los botones; los que
// siguen, más abajo, y los de los lados pasan la mitad de la mesa. `clear` deja libres los
// botones de las esquinas.
const OVAL_SEATS = { // [ancho de la mesa, altura: 0 bajo los botones, 1 a los lados]
  1: [[0.5, null]],
  2: [[0.2, 0.4], [0.8, 0.4]],
  3: [[0, 0.3], [0.5, null], [1, 0.3]],
  4: [[0, 1], [0.27, 0], [0.73, 0], [1, 1]],
  5: [[0, 1], [0.15, 0.1], [0.5, null], [0.85, 0.1], [1, 1]],
};
function placeCardsOnOval(cards, W, H, place, clear, extraH) {
  const n = cards.length;
  const cardH = Math.max(...cards.map(c => c.offsetHeight)) + extraH;
  const topMost = W < 350 ? clear : 6; // en los más angostos no cabe entre los botones
  const badge = 24; // el aviso de la jugada sale sobre el nombre
  if (S.isSpectator || !OVAL_SEATS[n]) {
    const upper = clear + (window.innerWidth < 769 ? badge : 0);
    // Sin dados propios abajo: mitad arriba y mitad abajo, con los del medio más afuera.
    const up = Math.ceil(n / 2);
    const floor = window.innerHeight <= 500 ? 48 : 12; // en horizontal, los botones van abajo
    cards.forEach((card, i) => {
      const inTop = i < up;
      const count = inTop ? up : n - up;
      const k = inTop ? i : n - 1 - i;
      const middle = count % 2 === 1 && k === (count - 1) / 2;
      const x = W * (k + 0.5) / count;
      if (inTop) place(card, x, (middle ? topMost : upper) + cardH / 2);
      else place(card, x, middle ? H - 6 - cardH / 2 : Math.min(H - floor - cardH / 2, H * 0.78));
    });
    return;
  }
  const low = Math.max(H * 0.47, clear + cardH + badge + 4);
  OVAL_SEATS[n].forEach(([x, down], i) => {
    const top = down === null ? topMost : clear + (low - clear) * down;
    place(cards[i], W * x, top + cardH / 2);
  });
}

// Celulares en 2D: alrededor de un óvalo las cartas tapaban mis dados y la apuesta. Van en
// filas, siguiendo el sentido de la mesa: hasta tres arriba y el resto a los lados de la apuesta.
// `clear` deja libres los botones de arriba; `bidAt` es la altura del cuadro de apuesta.
function placeCardsInRows(cards, W, H, place, clear, bidAt) {
  const n = cards.length;
  const cardH = Math.max(...cards.map(c => c.offsetHeight));
  const topY = clear + cardH / 2;
  const middleY = Math.max(topY + cardH + 7, H * bidAt);
  if (S.isSpectator) {
    // Sin dados propios abajo: mitad arriba y mitad abajo.
    const up = Math.ceil(n / 2);
    const floor = window.innerHeight <= 500 ? 48 : 12; // en horizontal, los botones van abajo
    const bottomY = Math.min(H - floor - cardH / 2, Math.max(H * 0.8, middleY + cardH));
    cards.forEach((card, i) => {
      const inTop = i < up;
      const k = inTop ? i : n - 1 - i;
      const count = inTop ? up : n - up;
      place(card, W * (k + 0.5) / count, inTop ? topY : bottomY);
    });
    return;
  }
  const sides = n > 3;                       // uno a cada lado de la apuesta
  const top = sides ? cards.slice(1, -1) : cards;
  top.forEach((card, i) => place(card, W * (i + 0.5) / top.length, topY));
  if (sides) {
    place(cards[0], 0, middleY);
    place(cards[n - 1], W, middleY);
  }
}

// Pantallas anchas en 2D: alrededor de la mesa, dejando libre el lado de mis dados.
function placeCardsAround(cards, W, H, place) {
  const n = cards.length;
  const cx = W * 0.5, cy = H * (0.47 + (S.isSpectator ? 0.03 : 0));
  const rx = W * 0.42;
  const ry = H * 0.32 * (S.isSpectator ? 1.15 : 1);
  const arc = S.isSpectator ? 360 : (n === 1 ? 0 : Math.min(244, 100 + (n - 1) * 36));
  const start = S.isSpectator ? 90 : 270 - arc / 2;
  cards.forEach((card, i) => {
    const deg = n === 1 && !S.isSpectator ? 270 : start + i * (S.isSpectator ? 360 / n : arc / (n - 1));
    const rad = deg * Math.PI / 180;
    place(card, cx + rx * Math.cos(rad), cy + ry * Math.sin(rad));
  });
}

window.addEventListener('resize', () => {
  if (S.phase === 'playing' || S.phase === 'reveal') {
    positionPlayers();
    syncTable3D();
  }
});

// ══════════════════════════════  MESA 3D  ══════════════════════════════════
// static/table3d.js dibuja la mesa con Three.js debajo de esta interfaz.
// Aquí solo se le pasa una foto del estado; si no está disponible, la mesa 2D sigue igual.
// Lo que los dados perdidos no pueden tapar: nombres (con el aviso que les sale encima), apuesta y botones.
function tableObstacles(table) {
  const grow = (sel, top, rest = 3) => [...table.querySelectorAll(sel)].map(el => {
    const r = el.getBoundingClientRect();
    return r.width && r.height
      ? { left: r.left - rest, top: r.top - top, right: r.right + rest, bottom: r.bottom + rest } : null;
  }).filter(Boolean);
  return [
    ...grow('.player-card[data-pid]', 22),
    ...grow('.bid-area, #turn-banner, #direction-indicator, #self-card, .table-view-toggle, .sound-control, #btn-voice, #btn-notif', 3),
  ];
}

function syncTable3D(opts) {
  if (!window.Table3D?.isActive()) return;
  const table = document.querySelector('.game-table');
  if (!table) return;
  const seats = [];
  table.querySelectorAll('.player-card[data-pid]').forEach(card => {
    const pid = card.dataset.pid;
    const p = S.players[pid];
    if (!p) return;
    seats.push({
      pid,
      diceCount: p.dice_count || 0,
      look: lookOf(pid),
      lost: Math.max(0, initialDice() - (p.dice_count || 0)),
      zone: card._zone || null,
      move: S.phase === 'playing' ? S.lastMoves[pid] : undefined,
      ghost: ghostStateOf(pid),
      cardBox: S.obligado ? card.getBoundingClientRect() : null,
      // Reveal: todos los dados. Obligado en póker indio: los ajenos que ves.
      revealed: S.phase === 'reveal' ? (S.revealDice[pid] || null) : (S.obligadoDice[pid] || null),
    });
  });
  // Obligado "nadie ve": tus dados van como desconocidos (0) hasta el reveal.
  const myRevealed = S.phase === 'reveal' ? S.revealDice[S.playerId] : null;
  const myDice = S.isSpectator ? []
    : myRevealed || (S.myDiceHidden ? Array(myDiceCount()).fill(0) : S.myDice);
  window.Table3D.sync({
    phase: S.phase,
    isSpectator: S.isSpectator,
    myLook: lookOf(S.playerId),
    myGhost: S.isSpectator ? null : ghostStateOf(S.playerId),
    myDice,
    // Al destapar, mis dados siguen todos a la vista: el que perdí solo está en el conteo.
    myLost: S.isSpectator ? 0 : Math.max(0, initialDice()
      - (S.phase === 'reveal' ? (S.players[S.playerId]?.dice_count ?? myDiceCount()) : myDiceCount())),
    matchFace: S.phase === 'reveal' ? S.revealBidFace : null,
    acesWild: !S.obligado,
    bidBox: table.querySelector('.bid-area')?.getBoundingClientRect() || null,
    // Al terminar, el anillo queda en quien ganó.
    turn: S.phase === 'playing' ? S.currentPid : S.phase === 'game_over' ? S.winnerId : null,
    bidder: S.activePaso?.player_id || S.currentBid?.player_id || null,
    label: S.obligado?.mode ? (OBLIGADO_MODE_NAMES[S.obligado.mode] || '') : '',
    seats,
    avoid: tableObstacles(table),
  }, opts);
}

function updateTable3DButton() {
  const btn = document.getElementById('btn-table3d');
  if (!btn || !window.Table3D) return;
  btn.style.display = window.Table3D.supported ? '' : 'none';
  const divider = btn.nextElementSibling;
  if (divider?.classList.contains('stat-divider')) divider.style.display = btn.style.display;
  const on = window.Table3D.enabled && window.Table3D.supported;
  // El botón dice a qué vista cambia.
  document.getElementById('table3d-label').textContent = on ? '2D' : '3D';
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  const quick = document.getElementById('btn-table-view');
  if (quick) {
    quick.style.display = window.Table3D.supported ? '' : 'none';
    document.getElementById('table-view-label').textContent = on ? 'Ver 2D' : 'Ver 3D';
    quick.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

function toggleTable3D() {
  if (!window.Table3D) return;
  window.Table3D.toggle();
  updateTable3DButton();
}

if (window.Table3D) {
  window.Table3D.onGhostRise = () => playSfx('rise');
  window.Table3D.onChange = (active) => {
    document.querySelector('.game-table')?.classList.toggle('table-3d', active);
    document.body.classList.toggle('table-3d-on', active);
    updateTable3DButton();
    if (active) window.Table3D.warmEmojis([...THROWABLE_EMOJIS.map(e => e.emoji), '✊', '✋', '🍺', '🍀', '✨', '☂️']);
    if (S.phase === 'playing' || S.phase === 'reveal') {
      positionPlayers();
      syncTable3D();
    }
  };
  updateTable3DButton();
}

/** Devuelve S.playerOrder empezando desde startId (inclusive), de forma circular,
 *  respetando S.direction (1 = horario, -1 = antihorario). */
function turnOrderFrom(startId) {
  const idx = S.playerOrder.indexOf(startId);
  if (idx === -1) return [...S.playerOrder];
  const n   = S.playerOrder.length;
  const dir = S.direction ?? 1;
  const result = [];
  for (let i = 0; i < n; i++) {
    result.push(S.playerOrder[((idx + i * dir) % n + n) % n]);
  }
  return result;
}

const COLORS = ['#2e86ab','#a23b72','#f18f01','#c73e1d','#3b1f2b','#44bba4','#e94f37'];
function playerColor(pid) {
  let hash = 0;
  for (const c of pid) hash = (hash * 31 + c.charCodeAt(0)) & 0xffffffff;
  return COLORS[Math.abs(hash) % COLORS.length];
}

// ══════════════════════════════════  INIT  ════════════════════════════════════
// Init bid UI on load
refreshBidInputUI();
updateSoundButton();
window.toggleSound = toggleSound;
window.onVolumeChange = onVolumeChange;
window.onHostRulesChanged = onHostRulesChanged;
window.openStatsModal = openStatsModal;
window.closeStatsModal = closeStatsModal;
window.openNotificationModal = openNotificationModal;
window.acceptNotificationPrompt = acceptNotificationPrompt;
window.rejectNotificationPrompt = rejectNotificationPrompt;
window.toggleAvatarPicker = toggleAvatarPicker;
window.closeKickConfirm = closeKickConfirm;
window.confirmKickPlayer = confirmKickPlayer;
window.openPasoConfirmModal = openPasoConfirmModal;
window.closePasoConfirmModal = closePasoConfirmModal;
window.confirmPaso = confirmPaso;
window.cancelPaso = cancelPaso;
window.sendGhostDudo = sendGhostDudo;
window.sendGhostCalzo = sendGhostCalzo;
window.openRenameModal = openRenameModal;
window.closeRenameModal = closeRenameModal;
window.toggleRenameAvatarPicker = toggleRenameAvatarPicker;
window.submitRename = submitRename;
window.openAudioManagerModal = openAudioManagerModal;
window.closeAudioManagerModal = closeAudioManagerModal;

// Pre-rellenar formulario con la sesión guardada y guardar nombre en tiempo real
(async function () {
  await _avatarsReady;

  const session = loadSession();
  const roomFromUrl = new URLSearchParams(window.location.search).get('sala');
  const nameEl = document.getElementById('inp-name');
  const roomEl = document.getElementById('inp-room');
  if (nameEl && session?.name) nameEl.value = session.name;
  if (roomEl) {
    roomEl.value = normalizeRoomCode(roomFromUrl || session?.room || '');
  }
  const shareBtn = document.getElementById('btn-share-room');
  if (shareBtn && navigator.share) shareBtn.style.display = '';
  if (session?.avatar && AVATAR_OPTIONS.includes(session.avatar)) {
    // Ensure saved avatar is still unlocked; if not, reset to 🎲
    S.playerAvatar = isAvatarUnlocked(session.avatar) ? session.avatar : '🎲';
  }
  renderAvatarPicker();
  applyTableLook();
  renderLevelBadge();
  S.anonId = getOrCreateAnonId();
  renderAudioManagerModal();

  // Guardar nombre en tiempo real al escribir
  if (nameEl) {
    nameEl.addEventListener('input', () => {
      const name = nameEl.value.trim();
      if (!name) return;
      persistLobbyIdentity(name);
    });
  }

  // Si se recargó la página estando en una sala, volver directo a ella.
  if (roomEl?.value && roomEl.value === getTabRoom() && nameEl?.value.trim()) joinRoom();
  else offerReturn(session);
})();

// Desbloquea audio en la primera interacción del usuario (requisito del navegador).
['pointerdown', 'keydown'].forEach(evt => {
  window.addEventListener(evt, unlockAudio, { once: true });
});

// Con un modal abierto las teclas son suyas (Escape lo cierra) y no juegan en la mesa.
const MODAL_CLOSERS = {
  'obligado-modal': () => {}, // hay que elegir una modalidad: Escape no lo cierra
  'notif-modal': () => rejectNotificationPrompt(),
  'audio-manager-modal': () => closeAudioManagerModal(),
  'rename-modal': () => closeRenameModal(),
  'kick-confirm-modal': () => closeKickConfirm(),
  'leave-confirm-modal': () => closeLeaveConfirm(),
  'paso-confirm-modal': () => cancelPaso(),
  'paso-dicecount-modal': () => cancelPasoDiceCount(),
  'achievements-modal': () => closeAchievementsModal(),
  'stats-modal': () => closeStatsModal(),
  'qr-modal': () => closeQrModal(),
  'style-modal': () => closeStyleModal(),
};

function closeTopModal(e) {
  const open = Object.keys(MODAL_CLOSERS).find(id => {
    const el = document.getElementById(id);
    return el && el.style.display && el.style.display !== 'none';
  });
  if (!open) return false;
  if (e.key === 'Escape') { e.preventDefault(); MODAL_CLOSERS[open](); }
  return true;
}

// Atajos de teclado para la selección de apuesta.
document.addEventListener('keydown', e => {
  if (S.isSpectator && S.phase === 'playing' && e.key !== 'Escape') return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  // Con el manual abierto las teclas son del manual (flechas), no de la partida.
  const tut = document.getElementById('tutorial-modal');
  if (tut && tut.style.display && tut.style.display !== 'none') return;
  // Ctrl/Cmd+A o +S son del navegador: no deben costar un dado.
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (closeTopModal(e)) return;
  if (e.key === 'Enter' && S.phase !== 'playing') { sendRevealSeen(); return; }
  if (S.phase !== 'playing') return;
  const isMyTurn = S.currentPid === S.playerId;
  const key = e.key.toLowerCase();

  // Acciones fuera de turno (dudo/calzo con gavilán) y en turno
  if (key === 'a') { e.preventDefault(); if (!_challengeOnCooldown()) sendDudo();  return; }
  if (key === 's') { e.preventDefault(); if (!_challengeOnCooldown()) sendCalzo(); return; }

  if (!isMyTurn) return;

  if (key === 'd') { e.preventDefault(); sendPaso(); return; }

  if (e.key === 'Escape') {
    e.preventDefault();
    resetBidInputs();
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    sendBid();
    return;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    adjBid('q', +1);
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    adjBid('q', -1);
    return;
  }
  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    selectFace(Math.max(1, (S.bidFace ?? 2) - 1));
    return;
  }
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    selectFace(Math.min(6, (S.bidFace ?? 1) + 1));
    return;
  }
  const face = parseInt(e.key, 10);
  if (face >= 1 && face <= 6) {
    if (S.bidFace === face) {
      adjBid('q', +1);
    } else {
      selectFace(face);
    }
  }
});

// Inicializar hover de emojis una sola vez al cargar (cubre reconexiones y espectadores)
maybeInitEmojiHover();

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    reconnectNow();
    stopTurnTitleBlink();
    if (_activeNotification) { _activeNotification.close(); _activeNotification = null; }
  }
});

window.addEventListener('focus', stopTurnTitleBlink);
window.addEventListener('online', reconnectNow);

window.addEventListener('beforeunload', () => {
  stopTurnTitleBlink();
  S.manualClose = true;
  if (S.ws && S.ws.readyState === WebSocket.OPEN) {
    S.ws.close();
  }
});

