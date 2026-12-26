# Dudo — Backlog de mejoras

Ordenado por impacto/dificultad. Prioridad alta primero; dentro de la misma prioridad, lo más fácil primero.

## Mantenimiento del backlog

Al implementar una mejora, eliminarla de este backlog y registrarla en `CHANGELOG.md` (version/fecha correspondiente).

### Cómo agregar nuevas mejoras

- Crear el item en la sección de prioridad correspondiente (`🔴 Alta`, `🟡 Media` o `🟢 Baja`).
- Mantener este formato mínimo por mejora:

```markdown
### N. Título corto
**Por qué:** problema o valor que resuelve en 1-2 líneas.
- Alcance técnico (backend/frontend).
- Archivos principales a tocar.
- Dificultad estimada (`Baja` / `Media` / `Alta`).
- Riesgo de implementación (`Bajo` / `Medio` / `Alto`).
- Dependencias: #X, #Y (opcional).
- Criterio de término (cómo validar que quedó listo).
```

- Ordenar dentro de cada prioridad por **impacto primero**, **dificultad después** y **riesgo como desempate**.
- Actualizar la tabla de `## Resumen` al agregar/quitar una mejora, incluyendo riesgo y dificultad.
- Cuando se implemente: 1) eliminarla del backlog, 2) registrar el cambio en `CHANGELOG.md`.
- Cada cambio debe tener un commit dedicado con mensaje descriptivo (ej. "Fix: desconexión durante turno activo congela partida") y referenciar el número de la mejora (ej. "Backlog #4").

## Implementado recientemente (resumen)

Referencia completa en `CHANGELOG.md`.

- #23, #30, #31, #32, #34: momentos de la partida (mentira, dudo, calzo y regreso fantasma) en el fin de partida.
- #33: títulos de fin de partida.
- #29: dados iniciales configurables (3 a 6).
- #8: estado de carga al unirse a una sala.
- URL compartible por `?sala=codigo`.
- Transferencia automática de anfitrión.
- Reconexión automática con backoff.
- Soporte móvil (vertical y horizontal) con layout compacto; botón de sentido junto a las pintas en móvil vertical.
- Fix #4: desconexión del jugador en turno ya no congela la partida.
- Fix #11: cantidad máxima de apuesta en el servidor (`MAX_BID_QUANTITY`).
- #18: conteo grande con desglose (pinta + ases) en el reveal.
- #25: botón "Reglas" durante la partida (abre el manual interactivo).
- Manual interactivo, práctica contra bots, revancha en un click, pantalla encendida durante la partida.
- Tests (pytest) en CI antes del deploy y Dependabot.
- Fix: kick durante turno activo corrompe orden de turno.
- Fix: setTimeout del overlay de fin de partida no era cancelable.
- Fix: auto-apuesta por timeout siempre usaba cara=2.
- Fix: mejoras al sistema de notificaciones de turno.
- Fix: `S.hasPassed` no se restauraba al reconectar.
- UX: botón "Copiar sala" con confirmación visual (checkmark ~1.5s).
- UX: urgencia visual en el countdown de turno (rojo ≤10s, pulso ≤5s).
- UX: indicación previa de acción automática por timeout (aviso ≤3s).
- Contador de espectadores visible en la mesa en tiempo real.
- Vista dedicada para jugadores eliminados (panel de acciones reemplazado por mensaje de espectador).
- Clasificación final con orden de eliminación en overlay de game over.
- Chat rápido con frases predefinidas desde el popup de emojis.
- Espectadores interactivos: emojis y frases rápidas disponibles para espectadores.
- Rachas: badge 🔥N en cartas y resumen en overlay de game over.
- Sonido al recibir un emoji (SFX.emojiHit).
- Logros: catálogo de 10 logros con modal y toast de desbloqueo.
- Sonido direccional con pan estéreo basado en posición de la carta en la mesa.
- Indicador de probabilidad estimada de la apuesta actual en el bid builder.
- Limpieza CSS: eliminados selectores muertos del picker antiguo y lost-dice-row.
- Bots con 3 niveles de dificultad (fácil/medio/difícil); el anfitrión los agrega desde el lobby.

---

## 🔴 Alta prioridad

_Sin pendientes._

---

## 🟡 Prioridad media

### 35. Estadísticas absurdas acumuladas (perfil del jugador)
**Por qué:** permite persistencia de récords raros entre partidas, aumentando engagement a largo plazo.
- Alcance técnico: backend.
- Archivos principales: sistema de perfil/estadísticas persistentes.
- Dificultad estimada: `Alta`.
- Riesgo de implementación: `Medio`.
- Nota: `game/highlights.py` ya calcula mentira, dudo, calzo y regreso de cada partida; falta guardarlos por jugador.
- Criterio de término: el perfil del jugador almacena récords históricos como mayor mentira sobrevivida, mejor Dudo heroico, mejor Calzo legendario, mayor tiempo muerto antes de revivir, etc.

---

## 🟢 Prioridad baja

### 26. Confirmación en acción "Dudo" [no implementar, revisar como no hacerlo molesto]
**Por qué:** un click accidental en "Dudo!" resulta en perder un dado sin posibilidad de corrección. Es la acción más irreversible del juego.
- Alcance técnico: frontend.
- Archivos principales: `static/app.js`, `static/index.html`, `static/style.css`.
- Dificultad estimada: `Baja`.
- Riesgo de implementación: `Bajo`.
- Criterio de término: el botón "Dudo!" requiere doble click o una confirmación rápida (ej. mantener presionado 0.5s o un segundo click en un overlay mini); configurable por el jugador desde el lobby.

### 27. Variante: ronda Obligo (o Palifico) (1 dado, sin comodines)
**Por qué:** cuando un jugador llega a exactamente 1 dado por primera vez, en la variante clásica los Ases dejan de ser comodines esa ronda. Es una regla ampliamente conocida que cambia la estrategia en momentos críticos.
- Alcance técnico: backend + frontend.
- Archivos principales: `game/models.py` (`count_dice`), `game/rules/`, `static/app.js`, `static/index.html`.
- Dificultad estimada: `Media`.
- Riesgo de implementación: `Medio`.
- Criterio de término: existe una opción `Obligo` (o `palifico`) en `RuleConfig`; cuando está activo y un jugador tiene exactamente 1 dado (solo la primera vez de cada jugador), el backend usa un conteo sin comodines, la pinta (cara del dado) no se puede cambiar salvo por otro jugador con un dado; el frontend indica visualmente que la ronda es Obligada.

---

## Resumen

| # | Mejora | Archivos afectados | Dificultad | Riesgo | Impacto |
|---|--------|--------------------|------------|--------|---------|
| 26 | Confirmación en acción "Dudo" | `app.js`, `index.html`, `style.css` | Baja | Bajo | Bajo |
| 27 | Variante: ronda Palifico | `models.py`, `rules/`, `app.js`, `index.html` | Media | Medio | Bajo |
