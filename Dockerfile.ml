# Variante con el modelo de bots de scikit-learn (desactivado en la imagen normal):
#   docker build -f Dockerfile.ml -t dudo:ml .
# Usa Debian porque scikit-learn no publica paquetes para Alpine.
FROM python:3.15-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    BLUFF_MODEL=sklearn

WORKDIR /app

COPY requirements.txt requirements-ml.txt ./

RUN --mount=type=cache,target=/root/.cache/pip,sharing=locked \
    pip install -r requirements.txt -r requirements-ml.txt

COPY main.py ./
COPY game ./game
COPY static ./static

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host=0.0.0.0", "--port=8000"]
