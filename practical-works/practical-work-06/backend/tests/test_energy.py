"""Тесты профиля энергии и расписания (FR-3/FR-4)."""
from datetime import date, datetime, time, timedelta

from app.models import Task
from app.services import add_log
from app.services.energy import build_schedule, profile
from app.services.priority import recompute_for

TODAY = date(2026, 12, 1)


def _make_profile(db):
    """Синтетика: утренний пик 9-12 (4 крупных события) + лёгкое дневное событие в 14."""
    heavy = Task(title="Утренняя работа", status="done", estimate_minutes=240)
    light = Task(title="Дневная мелочь", status="done", estimate_minutes=0)
    db.add_all([heavy, light])
    db.flush()
    for hour in (9, 10, 11, 12):
        add_log(db, heavy, "completed", {}, at=datetime.combine(TODAY - timedelta(days=1), time(hour, 30)))
    add_log(db, light, "completed", {}, at=datetime.combine(TODAY - timedelta(days=2), time(14, 30)))
    db.commit()


def test_profile_peak_in_morning(db_session):
    _make_profile(db_session)
    result = profile(db_session, days=30, today=TODAY)
    assert result["has_data"] is True
    assert result["sample_size"] == 5
    assert len(result["buckets"]) == 24
    assert result["peak"] is not None
    assert result["peak"]["start"] == 9
    assert result["peak"]["end"] == 12
    assert result["valley"] is not None


def test_profile_no_data(db_session):
    result = profile(db_session, days=30, today=TODAY)
    assert result["has_data"] is False
    assert result["sample_size"] == 0
    assert result["peak"] is None
    assert result["valley"] is None
    assert all(bucket["score"] == 0.0 for bucket in result["buckets"])


def test_schedule_fills_from_backlog(db_session):
    for title, priority in [("План A", 1), ("План B", 2)]:
        task = Task(title=title, status="todo", planned_date=TODAY, priority=priority)
        task.priority_score = recompute_for(task, today=TODAY)
        db_session.add(task)
    for i in range(5):
        task = Task(title=f"Бэклог {i}", status="todo", planned_date=None, priority=3)
        task.priority_score = recompute_for(task, today=TODAY)
        db_session.add(task)
    db_session.commit()

    result = build_schedule(db_session, TODAY)
    assert result["has_data"] is False
    assert len(result["items"]) == 6
    assert [item["source"] for item in result["items"]] ==         ["planned", "planned", "backlog", "backlog", "backlog", "backlog"]
    assert all(item["suggested_start_hour"] is None for item in result["items"])
    # при отсутствии профиля порядок по priority_score desc
    assert result["items"][0]["task"].priority == 1


def test_schedule_assigns_hours_by_energy(db_session):
    _make_profile(db_session)
    hi = Task(title="Высокая энергия", status="todo", planned_date=TODAY, energy_demand=4, priority=1)
    mid = Task(title="Средняя энергия", status="todo", planned_date=TODAY, energy_demand=3, priority=2)
    low = Task(title="Низкая энергия", status="todo", planned_date=TODAY, energy_demand=1, priority=3)
    for task in (hi, mid, low):
        task.priority_score = recompute_for(task, today=TODAY)
        db_session.add(task)
    db_session.commit()

    prof = profile(db_session, days=30, today=TODAY)
    result = build_schedule(db_session, TODAY)
    assert result["has_data"] is True
    items = {item["task"].title: item for item in result["items"]}
    # energy_demand >= 4 -> часы пика (9-12)
    assert 9 <= items["Высокая энергия"]["suggested_start_hour"] <= 12
    # energy_demand == 3 -> середина пика (10-11)
    assert 10 <= items["Средняя энергия"]["suggested_start_hour"] <= 11
    # energy_demand <= 2 -> час спада (valley.start)
    assert items["Низкая энергия"]["suggested_start_hour"] == prof["valley"]["start"]
