# Changelog

Todos los cambios importantes de este proyecto se documentan aqui.

Este archivo sigue una estructura inspirada en Keep a Changelog.
Como aun no hay tags de version en git, se usan versiones internas por fecha para resumir la evolucion real del proyecto.

## [Unreleased]

### Added
- **Mesa 3D** (`static/table3d.js`, Three.js): paño y borde de madera en 3D, un cacho de cuero sobre los dados de cada rival que se levanta en el reveal (los dados que calzan con la apuesta brillan en dorado) y tus dados en 3D que caen rodando al empezar cada ronda. La mesa 3D ocupa el mismo óvalo que la 2D, así que cartas, apuesta y controles quedan donde estaban. Las reglas y la lógica no cambian.
- Botón **Ver 2D / Ver 3D** en la esquina de la mesa y en la barra de stats de la partida; la preferencia se guarda en el navegador.
- `npm run build:three` genera `static/vendor/three-dudo.min.js`, un subset minificado de Three.js (~140 KB con gzip) que se carga solo al entrar a la partida.
- **Obligado**: la primera vez que cada jugador queda con un dado, obliga y elige la modalidad de esa ronda: *Nadie ve* (el que obliga puede elegir ver su dado) o *Póker indio* (cada uno ve los dados de los demás, no los suyos). Durante la ronda la pinta no se puede cambiar, salvo un jugador con un dado, y los ases no son comodines (valen por 1). En póker indio no hay gavilán fantasma. Los bots juegan el obligado con lo que su modalidad les deja ver, sin comodines, dudan cuando subir les deja una apuesta peor que la actual, y cuando obligan eligen la modalidad al azar entre las habilitadas. Las modalidades se habilitan o deshabilitan en las reglas de la sala (`obligado_modes`); sin ninguna, no hay obligado. Lógica en `game/obligado.py`.

### Changed
- Con la mesa 3D activa, tus dados, los dados de las cartas rivales y los dados perdidos ya no se dibujan en 2D: los perdidos (tuyos y de los rivales) quedan en 3D, apagados, al costado de cada cacho y de tu fila. Las cartas rivales se ven más livianas y se corren hacia el borde, los cachos se acomodan para que ninguna carta los tape, y en escritorio el resumen del reveal es un recuadro compacto. Sin WebGL, o si Three.js no carga, todo se ve como antes.

## [0.20.0] - 2027-01-01

### Agregado
- Logro «Con estrella», título de fin de partida «La mejor suerte» y récord personal «Partida con más suerte». Mide qué tan buenas fueron las manos que salieron frente a todas las posibles, sin contar cómo se jugaron.

## [0.19.0] - 2027-01-01

### Added
- Paraguas: el tomate, el huevo y el 💩 vuelan más lento; quien los recibe puede taparlos y devolvérselos a quien los tiró (uno por ronda). Los bots a veces lo usan.
- Apuestas: eliminados y espectadores adivinan quién pierde la ronda; al destapar se ve quién acertó y cuántos apostaron por cada uno.

## [0.18.0] - 2026-12-31

### Added
- Tomate y huevo para tirar. Quien recibe un tomate, huevo o 💩 queda con la pantalla manchada unos segundos y puede limpiarla tocando las manchas; a los demás se les mancha su tarjeta.
- Papel picado al ganar la partida también en la vista 2D.

### Changed
- «Mirar fijo» se rehízo en 2D: un haz de quien mira a su víctima con un cartel que lo dice, y en el duelo dos haces que se empujan hasta que alguien pestañea.

## [0.17.0] - 2026-12-31

### Added
- Cachipún contra un rival: se elige en secreto, el rival responde y las manos se abren a la vez (2D y 3D). Los bots también juegan.
- Botón **Devolver** cuando te tiran un emoji.

### Fixed
- El fantasma que se está destapando ya no sale a asustar al mismo tiempo.

## [0.16.0] - 2026-12-31

### Changed
- Un gavilán fantasma fallido sigue en secreto durante la ronda y se destapa al terminarla, con una animación (2D y 3D) y un aviso en el resultado.

## [0.15.0] - 2026-12-29

### Added
- **Personalizar cacho, dados y mesa**, desde el inicio, la sala y la partida (botón «Estilo» en la barra de la partida, en el lugar del «Ver mesa» repetido: la vista se cambia con el botón de la esquina de la mesa).
  - Dados: cualquier color de dado y de puntos, cuatro formas (clásico, redondo, bolita, gema), el As con joker, calavera, corona, estrella, corazón, rayo o gato, y los puntos como estrellas, corazones, rombos, cuadrados o tréboles.
  - Cacho: color, estampado (cuero, rayas, lunares, zigzag, cuadros), costura y hasta 4 pegatinas que se arrastran.
  - Mesa: color del paño y de la madera y hasta 8 pegatinas que se mueven, agrandan y giran.
  - Los dados y el cacho los ve toda la mesa; el paño y sus pegatinas, solo su dueño. Funciona en 2D y en 3D.
- En la mesa 3D, tu cacho se agita sobre tus dados al tirarlos.
- La mesa 3D se ve más suave: dados con bordes redondeados y cachos, borde de la mesa, fantasmas, ojos y emojis con bastante más detalle.

### Changed
- Todos los colores están disponibles desde el principio: los juegos de dados y los paños ya no se desbloquean por nivel.

## [0.14.0] - 2026-12-28

### Added
- **Gestos que se responden.** Brindar, chocar los cinco y mirar fijo ahora esperan respuesta: a quien se los hacen le aparece un botón sobre su nombre. Si responde, los vasos chocan, las manos se encuentran o empieza un duelo de miradas (pierde quien pestañea primero, al azar). Si no, el vaso o la mano se cansa y baja. Los bots casi siempre responden.
- **Pedir suerte**: tréboles alrededor de tus dados.

