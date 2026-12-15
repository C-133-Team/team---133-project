"""Профиль энергии (FR-3/FR-4) и построение расписания.

Источник событий: task_logs с event="completed" (fallback: tasks.completed_at)
за последние N дней; вес события = 1 + min(estimate_minutes, 240)/240*2.
"""
from datetime import date, datetime, time, timedelta

from sqlalchemy import select

from ..models import Task, TaskLog


def _collect_events(db, today: date, days: int) -> list[tuple[datetime, int | None]]:
    """События завершения задач за последние days дней: [(completed_at, estimate_minutes)]."""
    since = datetime.combine(today - timedelta(days=days - 1), time.min)
    until = datetime.combine(today + timedelta(days=1), time.min)
    rows = db.execute(
        select(TaskLog.at, Task.estimate_minutes)
        .join(Task, Task.id == TaskLog.task_id)
        .where(TaskLog.event == "completed", TaskLog.at >= since, TaskLog.at < until)
    ).all()
    events = [(at, est) for at, est in rows]
    if not events:
        # fallback: если логов нет — берём completed_at из таблицы задач
        rows = db.execute(
            select(Task.completed_at, Task.estimate_minutes)
            .where(Task.completed_at.isnot(None), Task.completed_at >= since, Task.completed_at < until)
        ).all()
        events = [(at, est) for at, est in rows]
    return events


def _longest_run(scores: list[float], predicate) -> dict | None:
    """Самый длинный непрерывный интервал часов, где predicate(score) истинна."""
    best: tuple[int, int] | None = None
    i = 0
    while i < 24:
        if predicate(scores[i]):
            j = i
            while j + 1 < 24 and predicate(scores[j + 1]):
                j += 1
            if best is None or (j - i + 1) > (best[1] - best[0] + 1):
                best = (i, j)
            i = j + 1
        else:
            i += 1
    if best is None:
        return None
    start, end = best
    avg = sum(scores[start:end + 1]) / (end - start + 1)
    return {"start": start, "end": end, "score": round(avg, 4)}


def profile(db, days: int = 30, today: date | None = None) -> dict:
    """Строит профиль энергии: buckets по часам, пик и спад."""
    today = today or date.today()
    events = _collect_events(db, today, days)

    weights = [0.0] * 24
    counts = [0] * 24
    minutes = [0] * 24
    for completed_at, estimate in events:
        hour = completed_at.hour
        weight = 1 + min(estimate or 0, 240) / 240 * 2  # 1..3
        weights[hour] += weight
        counts[hour] += 1
        minutes[hour] += estimate or 0

    max_weight = max(weights)
    has_data = max_weight > 0
    raw = [w / max_weight for w in weights] if has_data else [0.0] * 24
    # скользящее среднее окном 3 (циклически)
    smooth = [(raw[(h - 1) % 24] + raw[h] + raw[(h + 1) % 24]) / 3 for h in range(24)]

    buckets = [
        {"hour": h, "score": round(smooth[h], 4), "completions": counts[h], "minutes": minutes[h]}
        for h in range(24)
    ]
    peak = _longest_run(smooth, lambda s: s >= 0.6)
    valley = _longest_run(smooth, lambda s: s <= 0.35) if has_data else None
    return {
        "days": days,
        "sample_size": len(events),
        "has_data": has_data,
        "buckets": buckets,
        "peak": peak,
        "valley": valley,
    }


def build_schedule(db, schedule_date: date, days: int = 30) -> dict:
    """Расписание на дату: planned-задачи + добивка из бэклога до 6, часы по энергии."""
    planned = db.scalars(
        select(Task).where(Task.status == "todo", Task.planned_date == schedule_date)
        .order_by(Task.priority_score.desc(), Task.id)
    ).all()
    backlog: list[Task] = []
    if len(planned) < 6:
        backlog = db.scalars(
            select(Task).where(Task.status == "todo", Task.planned_date.is_(None))
            .order_by(Task.priority_score.desc(), Task.id).limit(6 - len(planned))
        ).all()
    items = [(task, "planned") for task in planned] + [(task, "backlog") for task in backlog]

    prof = profile(db, days=days, today=schedule_date)

    if not prof["has_data"] or prof["peak"] is None:
        # нет профиля: часы не предлагаем, порядок по priority_score desc
        items.sort(key=lambda pair: (-pair[0].priority_score, pair[0].id))
        return {
            "date": schedule_date.isoformat(),
            "has_data": prof["has_data"],
            "items": [{"task": task, "suggested_start_hour": None, "source": src} for task, src in items],
        }

    peak = prof["peak"]
    valley = prof["valley"]
    peak_hours = list(range(peak["start"], peak["end"] + 1))
    low_hour = valley["start"] if valley else 14
    mid_start, mid_end = peak["start"] + 1, peak["end"] - 1
    mid_hours = list(range(mid_start, mid_end + 1)) if mid_start <= mid_end else [peak["start"]]

    result = []
    high_index = mid_index = 0
    for task, src in items:
        demand = task.energy_demand or 3
        if demand >= 4:
            # часы пика по кругу внутри peak.start..peak.end
            hour = peak_hours[high_index % len(peak_hours)]
            high_index += 1
        elif demand <= 2:
            # час спада (valley.start, иначе 14)
            hour = low_hour
        else:
            # середина пика: clamp(peak.start+1 .. peak.end-1)
            hour = mid_hours[mid_index % len(mid_hours)]
            mid_index += 1
        result.append({"task": task, "suggested_start_hour": hour, "source": src})

    return {"date": schedule_date.isoformat(), "has_data": True, "items": result}
