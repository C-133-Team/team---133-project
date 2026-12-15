"""Сервисный слой: общие хелперы (теги, логи задач, LIKE-шаблоны)."""
import json
from datetime import datetime

from sqlalchemy import select

from ..database import lower_col
from ..models import Tag, TaskLog


def apply_tags(db, obj, names, kind: str) -> None:
    """Заменяет теги объекта (kind: 'note'|'task') списком имён; недостающие теги создаются.

    Повторяющиеся имена и пустые строки отбрасываются.
    """
    cleaned = list(dict.fromkeys(name.strip() for name in (names or []) if name and name.strip()))
    tag_objs = []
    for name in cleaned:
        tag = db.scalar(select(Tag).where(lower_col(Tag.name) == name.lower()))
        if tag is None:
            tag = Tag(name=name)
            db.add(tag)
            db.flush()
        tag_objs.append(tag)
    obj.tags = tag_objs


def add_log(db, task, event: str, payload: dict | None = None, at: datetime | None = None) -> TaskLog:
    """Добавляет событие в лог задачи (payload сериализуется в JSON-строку)."""
    log = TaskLog(
        task_id=task.id,
        event=event,
        at=at or datetime.now(),
        payload=json.dumps(payload or {}, ensure_ascii=False),
    )
    db.add(log)
    return log


def like_pattern(query: str) -> str:
    """Экранирует wildcard-символы LIKE и оборачивает запрос в %...%."""
    escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
