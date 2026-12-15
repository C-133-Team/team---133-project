"""Pydantic-схемы: входные данные и выходные модели контракта API v0.1.0."""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator


def iso_dt(value: datetime | None) -> str | None:
    """ISO 8601 без таймзоны (локальное время сервера)."""
    if value is None:
        return None
    if value.tzinfo is not None:
        value = value.astimezone().replace(tzinfo=None)
    return value.isoformat()


def _strip_required(value: str) -> str:
    value = (value or "").strip()
    if not value:
        raise ValueError("поле не может быть пустым")
    return value


def _clean_tags(value: list[str]) -> list[str]:
    return [tag.strip() for tag in value if tag and tag.strip()]


def _tags_to_names(value):
    """Конвертация ORM-объектов Tag -> строки имён."""
    return [getattr(tag, "name", tag) for tag in (value or [])]


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    content: str
    folder: str | None = None
    is_daily: bool = False
    daily_date: date | None = None
    created_at: datetime
    updated_at: datetime
    tags: list[str] = []

    @field_validator("tags", mode="before")
    @classmethod
    def _tags(cls, v):
        return _tags_to_names(v)

    @field_serializer("daily_date", check_fields=False)
    def _ser_date(self, v):
        return v.isoformat() if v else None

    @field_serializer("created_at", "updated_at", check_fields=False)
    def _ser_dt(self, v):
        return iso_dt(v)


class NoteCreate(BaseModel):
    title: str
    content: str = ""
    folder: str | None = None
    tags: list[str] = []

    @field_validator("title")
    @classmethod
    def _title(cls, v):
        return _strip_required(v)

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return _clean_tags(v)


class NoteUpdate(BaseModel):
    title: str | None = None
    content: str | None = None
    folder: str | None = None
    tags: list[str] | None = None

    @field_validator("title")
    @classmethod
    def _title(cls, v):
        return _strip_required(v) if v is not None else v

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return _clean_tags(v) if v is not None else v


class DailyPut(BaseModel):
    content: str | None = None
    tags: list[str] | None = None

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return _clean_tags(v) if v is not None else v


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    description: str
    status: str
    planned_date: date | None = None
    due_date: date | None = None
    estimate_minutes: int | None = None
    priority: int
    energy_demand: int
    priority_score: float
    postpone_count: int
    last_postpone_reason: str | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    tags: list[str] = []

    @field_validator("tags", mode="before")
    @classmethod
    def _tags(cls, v):
        return _tags_to_names(v)

    @field_serializer("planned_date", "due_date", check_fields=False)
    def _ser_date(self, v):
        return v.isoformat() if v else None

    @field_serializer("completed_at", "created_at", "updated_at", check_fields=False)
    def _ser_dt(self, v):
        return iso_dt(v)


class TaskCreate(BaseModel):
    title: str
    description: str = ""
    planned_date: date | None = None
    due_date: date | None = None
    estimate_minutes: int | None = Field(None, ge=0)
    priority: int = Field(3, ge=1, le=5)
    energy_demand: int = Field(3, ge=1, le=5)
    tags: list[str] = []

    @field_validator("title")
    @classmethod
    def _title(cls, v):
        return _strip_required(v)

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return _clean_tags(v)


class TaskUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    planned_date: date | None = None
    due_date: date | None = None
    estimate_minutes: int | None = Field(None, ge=0)
    priority: int | None = Field(None, ge=1, le=5)
    energy_demand: int | None = Field(None, ge=1, le=5)
    tags: list[str] | None = None

    @field_validator("title")
    @classmethod
    def _title(cls, v):
        return _strip_required(v) if v is not None else v

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return _clean_tags(v) if v is not None else v


class PostponeIn(BaseModel):
    new_date: date
    reason: str

    @field_validator("reason")
    @classmethod
    def _reason(cls, v):
        return _strip_required(v)


class TagCreate(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def _name(cls, v):
        return _strip_required(v)


class TagOut(BaseModel):
    id: int
    name: str
    note_count: int
    task_count: int


class TaskLogOut(BaseModel):
    event: str
    at: str
    payload: dict


class BacklinkOut(BaseModel):
    kind: str
    id: int
    title: str
    snippet: str


class GraphNode(BaseModel):
    id: str
    kind: str
    title: str
    weight: int


class GraphLink(BaseModel):
    source: str
    target: str


class GraphOut(BaseModel):
    nodes: list[GraphNode]
    links: list[GraphLink]


class TreeFolder(BaseModel):
    name: str
    children: list["TreeFolder"] = []


class TreeNote(BaseModel):
    id: int
    title: str
    folder: str | None = None


class TreeOut(BaseModel):
    folders: list[TreeFolder]
    notes: list[TreeNote]
    today: list[TaskOut]
    upcoming: list[TaskOut]
    backlog: list[TaskOut]
    done: list[TaskOut]


class EnergyBucket(BaseModel):
    hour: int
    score: float
    completions: int
    minutes: int


class EnergyInterval(BaseModel):
    start: int
    end: int
    score: float


class EnergyProfileOut(BaseModel):
    days: int
    sample_size: int
    has_data: bool
    buckets: list[EnergyBucket]
    peak: EnergyInterval | None
    valley: EnergyInterval | None


class ScheduleItem(BaseModel):
    task: TaskOut
    suggested_start_hour: int | None
    source: str


class EnergyScheduleOut(BaseModel):
    date: str
    has_data: bool
    items: list[ScheduleItem]


class PostponeReasonCount(BaseModel):
    reason: str
    count: int


class StatsOut(BaseModel):
    notes: int
    tasks_todo: int
    tasks_done: int
    tags: int
    links: int
    postpone_reasons: list[PostponeReasonCount]


class SearchOut(BaseModel):
    notes: list[NoteOut]
    tasks: list[TaskOut]


class HealthOut(BaseModel):
    status: str
    version: str


class SeedOut(BaseModel):
    seeded: bool
    counts: dict


class TaskTemplateCreate(BaseModel):
    title: str
    description: str = ""
    estimate_minutes: int | None = Field(None, ge=0)
    priority: int = Field(3, ge=1, le=5)
    energy_demand: int = Field(3, ge=1, le=5)
    tags: list[str] = []

    @field_validator("title")
    @classmethod
    def _title(cls, v):
        return _strip_required(v)

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return _clean_tags(v)


class TaskTemplateUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    estimate_minutes: int | None = Field(None, ge=0)
    priority: int | None = Field(None, ge=1, le=5)
    energy_demand: int | None = Field(None, ge=1, le=5)
    tags: list[str] | None = None

    @field_validator("title")
    @classmethod
    def _title(cls, v):
        return _strip_required(v) if v is not None else v

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return _clean_tags(v) if v is not None else v


class TaskTemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    description: str
    estimate_minutes: int | None = None
    priority: int
    energy_demand: int
    tags: list[str] = []
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at", check_fields=False)
    def _ser_dt(self, v):
        return iso_dt(v)


class TemplateApplyIn(BaseModel):
    planned_date: date | None = None


class InsightsOut(BaseModel):
    estimate_minutes: int | None
    priority: int | None
    energy_demand: int | None
    sample_size: int
    matched: bool


TreeFolder.model_rebuild()
