"""Детерминированный расчёт priority_score (инъекция today для тестов).

score = (6 - priority) * 8
+ просрочка/близкий дедлайн, + postpone_count (кап 5), + оценка времени, + энергия.
"""
from datetime import date


def recompute_for(task, today: date | None = None) -> float:
    """Пересчитывает и возвращает priority_score задачи по формуле спецификации."""
    today = today or date.today()
    priority = task.priority or 3
    score = float((6 - priority) * 8)

    if task.due_date is not None:
        overdue = (today - task.due_date).days
        if overdue > 0:
            score += 15 * min(overdue, 10)
        else:
            days_left = (task.due_date - today).days
            if 0 <= days_left <= 2:
                score += (3 - days_left) * 5

    score += min(task.postpone_count or 0, 5) * 4

    estimate = task.estimate_minutes or 0
    if estimate >= 120:
        score += 3
    elif estimate >= 60:
        score += 1

    if (task.energy_demand or 3) >= 4:
        score += 2

    return round(score, 2)
