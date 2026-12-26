# Dudo — El Juego de los Cachos

## Objetivo

Ser el último jugador con dados. Cada jugador comienza con **5 dados** (el anfitrión puede elegir entre 3 y 6).

> El anfitrión puede personalizar reglas de la sala antes de iniciar.

---

## Conceptos base

### Pintas

- 1: As
- 2: Tonto
- 3: Tren
- 4: Cuadra
- 5: Quina
- 6: Cena

### Ases

- Los ases (1) son comodines para apuestas de caras distintas de 1.
- En apuestas de ases, solo cuentan los dados con cara 1.

---

## Estructura del juego

### Reglas configurables por sala (anfitrión)

- **Modo ganador (`winner`)**: gana el último jugador con dados (modo clásico).
- **Modo perdedor (`loser`)**: la partida termina cuando aparece el primer eliminado; ese jugador queda como perdedor.
- **Permitir Gavilán**: habilita o deshabilita **dudar o calzar** fuera de turno.
- **Calzo recupera en mi turno**: si está activo, un calzo correcto recupera dado incluso si quien calza era el jugador en turno.
- **Obligado**: qué modalidades puede elegir quien obliga (ver [Obligado](#obligado)).
- **Dados por jugador**: 3, 4, 5 (clásico) o 6. También es el máximo al recuperar dados.

Las reglas se fijan en lobby y aplican a toda la partida.

### Inicio

- El jugador inicial de la primera ronda se elige aleatoriamente.

### Ronda

Una ronda se define como:

1. Todos los jugadores lanzan sus dados.
2. El primer jugador elige el sentido de la ronda (antes de su primera acción).
3. El jugador correspondiente inicia con una apuesta.
4. Los turnos avanzan en el sentido elegido.
5. La ronda termina inmediatamente cuando ocurre un desafío (Dudo o Calzo).

---

## Sentido de la ronda

Al inicio de cada ronda, el primer jugador elige el sentido en que avanzan los turnos:

- **Horario (↻)**
- **Anti-horario (↺)**

### Reglas del sentido

- Solo el primer jugador de la ronda puede elegir o cambiar el sentido.
- Puede cambiarlo libremente hasta que realice su primera acción (apuesta o paso).
- Una vez realizada la primera acción, el sentido queda bloqueado para esa ronda.
- El sentido por defecto es horario.

---

## Turnos

En su turno, un jugador debe realizar exactamente una de las siguientes acciones:

1. **Apostar (subir la apuesta)**
2. **Pasar**
3. **Dudar (Dudo)**
4. **Calzar (Calzo)**

- Cada jugador realiza solo una acción por turno.
- Después de apostar o pasar, el turno avanza al siguiente jugador en el sentido activo.
- Después de un desafío, la ronda termina.

---

## Apuestas

Una apuesta se define como:

- cantidad: entero ≥ 1  
- cara: valor entre 1 y 6  

La apuesta vigente es siempre la última apuesta realizada y se mantiene hasta ser reemplazada o hasta el fin de la ronda.

### Reglas de incremento

Toda nueva apuesta debe ser estrictamente mayor que la anterior:

- Misma cara → mayor cantidad
- Misma cantidad → cara mayor

#### Cambio entre normales y ases

- Regular → Ases: mínimo `ceil(cantidad_anterior / 2)`
- Ases → Regular: mínimo `cantidad_anterior × 2 + 1`

Estas reglas aplican siempre al cambiar entre ases y otras caras.

---

## Paso

El paso es un tipo de apuesta especial.

### Reglas generales

- Cada jugador puede pasar **una vez por ronda**.
- Pasar no modifica la apuesta vigente.
- El turno avanza normalmente en el sentido activo.

### Validación del paso

Un paso es válido si los dados del jugador cumplen una de las siguientes condiciones:

- Todos distintos
- Todos iguales
- Full (3 dados de un valor y 2 de otro)

Solo se puede pasar de verdad con exactamente 5 dados; con otra cantidad el paso siempre es mentira.

Los dados se evalúan por su valor real (los ases no son comodines).

> El sistema no valida automáticamente el paso. Solo se verifica si es desafiado.

### Interacciones

- Si la acción activa es un paso:
  - Se puede **dudar el paso**
  - No se puede calzar
  - No se puede dudar la apuesta anterior

- Solo el último paso realizado puede ser desafiado.
- Pasos anteriores pasan a ser historial y no pueden ser desafiados.

- Si un jugador realiza una nueva apuesta después de un paso:
  - El juego continúa normalmente
  - La nueva apuesta pasa a ser la acción activa

---

## Acción activa

La acción activa es siempre la última acción realizada:

- Si es una apuesta → se puede dudar o calzar
- Si es un paso → solo se puede dudar ese paso

Acciones anteriores son historial y no pueden ser desafiadas.

---

## Desafíos

Un desafío finaliza inmediatamente la ronda.

No se puede desafiar la propia acción.

Un jugador eliminado (0 dados) no puede realizar desafíos.

Si múltiples desafíos ocurren simultáneamente, se resuelve el primero recibido por el backend.

---

### Dudo

Se cuestiona la acción activa.

#### Si la acción activa es una apuesta:

- Se revelan todos los dados.
- Se cuentan los dados que coinciden con la cara (incluyendo ases si aplica).

| Resultado | Consecuencia |
|----------|-------------|
| Cantidad ≥ apuesta | El dudador pierde 1 dado |
| Cantidad < apuesta | El apostador pierde 1 dado |

#### Si la acción activa es un paso:

| Resultado | Consecuencia |
|----------|-------------|
| Paso válido | El dudador pierde 1 dado |
| Paso inválido | El jugador que pasó pierde 1 dado |

---

### Calzo

Solo se puede aplicar sobre la acción activa si esta es una apuesta.

Se declara que la cantidad es exacta.

| Resultado | Consecuencia |
|----------|-------------|
| Exacto | El calzador no pierde dado. Recuperación de dado según regla de sala (fuera de turno o también en turno, hasta los dados iniciales) |
| No exacto | El calzador pierde 1 dado |

- El apostador nunca pierde dados en un calzo.
- Si la regla de sala no lo permite, el jugador en turno no recupera dados.

---

## Obligado

La primera vez que un jugador queda con un dado, **obliga**: la ronda siguiente es una ronda de obligado. Solo ocurre una vez por jugador en la partida.

- El que obliga inicia la ronda y, antes de apostar, elige la modalidad entre las habilitadas en la sala:
  - **Nadie ve**: nadie ve sus dados. El que obliga puede elegir ver el suyo.
  - **Póker indio**: cada jugador ve los dados de los demás, pero no los suyos.
- **La pinta no se puede cambiar**, salvo un jugador con un solo dado. La primera apuesta de la ronda la fija.
- **Los ases no son comodines**: valen por 1, como la pinta más baja. Pasar a ases cuesta uno más que la apuesta actual (de 5 quinas a 6 ases), y de ases se sube como a cualquier pinta. Como cambia la pinta, solo lo puede hacer un jugador con un dado.
- Los jugadores eliminados no ven dados durante el obligado, y en póker indio no pueden hacer gavilán fantasma.
- Las modalidades se habilitan o deshabilitan en el lobby. Si no hay ninguna habilitada, no hay obligado.
- Si el que obliga se desconecta o se le acaba el tiempo de turno, se juega la primera modalidad habilitada.

---

## Resolución de ronda

- Se revelan todos los dados durante 7 segundos.
- Los dados revelados se muestran en la mesa, sobre las cartas de cada jugador.
- Se determina el resultado del desafío.
- El jugador que:
  - perdió un dado, o
  - realizó el calzo

  inicia la siguiente ronda.

- Si ese jugador fue eliminado, comienza el siguiente jugador activo en el sentido de la ronda.

---

## Eliminación y victoria / derrota

- Un jugador queda eliminado al llegar a 0 dados.
- No puede volver a participar en la partida (no puede apostar, pasar ni desafiar).

Según la regla configurada:

- **winner**: el juego termina cuando queda un solo jugador con dados.
- **loser**: el juego termina cuando aparece el primer jugador con 0 dados.

Al finalizar:
- Se muestran los resultados de la última ronda antes de declarar al ganador.
- Cada jugador vuelve al lobby cuando lo decide (no hay cierre automático).

---

## Notas de implementación

- El sistema debe impedir apuestas inválidas.
- El paso no se valida automáticamente; solo se verifica si es desafiado.
- Solo la acción activa puede ser desafiada.
- Cada jugador puede pasar una sola vez por ronda.
- Los desafíos tienen prioridad sobre cualquier otra acción.
- El Dudo no otorga dados al dudador.
- El Calzo exitoso recupera dado según la regla de sala (solo fuera de turno, o también en turno).
- El sentido de la ronda es bloqueado tras la primera acción del primer jugador.
- Los jugadores eliminados siguen conectados pero no pueden actuar.
