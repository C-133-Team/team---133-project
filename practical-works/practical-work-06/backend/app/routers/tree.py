"""Дерево: папки заметок и срезы задач (сегодня/предстоящие/бэклог/выполненные)."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db, get_today, lower_col
from ..models import Note, Task
from ..schemas import TreeOut

router = APIRouter(prefix="/tree", tags=["tree"])


def build_folder_tree(paths) -> list[dict]:
    """Вложенная структура папок из путей вида 'проекты/работа'."""
    root: dict = {}
    for path in paths:
        parts = [part for part in path.split("/") if part]
        node = root
        for part in parts:
            node = node.setdefault(part, {})

    def to_list(node: dict) -> list[dict]:
        return [{"name": name, "children": to_list(children)}
                for name, children in sorted(node.items(), key=lambda kv: kv[0].lower())]

    return to_list(root)


@router.get("", response_model=TreeOut)
def tree(db: Session = Depends(get_db), today: date = Depends(get_today)):
    notes = db.scalars(
        select(Note).where(Note.is_daily.is_(False)).order_by(lower_col(Note.title), Note.id)
    ).all()
    folders = build_folder_tree([note.folder for note in notes if note.folder])

    today_tasks = db.scalars(
        select(Task).where(Task.status == "todo", Task.planned_date == today)
        .order_by(Task.priority_score.desc(), Task.id)
    ).all()
    upcoming = db.scalars(
        select(Task).where(Task.status == "todo", Task.planned_date > today,
                           Task.planned_date <= today + timedelta(days=14))
        .order_by(Task.planned_date.asc(), Task.priority_score.desc(), Task.id)
    ).all()
    backlog = db.scalars(
        select(Task).where(Task.status == "todo", Task.planned_date.is_(None))
        .order_by(Task.priority_score.desc(), Task.id)
    ).all()
    done = db.scalars(
        select(Task).where(Task.completed_at.isnot(None))
        .order_by(Task.completed_at.desc(), Task.id.desc()).limit(10)
    ).all()

    return {
        "folders": folders,
        "notes": [{"id": note.id, "title": note.title, "folder": note.folder} for note in notes],
        "today": today_tasks,
        "upcoming": upcoming,
        "backlog": backlog,
        "done": done,
    }
