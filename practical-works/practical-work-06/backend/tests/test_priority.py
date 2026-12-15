"""Тесты формулы приоритета (детерминированной, с инъекцией today)."""
from datetime import date

from app.models import Task
from app.services.priority import recompute_for

TODAY = date(2026, 12, 1)


def make_task(**kwargs) -> Task:
    task = Task(title="Тестовая задача")
    for key, value in kwargs.items():
        setattr(task, key, value)
    return task


def test_priority_base_scores():
    assert recompute_for(make_task(priority=1), today=TODAY) == 40.0
    assert recompute_for(make_task(priority=5), today=TODAY) == 8.0
    assert recompute_for(make_task(priority=3), today=TODAY) == 24.0


def test_overdue_due_date_bonus_with_cap():
    # просрочено на 3 дня -> +45
    task = make_task(priority=3, due_date=date(2026, 11, 28))
    assert recompute_for(task, today=TODAY) == 24.0 + 45.0
    # просрочено на 30 дней -> кап 10 дней -> +150
    task.due_date = date(2026, 11, 1)
    assert recompute_for(task, today=TODAY) == 24.0 + 150.0


def test_due_soon_bonus():
    assert recompute_for(make_task(priority=3, due_date=date(2026, 12, 1)), today=TODAY) == 24.0 + 15.0
    assert recompute_for(make_task(priority=3, due_date=date(2026, 12, 2)), today=TODAY) == 24.0 + 10.0
    assert recompute_for(make_task(priority=3, due_date=date(2026, 12, 3)), today=TODAY) == 24.0 + 5.0
    assert recompute_for(make_task(priority=3, due_date=date(2026, 12, 4)), today=TODAY) == 24.0


def test_postpone_count_bonus_with_cap():
    assert recompute_for(make_task(priority=3, postpone_count=1), today=TODAY) == 24.0 + 4.0
    assert recompute_for(make_task(priority=3, postpone_count=5), today=TODAY) == 24.0 + 20.0
    assert recompute_for(make_task(priority=3, postpone_count=7), today=TODAY) == 24.0 + 20.0


def test_estimate_minutes_bonus():
    assert recompute_for(make_task(priority=3, estimate_minutes=120), today=TODAY) == 24.0 + 3.0
    assert recompute_for(make_task(priority=3, estimate_minutes=60), today=TODAY) == 24.0 + 1.0
    assert recompute_for(make_task(priority=3, estimate_minutes=30), today=TODAY) == 24.0


def test_energy_demand_bonus():
    assert recompute_for(make_task(priority=3, energy_demand=4), today=TODAY) == 24.0 + 2.0
    assert recompute_for(make_task(priority=3, energy_demand=3), today=TODAY) == 24.0


def test_score_grows_after_postpone():
    """FR-2: при прочих равных score монотонно растёт с postpone_count."""
    before = recompute_for(make_task(priority=3, postpone_count=0), today=TODAY)
    after = recompute_for(make_task(priority=3, postpone_count=1), today=TODAY)
    assert after > before
