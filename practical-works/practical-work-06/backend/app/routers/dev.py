"""Dev-эндпоинты: наполнение демо-данными."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import Link, Note, Tag, Task, TaskLog, TaskTemplate, note_tags, task_tags
from ..schemas import SeedOut
from ..services.seed import run_seed

router = APIRouter(prefix="/dev", tags=["dev"])


@router.post("/seed", response_model=SeedOut)
def seed(reset: bool = False, db: Session = Depends(get_db)):
    """Наполняет БД демо-данными (отключается через TEMPO_ALLOW_SEED=0).

    ДЕФЕКТ 4: reset=true — предварительно очистить все таблицы
    (FK-безопасный порядок) и заново наполнить демо-данными.
    """
    if not get_settings().allow_seed:
        raise HTTPException(status_code=404, detail="Сид недоступен: TEMPO_ALLOW_SEED=0")
    if reset:
        for table in (Link, TaskLog, note_tags, task_tags, Task, Note, Tag, TaskTemplate):
            db.execute(delete(table))
        db.commit()
    return {"seeded": True, "counts": run_seed(db)}
