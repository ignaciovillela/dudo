# 🎲 Dudo — El Juego de los Cachos (Cacho, Perudo, Liar's Dice)

[![Tests y deploy](https://github.com/ignaciovillela/dudo/actions/workflows/docker.yml/badge.svg)](https://github.com/ignaciovillela/dudo/actions/workflows/docker.yml) [![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-green.svg)](LICENSE)

## 👉 [Juega gratis ahora en dudo.igna.cl](https://dudo.igna.cl/)

Sin registro, desde el celular o el computador: crea una sala, comparte el enlace con tus amigos o juega contra bots. ¿Primera vez? Mira [cómo jugar y las reglas](https://dudo.igna.cl/como-jugar-dudo).

<p align="center">
  <img src="docs/screenshots/web-partida.png" alt="Dudo en el navegador: mesa de juego con la apuesta en curso" width="820">
</p>

**Dudo** —en Chile también "los cachos" o "cacho"— es un juego de dados multijugador en tiempo real. Es el mismo juego que en otros países se conoce como **Perudo**, **Cachito**, **Pico**, **Dadinho** o **Liar's Dice** (mundo anglosajón). Cada jugador oculta sus dados; por turnos se apuesta cuántos dados de una pinta hay en toda la mesa, y quien no cree la apuesta dice **¡Dudo!** o **¡Calzo!**. Gana el último con dados.

## Un juego, muchos nombres

Dudo (del español "yo dudo") se juega en toda Sudamérica con distintos nombres y pequeñas variaciones: **Dudo**, **Cacho** o **Cachos** (por el vaso de cuero o asta donde se agitan los dados), **Cachito**, **Perudo**, **Pico**, **Dadinho** y, en inglés, **Liar's Dice**. Esta versión sigue las reglas chilenas, con las pintas por sus nombres de siempre: *as*, *tonto*, *tren*, *cuadra*, *quina* y *cena*, y las jugadas **Dudo**, **Calzo** y **Gavilán**.

## Capturas

**Web**

| Inicio | Sala |
|:--:|:--:|
| ![Inicio](docs/screenshots/web-inicio.png) | ![Sala](docs/screenshots/web-sala.png) |

**Móvil**

| Inicio | Sala | Partida |
|:--:|:--:|:--:|
| <img src="docs/screenshots/movil-inicio.png" width="240"> | <img src="docs/screenshots/movil-sala.png" width="240"> | <img src="docs/screenshots/movil-partida.png" width="240"> |

## Características

- **Tiempo real** con WebSockets: salas con código o enlace de invitación, hasta 6 jugadores y espectadores.
- **Bots de 5 niveles** (fácil, medio, difícil, muy difícil y experto): del azar puro a una IA con memoria de rondas, modelado de rivales y bluff.
- **Reglas configurables por sala**: modo ganador o perdedor, Gavilán (dudar o calzar fuera de turno), calzo en turno, de 3 a 6 dados por jugador, tiempo por turno y más. Reglas completas en [REGLAS.md](REGLAS.md).
- **Ayuda para aprender**: tutorial interactivo e indicador de probabilidad de la apuesta.
- **Progresión**: niveles, XP, estadísticas, logros, avatares desbloqueables y rachas.
- **Momentos y títulos** al terminar: la mayor mentira sobrevivida, el Dudo más heroico, el Calzo legendario y más.
- **Extras**: frases rápidas, emojis lanzables, control por voz, notificaciones de turno y clips de audio cortos.
- **Reconexión**: si se cae la conexión o recargas la página, vuelves a la partida.

## Stack

Starlette + WebSockets · PostgreSQL (asyncpg) · frontend vanilla en HTML/CSS/JS servido por Starlette · mesa 3D con Three.js (`static/table3d.js`) · Docker.

## Ejecutar en local

Con Docker (levanta la app y Postgres):

```bash
docker compose -f compose.yml up --build
```

Abre <http://localhost:8000>.

Sin Docker (Python 3.12+ y un Postgres accesible):

```bash
pip install -r requirements.txt
cp .env.example .env     # ajusta las credenciales de Postgres
uvicorn main:app --reload
```

### Variables de entorno

| Variable | Default | Descripción |
|---|---|---|
| `POSTGRES_HOST` / `POSTGRES_PORT` | `localhost` / `5432` | Conexión a Postgres |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | `postgres` / `postgres` / vacío | Credenciales |
| `POSTGRES_SCHEMA` | `games` | Esquema donde se crean las tablas (migraciones automáticas) |
| `MAX_PLAYERS` | `6` | Jugadores máximos por sala |
| `REVEAL_SECONDS` | `7` | Segundos de la fase de revelado entre rondas |
| `RATE_LIMIT_MS` | `200` | Intervalo mínimo entre mensajes WS por jugador |
| `DISCONNECT_GRACE_SECONDS` | `300` | Tiempo para reconectarse antes de ser retirado |
| `CANONICAL_URL` | `https://dudo.igna.cl` | URL pública (SEO: canonical y sitemap) |
| `DEBUG_MODE` | `false` | Habilita el panel `/admin` |
| `BLUFF_MODEL` | `light` | Modelo con que los bots avanzados estiman mentiras. `sklearn` usa el anterior, con scikit-learn: requiere `requirements-ml.txt` (en Docker, `docker build -f Dockerfile.ml .`) |

### Clips de audio

Los clips de sistema (botones de sonido rápidos) se leen de `static/audio_clips/`. El repositorio no incluye ninguno por temas de derechos: pon allí tus `.mp3`/`.ogg` y, si quieres, un `buttons.json` con `label`, `emoji` y `color` por clip.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest
```

Cubren las reglas puras, las acciones de la partida y el manager de salas; corren en CI antes de cada deploy. Ver también [CONTRIBUTING.md](CONTRIBUTING.md).

## Guías del juego

El sitio incluye páginas de contenido (indexables por buscadores):

- [Cómo jugar al Dudo (reglas completas)](https://dudo.igna.cl/como-jugar-dudo)
- [Perudo: reglas y diferencias con el Dudo](https://dudo.igna.cl/perudo)
- [Liar's Dice en español](https://dudo.igna.cl/liars-dice)
- [Jugar Dudo online gratis](https://dudo.igna.cl/jugar-dudo-online)
- [Estrategia y probabilidades](https://dudo.igna.cl/estrategia-dudo)
- [Glosario: dudo, calzo, gavilán, cacho…](https://dudo.igna.cl/glosario-dudo)

Se generan con `python scripts/seo_pages/build.py` a partir de los fragmentos de `scripts/seo_pages/` (también actualiza `static/sitemap.xml`).

## Regenerar la imagen de portada (OG)

Las herramientas de JavaScript usan [Bun](https://bun.sh) 1.5 (la app en sí es Python y no lo necesita).

```bash
bun install
bun run og:cover
```

## Mesa 3D

La mesa de la partida se dibuja con Three.js (`static/table3d.js`): paño, cachos de cuero sobre los dados de cada rival que se levantan al revelar, y tus dados en 3D que caen rodando al empezar cada ronda. Three.js se carga solo al entrar a la partida, desde `static/vendor/three-dudo.min.js` (un subset minificado, ~140 KB con gzip). Si el navegador no tiene WebGL o el archivo no carga, se usa la mesa 2D de siempre. El botón **Mesa 3D/2D** de la barra de la partida cambia entre ambas y se recuerda en el navegador.

Para actualizar Three.js o agregar una clase que use `table3d.js` (lista en `scripts/build-three.mjs`):

```bash
bun install
bun run build:three
```

## Licencia

[MIT](LICENSE) © Ignacio Villela
