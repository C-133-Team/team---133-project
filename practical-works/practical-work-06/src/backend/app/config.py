"""Конфигурация приложения Tempo (читается из переменных окружения)."""
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

APP_VERSION = "0.1.0"


def _resolve_frontend_dist() -> str | None:
    """Путь к собранному SPA.

    Приоритет: переменная окружения FRONTEND_DIST; если её нет — автоопределение
    каталога frontend/dist рядом с backend (позволяет запускать uvicorn без
    каких-либо переменных окружения и сразу раздавать интерфейс).
    """
    env = os.environ.get("FRONTEND_DIST")
    if env:
        return env
    candidate = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    return str(candidate) if candidate.is_dir() else None


@dataclass(frozen=True)
class Settings:
    """Настройки приложения.

    DATABASE_URL — URL БД: sqlite:///./tempo.db (по умолчанию) или
    postgresql+psycopg://user:pass@host/db (драйвер psycopg ставится отдельно).
    FRONTEND_DIST — путь к собранному фронтенду (монтируется статикой на "/").
    """
    database_url: str = os.environ.get("DATABASE_URL", "sqlite:///./tempo.db")
    allow_seed: bool = os.environ.get("TEMPO_ALLOW_SEED", "1") != "0"
    frontend_dist: str | None = _resolve_frontend_dist()


@lru_cache
def get_settings() -> Settings:
    return Settings()
