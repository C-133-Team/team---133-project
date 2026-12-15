"""Поиск по заметкам и задачам (LIKE nocase, до 20 в каждом списке)."""
from fastapi import APIRouter, Depends
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db, lower_col
from ..models import Note, Tag, Task, note_tags, task_tags
from ..schemas import SearchOut
from ..services import like_pattern

router = APIRouter(prefix="/search", tags=["search"])


@router.get("", response_model=SearchOut)
def search(q: str = "", db: Session = Depends(get_db)):
    """Поиск по title/content/description и именам тегов."""
    q = q.strip()
    if not q:
        return {"notes": [], "tasks": []}
    pattern = like_pattern(q).lower()

    note_tag_sub = (select(note_tags.c.note_id)
                    .join(Tag, Tag.id == note_tags.c.tag_id)
                    .where(lower_col(Tag.name).like(pattern, escape="\\")))
    notes = db.scalars(
        select(Note).where(or_(
            lower_col(Note.title).like(pattern, escape="\\"),
            lower_col(Note.content).like(pattern, escape="\\"),
            Note.id.in_(note_tag_sub),
        )).order_by(Note.updated_at.desc(), Note.id.desc()).limit(20)
    ).all()

    task_tag_sub = (select(task_tags.c.task_id)
                    .join(Tag, Tag.id == task_tags.c.tag_id)
                    .where(lower_col(Tag.name).like(pattern, escape="\\")))
    tasks = db.scalars(
        select(Task).where(or_(
            lower_col(Task.title).like(pattern, escape="\\"),
            lower_col(Task.description).like(pattern, escape="\\"),
            Task.id.in_(task_tag_sub),
        )).order_by(Task.priority_score.desc(), Task.id.asc()).limit(20)
    ).all()
    return {"notes": notes, "tasks": tasks}
