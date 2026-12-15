"""Подключение к БД: engine, фабрика сессий, базовый класс, зависимости."""
from datetime import date

from sqlalchemy import create_engine, event, func
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import get_settings

settings = get_settings()


def _py_lower(value):
    """Unicode-lowercase на стороне Python (встроенный SQLite lower() умеет только ASCII)."""
    return value.lower() if value is not None else None


def configure_engine(target_engine) -> None:
    """Общие настройки engine: FK-прагма и Unicode-lower функция для SQLite."""
    if target_engine.dialect.name != "sqlite":
        return

    @event.listens_for(target_engine, "connect")
    def _on_connect(dbapi_conn, _record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()
        try:
            dbapi_conn.create_function("unicode_lower", 1, _py_lower, deterministic=True)
        except Exception:
            pass


engine = create_engine(
    settings.database_url,
    connect_args={"check_same_thread": False} if settings.database_url.startswith("sqlite") else {},
    pool_pre_ping=True,
)
configure_engine(engine)

_IS_SQLITE = engine.dialect.name == "sqlite"


def lower_col(column):
    """Приведение к нижнему регистру с полной поддержкой юникода.

    На SQLite используется зарегистрированная функция unicode_lower
    (Python str.lower), на PostgreSQL — встроенный юникодный lower().
    """
    return func.unicode_lower(column) if _IS_SQLITE else func.lower(column)


class Base(DeclarativeBase):
    """Базовый класс всех моделей."""


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db():
    """FastAPI-зависимость: сессия БД на время запроса."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_today() -> date:
    """FastAPI-зависимость: «сегодня» (локальная дата сервера).

    Инжектируется в роутеры, чтобы тесты могли переопределить дату.
    """
    return date.today()
