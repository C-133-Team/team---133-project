"""Интеграционные тесты API (httpx TestClient, изолированная SQLite на тест)."""


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["version"] == "0.1.0"


def test_note_crud_and_conflict(client):
    r = client.post("/api/notes", json={
        "title": "Заметка", "content": "текст", "folder": "проекты", "tags": ["работа"]})
    assert r.status_code == 201
    note = r.json()
    assert note["tags"] == ["работа"] and note["folder"] == "проекты"

    # дубль названия без учёта регистра -> 409
    assert client.post("/api/notes", json={"title": "заметка"}).status_code == 409

    assert client.get(f"/api/notes/{note['id']}").status_code == 200

    r = client.patch(f"/api/notes/{note['id']}",
                     json={"content": "новый текст", "tags": ["личное", "важное"]})
    assert r.status_code == 200
    updated = r.json()
    assert updated["content"] == "новый текст"
    assert updated["tags"] == ["личное", "важное"]  # tags заменяются целиком

    assert client.delete(f"/api/notes/{note['id']}").status_code == 204
    assert client.get(f"/api/notes/{note['id']}").status_code == 404


def test_note_filters(client):
    client.post("/api/notes", json={
        "title": "О работе", "content": "про еженедельный отчёт",
        "folder": "проекты", "tags": ["работа"]})
    client.post("/api/notes", json={
        "title": "О книгах", "content": "список на зиму",
        "folder": "чтение", "tags": ["чтение"]})
    assert len(client.get("/api/notes", params={"q": "ОТЧЁТ"}).json()) == 1
    assert len(client.get("/api/notes", params={"folder": "чтение"}).json()) == 1
    assert len(client.get("/api/notes", params={"tag": "работа"}).json()) == 1


def test_note_backlinks(client):
    a = client.post("/api/notes", json={"title": "Целевая заметка"}).json()
    b = client.post("/api/notes", json={
        "title": "Ссылающаяся",
        "content": "Здесь упоминание [[Целевая заметка]] в тексте."}).json()
    backlinks = client.get(f"/api/notes/{a['id']}/backlinks").json()
    assert len(backlinks) == 1
    assert backlinks[0]["kind"] == "note"
    assert backlinks[0]["id"] == b["id"]
    assert backlinks[0]["title"] == "Ссылающаяся"
    assert "Целевая заметка" in backlinks[0]["snippet"]


def test_task_crud_complete_reopen(client):
    r = client.post("/api/tasks", json={
        "title": "Важная задача", "description": "описание",
        "planned_date": "2026-12-01", "priority": 1, "energy_demand": 4,
        "estimate_minutes": 120, "tags": ["работа"]})
    assert r.status_code == 201
    task = r.json()
    assert task["status"] == "todo"
    assert task["priority_score"] == 45.0  # (6-1)*8 + 3 + 2
    assert task["tags"] == ["работа"]

    r = client.patch(f"/api/tasks/{task['id']}",
                     json={"priority": 3, "description": "новое описание"})
    assert r.status_code == 200
    assert r.json()["priority_score"] == 29.0  # (6-3)*8 + 3 + 2

    r = client.post(f"/api/tasks/{task['id']}/complete", json={})
    assert r.status_code == 200
    done = r.json()
    assert done["status"] == "done" and done["completed_at"] is not None

    r = client.post(f"/api/tasks/{task['id']}/reopen", json={})
    assert r.status_code == 200
    reopened = r.json()
    assert reopened["status"] == "todo" and reopened["completed_at"] is None

    logs = client.get(f"/api/tasks/{task['id']}/logs").json()
    assert [log["event"] for log in logs] == ["created", "edited", "completed", "reopened"]

    assert client.delete(f"/api/tasks/{task['id']}").status_code == 204


