# Las dependencias se instalan aparte para no llevar a la imagen final lo que solo usa pip.
FROM python:3.15-alpine AS deps

COPY requirements.txt .

RUN --mount=type=cache,target=/root/.cache/pip,sharing=locked \
    pip install --no-compile --prefix=/deps -r requirements.txt


FROM python:3.15-alpine

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY --from=deps /deps /usr/local
COPY main.py ./
COPY game ./game
COPY static ./static

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host=0.0.0.0", "--port=8000"]
