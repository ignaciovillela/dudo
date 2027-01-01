import hashlib
import math
import random
from collections import Counter
from dataclasses import dataclass, field
from typing import Optional


def public_anon_id(anon_id: Optional[str]) -> Optional[str]:
    """Identificador que ven los demás jugadores.

    El anon_id funciona como credencial (reconexión, audios y estadísticas propias),
    así que nunca se envía a terceros: se publica este derivado irreversible.
    """
    if not anon_id:
        return None
    return "pub-" + hashlib.sha256(anon_id.encode("utf-8")).hexdigest()[:24]


@dataclass
class Player:
    id: str
    name: str
    avatar: str = "🎲"
    dice_set: str = "clasico"  # apariencia de su cacho y sus dados (static/dice-sets.json)
    look: Optional[dict] = None  # estilo propio de dados y cacho (game/looks.py)
    dice: list = field(default_factory=list)
    dice_count: int = 5
    connected: bool = True
    ready: bool = False
    selected_bid: Optional["Bid"] = None  # apuesta seleccionada para timeout
    is_bot: bool = False
    bot_difficulty: str = "medium"  # easy | medium | hard
    anon_id: Optional[str] = None   # ID anónimo persistente del cliente (para memoria entre partidas)

    def to_public_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "avatar": self.avatar,
            "dice_set": self.dice_set,
            "look": self.look,
            "dice_count": self.dice_count,
            "connected": self.connected,
            "ready": self.ready,
            "is_bot": self.is_bot,
            "bot_difficulty": self.bot_difficulty if self.is_bot else None,
            "anon_id": public_anon_id(self.anon_id) if not self.is_bot else None,
        }


@dataclass
class Bid:
    quantity: int
    face: int
    player_id: str
    player_name: str
    elapsed_seconds: float = 0.0   # tiempo desde que era su turno hasta que apostó

    def to_dict(self):
        return {
            "quantity": self.quantity,
            "face": self.face,
            "player_id": self.player_id,
            "player_name": self.player_name,
        }


OBLIGADO_MODES = ("ciego", "indio")  # ciego: nadie ve; indio: ves los ajenos, no el tuyo


@dataclass
class ObligadoState:
    """Ronda de obligado en curso. mode es None mientras el que obliga elige."""
    player_id: str
    mode: Optional[str] = None
    see_own: bool = False  # solo modo ciego: el que obliga decidió ver su dado

    def to_dict(self) -> dict:
        return {"player_id": self.player_id, "mode": self.mode, "see_own": self.see_own}

    @classmethod
    def from_dict(cls, data: Optional[dict]) -> Optional["ObligadoState"]:
        if not isinstance(data, dict) or not data.get("player_id"):
            return None
        mode = data.get("mode")
        return cls(
            player_id=data["player_id"],
            mode=mode if mode in OBLIGADO_MODES else None,
            see_own=bool(data.get("see_own", False)),
        )


def _clean_obligado_modes(value, fallback: list) -> list:
    if not isinstance(value, (list, tuple)):
        return list(fallback)
    return [m for m in OBLIGADO_MODES if m in value]