def test_postpone_flow(client):
    r = client.post("/api/tasks", json={
        "title": "Переносимая задача", "planned_date": "2026-12-01",
        "priority": 3, "energy_demand": 2})
    task = r.json()
    assert task["priority_score"] == 24.0

    # FR-1: причина обязательна (отсутствует / пустая / пробелы -> 422)
    assert client.post(f"/api/tasks/{task['id']}/postpone",
                       json={"new_date": "2026-12-03"}).status_code == 422
    assert client.post(f"/api/tasks/{task['id']}/postpone",
                       json={"new_date": "2026-12-03", "reason": "   "}).status_code == 422

    r = client.post(f"/api/tasks/{task['id']}/postpone",
                    json={"new_date": "2026-12-03", "reason": "Занят другими делами"})
    assert r.status_code == 200
    postponed = r.json()
    assert postponed["postpone_count"] == 1
    assert postponed["last_postpone_reason"] == "Занят другими делами"
    assert postponed["planned_date"] == "2026-12-03"
    # FR-2: score пересчитан и вырос
    assert postponed["priority_score"] == 28.0 > task["priority_score"]

    logs = client.get(f"/api/tasks/{task['id']}/logs").json()
    postponed_log = next(log for log in logs if log["event"] == "postponed")
    assert postponed_log["payload"]["reason"] == "Занят другими делами"
    assert postponed_log["payload"]["from_date"] == "2026-12-01"
    assert postponed_log["payload"]["to_date"] == "2026-12-03"

    # повторный перенос увеличивает счётчик и score
    r = client.post(f"/api/tasks/{task['id']}/postpone",
                    json={"new_date": "2026-12-05", "reason": "Опять не успеваю"})
    assert r.json()["postpone_count"] == 2
    assert r.json()["priority_score"] == 32.0


def test_task_filters(client):
    client.post("/api/tasks", json={"title": "Сегодняшняя", "planned_date": "2026-12-01", "priority": 2})
    client.post("/api/tasks", json={"title": "Просроченная", "due_date": "2026-11-20", "priority": 3})
    done = client.post("/api/tasks", json={"title": "Готовая", "priority": 4}).json()
    client.post(f"/api/tasks/{done['id']}/complete", json={})
    assert len(client.get("/api/tasks", params={"status": "todo"}).json()) == 2
    assert len(client.get("/api/tasks", params={"status": "done"}).json()) == 1
    assert len(client.get("/api/tasks", params={"date": "2026-12-01"}).json()) == 1
    assert len(client.get("/api/tasks", params={"due_before": "2026-12-01"}).json()) == 1
    assert len(client.get("/api/tasks", params={"q": "сегодняшн"}).json()) == 1


def test_tags_dedup_and_counts(client):
    a = client.post("/api/tags", json={"name": "Работа"})
    b = client.post("/api/tags", json={"name": "работа"})
    assert a.status_code == 201 and b.status_code == 201
    assert a.json()["id"] == b.json()["id"]  # дедупликация nocase

    client.post("/api/notes", json={"title": "Заметка с тегом", "tags": ["работа"]})
    client.post("/api/tasks", json={"title": "Задача с тегом", "tags": ["Работа"]})

    tags = client.get("/api/tags").json()
    assert len(tags) == 1
    assert tags[0]["note_count"] == 1
    assert tags[0]["task_count"] == 1

    assert client.delete(f"/api/tags/{tags[0]['id']}").status_code == 204
    assert client.get("/api/tags").json() == []


def test_search(client):
    client.post("/api/notes", json={"title": "Поиск: заметка альфа", "content": "бета-содержимое"})
    client.post("/api/tasks", json={"title": "Поиск: задача", "description": "описание гамма"})

    notes = client.get("/api/search", params={"q": "альфа"}).json()["notes"]
    assert len(notes) == 1 and notes[0]["title"] == "Поиск: заметка альфа"
    tasks = client.get("/api/search", params={"q": "задача"}).json()["tasks"]
    assert len(tasks) == 1
    assert client.get("/api/search", params={"q": ""}).json() == {"notes": [], "tasks": []}


