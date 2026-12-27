# Base recortada: sin pip ni las partes de Python que un servidor no usa (editor, ventanas,
# documentación, compilador). La imagen final la copia entera, porque borrar en una capa
# posterior no libera el espacio de la anterior.
FROM python:3.15-alpine AS base

COPY requirements.txt /tmp/

RUN --mount=type=cache,target=/root/.cache/pip,sharing=locked \
    pip install --no-compile -r /tmp/requirements.txt && \
    pip uninstall -y -q --root-user-action=ignore pip && \
    cd /usr/local && \
    rm -rf /tmp/requirements.txt include share bin/idle* bin/pip* bin/pydoc* bin/python*-config lib/pkgconfig && \
    cd lib/python3.15 && \
    rm -rf ensurepip idlelib pydoc_data tkinter turtledemo turtle.py lib2to3 config-3.15-* && \
    find /usr/local -name __pycache__ -prune -exec rm -rf {} +


FROM scratch

COPY --from=base / /

ENV PATH=/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin \
    LANG=C.UTF-8 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY main.py ./
COPY game ./game
COPY static ./static

# Deja compilado solo lo que se importa: arranca más rápido sin cargar con todo lo demás.
RUN PYTHONDONTWRITEBYTECODE= python -c "import main, uvloop, uvicorn.main, uvicorn.protocols.http.httptools_impl, uvicorn.protocols.websockets.auto"

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host=0.0.0.0", "--port=8000"]