### Changed
- **La mesa 2D tiene sus propios gestos** (`static/gestures.js`): el fantasma vuela, crece y grita «¡BU!»; los ojos se posan junto a su víctima y la siguen; el puño hace saltar las tarjetas; los dados del cacho dan vueltas.
- El fantasma 2D es el mismo dibujo que en 3D: duerme con los ojos cerrados y se levanta de la tarjeta al nacer.

### Fixed
- En 2D los gestos caían girando y podían quedar patas arriba sobre los botones de apostar.

## [0.13.1] - 2026-12-28

### Changed
- «Gavilán fantasma» viene encendido en las salas nuevas: los eliminados pueden volver a la vida. Las salas que ya existían conservan sus reglas, y el anfitrión puede apagarlo.

## [0.13.0] - 2026-12-28

### Added
- **Fantasmas en la mesa.** Quien pierde su último dado sigue en su puesto como un fantasma 3D: brilla si puede volver a la vida, duerme si todavía tiene que esperar y se sorprende si le tiran algo. Al revivir, vuela a asustar a su víctima y vuelve a su cacho.
- **Asustar**: los eliminados pueden mandar a su fantasma a asustar a un rival (tocándolo en la mesa).
- **Gestos**: mirar fijo a alguien, golpear la mesa (todo salta) y agitar el cacho. Los de toda la mesa están al tocar tu propio nombre. Los bots también los hacen, al azar: no delatan sus dados.
- En 2D los gestos y los fantasmas tienen su propia versión.

### Changed
- El panel de eliminado cabe entero en el celular, con los dos botones de fantasma a la vista.
- El resultado dice «vuelve a la vida» cuando revive un fantasma.

### Fixed
- La etiqueta morada del fantasma tapaba la apuesta y el turno: ahora las rondas que faltan van junto al nombre.

## [0.12.0] - 2026-12-28

### Changed
- Los íconos se sirven desde el propio sitio y solo los que se usan: 12 KB en vez de 198 KB (`scripts/build-icons.py`).
- El motor 3D se descarga al entrar a la sala, para que la mesa esté lista al empezar.
- La tabla final dice qué cuenta cada columna y se ajusta al ancho del celular.

### Fixed
- Accesibilidad: contraste de los logros, registro navegable con teclado, avisos anunciados por lectores de pantalla y botón de sentido accesible.

## [0.11.0] - 2026-12-28

### Added
- **Mi mesa**: cada persona elige su cacho y sus dados entre seis juegos, y los ve toda la mesa (en 3D y en 2D): así se reconoce de quién es cada dado. Se elige también el color del paño 3D, que solo ve uno. Tres juegos y dos paños están libres desde el comienzo; el resto se desbloquea por nivel. Los juegos están en `static/dice-sets.json`; mensaje nuevo `dice_set`. Los dados perdidos siguen rojos en todos los juegos.
- Al terminar la partida, los dados de quien gana saltan y sale papel picado desde su puesto (mesa 3D).

### Changed
- Quien mira ve a quién le toca, y su chat rápido ya no se ve apagado.
- El registro dice «Había 2, se apostó 4 cuadras» en vez de «Solo 2/4 Cuadras».

### Fixed
- En pantallas de 320 px, el inicio y la sala se salían por la derecha.

## [0.10.0] - 2026-12-28

### Added
- La última jugada de cada rival en la ronda queda a la vista: en 3D, en una chapa sobre su propio cacho (la de la apuesta vigente brilla); en 2D, al pie de su carta. El mensaje `turn` trae `last_moves`, así que también la ven quienes recargan o entran a mirar.
- **QR** para entrar a la sala con la cámara, junto a «Copiar enlace» (`static/qr.js`, sin dependencias, se carga solo al abrirlo).

### Changed
- En escritorio, la sala usa más ancho que la presentación.

### Fixed
- En la sala, el mensaje de quién falta se desarmaba en columnas.
- Los avisos de la sala quedaban flotando sobre la partida recién empezada.
- Al mirar una partida en el celular, el «¡DUDO!» de los de arriba quedaba bajo los botones.
- Al destapar los dados, las pintas y cantidades seguían viéndose disponibles.

## [0.9.0] - 2026-12-28

### Added
- Botón **Seguir** en el resultado de la ronda: cuando todas las personas en juego lo tocan (los bots no cuentan) parte la ronda siguiente, sin esperar los 7 segundos. En el último resultado lleva directo al final. También con Enter. Mensaje nuevo `reveal_seen`.
- La modalidad del obligado queda a la vista toda la ronda: en el texto del turno y, donde hay espacio, escrita en el paño 3D.
- Anillo dorado en el paño 3D alrededor del cacho de quien juega.

### Changed
- Al obligar se elige entre tres opciones explicadas (*Solo yo veo*, *Nadie ve*, *Póker indio*), en vez de dos botones y una casilla.
- El cambio de sentido se muestra en 3D con una flecha que da la vuelta por el paño, sin tapar la apuesta. En 2D la flecha es más transparente.
- Los globos de chat son más chicos en pantallas chicas: tapaban dados al destapar.
- La «mayor mentira» de la partida pide que la apuesta fuera improbable (50% o menos).

### Fixed
- En el último resultado de la partida no aparecía el «−1» de quien quedaba fuera, y el contador hablaba de una «nueva ronda».
- En 2D, en el celular, los globos de chat quedaban detrás de los botones de arriba: ahora salen bajo la carta.
- Quien perdía su último dado se veía apagado antes de que se alcanzara a leer.

## [0.8.0] - 2026-12-28

