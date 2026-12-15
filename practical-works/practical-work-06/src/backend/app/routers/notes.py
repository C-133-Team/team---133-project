"""Заметки: CRUD, фильтры, backlinks."""
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import and_, delete, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db, lower_col
from ..models import Link, Note, Tag, Task, note_tags
from ..schemas import BacklinkOut, NoteCreate, NoteOut, NoteUpdate
from ..services import apply_tags, like_pattern
from ..services.links import make_snippet, rebuild_links, rename_references

router = APIRouter(prefix="/notes", tags=["notes"])


def _get_note_or_404(db: Session, note_id: int) -> Note:
    note = db.get(Note, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Заметка не найдена")
    return note


@router.get("", response_model=list[NoteOut])
def list_notes(q: str | None = None, tag: str | None = None, folder: str | None = None,
               db: Session = Depends(get_db)):
    """Список обычных (не daily) заметок; фильтры q (title/content), tag, folder."""
    stmt = select(Note).where(Note.is_daily.is_(False))
    if q and q.strip():
        pattern = like_pattern(q.strip()).lower()
        stmt = stmt.where(or_(
            lower_col(Note.title).like(pattern, escape="\\"),
            lower_col(Note.content).like(pattern, escape="\\"),
        ))
    if tag and tag.strip():
        sub = (select(note_tags.c.note_id)
               .join(Tag, Tag.id == note_tags.c.tag_id)
               .where(lower_col(Tag.name) == tag.strip().lower()))
        stmt = stmt.where(Note.id.in_(sub))
    if folder is not None:
        stmt = stmt.where(Note.folder == folder)
    stmt = stmt.order_by(Note.updated_at.desc(), Note.id.desc())
    return db.scalars(stmt).all()


@router.post("", response_model=NoteOut, status_code=201)
def create_note(data: NoteCreate, db: Session = Depends(get_db)):
    """Создание заметки; 409, если название уже занято (без учёта регистра)."""
    if db.scalar(select(Note.id).where(lower_col(Note.title) == data.title.lower())) is not None:
        raise HTTPException(status_code=409, detail="Заметка с таким названием уже существует")
    note = Note(title=data.title, content=data.content, folder=data.folder)
    db.add(note)
    db.flush()
    apply_tags(db, note, data.tags, "note")
    rebuild_links(db, "note", note.id, note.content)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Заметка с таким названием уже существует")
    return note


@router.get("/{note_id}", response_model=NoteOut)
def get_note(note_id: int, db: Session = Depends(get_db)):
    return _get_note_or_404(db, note_id)


@router.patch("/{note_id}", response_model=NoteOut)
def update_note(note_id: int, data: NoteUpdate, db: Session = Depends(get_db)):
    """Частичное обновление; tags заменяет список целиком; ссылки пересобираются."""
    note = _get_note_or_404(db, note_id)
    fields = data.model_dump(exclude_unset=True)
    old_title = note.title
    if "title" in fields and fields["title"].lower() != note.title.lower():
        other = db.scalar(select(Note.id).where(
            lower_col(Note.title) == fields["title"].lower(), Note.id != note_id))
        if other is not None:
            raise HTTPException(status_code=409, detail="Заметка с таким названием уже существует")
    for attr in ("title", "content", "folder"):
        if attr in fields:
            setattr(note, attr, fields[attr])
    if "tags" in fields:
        apply_tags(db, note, fields["tags"], "note")
    if "content" in fields:
        rebuild_links(db, "note", note.id, note.content)
    if "title" in fields and fields["title"] != old_title:
        # ДЕФЕКТ 2: обновляем [[Старое имя]] в других заметках/задачах
        rename_references(db, old_title, note.title, skip_kind="note", skip_id=note.id)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Заметка с таким названием уже существует")
    return note


@router.delete("/{note_id}", status_code=204)
def delete_note(note_id: int, db: Session = Depends(get_db)):
    note = _get_note_or_404(db, note_id)
    db.execute(delete(Link).where(or_(
        and_(Link.source_type == "note", Link.source_id == note_id),
        and_(Link.target_type == "note", Link.target_id == note_id),
    )))
    db.delete(note)
    db.commit()
    return Response(status_code=204)


@router.get("/{note_id}/backlinks", response_model=list[BacklinkOut])
def note_backlinks(note_id: int, db: Session = Depends(get_db)):
    """Кто ссылается на заметку: [{kind, id, title, snippet}]."""
    note = _get_note_or_404(db, note_id)
    rows = db.scalars(
        select(Link).where(Link.target_type == "note", Link.target_id == note_id)
        .order_by(Link.created_at.desc())
    ).all()
    result = []
    for link in rows:
        if link.source_type == "note":
            source = db.get(Note, link.source_id)
            if source is None:
                continue
            kind, source_id, title, content = "note", source.id, source.title, source.content
        else:
            source = db.get(Task, link.source_id)
            if source is None:
                continue
            kind, source_id, title, content = "task", source.id, source.title, source.description
        result.append(BacklinkOut(kind=kind, id=source_id, title=title,
                                  snippet=make_snippet(content, note.title)))
    return result
