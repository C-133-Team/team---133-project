"""Шаблоны задач (FR-7): CRUD и применение шаблона в новую задачу."""
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db, get_today, lower_col
from ..models import Task, TaskTemplate
from ..schemas import (TaskOut, TaskTemplateCreate, TaskTemplateOut,
                       TaskTemplateUpdate, TemplateApplyIn)
from ..services import add_log, apply_tags
from ..services.links import rebuild_links
from ..services.priority import recompute_for

router = APIRouter(prefix="/templates", tags=["templates"])


def _get_or_404(db: Session, template_id: int) -> TaskTemplate:
    obj = db.get(TaskTemplate, template_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="Шаблон не найден")
    return obj


@router.get("", response_model=list[TaskTemplateOut])
def list_templates(db: Session = Depends(get_db)):
    """Список шаблонов, сортировка по названию без учёта регистра."""
    return db.scalars(
        select(TaskTemplate).order_by(lower_col(TaskTemplate.title).asc(), TaskTemplate.id.asc())
    ).all()


@router.post("", response_model=TaskTemplateOut, status_code=201)
def create_template(data: TaskTemplateCreate, db: Session = Depends(get_db)):
    """Создание шаблона; 409, если название занято (nocase)."""
    if db.scalar(select(TaskTemplate.id).where(
            lower_col(TaskTemplate.title) == data.title.lower())) is not None:
        raise HTTPException(status_code=409, detail="Шаблон с таким названием уже существует")
    obj = TaskTemplate(
        title=data.title,
        description=data.description,
        estimate_minutes=data.estimate_minutes,
        priority=data.priority,
        energy_demand=data.energy_demand,
        tags=data.tags,
    )
    db.add(obj)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Шаблон с таким названием уже существует")
    return obj


@router.get("/{template_id}", response_model=TaskTemplateOut)
def get_template(template_id: int, db: Session = Depends(get_db)):
    return _get_or_404(db, template_id)


@router.patch("/{template_id}", response_model=TaskTemplateOut)
def update_template(template_id: int, data: TaskTemplateUpdate, db: Session = Depends(get_db)):
    """Частичное обновление шаблона; tags заменяет список целиком."""
    obj = _get_or_404(db, template_id)
    fields = data.model_dump(exclude_unset=True)
    if "title" in fields and fields["title"].lower() != obj.title.lower():
        other = db.scalar(select(TaskTemplate.id).where(
            lower_col(TaskTemplate.title) == fields["title"].lower(),
            TaskTemplate.id != template_id))
        if other is not None:
            raise HTTPException(status_code=409, detail="Шаблон с таким названием уже существует")
    for attr in ("title", "description", "estimate_minutes", "priority",
                 "energy_demand", "tags"):
        if attr in fields:
            setattr(obj, attr, fields[attr])
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Шаблон с таким названием уже существует")
    return obj


@router.delete("/{template_id}", status_code=204)
def delete_template(template_id: int, db: Session = Depends(get_db)):
    obj = _get_or_404(db, template_id)
    db.delete(obj)
    db.commit()
    return Response(status_code=204)


@router.post("/{template_id}/apply", response_model=TaskOut, status_code=201)
def apply_template(template_id: int, data: TemplateApplyIn, db: Session = Depends(get_db),
                   today: date_type = Depends(get_today)):
    """Создаёт задачу из шаблона: поля, теги, лог created, ссылки и priority_score."""
    obj = _get_or_404(db, template_id)
    task = Task(
        title=obj.title,
        description=obj.description or "",
        planned_date=data.planned_date,
        estimate_minutes=obj.estimate_minutes,
        priority=obj.priority,
        energy_demand=obj.energy_demand,
    )
    db.add(task)
    db.flush()
    apply_tags(db, task, obj.tags or [], "task")
    task.priority_score = recompute_for(task, today=today)
    rebuild_links(db, "task", task.id, task.description)
    add_log(db, task, "created", {})
    db.commit()
    return task
