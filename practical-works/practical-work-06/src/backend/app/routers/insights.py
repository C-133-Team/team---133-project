"""Эвристики подсказок (FR-7): GET /insights/task-defaults."""
from statistics import StatisticsError, mode

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db, lower_col
from ..models import Tag, Task, task_tags
from ..schemas import InsightsOut

router = APIRouter(prefix="/insights", tags=["insights"])


def _mode(values: list[int]) -> int | None:
    """Мода списка; при нескольких модах — детерминированно наименьшая."""
    if not values:
        return None
    try:
        return mode(values)
    except StatisticsError:
        counts: dict[int, int] = {}
        for value in values:
            counts[value] = counts.get(value, 0) + 1
        best = max(counts.values())
        return min(v for v, c in counts.items() if c == best)


@router.get("/task-defaults", response_model=InsightsOut)
def task_defaults(title: str | None = None, tags: str | None = None,
                  db: Session = Depends(get_db)):
    """Подсказки полей по умолчанию для новой задачи.

    Учитываются ВСЕ задачи (и todo, и done): история завершённых задач
    полезнее для оценки длительности/приоритета, чем только открытые.
    (а) если title задан и есть задачи с таким названием (nocase) — берём
        поля самой свежей по updated_at, sample_size = число совпадений;
    (б) иначе если tags заданы (через запятую) — задачи хотя бы с одним из
        тегов: estimate_minutes = среднее непустых (округлённо), priority и
        energy_demand = мода; matched = sample_size > 0;
    (в) иначе — все поля null, sample_size = 0, matched = False.
    """
    title = (title or "").strip()
    tag_names = [t.strip().lower() for t in (tags or "").split(",") if t.strip()]

    if title:
        rows = db.scalars(
            select(Task).where(lower_col(Task.title) == title.lower())
            .order_by(Task.updated_at.desc(), Task.id.desc())
        ).all()
        if rows:
            latest = rows[0]
            return InsightsOut(
                estimate_minutes=latest.estimate_minutes,
                priority=latest.priority,
                energy_demand=latest.energy_demand,
                sample_size=len(rows),
                matched=True,
            )

    if tag_names:
        tag_sub = (select(task_tags.c.task_id)
                   .join(Tag, Tag.id == task_tags.c.tag_id)
                   .where(lower_col(Tag.name).in_(tag_names)))
        rows = db.scalars(select(Task).where(Task.id.in_(tag_sub))).all()
        if rows:
            estimates = [t.estimate_minutes for t in rows if t.estimate_minutes is not None]
            return InsightsOut(
                estimate_minutes=round(sum(estimates) / len(estimates)) if estimates else None,
                priority=_mode([t.priority for t in rows]),
                energy_demand=_mode([t.energy_demand for t in rows]),
                sample_size=len(rows),
                matched=True,
            )

    return InsightsOut(estimate_minutes=None, priority=None, energy_demand=None,
                       sample_size=0, matched=False)
