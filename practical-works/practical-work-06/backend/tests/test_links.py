"""Тесты сервиса ссылок: парсинг, резолв, пересборка, граф."""
from sqlalchemy import select

from app.models import Link, Note, Task
from app.services.links import parse_wikilinks, rebuild_links


def test_parse_wikilinks_variants():
    content = ("См. [[Заметка]] и [[Другая|алиас]], а ещё "
               "[[Третья#раздел]] и [[ С пробелами ]].")
    assert parse_wikilinks(content) == {"Заметка", "Другая", "Третья", "С пробелами"}


def test_resolve_prefers_note_over_task(db_session):
    note_target = Note(title="Цель")
    task_target = Task(title="Цель")
    db_session.add_all([note_target, task_target])
    db_session.flush()
    source = Note(title="Источник", content="см. [[Цель]]")
    db_session.add(source)
    db_session.flush()
    rebuild_links(db_session, "note", source.id, source.content)
    links = db_session.scalars(select(Link)).all()
    assert len(links) == 1
    assert links[0].target_type == "note"
    assert links[0].target_id == note_target.id


def test_resolve_task_target(db_session):
    task_target = Task(title="Задача X")
    db_session.add(task_target)
    db_session.flush()
    source = Note(title="Источник", content="Сделать [[Задача X]] сегодня")
    db_session.add(source)
    db_session.flush()
    rebuild_links(db_session, "note", source.id, source.content)
    links = db_session.scalars(select(Link)).all()
    assert len(links) == 1
    assert links[0].target_type == "task"


def test_stale_links_removed_on_rebuild(db_session):
    a = Note(title="A")
    b = Note(title="B")
    c = Note(title="C")
    db_session.add_all([a, b, c])
    db_session.flush()
    source = Note(title="S", content="[[A]] [[B]]")
    db_session.add(source)
    db_session.flush()
    rebuild_links(db_session, "note", source.id, source.content)
    assert len(db_session.scalars(select(Link)).all()) == 2
    source.content = "[[B]]"
    rebuild_links(db_session, "note", source.id, source.content)
    links = db_session.scalars(select(Link)).all()
    assert len(links) == 1
    assert links[0].target_id == b.id


def test_self_link_not_created(db_session):
    note = Note(title="Я", content="[[Я]]")
    db_session.add(note)
    db_session.flush()
    rebuild_links(db_session, "note", note.id, note.content)
    assert db_session.scalars(select(Link)).all() == []


def test_graph_has_bidirectional_edges(client):
    """Двунаправленность через GET /api/graph."""
    a = client.post("/api/notes", json={"title": "Узел A"}).json()
    b = client.post("/api/notes", json={"title": "Узел B", "content": "ссылка на [[Узел A]]"}).json()

    graph = client.get("/api/graph").json()
    ids = {node["id"] for node in graph["nodes"]}
    assert f"note:{a['id']}" in ids and f"note:{b['id']}" in ids
    edges = {(link["source"], link["target"]) for link in graph["links"]}
    assert (f"note:{b['id']}", f"note:{a['id']}") in edges

    client.patch(f"/api/notes/{a['id']}", json={"content": "обратная ссылка на [[Узел B]]"})
    graph = client.get("/api/graph").json()
    edges = {(link["source"], link["target"]) for link in graph["links"]}
    assert (f"note:{b['id']}", f"note:{a['id']}") in edges
    assert (f"note:{a['id']}", f"note:{b['id']}") in edges