### Added
- En la mesa 3D se ve quién pierde y quién recupera un dado: el perdido enrojece, se levanta de entre los del jugador y cae en su montoncito; el recuperado sale verde y vuelve. Queda la marca del que se fue, para poder contar.
- «−1» o «+1» junto al nombre, en 2D y 3D, mientras se muestra el resultado.

### Changed
- Los emojis lanzados tienen su propio canvas: la mesa ya no se dibuja de nuevo en cada cuadro ni se copia una imagen a otra. Se preparan en ratos libres y, si el equipo no da abasto, bajan de resolución.
- 💤 son tres zetas de bloque, y los emojis de trazo fino tienen un grosor mínimo.
- Sin desenfoque detrás de nombres y apuesta en la mesa 3D: se rehacía con cada cuadro.

### Fixed
- El dado que perdías tú recién aparecía fuera al empezar la ronda siguiente.
- El «¡Dudo!» del jugador de arriba tapaba su nombre, y su globo de chat quedaba fuera de la pantalla.
- El globo de chat tapaba el «¡Dudo!» del mismo jugador.
- Con el teléfono horizontal, los avisos tapaban el resultado.
- Probabilidades como «0.00%» o un «100%» que no era seguro: ahora «<0.1%» y «>99%».
- Un aviso de la última ronda quedaba sobre la pantalla final.

## [0.7.0] - 2026-12-28

### Added
- **Terminar rápido**: si te eliminan y en la mesa solo quedan bots, un botón acelera el resto de la partida.
- **Récords personales** entre partidas (mayor mentira sobrevivida, dudo más heroico, calzo más improbable, mejor racha, más dados quitados, victoria más rápida y regreso más largo). Se ven en «Mis estadísticas», y el fin de la partida avisa cuando superas uno. Migración 7: columna `players.records`.
- **Volver a la partida**: si se cerró la pestaña a mitad de una partida, la portada ofrece volver mientras el asiento siga guardado.
- El resultado de cada desafío dice qué tan buena era la jugada con lo que sabías («Tenías 77% de acertar», «Tu apuesta tenía 35% de ser cierta»).

### Changed
- «Mis estadísticas» muestra aciertos sobre el total, y «Dudo más heroico» exige que la apuesta tuviera al menos 25% de ser cierta.
- En escritorio, el cartel «¡Dudo!» ya no asoma detrás del resumen; en el celular, los avisos no tapan la cuenta regresiva.

### Fixed
- En las rondas de obligado no aparecía la probabilidad. Ahora se calcula con lo que cada uno ve: los dados ajenos en póker indio, o ninguno si nadie ve.
- Los espectadores sumaban partidas, logros y XP; los eliminados, XP por rondas que no jugaban.
- El logro «Sobreviviente» se daba aunque hubieras perdido dados y los recuperaras.
- Quien se desconectaba y volvía a mitad de ronda podía traer los dados de una ronda anterior, incluso más de los que le quedaban.
- Al reconectar, el reloj del turno partía completo en vez de mostrar el tiempo que quedaba.
- Las jugadas automáticas por tiempo no se guardaban, y sus pasos no contaban en las estadísticas.

## [0.6.0] - 2026-12-27

### Added
- Portada: botón **Jugar contra bots** con cuatro dificultades. Crea una sala privada con tres bots y empieza la partida; recuerda la última dificultad.
- Panel de apuesta: una línea fija dice de quién es el turno y qué se puede hacer («Tu turno: sube, duda o calza», «Juega Nexus. Puedes dudar o calzar»).

### Changed
- El botón de apostar dice lo que se va a apostar («Apostar 5 Cuadras») o lo que falta («Elige una pinta», «Mínimo 5 Cuadras»), y las cantidades que no sirven con ninguna pinta aparecen apagadas.
- Los botones de juego ya no cambian de lugar al llegar el turno, y «¡Dudo!» y «¡Calzo!» se ven encendidos cuando se pueden usar fuera de turno.
- Resultado de la ronda contado desde quien mira: «Dudaste a Sísifo y fallaste», «Pierdes un dado».
- Sala: «¡Listo!» e «Iniciar Juego» quedan siempre a la vista. Fin de la partida: «Revancha» también, y la tabla omite las columnas sin datos.
- Expulsar durante la partida pasa al menú que se abre sobre el rival; junto al nombre solo aparece si se desconectó.
- Celular: ronda y dados en una línea que ya no se corta, nombres de las pintas más grandes, y sonido, avisos y voz alineados. En horizontal, la portada ya no se monta con esos botones.
- Foco visible en todos los controles con teclado.

### Fixed
- El «¡DUDO!» o «¡CALZO!» del rival de arriba al centro salía cortado por el borde de la pantalla.

## [0.5.8] - 2026-12-27

### Changed
- Mesa 3D: los dados perdidos quedan juntos en un montoncito, casi tocándose, en vez de en fila (los tuyos también).
- Mesa 3D: los rivales se reparten siguiendo el óvalo de la mesa, en vez de en dos filas.

## [0.5.7] - 2026-12-27

### Changed
- Mesa 3D: los dados perdidos de cada rival salen de su cacho apuntando al centro de la mesa, en diagonal desde las esquinas. El lugar se calcula en cada pantalla para no tapar cachos, dados, nombres, avisos ni la apuesta.

## [0.5.6] - 2026-12-27

### Fixed
- Mesa 3D: no se entendía de quién era un dado perdido, porque quedaba a medio camino entre dos jugadores. Ahora van pegados al cacho de su dueño, por el lado que mira al centro de la mesa, y los tuyos junto a tus dados. Al destapar se corren para dejar lugar a los dados.

## [0.5.5] - 2026-12-27

