"""Задачи: CRUD, complete/reopen/postpone, логи событий."""
import json
from datetime import date as date_type
from datetime import datetime

from fastapi import APIRouter, Body, Depends, HTTPException, Response
from sqlalchemy import and_, delete, or_, select
from sqlalchemy.orm import Session

from ..database import get_db, get_today, lower_col
from ..models import Link, Tag, Task, TaskLog, task_tags
from ..schemas import PostponeIn, TaskCreate, TaskLogOut, TaskOut, TaskUpdate, iso_dt
from ..services import add_log, apply_tags, like_pattern
from ..services.links import rebuild_links, rename_references
from ..services.priority import recompute_for

router = APIRouter(prefix="/tasks", tags=["tasks"])


def _get_task_or_404(db: Session, task_id: int) -> Task:
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Задача не найдена")
    return task


def _parse_date(value: str) -> date_type:
    try:
        return date_type.fromisoformat(value)
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Некорректная дата: {value}")


@router.get("", response_model=list[TaskOut])
def list_tasks(status: str = "all", date: str | None = None, due_before: str | None = None,
               q: str | None = None, tag: str | None = None, db: Session = Depends(get_db)):
    """Список задач; фильтры status (todo|done|all), date, due_before, q, tag."""
    if status not in ("todo", "done", "all"):
        raise HTTPException(status_code=422, detail="status должен быть одним из: todo, done, all")
    stmt = select(Task)
    if status == "todo":
        stmt = stmt.where(Task.status == "todo")
    elif status == "done":
        stmt = stmt.where(Task.status == "done")
    if date:
        stmt = stmt.where(Task.planned_date == _parse_date(date))
    if due_before:
        stmt = stmt.where(Task.due_date <= _parse_date(due_before))
    if q and q.strip():
        pattern = like_pattern(q.strip()).lower()
        tag_sub = (select(task_tags.c.task_id)
                   .join(Tag, Tag.id == task_tags.c.tag_id)
                   .where(lower_col(Tag.name).like(pattern, escape="\\")))
        stmt = stmt.where(or_(
            lower_col(Task.title).like(pattern, escape="\\"),
            lower_col(Task.description).like(pattern, escape="\\"),
            Task.id.in_(tag_sub),
        ))
    if tag and tag.strip():
        tag_sub = (select(task_tags.c.task_id)
                   .join(Tag, Tag.id == task_tags.c.tag_id)
                   .where(lower_col(Tag.name) == tag.strip().lower()))
        stmt = stmt.where(Task.id.in_(tag_sub))
    stmt = stmt.order_by(Task.priority_score.desc(), Task.due_date.is_(None),
                         Task.due_date.asc(), Task.id.asc())
    return db.scalars(stmt).all()


@router.post("", response_model=TaskOut, status_code=201)
def create_task(data: TaskCreate, db: Session = Depends(get_db),
                today: date_type = Depends(get_today)):
    """Создание задачи; priority_score пересчитывается, событие created в лог."""
    task = Task(
        title=data.title, description=data.description,
        planned_date=data.planned_date, due_date=data.due_date,
        estimate_minutes=data.estimate_minutes, priority=data.priority,
        energy_demand=data.energy_demand,
    )
    db.add(task)
    db.flush()
    apply_tags(db, task, data.tags, "task")
    task.priority_score = recompute_for(task, today=today)
    rebuild_links(db, "task", task.id, task.description)
    add_log(db, task, "created", {})
    db.commit()
    return task


