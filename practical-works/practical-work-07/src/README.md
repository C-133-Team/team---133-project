# Материалы прототипа (СР7)

Обновлённый прототип хранится в едином месте: ../practical-work-06/src/ (backend + frontend).
Код в этой папке не дублируется, чтобы не расходиться с ПР6.

## Изменено в СР7 (исправление дефектов)

- backend/app/routers/tags.py — фактические счётчики note_count/task_count при повторном создании тега (Д1).
- backend/app/services/links.py — rename_references: обновление [[вики-ссылок]] при переименовании (Д2).
- backend/app/routers/notes.py, tasks.py — вызов rename_references при PATCH title (Д2);
- backend/app/routers/tasks.py — валидация postpone: new_date в прошлом → 422 (Д5).
- backend/app/routers/daily.py — daily-заметка не подменяется обычной заметкой с тем же названием (Д3).
- backend/app/routers/dev.py — POST /api/dev/seed?reset=true (Д4).
- backend/tests/test_regressions.py — 7 регрессионных тестов.