### Changed
- **Emojis lanzados en 3D**: cada emoji es un objeto con volumen que vuela girando sobre la mesa con su sombra, golpea el cacho (que se ladea) o hace saltar los dados, suelta pedacitos y cae en un lugar libre del paño. La pelota bota más, 💩 se aplasta y 🎲 es un dado azul, para no confundirlo con los del juego. En 2D, o con "reducir movimiento" activado, siguen como antes.
- El sonido al recibir un emoji suena con el golpe y no al lanzarlo.

### Fixed
- Mesa 3D: el último cuadro de cada animación no se dibujaba.
- "¡DUDO!" y "¡CALZO!" tapaban parte de tu propio nombre.

## [0.5.4] - 2026-12-27

### Changed
- **Servidor aún más liviano**: Starlette en vez de FastAPI (que se apoya en él) baja la memoria de 61 a 42 MB. Se compararon 50 peticiones contra la versión anterior, con respuestas equivalentes.
- **Imagen Docker** de 106 a 84 MB de contenido (27 MB de descarga): sin pip ni las partes de Python que un servidor no usa, y con el código ya compilado para arrancar más rápido.

### Fixed
- La memoria de los bots Muy difícil y Experto crecía con cada partida y no se liberaba hasta reiniciar. Ahora se libera al terminar, al quitar un bot y al cerrar la sala.
- En una revancha, lo observado de cada jugador en la partida anterior se volvía a sumar en la base de datos.
## [0.5.3] - 2026-12-26

### Changed
- **Mesa 3D rediseñada**, también en el celular: cada jugador tiene un lugar reservado sobre el paño para su cacho, sus dados y los que perdió, y su carta es solo el nombre. Se midieron 1.152 situaciones en 12 pantallas (1 a 5 rivales, 3 a 6 dados, reveal, ronda sin apuesta y espectador) sin que nada quede encimado.
- Los dados de los rivales se revelan más grandes y en filas ordenadas; los tuyos van igual, en 3 y 2.
- Los **dados perdidos** de todos están siempre a la vista: en rojo sobre la mesa 3D y como huecos con una cruz en 2D. En celulares antes no se mostraban.

### Fixed
- La probabilidad de tu apuesta, junto a Apostar y Pasar, había dejado de verse. Tampoco muestra ya un 100% antes de elegir.
- Celulares: las cartas tapaban tus dados, la apuesta tapaba los de los rivales y "¡DUDO!" los de su propia carta.

## [0.5.2] - 2026-12-26

### Changed
- **Servidor más liviano**: los bots Muy difícil y Experto estiman mentiras con un modelo en Python puro (`game/player_model.py`) en vez de scikit-learn, que con datos suficientes dejaba unos 115 MB ocupados aunque nadie jugara, y detenía el servidor al reentrenar. En unas 14.000 mesas y 14.000 duelos simulados por modelo no hubo diferencia significativa entre ambos.
- El modelo con scikit-learn se conserva desactivado en `game/bluff_model_sklearn.py`, con sus tests. Se activa con `BLUFF_MODEL=sklearn` y `requirements-ml.txt`, o construyendo `Dockerfile.ml`.
- Imagen Docker sobre Alpine, solo con lo que el servidor usa: 106 MB de contenido (33 MB de descarga), contra 219 MB (63 MB) de la anterior ya sin scikit-learn.

## [0.5.1] - 2026-12-26

### Fixed
- **Animaciones**, revisadas cuadro a cuadro en 3D y 2D:
  - El dado perdido y los emojis lanzados hacia ti salían o terminaban en la esquina de la pantalla.
  - Tus dados quedaban congelados en el aire, lejos de su sombra. Ahora entran rodando desde tu lado.
  - Los dados de los rivales desaparecían con el cacho todavía arriba, y el cacho podía saltar de lugar al perder el primer dado.
  - En 2D los dados del reveal se veían, desaparecían y volvían a aparecer.
  - El dado recuperado cae en el montón de los perdidos y ya no cambia de tamaño a saltos; tampoco los emojis al caer.
  - "¡DUDO!" y los globos de chat salían descentrados; los globos se cortaban al cambiar el turno.
  - La flecha de cambio de sentido aparece centrada en la mesa.
  - En el lobby solo se anima quien llega, no toda la lista.
- **Mesa llena** (6 jugadores): los dados de los rivales más cercanos quedaban tapados por el cuadro central.
- **Máximo de jugadores**: el lobby muestra el cupo, avisa cuántos deben pasar a espectador y no deja iniciar con gente de más. Quienes se desconectaron ya no ocupan cupo.
- Los avisos ya no tapan la cuenta regresiva ni el "¡DUDO!".

## [0.5.0] - 2026-12-26

