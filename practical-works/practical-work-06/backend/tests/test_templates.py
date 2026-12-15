"""Тесты этапа 3: шаблоны задач (FR-7) и эвристики /insights/task-defaults."""


def test_template_crud(client):
    r = client.post("/api/templates", json={
        "title": "Еженедельный отчёт",
        "description": "Собрать метрики и написать выводы",
        "estimate_minutes": 60,
        "priority": 2,
        "energy_demand": 3,
        "tags": ["работа", "отчёты"],
    })
    assert r.status_code == 201
    tpl = r.json()
    assert tpl["title"] == "Еженедельный отчёт"
    assert tpl["estimate_minutes"] == 60
    assert tpl["tags"] == ["работа", "отчёты"]

    listing = client.get("/api/templates").json()
    assert [t["title"] for t in listing] == ["Еженедельный отчёт"]
    assert client.get(f"/api/templates/{tpl['id']}").status_code == 200

    r = client.patch(f"/api/templates/{tpl['id']}", json={"priority": 1, "tags": ["важное"]})
    assert r.status_code == 200
    updated = r.json()
    assert updated["priority"] == 1
    assert updated["tags"] == ["важное"]  # tags заменяются целиком

    assert client.delete(f"/api/templates/{tpl['id']}").status_code == 204
    assert client.get(f"/api/templates/{tpl['id']}").status_code == 404
    assert client.delete(f"/api/templates/{tpl['id']}").status_code == 404


def test_template_unique_nocase(client):
    assert client.post("/api/templates", json={"title": "шаблон"}).status_code == 201
    # дубль без учёта регистра -> 409
    assert client.post("/api/templates", json={"title": "Шаблон"}).status_code == 409
    # PATCH на занятое имя тоже 409
    other = client.post("/api/templates", json={"title": "другой"}).json()
    assert client.patch(f"/api/templates/{other['id']}",
                        json={"title": "Шаблон"}).status_code == 409


def test_template_apply_creates_task(client):
    tpl = client.post("/api/templates", json={
        "title": "Созвон с клиентом",
        "description": "Обсудить ТЗ и сроки",
        "estimate_minutes": 45,
        "priority": 1,
        "energy_demand": 4,
        "tags": ["работа", "клиенты"],
    }).json()

    r = client.post(f"/api/templates/{tpl['id']}/apply",
                    json={"planned_date": "2026-12-01"})
    assert r.status_code == 201
    task = r.json()
    assert task["title"] == "Созвон с клиентом"
    assert task["description"] == "Обсудить ТЗ и сроки"
    assert task["estimate_minutes"] == 45
    assert task["priority"] == 1
    assert task["energy_demand"] == 4
    assert task["planned_date"] == "2026-12-01"
    assert task["status"] == "todo"
    assert task["tags"] == ["работа", "клиенты"]
    # (6-1)*8 + 0 (est<60) + 2 (energy>=4) = 42
    assert task["priority_score"] == 42.0

    logs = client.get(f"/api/tasks/{task['id']}/logs").json()
    assert [log["event"] for log in logs] == ["created"]

    # apply без planned_date -> задача без даты
    r2 = client.post(f"/api/templates/{tpl['id']}/apply", json={})
    assert r2.status_code == 201
    assert r2.json()["planned_date"] is None


def test_insights_by_title(client):
    first = client.post("/api/tasks", json={
        "title": "Повторяющаяся задача", "estimate_minutes": 30, "priority": 3}).json()
    second = client.post("/api/tasks", json={
        "title": "повторяющаяся задача", "estimate_minutes": 90, "priority": 1}).json()
    # делаем second самой свежей по updated_at
    client.patch(f"/api/tasks/{second['id']}", json={"estimate_minutes": 120})

    r = client.get("/api/insights/task-defaults",
                   params={"title": "ПОВТОРЯЮЩАЯСЯ ЗАДАЧА"})
    assert r.status_code == 200
    body = r.json()
    assert body["matched"] is True
    assert body["sample_size"] == 2
    assert body["estimate_minutes"] == 120
    assert body["priority"] == 1


def test_insights_by_tags(client):
    client.post("/api/tasks", json={
        "title": "А", "estimate_minutes": 30, "priority": 3,
        "energy_demand": 4, "tags": ["работа"]})
    client.post("/api/tasks", json={
        "title": "Б", "estimate_minutes": 90, "priority": 3,
        "energy_demand": 4, "tags": ["работа"]})
    # тег в другом регистре дедуплицируется в тот же "работа"
    client.post("/api/tasks", json={
        "title": "В", "estimate_minutes": None, "priority": 1,
        "energy_demand": 2, "tags": ["РАБОТА"]})

    r = client.get("/api/insights/task-defaults", params={"tags": "работа"})
    assert r.status_code == 200
    body = r.json()
    assert body["matched"] is True
    assert body["sample_size"] == 3
    assert body["estimate_minutes"] == 60  # среднее из 30 и 90
    assert body["priority"] == 3           # мода
    assert body["energy_demand"] == 4      # мода


def test_insights_empty(client):
    r = client.get("/api/insights/task-defaults")
    assert r.status_code == 200
    assert r.json() == {"estimate_minutes": None, "priority": None,
                        "energy_demand": None, "sample_size": 0, "matched": False}
    # теги без совпадений тоже дают пустой ответ
    r2 = client.get("/api/insights/task-defaults", params={"tags": "несуществующий"})
    assert r2.status_code == 200
    body = r2.json()
    assert body["matched"] is False and body["sample_size"] == 0


def test_day_end_postpone_flow(client):
    """Сценарий завершения дня: перенос с причиной «Завершение дня»."""
    task = client.post("/api/tasks", json={
        "title": "Несделанное за день", "planned_date": "2026-12-01",
        "priority": 2, "energy_demand": 2}).json()

    r = client.post(f"/api/tasks/{task['id']}/postpone",
                    json={"new_date": "2026-12-02", "reason": "Завершение дня"})
    assert r.status_code == 200
    body = r.json()
    assert body["postpone_count"] == 1
    assert body["last_postpone_reason"] == "Завершение дня"
    assert body["planned_date"] == "2026-12-02"

    logs = client.get(f"/api/tasks/{task['id']}/logs").json()
    postponed = next(log for log in logs if log["event"] == "postponed")
    assert postponed["payload"]["reason"] == "Завершение дня"
    assert postponed["payload"]["from_date"] == "2026-12-01"
    assert postponed["payload"]["to_date"] == "2026-12-02"
