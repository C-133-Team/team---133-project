"""Теги: список со счётчиками, создание с дедупликацией nocase, удаление."""
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..database import get_db, lower_col
from ..models import Tag, note_tags, task_tags
from ..schemas import TagCreate, TagOut

router = APIRouter(prefix="/tags", tags=["tags"])


def _tag_counts(db: Session, tag_id: int) -> tuple[int, int]:
    """Фактические счётчики использования тега: (note_count, task_count)."""
    note_count = db.scalar(
        select(func.count()).select_from(note_tags).where(note_tags.c.tag_id == tag_id))
    task_count = db.scalar(
        select(func.count()).select_from(task_tags).where(task_tags.c.tag_id == tag_id))
    return note_count, task_count


@router.get("", response_model=list[TagOut])
def list_tags(db: Session = Depends(get_db)):
    tags = db.scalars(select(Tag).order_by(lower_col(Tag.name).asc())).all()
    result = []
    for tag in tags:
        note_count, task_count = _tag_counts(db, tag.id)
        result.append(TagOut(id=tag.id, name=tag.name,
                             note_count=note_count, task_count=task_count))
    return result


@router.post("", response_model=TagOut, status_code=201)
def create_tag(data: TagCreate, db: Session = Depends(get_db)):
    """Создание тега; дедупликация без учёта регистра.

    ДЕФЕКТ 1: при существующем теге возвращаются ФАКТИЧЕСКИЕ счётчики
    использования, а не нули.
    """
    tag = db.scalar(select(Tag).where(lower_col(Tag.name) == data.name.lower()))
    if tag is None:
        tag = Tag(name=data.name)
        db.add(tag)
        db.commit()
    note_count, task_count = _tag_counts(db, tag.id)
    return TagOut(id=tag.id, name=tag.name, note_count=note_count, task_count=task_count)


@router.delete("/{tag_id}", status_code=204)
def delete_tag(tag_id: int, db: Session = Depends(get_db)):
    tag = db.get(Tag, tag_id)
    if tag is None:
        raise HTTPException(status_code=404, detail="Тег не найден")
    db.execute(delete(note_tags).where(note_tags.c.tag_id == tag_id))
    db.execute(delete(task_tags).where(task_tags.c.tag_id == tag_id))
    db.delete(tag)
    db.commit()
    return Response(status_code=204)