### Added
- **Momentos de la partida** en el overlay final (Backlog #23, #30, #31, #32, #34): mayor mentira sobrevivida, Dudo más heroico, Calzo legendario y regreso de la muerte. Las probabilidades se calculan con lo que sabía cada jugador (`game/highlights.py`).
- **Títulos** (Backlog #33): Mentiroso profesional, Detector de mentiras, Ojo de águila, Rey del gavilán, Kamikaze, Paso gracias, Rayo y Rey del reloj.
- **Dados por jugador** configurables: 3, 4, 5 o 6 (Backlog #29). También es el tope al recuperar dados.
- Botón **Salir** durante la partida, con confirmación. Si queda un solo rival, la partida termina de inmediato en vez de esperar el plazo de reconexión.
- Al recargar la página se vuelve directo a la sala.
- Estado de carga al crear o unirse a una sala, con aviso si el servidor no responde (Backlog #8).
- `GET /healthz` con el estado del servicio y de la base de datos.
- Escape cierra los modales.

### Security
- Cualquiera en la sala podía tomar el asiento de otro jugador y ver sus dados usando su `player_id`, que es público. Ahora reconectarse exige el `anon_id` del dueño, y ese identificador ya no se envía a los demás (se publica un derivado).
- Los audios subidos se servían con el tipo que declaraba quien los subía, lo que permitía servir HTML desde el sitio. Ahora el tipo sale de la extensión.

### Fixed
- La partida quedaba trabada si alguien salía durante el reveal, si se expulsaba al único rival en modo perdedor o si el servidor se reiniciaba durante el reveal.
- Tras un reinicio, los jugadores que no volvían retenían su turno para siempre y las salas restauradas nunca se limpiaban.
- Una acción rechazada (dudo sin apuesta, apuesta inválida) detenía el reloj del turno.
- Que alguien se reconectara reiniciaba el reloj de todos e interrumpía el reveal.
- La revancha y la práctica contra bots a veces no empezaban solas: el límite de frecuencia descartaba el inicio.
- Expulsar a un jugador podía correr el turno a otra persona.
- Si el perdedor quedaba eliminado, abría siempre el primero de la mesa en vez del siguiente en el sentido de la ronda.
- Al salir el anfitrión, el nuevo podía ser un bot y nadie recibía el aviso.
- Cmd/Ctrl+A y Cmd/Ctrl+S disparaban Dudo y Calzo; con un modal abierto las teclas seguían jugando en la mesa.
- La reconexión se rendía a los 31 segundos; ahora sigue intentando y reintenta de inmediato al volver a la pestaña o recuperar internet.
- Quien aceptaba la revancha antes que el resto aparecía como no listo.
- Un mensaje mal formado ya no desconecta al jugador.
- Fin de partida en móvil: la tabla de posiciones podía quedar invisible. Y una partida nueva ya no muestra la probabilidad de la apuesta anterior.
- Una conexión que moría en silencio (bloquear el teléfono, cambiar de wifi a datos) dejaba la partida congelada sin aviso. Ahora se detecta con un latido y se reconecta sola.
- Móvil horizontal: la apuesta tapaba tus dados, y "Salir" y el porcentaje quedaban fuera de la pantalla.
- Guías de estrategia y Perudo: en teléfonos angostos la página se desplazaba hacia el lado.
- Lobby en móvil: los botones de sonido, avisos y voz tapaban el título de la sala.
- Mesa 3D: al girar el teléfono o cambiar el tamaño de la ventana, la mesa quedaba corrida.
- Lobby: secciones pegadas entre sí y botón "Espectador" cortado.

## [0.4.0] - 2026-11-02

### Added
- **Manual interactivo** "Cómo se juega" (`static/tutorial.js`): 10 pasos con ejercicios (pintas, ases comodines, subir apuestas, Dudo, Calzo, Paso, reglas de sala).
- **Practicar contra bots**: el último paso del manual crea una sala privada con 2 bots fáciles y arranca la partida automáticamente.
- **Revancha** en el overlay de fin de partida: vuelve al lobby marcándote como listo; si el anfitrión también la eligió, la partida empieza sola cuando todos están listos.
- **Conteo en el reveal** (Backlog #18): número grande "Había N × pinta" con "se apostaron M" y desglose pinta + ases; verde si fue exacto, rojo si había menos.
- **Botón "Reglas" durante la partida** (Backlog #25) en la barra de stats; abre el manual sin salir de la mesa. Los atajos de teclado de la partida se desactivan mientras el manual está abierto.
- **Pantalla encendida** durante la partida (Screen Wake Lock API), se vuelve a pedir al regresar a la pestaña.
- Lobby más claro: "Crear sala nueva" vs. "Unirse", códigos de sala legibles (`mesa-7k2`), sin distinguir mayúsculas, botones Copiar enlace / Compartir y panel que explica qué falta para empezar.
- **Tests automáticos** (`tests/`, pytest): reglas de apuesta, conteo con ases, Paso, Dudo, Calzo, turnos con desconexiones y límite de cantidad. Correr con `pip install -r requirements-dev.txt` y `python -m pytest`.
- **CI**: el workflow corre los tests y revisa la sintaxis de `app.js`/`tutorial.js` antes de construir y desplegar; en PRs solo corre los tests.
- **Dependabot** (`.github/dependabot.yml`): PRs semanales para pip, npm, Docker y GitHub Actions.

### Fixed
- Desconexión del jugador en turno congelaba la partida (Backlog #4): ahora el turno pasa de inmediato al siguiente en el sentido actual y se anuncia. Además, conectar/desconectar a otro jugador ya no desplaza el índice de turno (antes el turno podía saltar a otra persona sin aviso). Nuevo `Game.set_player_connected`.
- Cantidad máxima de apuesta en el servidor (Backlog #11): `MAX_BID_QUANTITY` (100 por defecto) en `bid` y `select_bid`.
- Móvil vertical: no había forma de cambiar el sentido de los turnos porque el indicador vive en la barra de turno, que se oculta en móvil. Nuevo botón junto a las pintas.
- Deploy: el job de deploy hace login en GHCR con el usuario del runner.

### Changed
- Dependencias a su última versión (FastAPI 0.162, uvicorn 0.54, numpy 2.5, scikit-learn 1.9, python-multipart 0.0.33, etc.), imagen base `python:3.14-slim`, acciones de GitHub a su última versión mayor. `@app.on_event` reemplazado por `lifespan`.

## [0.3.11] - 2026-05-08

### Added
- Bot **Experto** (`expert`): nueva estrategia `ExpertBot` en `game/bot.py` con memoria de rondas, modelado de rivales, bluff deliberado, Gavilán adaptativo y Calzo perfecto.
  - **Memoria de rondas**: registra bids por rival en cada ronda para estimar su tasa de bluff.
  - **Modelado de rivales**: ajusta el umbral de dudo dinámicamente — sube a 0.30 contra apostadores con historial de bluff alto (>40%) y baja a 0.14 contra jugadores muy conservadores (<10% con ≥5 bids registrados).
  - **Gavilán adaptativo**: intenta Gavilán fuera de turno solo si la expectativa supera la cantidad apostada, con gate aleatorio (55%); si tiene 5 dados es muy reticente (umbral 98%, gate 20%); espera al menos 1 bid ajeno en la ronda antes de intervenir.
  - **Calzo perfecto**: sin gate aleatorio — Calzo siempre que la expectativa puntual esté a ≤0.35 de la cantidad apostada y la probabilidad bayesiana sea ≥75%.
  - **Bluff deliberado**: 12% de las veces apuesta intencionalmente débil para manipular al siguiente jugador.
  - **Agresividad adaptativa**: con ≤3 dados acepta bids con umbral menor (45% en lugar de 55%) y sube el umbral de paso (85% en lugar de 75%), aumentando la presión cuando está acorralado.
  - Nombres de bot exclusivos: Oráculo, Némesis, Profeta, Centinela.
- Botón **Experto** en los controles de bots del lobby; badge morado distintivo en la lista de jugadores.

### Fixed
- El host conserva el liderazgo al pasarse a espectador en el lobby: `_h_become_spectator` ya no transfiere `self.hosts`; `_host_id` acepta al host en `spectators` además de en `players`.
- Un bot nunca puede ser host: `_pick_connected_host` filtra `not player.is_bot`; `_host_id` verifica lo mismo antes de aceptar al host registrado.
- Host-espectador puede iniciar la partida, agregar/eliminar bots y cambiar reglas: el dispatch amplía `_spectator_allowed` para acciones de anfitrión cuando `phase == "lobby"` y el solicitante es el host.
- `add_bot` y `remove_bot` exentos del rate limiter, igual que `become_spectator`/`become_player`, para evitar bloqueos al encadenar acciones rápidas.
- `kicked_by_name` en `_h_kick_player` y `_h_remove_bot` busca en `game.spectators` si el host ya no está en `game.players`, evitando `KeyError`.
- `onBecameSpectator` en el frontend ya no fuerza `S.isHost = false`; deriva el valor de `msg.host_id` igual que el resto de handlers.
- `renderLobbySpectatorControls` muestra `btn-start` y `botControls` al host-espectador.



### Removed
- CSS muerto eliminado de `style.css`: bloque `.emoji-picker-popup / .emoji-bar / .emoji-bar-row / .emoji-bar-extra / .emoji-pick-btn / .emoji-chevron` (sistema de picker antiguo, ya sin referencias en HTML ni JS) y bloque `.lost-dice-row / .lost-dice-row .die` (fallback de my-area ya no utilizado).

## [0.3.9] - 2026-05-07

### Added
- Indicador de probabilidad estimada (`~N%`) en el bid builder: muestra la probabilidad binomial acumulada de que haya al menos la cantidad apostada de la cara seleccionada, basada en los dados propios y el total en mesa. Color verde (≥60%), amarillo (30-59%) y rojo (<30%). Se actualiza al cambiar cara o cantidad; oculto fuera de turno y durante el reveal.

## [0.3.8] - 2026-05-07

### Added
- Sonido direccional (pan estéreo por posición en la mesa): `playTone`, `playSweep` y `playNoiseBurst` aceptan `opts.pan` e insertan un `StereoPannerNode` cuando el valor es distinto de 0. Nueva función `playSfxFor(name, pid)` calcula el pan a partir de la posición CSS de la carta del jugador en la elipse de la mesa. Los SFX de acciones de oponentes (`bid`, `paso`, `reveal`, `gavilan`, `eliminated`) usan `playSfxFor` con el pid del actor; el jugador local y los eventos de mesa suenan centrados (pan=0).

## [0.3.7] - 2026-05-07

### Added
- Espectadores interactivos: los espectadores pueden lanzar emojis a jugadores y usar frases rápidas; el backend ya permitía los mensajes `emoji` y `quick_chat`, y el popup de emojis se muestra al pasar el cursor sobre las cartas de jugadores; el nombre del espectador aparece como remitente en el log al usar frases.
- Rachas: contador de rondas consecutivas sin perder dados por jugador; badge `🔥N` visible en las cartas de oponentes y en el nombre propio cuando la racha es ≥ 2; en el overlay de game over se muestra la mejor racha de cada jugador junto a su posición en la clasificación.
- Sonido al recibir un emoji: `SFX.emojiHit` — "pop" de dos tonos suaves — se reproduce cuando el jugador local es el destino de un emoji lanzado.
- Logros: catálogo de 10 logros persistidos en `localStorage` (`dudoAchievements`); se verifican en `onReveal` y `onGameOver`; al desbloquear uno aparece un toast en pantalla; modal accesible desde el lobby ("🏆 Logros") y desde el overlay de fin de partida.

## [0.3.6] - 2026-05-07

### Added
- Clasificación final con orden de eliminación: el backend registra en qué ronda fue eliminado cada jugador; el payload `game_over` incluye `standings` (lista ordenada); el overlay de fin de partida muestra la tabla de posiciones completa con avatar y nombre de cada jugador, resaltando al jugador local.
- Chat rápido con frases predefinidas: al pasar el cursor sobre cualquier carta de jugador (incluyendo la propia) aparece una sección de frases rápidas en el popup de emojis (¡Mentira!, Buen bluff, No te creo, etc.); al seleccionar una, aparece como burbuja temporal sobre la carta del emisor y se registra en el log de partida; los espectadores también pueden usarlas.

## [0.3.5] - 2026-05-06

### Fixed
- Kick durante turno activo: si el anfitrión expulsaba al jugador con el turno, `current_player_idx` quedaba desincronizado. Ahora se calcula el siguiente jugador antes de eliminar al kickeado y se aplica `set_current_player` tras la eliminación.
- `setTimeout` del overlay de fin de partida: el ID se guarda en `S.gameOverTimer` y se cancela al iniciar una nueva partida (`onGameStarted`) o al cerrar manualmente el overlay (`closeGameOver`), evitando que aparezca encima de una partida ya iniciada.
- Auto-apuesta por timeout: `_min_timeout_bid` ahora usa la misma cara que la apuesta actual (`current.face`) en lugar de siempre usar cara=2; si no hay apuesta activa sigue usando cara=2.
- Notificaciones de turno: (a) el modal de consentimiento ya no aparece al primer `pointerdown`/`keydown`, solo al hacer click en el ícono de campana; (b) `notification.onclick` llama `window.focus()` para traer la pestaña al frente; (c) `notification.close()` se llama en `visibilitychange` cuando la pestaña recupera el foco.
- `S.hasPassed` no se restauraba al reconectar: el payload `your_dice` enviado al reconectar ahora incluye `has_passed` calculado desde `game.passed_players`; el frontend lo aplica en `onYourDice`.
- Botón "Copiar sala": al copiar exitosamente el ícono cambia a ✓ y el texto a "Copiado" durante ~1.5s antes de volver al estado original.
- Urgencia visual en countdown de turno: con ≤10s el temporizador se vuelve rojo; con ≤5s agrega animación de pulso.
- Indicación previa de acción automática: en los últimos 3s del turno propio aparece un aviso animado ("Paso automático…" o "Apuesta automática (Cara)…") que desaparece al recibir `bid_made` o `paso_made` del servidor.
- Contador de espectadores visible en la mesa (👁 N): se actualiza en tiempo real con `spectator_joined`/`spectator_left`; el backend incluye `spectator_count` en esos eventos y en los payloads `joined`, `reconnected` y `spectator_state`.
- Vista dedicada para jugadores eliminados: al ser eliminado el jugador local, el panel de apuesta se oculta y aparece un panel "Eliminado" con aviso de espectador; se restaura al comenzar una nueva partida.

### Changed
- Eliminado soporte móvil: removidas todas las `@media` queries de breakpoint del CSS, el viewport meta usa ancho fijo `width=1280`, y los fallbacks a `window.innerWidth/Height` en animaciones reemplazados por valores fijos de desktop (1280×800).

## [0.3.4] - 2026-05-05

### Added
- Sistema de emojis lanzables entre jugadores: al pasar el cursor sobre la carta de un oponente aparece un popup con emojis seleccionables que se lanzan con una animación parabólica y rebote entre cartas.
- 23 emojis lanzables desbloqueables progresivamente por nivel (niveles 1–10), mostrados con candado y tooltip del nivel requerido si aún no están disponibles.
- Regla de sala configurable `allowEmojis` (activado por defecto) que el anfitrión puede desactivar para deshabilitar los lanzamientos de emojis en la partida.
- El backend propaga el evento `emoji` a todos los jugadores de la sala con origen, destino y el emoji elegido.
- Los modelos de `Player` y `Game` incluyen la configuración de emojis en el estado compartido.

### Changed
- El payload de `rule_config` en el backend ahora incluye el campo `allow_emojis`, sincronizado con el frontend al unirse o actualizar reglas.

## [0.3.3] - 2026-05-05

### Added
- Sistema de niveles persistido en `localStorage` (`dudoLevel`): el jugador acumula XP durante las partidas y sube de nivel progresivamente.
- Los 20 emojis del avatar picker ahora se desbloquean por nivel (del 1 al 10), ordenados de mas aburridos a mas llamativos. Los emojis bloqueados se muestran con candado, deshabilitados y con tooltip del nivel requerido.
- XP otorgado de forma incremental e inmediata (nunca se pierde si la partida no termina):
  - +1 XP por sobrevivir cada ronda.
  - +5 XP por dudo, calzo o paso correcto.
  - +1 XP por dudo, calzo o paso fallado (siempre positivo, nunca resta).
  - +10 XP al terminar una partida.
  - +20 XP adicional al ganar.
- Badge de nivel con barra de progreso XP visible en el lobby.
- El overlay de fin de partida muestra el XP ganado, si se subio de nivel y los emojis recien desbloqueados.
- Toast en partida al desbloquear un emoji nuevo sin interrumpir el flujo de juego.

## [0.3.2] - 2026-05-04

### Added
- Flujo de consentimiento para notificaciones de turno con modal explicativo previo, preferencia persistida en `localStorage` y boton de reactivacion junto al control de volumen.
- Modal de confirmacion para expulsar jugadores y accion de moderacion disponible para el anfitrion.
- Indicadores visuales mas notorios para jugadores inactivos/desconectados en lobby y mesa.
- Nueva variable `DISCONNECT_GRACE_SECONDS` para dar margen a reconexiones temporales antes de resolver una salida definitiva.
- Metadata Open Graph/Twitter dinamica por `?sala=...`, incluyendo datos de jugadores de la sala para previsualizacion al compartir en WhatsApp.

### Changed
- Selector de avatar reemplazado por un picker horizontal de emojis, expandible/contraible, sin nombres visibles y priorizando el avatar seleccionado al inicio.
- Selector de tiempo por turno cambiado de `select` a opciones inline tipo texto seleccionable.
- El sentido de ronda elegido (horario/anti-horario) ahora persiste entre rondas hasta que el primer jugador de una ronda lo cambie otra vez.
- El boton de expulsar se reubico a la izquierda del nombre del jugador y se elimino el texto visible `Dados: N` en las cartas de oponentes.

### Fixed
- Reconexion robustecida en lobby y partida usando takeover seguro del websocket aunque la desconexion anterior aun no se haya procesado completamente.
- El endpoint WebSocket ahora resuelve el `player_id` real asociado al socket para evitar desincronizacion de identidad despues de reconectar.
- En partidas de 2 jugadores (o cuando queda uno conectado), una desconexion breve ya no declara ganador inmediatamente: se espera la ventana de gracia antes de cerrar la partida.
- El countdown de reveal y la aparicion del overlay de victoria/derrota ahora respetan el `REVEAL_SECONDS` real enviado por backend.

## [0.3.1] - 2026-05-04

### Added
- Nuevo modulo `game/config.py` para centralizar configuraciones por entorno (`REVEAL_SECONDS`, `MAX_PLAYERS`, `RATE_LIMIT_MS`).
- Notificacion de turno en segundo plano en frontend, con `Notification` y parpadeo de `document.title` hasta recuperar foco.
- Reconexion de jugador en fase `lobby` usando `reconnect_id`, conservando identidad y orden original en sala.
- Rate limiting de mensajes WebSocket por jugador en backend (1 mensaje cada `RATE_LIMIT_MS`), con excepcion para `join` y `connected`.
- Avatar de jugador por emoji, con selector en lobby, persistencia local y sincronizacion en payload publico de `Player`.
- Modo espectador para entradas tardias a partidas en curso, con vista completa de mesa y bloqueo de acciones.
- Timeout de turno configurable (0/30/60/90s) con countdown en UI y acción automática conservadora en backend al expirar.
- Historial local de jugador (`dudoStats`) con modal de stats en lobby y métricas de dudo/calzo/partidas.
- Reveal mejorado con rebote para dados `.match`, salida roja progresiva en dado perdido y caída animada del contador del perdedor.
- Nuevos SFX temáticos (`roll`, `gavilan`, `eliminated`, `reconnect`, `tick`) conectados a eventos de ronda/reveal/reconexion.

### Changed
- `game/manager.py` ahora usa `MAX_PLAYERS` para validar cupo de sala y `REVEAL_SECONDS` para la espera entre rondas.
- Si el jugador reconectado en lobby corresponde al primer lugar de `player_order`, recupera el rol de anfitrion y se notifica `host_changed`.

### Docs
- `README.md` documenta las variables de entorno disponibles y sus valores por defecto.

## [0.3.0] - 2026-05-04

### Added
- Reconexion de jugadores en partidas en curso usando `reconnect_id`, con recuperacion de estado y dados al volver.
- Persistencia de sesion en frontend (`room`, `name`, `playerId`) y pre-relleno automatico del formulario de lobby.
- Guardado del nombre del jugador en tiempo real mientras se escribe.
- Soporte de URL compartible de sala (`?sala=codigo`) con pre-relleno automatico al abrir el lobby.
- Boton `Copiar` del lobby actualizado para copiar el enlace completo de invitacion (`origin + ?sala=codigo`).
- Reconexion automatica del WebSocket con backoff (1s, 2s, 4s, 8s, 16s) y banner de estado durante reintentos.
- Reglas de sala configurables desde lobby:
  - modo de resultado (`winner` o `loser`)
  - habilitar/deshabilitar Gavilan
  - permitir recuperacion de dado por Calzo en turno
- Motor de reglas por plugins (`game/rules`) para resolver comportamiento configurable sin acoplar la logica principal.
- Selector de sentido de ronda (horario/anti-horario) controlado por el primer jugador antes de su primera accion.
- Animaciones de cubiletes y visualizacion de dados perdidos en la mesa.
- Activos de marca y social sharing: `favicon.svg`, `og-cover.svg` y `og-cover.png`.
- Tooling para regenerar la portada OG (`npm run og:cover`) con `@resvg/resvg-js`.
- Mejoras visuales del lobby y mesa con iconos de Font Awesome y ayudas contextuales de reglas.

### Changed
- Flujo de estado de partida en backend para incluir reglas en eventos clave (`joined`, `game_started`, `game_over`).
- Transferencia automatica de anfitrion al desconectarse el host, promoviendo al siguiente jugador conectado y notificando `host_changed`.
- Al actualizar reglas en lobby, se reinicia el estado `ready` de todos los jugadores para evitar inicios con configuracion desincronizada.
- Se reforzo la resolucion de desafios (`dudo`/`calzo`) y el anuncio de turno con metadatos de accion activa y direccion.
- Documento de reglas (`REGLAS.md`) ampliado para cubrir personalizacion de sala, sentido de ronda y casos de desafio.

## [0.2.0] - 2026-05-02

### Added
- Sistema de sonido en frontend para eventos del juego.
- Boton de mute/unmute con estado persistido en `localStorage`.
- Badges de accion para destacar jugadas de tipo DUDO y CALZO.

### Changed
- Ajustes de estado de juego para soportar feedback visual y flujo de acciones con mayor claridad durante la ronda.

## [0.1.0] - 2026-04-06

### Added
- Base del proyecto Dudo con backend en FastAPI y comunicacion en tiempo real por WebSocket.
- Servicio de frontend estatico (`index.html`, `style.css`, `app.js`) desde FastAPI.
- Modelo de juego inicial con sala, jugadores, turnos, apuestas, paso, dudo y calzo.
- Logica de dados, validacion de apuestas y resolucion de rondas en backend.
- Reglas iniciales del juego documentadas en `REGLAS.md`.
- Archivo de pruebas manuales HTTP (`test_main.http`) y dependencias base en `requirements.txt`.

### Docs
- Se agrego `README.md` con stack, instalacion, ejecucion y uso del proyecto.