@dataclass
class RuleConfig:
    elimination_mode: str = "winner"  # winner | loser
    allow_gavilan: bool = True
    calzo_recovers_on_turn: bool = False
    turn_timeout_seconds: int = 0
    allow_throwable_emojis: bool = True
    bot_chat_enabled: bool = True
    allow_ghost_gavilan: bool = True
    # Modalidades de obligado habilitadas; vacía = sin obligado
    obligado_modes: list = field(default_factory=lambda: list(OBLIGADO_MODES))
    initial_dice: int = 5  # 3..6; también es el tope al recuperar dados

    def to_dict(self) -> dict:
        return {
            "elimination_mode": self.elimination_mode,
            "allow_gavilan": self.allow_gavilan,
            "calzo_recovers_on_turn": self.calzo_recovers_on_turn,
            "turn_timeout_seconds": self.turn_timeout_seconds,
            "allow_throwable_emojis": self.allow_throwable_emojis,
            "bot_chat_enabled": self.bot_chat_enabled,
            "allow_ghost_gavilan": self.allow_ghost_gavilan,
            "obligado_modes": list(self.obligado_modes),
            "initial_dice": self.initial_dice,
        }

    @classmethod
    def from_payload(cls, payload: Optional[dict], current: Optional["RuleConfig"] = None) -> "RuleConfig":
        base = current or cls()
        if not isinstance(payload, dict):
            return cls(
                elimination_mode=base.elimination_mode,
                allow_gavilan=base.allow_gavilan,
                calzo_recovers_on_turn=base.calzo_recovers_on_turn,
                turn_timeout_seconds=base.turn_timeout_seconds,
                allow_throwable_emojis=base.allow_throwable_emojis,
                bot_chat_enabled=base.bot_chat_enabled,
                allow_ghost_gavilan=base.allow_ghost_gavilan,
                obligado_modes=list(base.obligado_modes),
                initial_dice=base.initial_dice,
            )

        elimination_mode = payload.get("elimination_mode", base.elimination_mode)
        if elimination_mode not in {"winner", "loser"}:
            elimination_mode = base.elimination_mode

        timeout_seconds = payload.get("turn_timeout_seconds", base.turn_timeout_seconds)
        try:
            timeout_seconds = int(timeout_seconds)
        except (TypeError, ValueError):
            timeout_seconds = base.turn_timeout_seconds
        if timeout_seconds not in {0, 30, 60, 90}:
            timeout_seconds = base.turn_timeout_seconds

        try:
            initial_dice = int(payload.get("initial_dice", base.initial_dice))
        except (TypeError, ValueError):
            initial_dice = base.initial_dice
        if initial_dice not in {3, 4, 5, 6}:
            initial_dice = base.initial_dice

        return cls(
            elimination_mode=elimination_mode,
            allow_gavilan=bool(payload.get("allow_gavilan", base.allow_gavilan)),
            calzo_recovers_on_turn=bool(
                payload.get("calzo_recovers_on_turn", base.calzo_recovers_on_turn)
            ),
            turn_timeout_seconds=timeout_seconds,
            allow_throwable_emojis=bool(
                payload.get("allow_throwable_emojis", base.allow_throwable_emojis)
            ),
            bot_chat_enabled=bool(
                payload.get("bot_chat_enabled", base.bot_chat_enabled)
            ),
            allow_ghost_gavilan=bool(
                payload.get("allow_ghost_gavilan", base.allow_ghost_gavilan)
            ),
            obligado_modes=_clean_obligado_modes(
                payload.get("obligado_modes", base.obligado_modes), base.obligado_modes
            ),
            initial_dice=initial_dice,
        )


# Contadores de Game que viven lo que dura una partida: se reinician juntos y se
# guardan con la sala para que sobrevivan a un reinicio del servidor.
MATCH_STAT_FIELDS = (
    "pasos_count", "dudos_count", "dudos_won", "calzos_count", "calzos_hit",
    "gavilanes_won", "gavilanes_lost", "ghost_revivals", "calzo_gains",
    "dice_lost", "dice_taken", "hardest_dudo",
    "highlights", "lies_survived", "luck_sum", "luck_count", "bid_time_sum", "bid_time_count", "personal_bests",
)


