# ---------- Stage 1: сборка фронтенда ----------
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json* ./
RUN rm -f .npmrc && npm install --no-audit --no-fund
COPY frontend/ .
# .npmrc содержит Windows-путь кэша (только для песочницы DSH) — в контейнере он не нужен
RUN rm -f .npmrc && npm run build

# ---------- Stage 2: бэкенд + статика ----------
FROM python:3.12-slim AS app
WORKDIR /app

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ .
COPY --from=web /web/dist ./frontend/dist

ENV FRONTEND_DIST=/app/frontend/dist \
    DATABASE_URL=sqlite:////data/tempo.db \
    TEMPO_ALLOW_SEED=1

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
