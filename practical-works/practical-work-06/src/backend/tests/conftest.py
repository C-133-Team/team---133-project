"""Общие фикстуры: TestClient с изолированной БД и фиксированным «сегодня»."""
import atexit
import os
import shutil
import tempfile
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# БД для lifespan-миграций — временный файл, чтобы не трогать backend/tempo.db.
_TMP_DIR = tempfile.mkdtemp(prefix="tempo_tests_")
atexit.register(shutil.rmtree, _TMP_DIR, ignore_errors=True)
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_TMP_DIR}/lifespan.db")

from app.database import Base, configure_engine, get_db, get_today  # noqa: E402
from app.main import app  # noqa: E402

FIXED_TODAY = date(2026, 12, 1)


@pytest.fixture()
def client(tmp_path):
    """TestClient: отдельная SQLite-БД на каждый тест, сегодня = 2026-12-01."""
    engine = create_engine(
        f"sqlite:///{tmp_path / 'test.db'}", connect_args={"check_same_thread": False})
    configure_engine(engine)
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=True, expire_on_commit=False)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_today] = lambda: FIXED_TODAY
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    engine.dispose()


@pytest.fixture()
def db_session(tmp_path):
    """Прямая сессия БД для сервисных тестов."""
    engine = create_engine(
        f"sqlite:///{tmp_path / 'service.db'}", connect_args={"check_same_thread": False})
    configure_engine(engine)
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=True, expire_on_commit=False)
    session = TestingSession()
    yield session
    session.close()
    engine.dispose()