@router.get("/{task_id}", response_model=TaskOut)
def get_task(task_id: int, db: Session = Depends(get_db)):
    return _get_task_or_404(db, task_id)


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(task_id: int, data: TaskUpdate, db: Session = Depends(get_db),
                today: date_type = Depends(get_today)):
    """Частичное обновление полей задачи; tags заменяет список; score пересчитывается."""
    task = _get_task_or_404(db, task_id)
    fields = data.model_dump(exclude_unset=True)
    old_title = task.title
    changed = {}
    for attr in ("title", "description", "planned_date", "due_date",
                 "estimate_minutes", "priority", "energy_demand"):
        if attr in fields:
            old = getattr(task, attr)
            new = fields[attr]
            if old != new:
                changed[attr] = new.isoformat() if isinstance(new, date_type) else new
            setattr(task, attr, new)
    if "tags" in fields:
        apply_tags(db, task, fields["tags"], "task")
    if "description" in fields:
        rebuild_links(db, "task", task.id, task.description)
    if "title" in fields and fields["title"] != old_title:
        # ДЕФЕКТ 2: обновляем [[Старое имя]] в заметках и описаниях других задач
        rename_references(db, old_title, task.title, skip_kind="task", skip_id=task.id)
    task.priority_score = recompute_for(task, today=today)
    if changed:
        add_log(db, task, "edited", {"changed": changed})
    db.commit()
    return task


@router.delete("/{task_id}", status_code=204)
def delete_task(task_id: int, db: Session = Depends(get_db)):
    task = _get_task_or_404(db, task_id)
    db.execute(delete(Link).where(or_(
        and_(Link.source_type == "task", Link.source_id == task_id),
        and_(Link.target_type == "task", Link.target_id == task_id),
    )))
    db.delete(task)  # логи удаляются ORM-cascade
    db.commit()
    return Response(status_code=204)


@router.post("/{task_id}/complete", response_model=TaskOut)
def complete_task(task_id: int, body: dict = Body(default={}), db: Session = Depends(get_db),
                  today: date_type = Depends(get_today)):
    """Завершение: status=done, completed_at=now, событие completed."""
    task = _get_task_or_404(db, task_id)
    if task.status != "done":
        task.status = "done"
        task.completed_at = datetime.now()
        add_log(db, task, "completed", {})
    task.priority_score = recompute_for(task, today=today)
    db.commit()
    return task


@router.post("/{task_id}/reopen", response_model=TaskOut)
def reopen_task(task_id: int, body: dict = Body(default={}), db: Session = Depends(get_db),
                today: date_type = Depends(get_today)):
    """Возврат в работу: status=todo, completed_at=null, событие reopened."""
    task = _get_task_or_404(db, task_id)
    if task.status != "todo":
        task.status = "todo"
        task.completed_at = None
        add_log(db, task, "reopened", {})
    task.priority_score = recompute_for(task, today=today)
    db.commit()
    return task


@router.post("/{task_id}/postpone", response_model=TaskOut)
def postpone_task(task_id: int, data: PostponeIn, db: Session = Depends(get_db),
                  today: date_type = Depends(get_today)):
    """FR-1/FR-2: перенос с обязательной причиной, лог postponed, пересчёт score."""
    task = _get_task_or_404(db, task_id)
    # ДЕФЕКТ 5: перенос в прошлое запрещён
    if data.new_date < today:
        raise HTTPException(status_code=422, detail="Нельзя перенести задачу в прошлое")
    from_date = task.planned_date.isoformat() if task.planned_date else None
    task.planned_date = data.new_date
    task.postpone_count = (task.postpone_count or 0) + 1
    task.last_postpone_reason = data.reason
    add_log(db, task, "postponed", {
        "reason": data.reason,
        "from_date": from_date,
        "to_date": data.new_date.isoformat(),
    })
    task.priority_score = recompute_for(task, today=today)
    db.commit()
    return task


@router.get("/{task_id}/logs", response_model=list[TaskLogOut])
def task_logs(task_id: int, db: Session = Depends(get_db)):
    """Лог событий задачи: created/edited/completed/reopened/postponed."""
    _get_task_or_404(db, task_id)
    logs = db.scalars(
        select(TaskLog).where(TaskLog.task_id == task_id)
        .order_by(TaskLog.at.asc(), TaskLog.id.asc())
    ).all()
    return [TaskLogOut(event=log.event, at=iso_dt(log.at),
                       payload=json.loads(log.payload or "{}")) for log in logs]