@dataclass
class Game:
    room_id: str
    players: dict = field(default_factory=dict)
    spectators: dict = field(default_factory=dict)  # spectator_id -> nombre
    phase: str = "lobby"  # lobby | playing | reveal
    player_order: list = field(default_factory=list)
    current_player_idx: int = 0
    current_bid: Optional[Bid] = None
    bid_history: list = field(default_factory=list)
    round_number: int = 0
    last_paso: Optional[dict] = None   # {'player_id', 'player_name'} si la acción activa es un paso
    passed_players: set = field(default_factory=set)  # jugadores que ya pasaron esta ronda
    direction: int = 1              # 1 = horario, -1 = antihorario
    round_first_player: str = ""    # jugador que inicia la ronda (puede cambiar sentido)
    rules: RuleConfig = field(default_factory=RuleConfig)
    elimination_order: list = field(default_factory=list)  # [{"id", "name", "avatar", "round"}] orden de eliminación
    streaks: dict = field(default_factory=dict)       # pid → racha actual (dudo/calzo correctos consecutivos)
    best_streaks: dict = field(default_factory=dict)  # pid → mejor racha de esta partida
    ghost_failures: dict = field(default_factory=dict)  # pid → fallos fantasma acumulados
    ghost_cooldown: dict = field(default_factory=dict)   # pid → rondas restantes de espera fantasma
    ghost_round_fails: list = field(default_factory=list)  # fallos fantasma aún secretos de esta ronda
    umbrella_used: set = field(default_factory=set)  # quién ya abrió el paraguas esta ronda
    round_bets: dict = field(default_factory=dict)   # apostador fuera de juego → quién cree que pierde
    bet_scores: dict = field(default_factory=dict)   # apostador → [aciertos, apuestas] en la partida
    initial_total_dice: int = 0  # suma de dados al empezar la partida (para ratio fantasma)
    obligado: Optional[ObligadoState] = None  # ronda de obligado en curso
    obligado_used: set = field(default_factory=set)  # jugadores que ya obligaron

    # Estadísticas divertidas de fin de partida
    pasos_count: dict = field(default_factory=dict)       # pid → pasos realizados
    dudos_count: dict = field(default_factory=dict)       # pid → dudos llamados
    dudos_won: dict = field(default_factory=dict)         # pid → dudos acertados
    calzos_count: dict = field(default_factory=dict)      # pid → calzos llamados
    calzos_hit: dict = field(default_factory=dict)        # pid → calzos exactos
    gavilanes_won: dict = field(default_factory=dict)     # pid → gavilanes ganados
    gavilanes_lost: dict = field(default_factory=dict)    # pid → gavilanes perdidos
    ghost_revivals: dict = field(default_factory=dict)    # pid → veces que revivió como fantasma
    calzo_gains: dict = field(default_factory=dict)       # pid → dados recuperados por calzo en turno
    dice_lost: dict = field(default_factory=dict)         # pid → dados perdidos
    dice_taken: dict = field(default_factory=dict)        # pid → dados quitados a otros
    hardest_dudo: dict = field(default_factory=dict)      # pid → {"qty":int,"face":int,"diff":int}

    # Momentos y títulos de fin de partida (ver game/highlights.py)
    highlights: dict = field(default_factory=dict)        # tipo → mejor momento de ese tipo
    lies_survived: dict = field(default_factory=dict)     # pid → apuestas falsas que nadie dudó
    luck_sum: dict = field(default_factory=dict)         # pid → suma de percentiles de sus manos
    luck_count: dict = field(default_factory=dict)       # pid → manos evaluadas
    bid_time_sum: dict = field(default_factory=dict)      # pid → segundos usados apostando
    bid_time_count: dict = field(default_factory=dict)    # pid → apuestas cronometradas
    personal_bests: dict = field(default_factory=dict)    # pid → {tipo: mejor momento propio}

    fast_forward: bool = False   # un eliminado pidió acelerar lo que queda entre bots

    next_first_player: str = ""  # quién abre la ronda siguiente (vigente durante el reveal)
    next_obligador: str = ""     # quién obliga en la ronda siguiente, si corresponde

    @property
    def max_dice(self) -> int:
        return self.rules.initial_dice

    def reset_match_stats(self):
        for name in MATCH_STAT_FIELDS:
            setattr(self, name, {})

    def ghost_cooldown_for(self, pid: str) -> int:
        return self.ghost_cooldown.get(pid, 0)

    def public_ghost_cooldown(self, pid: str) -> int:
        """Lo que ven los demás: mientras dura la ronda, un fallo no se nota."""
        if self.phase == "playing" and any(f["player_id"] == pid for f in self.ghost_round_fails):
            return 0
        return self.ghost_cooldown_for(pid)

    def init_ghost_cooldown(self, pid: str):
        """Al ser eliminado, setea cooldown inicial."""
        self.ghost_cooldown[pid] = 2 + self.ghost_failures.get(pid, 0)

    def tick_ghost_cooldowns(self):
        """Cada nueva ronda, decrementa cooldowns de todos los fantasmas."""
        for pid in list(self.ghost_cooldown):
            if self.ghost_cooldown[pid] > 0:
                self.ghost_cooldown[pid] -= 1

    def record_ghost_failure(self, pid: str):
        self.ghost_failures[pid] = self.ghost_failures.get(pid, 0) + 1
        self.ghost_cooldown[pid] = 2 + self.ghost_failures[pid]
        player = self.players.get(pid)
        self.ghost_round_fails.append({"player_id": pid, "name": player.name if player else "?"})

    def can_ghost_gavilan(self, pid: str) -> bool:
        player = self.players.get(pid)
        if not player or player.dice_count > 0:
            return False
        if not self.rules.allow_ghost_gavilan:
            return False
        if not self.rules.allow_gavilan:
            return False
        if self.ghost_cooldown_for(pid) != 0:
            return False
        # Umbral: no fantasy si quedan ≤20% de los dados iniciales
        if self.total_dice() <= int(self.initial_total_dice * 0.2):
            return False
        # En la ronda de obligado en póker indio los eliminados no participan
        if self.obligado is not None and self.obligado.mode == "indio":
            return False
        return True

    def active_players(self) -> list[str]:
        return [
            pid for pid in self.player_order
            if pid in self.players
            and self.players[pid].dice_count > 0
            and self.players[pid].connected
        ]

    def current_player_id(self) -> str:
        active = self.active_players()
        if not active:
            return ""
        return active[self.current_player_idx % len(active)]

    def next_active_after(self, player_id: str) -> str:
        """Siguiente jugador activo después de `player_id` en el sentido actual.

        Funciona aunque `player_id` ya no esté activo (eliminado o desconectado).
        """
        active = self.active_players()
        if player_id not in self.player_order:
            return active[0] if active else ""
        start = self.player_order.index(player_id)
        size = len(self.player_order)
        for step in range(1, size + 1):
            candidate = self.player_order[(start + self.direction * step) % size]
            if candidate in active:
                return candidate
        return ""

    def set_current_player(self, player_id: str):
        active = self.active_players()
        if player_id in active:
            self.current_player_idx = active.index(player_id)
        elif active:
            self.current_player_idx = 0

    def set_player_connected(self, player_id: str, connected: bool) -> bool:
        """Change a player's connection state without losing track of whose turn it is.

        The turn index points into active_players(), which only includes connected
        players, so connecting/disconnecting someone shifts the index. This keeps the
        same player on turn, or, if the player on turn leaves, passes the turn to the
        next one in the current direction. Returns True if the turn holder changed.
        """
        player = self.players.get(player_id)
        if not player:
            return False
        before = self.current_player_id()
        target = before
        if not connected and before == player_id:
            active = self.active_players()
            others = len(active) > 1
            target = active[(active.index(player_id) + self.direction) % len(active)] if others else ""
        player.connected = connected
        if target:
            self.set_current_player(target)
        return self.current_player_id() != before

    def advance_turn(self):
        active = self.active_players()
        if not active:
            return
        current = self.current_player_id()
        idx = active.index(current) if current in active else 0
        self.current_player_idx = (idx + self.direction) % len(active)

    def roll_all_dice(self):
        # También los desconectados: si vuelven a mitad de ronda no pueden traer los dados
        # de una ronda anterior (que además podían ser más de los que les quedan).
        for player in self.players.values():
            player.dice = [random.randint(1, 6) for _ in range(max(0, player.dice_count))]

    def count_dice(self, face: int) -> int:
        """Count dice matching face. Ones are wild for faces 2-6, salvo en el obligado."""
        total = 0
        for player in self.players.values():
            if player.connected:
                for d in player.dice:
                    if face == 1 or self.obligado is not None:
                        total += d == face
                    else:
                        total += d == face or d == 1
        return total

    def is_valid_bid(self, bid: "Bid") -> bool:
        if not (1 <= bid.face <= 6 and bid.quantity >= 1):
            return False
        if self.current_bid is None:
            return True
        old = self.current_bid

        # Obligado: la pinta no se cambia, salvo un jugador con un solo dado
        if self.obligado is not None and bid.face != old.face:
            bidder = self.players.get(bid.player_id)
            if not bidder or bidder.dice_count != 1:
                return False

        # Obligado: sin comodines, los ases son una pinta más y valen 1
        if self.obligado is not None:
            return bid.quantity > old.quantity or (
                bid.quantity == old.quantity and bid.face > old.face
            )

        # Regular → Ases: mínimo ceil(old_quantity / 2)
        if old.face != 1 and bid.face == 1:
            return bid.quantity >= math.ceil(old.quantity / 2)

        # Ases → Regular: mínimo old_quantity * 2 + 1
        if old.face == 1 and bid.face != 1:
            return bid.quantity >= old.quantity * 2 + 1

        # Dentro de la misma categoría (ambos ases o ambos regular)
        return bid.quantity > old.quantity or (
            bid.quantity == old.quantity and bid.face > old.face
        )

    def is_valid_paso(self, player_id: str) -> bool:
        """Valida si los dados del jugador cumplen las condiciones de paso (sin comodines)."""
        dice = self.players[player_id].dice
        if not dice:
            return False
        counts = Counter(dice)
        if len(dice) != 5:
            return False
        # Todos distintos
        if len(counts) == len(dice):
            return True
        # Todos iguales
        if len(counts) == 1:
            return True
        # Full: exactamente 3 de un valor y 2 de otro (requiere 5 dados)
        if sorted(counts.values()) == [2, 3]:
            return True
        return False

    def only_bots_left(self) -> bool:
        """True si la partida sigue, pero ya no queda ninguna persona con dados en la mesa."""
        active = self.active_players()
        return len(active) >= 2 and all(self.players[pid].is_bot for pid in active)

    def is_fast(self) -> bool:
        """Acelerada, mientras no vuelva a jugar una persona (revivió o se reconectó)."""
        return self.fast_forward and all(self.players[pid].is_bot for pid in self.active_players())

    def total_dice(self) -> int:
        return sum(p.dice_count for p in self.players.values() if p.connected)

    def get_winner(self) -> Optional[str]:
        active = self.active_players()
        return active[0] if len(active) == 1 else None

    def all_ready(self) -> bool:
        human_connected = [p for p in self.players.values() if p.connected and not p.is_bot]
        bots = [p for p in self.players.values() if p.is_bot]
        active = human_connected + bots
        return len(active) >= 2 and all(p.ready for p in human_connected)

    def all_dice_reveal(self) -> dict:
        return {
            pid: player.dice
            for pid, player in self.players.items()
            if player.connected
        }
