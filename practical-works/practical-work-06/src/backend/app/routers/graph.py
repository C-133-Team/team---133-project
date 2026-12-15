"""Граф связей: узлы (не-daily заметки + задачи) и рёбра из links."""
from collections import Counter

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Link, Note, Task
from ..schemas import GraphOut

router = APIRouter(prefix="/graph", tags=["graph"])


@router.get("", response_model=GraphOut)
def graph(db: Session = Depends(get_db)):
    notes = db.scalars(select(Note).where(Note.is_daily.is_(False)).order_by(Note.id)).all()
    tasks = db.scalars(select(Task).order_by(Task.id)).all()
    links = db.scalars(select(Link)).all()

    # вес узла = число рёбер, в которых он участвует
    degrees: Counter[str] = Counter()
    for link in links:
        degrees[f"{link.source_type}:{link.source_id}"] += 1
        degrees[f"{link.target_type}:{link.target_id}"] += 1

    nodes = [
        {"id": f"note:{note.id}", "kind": "note", "title": note.title,
         "weight": degrees.get(f"note:{note.id}", 0)}
        for note in notes
    ] + [
        {"id": f"task:{task.id}", "kind": "task", "title": task.title,
         "weight": degrees.get(f"task:{task.id}", 0)}
        for task in tasks
    ]
    edges = [{"source": f"{link.source_type}:{link.source_id}",
              "target": f"{link.target_type}:{link.target_id}"} for link in links]
    return {"nodes": nodes, "links": edges}
