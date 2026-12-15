"""Демо-данные для POST /api/dev/seed. Вызов идемпотентен (маркерная заметка)."""
from datetime import date, datetime, time, timedelta

from sqlalchemy import func, select

from ..database import lower_col
from ..models import Link, Note, Tag, Task, TaskLog
from . import add_log
from .links import rebuild_links
from .priority import recompute_for

MARKER_TITLE = "tempo: обзор"


def _counts(db) -> dict:
    return {
        "notes": db.scalar(select(func.count()).select_from(Note)),
        "daily": db.scalar(select(func.count()).select_from(Note).where(Note.is_daily.is_(True))),
        "tasks": db.scalar(select(func.count()).select_from(Task)),
        "tags": db.scalar(select(func.count()).select_from(Tag)),
        "links": db.scalar(select(func.count()).select_from(Link)),
        "logs": db.scalar(select(func.count()).select_from(TaskLog)),
    }


def run_seed(db) -> dict:
    """Наполняет БД демо-данными; повторный вызов не дублирует данные."""
    if db.scalar(select(Note.id).where(lower_col(Note.title) == MARKER_TITLE)) is not None:
        return _counts(db)

    today = date.today()

    tags = {}
    for name in ["работа", "личное", "идеи", "чтение", "важное", "жду"]:
        tag = Tag(name=name)
        db.add(tag)
        db.flush()
        tags[name] = tag

    def days_ago(n: int, hour: int, minute: int = 0) -> datetime:
        return datetime.combine(today - timedelta(days=n), time(hour, minute))

    def task(title, *, status="todo", planned=None, due=None, est=None,
             priority=3, energy=3, completed=None, task_tags=(), description="",
             postpones=(), last_reason=None) -> Task:
        t = Task(
            title=title, description=description, status=status,
            planned_date=planned, due_date=due, estimate_minutes=est,
            priority=priority, energy_demand=energy, completed_at=completed,
        )
        t.tags = [tags[name] for name in task_tags]
        db.add(t)
        db.flush()
        created_at = (completed - timedelta(hours=2)) if completed else datetime.now()
        add_log(db, t, "created", {}, at=created_at)
        for reason, from_date, to_date, at in postpones:
            add_log(db, t, "postponed",
                    {"reason": reason, "from_date": from_date, "to_date": to_date}, at=at)
        if postpones:
            t.postpone_count = len(postpones)
            t.last_postpone_reason = last_reason or postpones[-1][0]
        if completed:
            add_log(db, t, "completed", {}, at=completed)
        return t

    # --- 8 выполненных задач за последние 21 день: пик энергии 9-12,
    #     дневной спад 14-16, немного вечером (см. services/energy.py) ---
    task("Подготовить отчёт для инвестора", status="done", est=240,
         completed=days_ago(2, 9, 10), task_tags=("работа", "важное"))
    task("Глубокая работа над архитектурой", status="done", est=240,
         completed=days_ago(3, 10, 5), task_tags=("работа",))
    task("Воркшоп по дизайн-системе", status="done", est=240,
         completed=days_ago(4, 11, 0), task_tags=("работа", "идеи"))
    task("Архитектурное ревью кодовой базы", status="done", est=240,
         completed=days_ago(5, 12, 5), task_tags=("работа",))
    task("Полить цветы", status="done", est=15,
         completed=days_ago(6, 14, 15), task_tags=("личное",))
    task("Записаться к врачу", status="done", est=15,
         completed=days_ago(7, 14, 45), task_tags=("личное",))
    task("Почитать статью о продуктивности", status="done", est=30,
         completed=days_ago(8, 19, 20), task_tags=("чтение", "идеи"))
    task("Ответить на вечерние письма", status="done", est=30,
         completed=days_ago(9, 19, 50), task_tags=("работа",))

    # --- 8 задач на сегодня ---
    task("Задача: сверстать главную страницу", planned=today, due=today + timedelta(days=1),
         est=90, priority=1, energy=4, task_tags=("работа", "важное"),
         description="Сверстать главную страницу портфолио. См. [[Проект: сайт портфолио]].",
         postpones=[
             ("Жду макет от дизайнера",
              (today - timedelta(days=5)).isoformat(), (today - timedelta(days=2)).isoformat(),
              days_ago(5, 15, 0)),
             ("Макет ещё не готов",
              (today - timedelta(days=2)).isoformat(), today.isoformat(),
              days_ago(2, 17, 0)),
         ],
         last_reason="Макет ещё не готов")
    task("Задача: купить продукты", planned=today, due=today, est=30,
         priority=2, energy=2, task_tags=("личное",))
    task("Созвон с заказчиком", planned=today, est=60, priority=2, energy=3,
         task_tags=("работа",))
    task("Подготовить отчёт о расходах", planned=today, est=45, priority=3, energy=2,
         task_tags=("личное",))
    task("Разобрать входящие задачи", planned=today, est=20, priority=3, energy=1,
         task_tags=("работа",))
    task("Написать пост в блог", planned=today, est=120, priority=4, energy=3,
         task_tags=("идеи",),
         postpones=[("Не хватило времени",
                     (today - timedelta(days=3)).isoformat(), today.isoformat(),
                     days_ago(3, 16, 0))],
         last_reason="Не хватило времени")
    task("Заказать книги из вишлиста", planned=today, due=today + timedelta(days=1), est=15,
         priority=2, energy=1, task_tags=("чтение", "личное"))
    task("Продлить подписку на сервис", planned=today, est=10, priority=5, energy=1,
         task_tags=("личное", "жду"))

    # --- 4 задачи в ближайшие 14 дней ---
    task("Подготовить демо для клиента", planned=today + timedelta(days=3), est=120,
         priority=1, energy=4, task_tags=("работа", "важное"),
         postpones=[("Клиент перенёс встречу",
                     (today - timedelta(days=5)).isoformat(), (today + timedelta(days=3)).isoformat(),
                     days_ago(5, 12, 0))],
         last_reason="Клиент перенёс встречу")
    task("Оплатить коммунальные счета", planned=today + timedelta(days=5), est=10,
         priority=3, energy=1, task_tags=("личное",))
    task("Прочитать главы 4-6 книги", planned=today + timedelta(days=7), est=90,
         priority=4, energy=2, task_tags=("чтение",))
    task("Провести ревью кода стажёра", planned=today + timedelta(days=10), est=60,
         priority=2, energy=3, task_tags=("работа",))

    # --- 4 задачи бэклога без даты ---
    task("Изучить паттерны FastAPI", est=60, priority=4, energy=3,
         task_tags=("идеи", "чтение"))
    task("Настроить резервное копирование", est=45, priority=3, energy=2,
         task_tags=("личное", "жду"))
    task("Разобрать старые заметки", est=30, priority=5, energy=1, task_tags=("личное",))
    task("Идея: приложение для привычек", est=60, priority=4, energy=2,
         task_tags=("идеи",), description="Заметка об идее: [[Идеи: утренние страницы]].")

    # --- 10 заметок в 3 папках ---
    note_rows = [
        ("Tempo: обзор", "проекты", ("идеи",),
         "Tempo — гибрид планировщика задач и базы знаний.\n\n"
         "Активные проекты: [[Проект: сайт портфолио]].\n"
         "Методы работы: [[Идеи: утренние страницы]].\n"
         "Сейчас читаю: [[Книга: глубокое обучение]]."),
        ("Проект: сайт портфолио", "проекты", ("работа", "важное"),
         "Сайт-визитка с галереей работ.\n\nЗадачи:\n- [[Задача: сверстать главную страницу]]\n\n"
         "См. также [[Tempo: обзор]]."),
        ("Заметки по дизайну", "проекты", ("идеи",),
         "Референсы типографики для [[Проект: сайт портфолио]]."),
        ("Книга: глубокое обучение", "чтение", ("чтение",),
         "Конспект глав 1-3.\n\nСм. также [[Книга: чистый код]]."),
        ("Книга: чистый код", "чтение", ("чтение",),
         "Конспект глав 1-2. Заметки про рефакторинг.\n\nВернуться к [[Tempo: обзор]]."),
        ("Идеи: утренние страницы", "журнал", ("идеи",),
         "Три страницы от руки каждое утро.\n\nСвязано: [[Tempo: обзор]]."),
        ("Идеи: обеденные прогулки", "журнал", ("идеи", "личное"),
         "Прогулка 20 минут после обеда. Вдохновлено [[Идеи: утренние страницы]]."),
        ("Журнал: итоги месяца", "журнал", ("личное",),
         "Итоги месяца: запущен [[Проект: сайт портфолио]], прочитана [[Книга: чистый код]]."),
        ("Рецепт: овсянка с ягодами", "журнал", ("личное",),
         "Овсянка, ягоды, мёд. 10 минут."),
        ("Список покупок", None, ("личное",),
         "Молоко, хлеб, ягоды.\n\nСвязано с [[Задача: купить продукты]]."),
    ]
    for title, folder, note_tag_names, content in note_rows:
        note = Note(title=title, content=content, folder=folder)
        note.tags = [tags[name] for name in note_tag_names]
        db.add(note)
    db.flush()

    # --- 3 daily-заметки за прошлые дни ---
    for offset, content, tag_names in [
        (1, "Утренние страницы написаны, планы на день: [[Задача: сверстать главную страницу]].", ("личное",)),
        (3, "Обсудили дизайн [[Проект: сайт портфолио]].", ("работа",)),
        (7, "Начал читать [[Книга: глубокое обучение]].", ("чтение",)),
    ]:
        day = today - timedelta(days=offset)
        daily_note = Note(title=f"Daily {day.isoformat()}", content=content,
                          is_daily=True, daily_date=day)
        daily_note.tags = [tags[name] for name in tag_names]
        db.add(daily_note)
    db.flush()

    # --- пересчёт приоритетов и пересборка ссылок ---
    for t in db.scalars(select(Task)).all():
        t.priority_score = recompute_for(t, today=today)
    for n in db.scalars(select(Note)).all():
        rebuild_links(db, "note", n.id, n.content)
    for t in db.scalars(select(Task)).all():
        rebuild_links(db, "task", t.id, t.description)

    db.commit()
    return _counts(db)
