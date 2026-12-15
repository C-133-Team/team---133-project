"""Daily-заметки: автосоздание по дате, список последних 30."""
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Note
from ..schemas import DailyPut, NoteOut
from ..services import apply_tags
from ..services.links import rebuild_links

router = APIRouter(prefix="/daily", tags=["daily"])


def parse_date(value: str) -> date_type:
    try:
        return date_type.fromisoformat(value)
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Некорректная дата: {value}")


def _get_or_create(db: Session, day: date_type) -> Note:
    """Daily-заметка за дату; создаётся, если отсутствует.

    ДЕФЕКТ 3: при конфликте названия fallback ищет НАСТОЯЩУЮ daily
    (is_daily + daily_date), а не заметку по title. Если название «Daily <дата>»
    занято обычной заметкой — daily создаётся с уникальным суффиксом названия,
    чтобы GET /api/daily всегда отдавал is_daily=true.
    """
    note = db.scalar(select(Note).where(Note.is_daily.is_(True), Note.daily_date == day))
    if note is not None:
        return note
    title = f"Daily {day.isoformat()}"
    for attempt in range(6):
        note = Note(title=title, content="", is_daily=True, daily_date=day)
        db.add(note)
        try:
            db.commit()
            return note
        except IntegrityError:
            db.rollback()
            # гонка: daily могла быть создана параллельным запросом
            existing = db.scalar(select(Note).where(Note.is_daily.is_(True), Note.daily_date == day))
            if existing is not None:
                return existing
            # название занято обычной заметкой — берём уникальное
            title = f"Daily {day.isoformat()} ({attempt + 2})"
    raise HTTPException(status_code=409, detail="Не удалось создать daily-заметку")


@router.get("", response_model=list[NoteOut])
def list_daily(db: Session = Depends(get_db)):
    """Последние 30 daily-заметок."""
    return db.scalars(
        select(Note).where(Note.is_daily.is_(True))
        .order_by(Note.daily_date.desc().nullslast(), Note.id.desc())
        .limit(30)
    ).all()


@router.get("/{date_str}", response_model=NoteOut)
def get_daily(date_str: str, db: Session = Depends(get_db)):
    """Daily-заметка за дату (автосоздаётся пустой, если её ещё нет)."""
    return _get_or_create(db, parse_date(date_str))


@router.put("/{date_str}", response_model=NoteOut)
def put_daily(date_str: str, data: DailyPut, db: Session = Depends(get_db)):
    """Обновляет content/tags daily-заметки (создаёт при отсутствии)."""
    note = _get_or_create(db, parse_date(date_str))
    if data.content is not None:
        note.content = data.content
        rebuild_links(db, "note", note.id, note.content)
    if data.tags is not None:
        apply_tags(db, note, data.tags, "note")
    db.commit()
    return note
