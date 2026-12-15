"""Сводная статистика для дашборда."""
import json

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Link, Note, Tag, Task, TaskLog
from ..schemas import StatsOut

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("", response_model=StatsOut)
def stats(db: Session = Depends(get_db)):
    reason_counts: dict[str, int] = {}
    for payload in db.scalars(select(TaskLog.payload).where(TaskLog.event == "postponed")):
        try:
            reason = json.loads(payload).get("reason")
        except (TypeError, ValueError):
            continue
        if reason:
            reason_counts[reason] = reason_counts.get(reason, 0) + 1
    reasons = sorted(reason_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return {
        "notes": db.scalar(select(func.count()).select_from(Note)),
        "tasks_todo": db.scalar(select(func.count()).select_from(Task).where(Task.status == "todo")),
        "tasks_done": db.scalar(select(func.count()).select_from(Task).where(Task.status == "done")),
        "tags": db.scalar(select(func.count()).select_from(Tag)),
        "links": db.scalar(select(func.count()).select_from(Link)),
        "postpone_reasons": [{"reason": reason, "count": count} for reason, count in reasons],
    }