def test_stats(client):
    client.post("/api/notes", json={"title": "Заметка 1"})
    client.post("/api/notes", json={"title": "Заметка 2"})
    client.post("/api/notes", json={"title": "Заметка 3", "content": "[[Заметка 1]]"})
    todo = client.post("/api/tasks", json={"title": "Открытая"}).json()
    done = client.post("/api/tasks", json={"title": "Закрытая"}).json()
    client.post(f"/api/tasks/{done['id']}/complete", json={})
    client.post(f"/api/tasks/{todo['id']}/postpone",
                json={"new_date": "2026-12-02", "reason": "Нет времени"})

    stats = client.get("/api/stats").json()
    assert stats["notes"] == 3
    assert stats["tasks_todo"] == 1
    assert stats["tasks_done"] == 1
    assert stats["tags"] == 0
    assert stats["links"] == 1
    assert stats["postpone_reasons"] == [{"reason": "Нет времени", "count": 1}]


def test_tree(client):
    client.post("/api/notes", json={"title": "В проектах", "folder": "проекты/работа"})
    client.post("/api/notes", json={"title": "Без папки"})
    client.post("/api/tasks", json={"title": "На сегодня", "planned_date": "2026-12-01", "priority": 1})
    client.post("/api/tasks", json={"title": "На неделе", "planned_date": "2026-12-05", "priority": 2})
    client.post("/api/tasks", json={"title": "Без даты", "priority": 3})
    done = client.post("/api/tasks", json={"title": "Выполнено", "priority": 5}).json()
    client.post(f"/api/tasks/{done['id']}/complete", json={})

    tree = client.get("/api/tree").json()
    assert tree["folders"] == [{"name": "проекты", "children": [{"name": "работа", "children": []}]}]
    assert [n["title"] for n in tree["notes"]] == ["Без папки", "В проектах"]
    assert [t["title"] for t in tree["today"]] == ["На сегодня"]
    assert [t["title"] for t in tree["upcoming"]] == ["На неделе"]
    assert [t["title"] for t in tree["backlog"]] == ["Без даты"]
    assert [t["title"] for t in tree["done"]] == ["Выполнено"]


def test_daily_notes(client):
    first = client.get("/api/daily/2026-12-01")
    assert first.status_code == 200
    daily = first.json()
    assert daily["title"] == "Daily 2026-12-01"
    assert daily["is_daily"] is True
    assert daily["content"] == ""

    # повторный GET не создаёт дубль
    second = client.get("/api/daily/2026-12-01").json()
    assert second["id"] == daily["id"]

    r = client.put("/api/daily/2026-12-01", json={"content": "Планы на день", "tags": ["личное"]})
    assert r.status_code == 200
    assert r.json()["content"] == "Планы на день"
    assert r.json()["tags"] == ["личное"]

    listing = client.get("/api/daily").json()
    assert len(listing) == 1 and listing[0]["id"] == daily["id"]

    # daily-заметки не попадают в общий список заметок
    assert client.get("/api/notes").json() == []


def test_seed_is_idempotent(client):
    first = client.post("/api/dev/seed").json()
    assert first["seeded"] is True
    assert first["counts"]["notes"] == 13  # 10 обычных + 3 daily
    second = client.post("/api/dev/seed").json()
    assert second["counts"]["notes"] == first["counts"]["notes"]
    assert second["counts"]["tasks"] == first["counts"]["tasks"]
    assert second["counts"]["tags"] == first["counts"]["tags"]


def test_validation_errors(client):
    assert client.post("/api/notes", json={"content": "без названия"}).status_code == 422
    r = client.post("/api/tasks", json={"title": "Плохой приоритет", "priority": 9})
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], str)
    assert client.post("/api/tasks", json={"title": "X", "energy_demand": 0}).status_code == 422
    assert client.get("/api/daily/not-a-date").status_code == 422
