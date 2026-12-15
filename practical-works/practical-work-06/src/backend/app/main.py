"""Точка входа Tempo API: роутеры, CORS, миграции при старте, статика фронтенда."""
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import APP_VERSION, get_settings
from .database import Base, engine
from .routers import (daily, dev, energy, graph, health, insights, notes,
                        search, stats, tags, tasks, templates, tree)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("tempo")

BACKEND_DIR = Path(__file__).resolve().parent.parent


def run_migrations() -> None:
    """Применяет миграции Alembic при старте; при сбое — fallback на create_all."""
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", get_settings().database_url)
    try:
        command.upgrade(cfg, "head")
        logger.info("Миграции применены: alembic upgrade head")
    except Exception as exc:  # noqa: BLE001 — осознанный fallback
        logger.warning("Alembic не сработал (%s) — fallback на Base.metadata.create_all", exc)
        Base.metadata.create_all(bind=engine)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    run_migrations()
    yield


app = FastAPI(title="Tempo API", version=APP_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    """Единый формат ошибок валидации: {"detail": "..."}, код 422."""
    first = exc.errors()[0] if exc.errors() else {}
    location = ".".join(str(part) for part in first.get("loc", []) if part != "body")
    message = str(first.get("msg", "Ошибка валидации"))
    if message.startswith("Value error, "):
        message = message[len("Value error, "):]
    detail = f"{location}: {message}" if location else message
    return JSONResponse(status_code=422, content={"detail": detail})


API_PREFIX = "/api"
app.include_router(health.router, prefix=API_PREFIX)
app.include_router(notes.router, prefix=API_PREFIX)
app.include_router(daily.router, prefix=API_PREFIX)
app.include_router(tasks.router, prefix=API_PREFIX)
app.include_router(tags.router, prefix=API_PREFIX)
app.include_router(search.router, prefix=API_PREFIX)
app.include_router(graph.router, prefix=API_PREFIX)
app.include_router(tree.router, prefix=API_PREFIX)
app.include_router(energy.router, prefix=API_PREFIX)
app.include_router(stats.router, prefix=API_PREFIX)
app.include_router(dev.router, prefix=API_PREFIX)
app.include_router(templates.router, prefix=API_PREFIX)
app.include_router(insights.router, prefix=API_PREFIX)


_settings = get_settings()
if _settings.frontend_dist and Path(_settings.frontend_dist).is_dir():
    # Монтируем собранный фронтенд ПОСЛЕ api-роутов, чтобы /api/* имели приоритет;
    # при этом "/" отдаёт index.html (html=True), а не JSON-инфо.
    app.mount("/", StaticFiles(directory=_settings.frontend_dist, html=True), name="frontend")
else:

    @app.get("/")
    def root() -> dict:
        """Информация о сервисе (когда собранный фронтенд не смонтирован)."""
        return {
            "app": "Tempo",
            "version": APP_VERSION,
            "docs": "/docs",
            "api": "/api",
            "health": "/api/health",
        }
