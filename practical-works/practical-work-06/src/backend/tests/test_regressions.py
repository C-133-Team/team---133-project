"""СР7: регресс-тесты подтверждённых дефектов (7 тестов)."""


def test_tag_duplicate_returns_real_counts(client):
    """ДЕФЕКТ 1: POST /api/tags при существующем теге возвращает фактические счётчики."""
    client.post("/api/notes", json={"title": "Заметка с тегом", "tags": ["метка"]})
    client.post("/api/tasks", json={"title": "Задача с тегом", "tags": ["Метка"]})

    r = client.post("/api/tags", json={"name": "метка"})
    assert r.status_code == 201
    body = r.json()
    assert body["note_count"] == 1
    assert body["task_count"] == 1


def test_rename_note_updates_wikilinks(client):
    """ДЕФЕКТ 2: переименование заметки обновляет [[Старое имя]] в других заметках."""
    a = client.post("/api/notes", json={"title": "Старое имя"}).json()
    b = client.post("/api/notes", json={
        "title": "Ссылающаяся заметка",
        "content": "См. [[Старое имя]] и [[старое имя|алиас]]."}).json()

    r = client.patch(f"/api/notes/{a['id']}", json={"title": "Новое имя"})
    assert r.status_code == 200

    content = client.get(f"/api/notes/{b['id']}").json()["content"]
    assert "[[Новое имя]]" in content
    assert "[[Новое имя|алиас]]" in content
    assert "[[Старое имя]]" not in content

    backlinks = client.get(f"/api/notes/{a['id']}/backlinks").json()
    assert len(backlinks) == 1
    assert backlinks[0]["id"] == b["id"]
    assert "Новое имя" in backlinks[0]["snippet"]


def test_rename_task_updates_references(client):
    """ДЕФЕКТ 2: переименование задачи обновляет ссылки в заметках, граф валиден."""
    task = client.post("/api/tasks", json={
        "title": "Старая задача", "description": "Описание"}).json()
    note = client.post("/api/notes", json={
        "title": "Заметка о задаче",
        "content": "Завтра делаю [[Старая задача]] и всё остальное."}).json()

    r = client.patch(f"/api/tasks/{task['id']}", json={"title": "Новая задача"})
    assert r.status_code == 200

    content = client.get(f"/api/notes/{note['id']}").json()["content"]
    assert "[[Новая задача]]" in content
    assert "[[Старая задача]]" not in content

    graph = client.get("/api/graph").json()
    edges = {(link["source"], link["target"]) for link in graph["links"]}
    assert (f"note:{note['id']}", f"task:{task['id']}") in edges


def test_daily_ignores_regular_note_with_same_title(client):
    """ДЕФЕКТ 3: обычная заметка «Daily <дата>» не подменяет daily-заметку."""
    client.post("/api/notes", json={"title": "Daily 2026-12-01"})

    r = client.get("/api/daily/2026-12-01")
    assert r.status_code == 200
    body = r.json()
    assert body["is_daily"] is True
    assert body["daily_date"] == "2026-12-01"

    # повторный GET возвращает ту же настоящую daily
    again = client.get("/api/daily/2026-12-01").json()
    assert again["id"] == body["id"]
    assert again["is_daily"] is True


def test_seed_reset(client):
    """ДЕФЕКТ 4: POST /api/dev/seed?reset=true пересоздаёт демо-данные."""
    base = client.post("/api/dev/seed").json()["counts"]
    client.post("/api/tasks", json={"title": "Лишняя задача", "priority": 5})
    assert len(client.get("/api/tasks").json()) == base["tasks"] + 1

    r = client.post("/api/dev/seed", params={"reset": True})
    assert r.status_code == 200
    counts = r.json()["counts"]
    assert counts == base

    titles = {t["title"] for t in client.get("/api/tasks").json()}
    assert "Лишняя задача" not in titles


def test_postpone_past_rejected(client):
    """ДЕФЕКТ 5: перенос задачи в прошлое отклоняется (422)."""
    task = client.post("/api/tasks", json={
        "title": "Перенос", "planned_date": "2026-12-01", "priority": 3}).json()

    r = client.post(f"/api/tasks/{task['id']}/postpone",
                    json={"new_date": "2026-11-30", "reason": "В прошлое"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Нельзя перенести задачу в прошлое"

    # сегодня и завтра — разрешены
    assert client.post(f"/api/tasks/{task['id']}/postpone",
                       json={"new_date": "2026-12-01", "reason": "На сегодня"}).status_code == 200
    r = client.post(f"/api/tasks/{task['id']}/postpone",
                    json={"new_date": "2026-12-02", "reason": "На завтра"})
    assert r.status_code == 200
    assert r.json()["planned_date"] == "2026-12-02"


def test_search_like_escaping(client):
    """% и _ в поиске экранируются (like_pattern) и ищутся буквально."""
    client.post("/api/tasks", json={"title": "Скидка 50% на курсы"})
    client.post("/api/tasks", json={"title": "подчёрк_тест"})

    r = client.get("/api/search", params={"q": "50%"})
    assert [t["title"] for t in r.json()["tasks"]] == ["Скидка 50% на курсы"]

    r = client.get("/api/search", params={"q": "_"})
    assert [t["title"] for t in r.json()["tasks"]] == ["подчёрк_тест"]
