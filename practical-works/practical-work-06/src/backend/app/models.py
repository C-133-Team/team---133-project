"""Модели SQLAlchemy: заметки, задачи, теги, ссылки, логи задач."""
from datetime import date, datetime

from sqlalchemy import (Boolean, Column, Date, DateTime, Float, ForeignKey,
                        Index, Integer, JSON, String, Table, Text,
                        UniqueConstraint, func, text)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def _now() -> datetime:
    """Локальное время сервера без таймзоны."""
    return datetime.now()


note_tags = Table(
    "note_tags",
    Base.metadata,
    Column("note_id", ForeignKey("notes.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True),
)

task_tags = Table(
    "task_tags",
    Base.metadata,
    Column("task_id", ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True),
)


class Note(Base):
    __tablename__ = "notes"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")
    folder: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_daily: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    daily_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_now, onupdate=_now, server_default=func.now())

    tags: Mapped[list["Tag"]] = relationship(secondary=note_tags, lazy="selectin")

    __table_args__ = (
        Index("ix_notes_title_lower", func.lower(text("title")), unique=True),
        Index("ix_notes_daily_date", "daily_date"),
    )


class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="todo")
    planned_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    estimate_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    energy_demand: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    priority_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    postpone_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_postpone_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_now, onupdate=_now, server_default=func.now())

    tags: Mapped[list["Tag"]] = relationship(secondary=task_tags, lazy="selectin")
    logs: Mapped[list["TaskLog"]] = relationship(back_populates="task", cascade="all, delete-orphan", lazy="selectin")

    __table_args__ = (
        Index("ix_tasks_status", "status"),
        Index("ix_tasks_planned_date", "planned_date"),
    )


class Tag(Base):
    __tablename__ = "tags"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False)

    __table_args__ = (
        Index("ix_tags_name_lower", func.lower(text("name")), unique=True),
    )


class Link(Base):
    """Ссылка [[...]] между заметками и задачами (направленная, без само-ссылок)."""
    __tablename__ = "links"

    id: Mapped[int] = mapped_column(primary_key=True)
    source_type: Mapped[str] = mapped_column(String(8), nullable=False)
    source_id: Mapped[int] = mapped_column(Integer, nullable=False)
    target_type: Mapped[str] = mapped_column(String(8), nullable=False)
    target_id: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_now, server_default=func.now())

    __table_args__ = (
        UniqueConstraint("source_type", "source_id", "target_type", "target_id", name="uq_links_pair"),
        Index("ix_links_source", "source_type", "source_id"),
        Index("ix_links_target", "target_type", "target_id"),
    )


class TaskLog(Base):
    __tablename__ = "task_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False)
    event: Mapped[str] = mapped_column(String(32), nullable=False)
    at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_now, server_default=func.now())
    payload: Mapped[str] = mapped_column(Text, nullable=False, default="{}", server_default=text("'{}'"))

    task: Mapped[Task] = relationship(back_populates="logs")

    __table_args__ = (Index("ix_task_logs_task", "task_id"),)


class TaskTemplate(Base):
    """Шаблон задачи (FR-7): заготовка для быстрого создания похожих задач."""
    __tablename__ = "task_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    estimate_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    energy_demand: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    tags: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=_now, onupdate=_now, server_default=func.now())

    __table_args__ = (
        Index("ix_task_templates_title_lower", func.lower(text("title")), unique=True),
    )
