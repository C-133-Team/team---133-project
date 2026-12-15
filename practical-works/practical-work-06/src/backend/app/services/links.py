"""Сервис двунаправленных ссылок [[Название]] / [[Название|алиас]]."""
import re

from sqlalchemy import select

from ..database import lower_col
from ..models import Link, Note, Task

# Парсер вики-ссылок из спецификации: /[[([^\]|#]+)(?:[|#][^\]]*)?]]/g
_LINK_RE = re.compile(r"\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]")


def parse_wikilinks(content: str) -> set[str]:
    """Возвращает множество названий целей из контента."""
    if not content:
        return set()
    return {match.group(1).strip() for match in _LINK_RE.finditer(content) if match.group(1).strip()}


def resolve_target(db, title: str) -> tuple[str, int] | None:
    """Резолв названия: сначала заметки (nocase), затем задачи."""
    note_id = db.scalar(select(Note.id).where(lower_col(Note.title) == title.lower()))
    if note_id is not None:
        return ("note", note_id)
    task_id = db.scalar(select(Task.id).where(lower_col(Task.title) == title.lower()))
    if task_id is not None:
        return ("task", task_id)
    return None


def rebuild_links(db, source_type: str, source_id: int, content: str) -> None:
    """Пересобирает ссылки источника: создаёт недостающие, удаляет устаревшие.

    Само-ссылки не создаются. Вызывается при каждом сохранении контента.
    """
    desired: set[tuple[str, int]] = set()
    for title in parse_wikilinks(content):
        target = resolve_target(db, title)
        if target is None:
            continue
        if target[0] == source_type and target[1] == source_id:
            continue  # само-ссылки запрещены
        desired.add(target)

    existing = db.scalars(
        select(Link).where(Link.source_type == source_type, Link.source_id == source_id)
    ).all()
    existing_set = {(link.target_type, link.target_id) for link in existing}

    for target in desired - existing_set:
        db.add(Link(source_type=source_type, source_id=source_id,
                    target_type=target[0], target_id=target[1]))
    for link in existing:
        if (link.target_type, link.target_id) not in desired:
            db.delete(link)


def rename_references(db, old_title: str, new_title: str, *, skip_kind: str, skip_id: int) -> int:
    r"""Заменяет вики-ссылки [[old_title]] на [[new_title]] по всему графу.

    Затрагиваются контенты всех остальных заметок и описания всех задач
    (объект skip_kind/skip_id пропускается — это сама переименованная сущность).
    Матч по regex \[\[ + re.escape(old_title) + (?=[\]|#]) с IGNORECASE —
    заменяется только открывающая часть [[old (закрывающие ]] / |алиас / #...
    сохраняются). Для каждого изменённого объекта пересобираются ссылки.
    Возвращает число изменённых объектов.
    """
    pattern = re.compile(r"\[\[" + re.escape(old_title) + r"(?=[\]|#])", re.IGNORECASE)
    replacement = f"[[{new_title}"
    db.flush()  # новый title должен быть виден запросам resolve_target
    changed = 0
    for note in db.scalars(select(Note)).all():
        if skip_kind == "note" and note.id == skip_id:
            continue
        new_content, count = pattern.subn(replacement, note.content)
        if count:
            note.content = new_content
            rebuild_links(db, "note", note.id, note.content)
            changed += 1
    for task in db.scalars(select(Task)).all():
        if skip_kind == "task" and task.id == skip_id:
            continue
        new_description, count = pattern.subn(replacement, task.description)
        if count:
            task.description = new_description
            rebuild_links(db, "task", task.id, task.description)
            changed += 1
    return changed


def make_snippet(content: str, title: str) -> str:
    """Фрагмент текста вокруг упоминания заметки (для backlinks)."""
    if not content:
        return ""
    position = content.lower().find(title.lower())
    if position == -1:
        return content[:80]
    start = max(0, position - 40)
    end = min(len(content), position + len(title) + 40)
    return content[start:end].replace("\n", " ")
