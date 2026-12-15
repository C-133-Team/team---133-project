# Tempo — планировщик задач и база знаний

Tempo — одностраничное веб-приложение: гибрид планировщика задач и базы знаний в духе Obsidian.
Пользователь ведёт ежедневные заметки, планирует день, создаёт Markdown-заметки и связывает их
двунаправленными ссылками `[[Как в Obsidian]]`. Поверх этого — умный планировщик: профиль энергии
по истории выполнения и перенос задач с пересчётом приоритета.

> Практическая работа 06. Бэкенд: FastAPI + SQLAlchemy 2 + SQLite/PostgreSQL. Фронтенд: React 18 + TypeScript + Vite (нативный esbuild).
> Проверено: 31 unit/API-тест (pytest) + 29 сквозных проверок живого сервера (Node) + сборка SPA без ошибок типов.

## Быстрый старт — один процесс, одна команда

```bat
cd practical-works\practical-work-06
start.cmd
```

(или `powershell -NoProfile -ExecutionPolicy Bypass -File start.ps1`). Скрипт сам: создаст venv и
установит Python-зависимости, при первом запуске поставит npm-пакеты, соберёт SPA и запустит
uvicorn. В браузере откроется **http://127.0.0.1:8000** — FastAPI раздаёт и API, и интерфейс.
Демо-данные: экран «Энергия» → кнопка «Загрузить демо-данные» (или `POST /api/dev/seed`).

## Возможности

- **Ежедневные заметки** — `GET /api/daily/<дата>` автосоздаёт заметку дня; кнопка «Сегодняшняя заметка» в сайдбаре.
- **Заметки и задачи в Markdown** — редактор с вкладками «Редактировать/Просмотр», чек-листы, таблицы, код (GFM), автосохранение.
- **Двунаправленные ссылки** — `[[Название]]` и `[[Название|алиас]]` между заметками и задачами; разрез обратных ссылок (backlinks) на правой панели.
- **Граф связей** — собственная force-модель на SVG: перетаскивание узлов, зум колесом, клик открывает элемент.
- **Command Palette** — `Ctrl+K`: живой поиск по заметкам и задачам через API.
- **Умный планировщик** — перенос задачи с обязательной причиной и пересчётом приоритета; профиль энергии с пиками/спадами и план дня.
- **Теги, дерево папок, история событий задач, статистика.**

## Дизайн

Интерфейс построен на Tailwind CSS в духе Material / Microsoft To Do: глубокий «базальтовый» тёмный фон
(#121212), приглушённый шалфейный акцент (#6B8E71), текст #E5E5E5, шрифты Inter Variable + Playfair Display
(вордмарк), едва заметная топографическая фоновая текстура с лёгким шумом, мягкие скругления (8–12 px),
SVG-иконки Lucide, никаких эмодзи и «AI-градиентов». Главный экран — «Мои задачи»: список с анимированными
чекбоксами и категориями (Сегодня / Предстоящие / Без даты / Выполнено), панель деталей задачи справа.

## Соответствие функциональным требованиям

| Требование | Статус | Реализация |
|---|---|---|
| FR-1. Перенос невыполненных задач с обязательным запросом причины | ✅ | `POST /api/tasks/{id}/postpone` — `reason` обязателен (422), пишется в `task_logs` и `last_postpone_reason` |
| FR-2. Авто-коррекция приоритета перенесённых задач | ✅ | `priority_score` пересчитывается при переносе/изменении (растёт с числом переносов) |
| FR-3. Анализ статистики выполнения и пики/спады активности | ✅ | `GET /api/energy/profile` — 24 бакета по часам, пик и спад |
| FR-4. Распределение задач разной сложности по времени суток | ✅ | `GET /api/energy/schedule` — `energy_demand ≥ 4` → часы пика, рутина → спад |
| FR-5. Голосовой ввод новых задач | ✅ (упрощённо) | браузерный Web Speech API (ru-RU) в поле добавления; полноценный VAD + нейросеть — roadmap |
| FR-6. Краткосрочный контекст пользователя (адаптация под привычки) | ✅ (упрощённо) | локальные эвристики `GET /api/insights/task-defaults` (без LLM); контекст через нейросеть — roadmap |
| FR-7. Повторяющиеся задачи → шаблоны | ✅ (упрощённо) | `TaskTemplate` + CRUD/apply; авто-выявление последовательностей — roadmap |

## Новые функции (этап 3)

- **Шаблоны задач (FR-7)** — `GET/POST /api/templates`, `PATCH/DELETE /api/templates/{id}`, `POST /api/templates/{id}/apply`. В UI: кнопка шаблонов у поля добавления, «Сохранить как шаблон» в панели задачи, подсказка при совпадении названия.
- **Голосовой ввод (FR-5, упрощённо)** — кнопка микрофона у поля добавления: Web Speech API, ru-RU, распознанный текст подставляется в заголовок задачи. Без серверных VAD/LLM.
- **Локальные подсказки (FR-6)** — `GET /api/insights/task-defaults?title=&tags=` (средняя оценка, мода приоритета/энергии по истории); подсказки подставляются при создании задачи, топ-3 причин переноса — быстрыми кнопками в диалоге переноса.
- **Pomodoro** — кнопка «Фокус» в строке/панели задачи: таймер 25/5 с плавающей панелью, индикатором в рельсе, состоянием в localStorage и уведомлением по завершении.
- **«Завершить день»** — кнопка в категории «Сегодня»: переносит задачи дня на завтра с причиной «Завершение дня» (развитие FR-1/FR-2).

## Архитектура

```
┌─────────────┐  REST/JSON  ┌──────────────────────────────┐
│  React SPA  │ ──────────► │  FastAPI (/api)              │
│  Vite 5173  │             │  ├─ routers: notes, daily,   │
└─────────────┘             │  │   tasks, tags, search,    │
                            │  │   graph, tree, energy,    │
                            │  │   stats, dev              │
                            │  ├─ services: links ([[..]]),│
                            │  │   priority, energy, seed  │
                            │  └─ SQLAlchemy 2 ORM         │
                            └──────────┬───────────────────┘
                                       ▼
                          SQLite (по умолчанию) / PostgreSQL
```

В продакшене FastAPI раздаёт собранный SPA из `frontend/dist` (каталог определяется автоматически,
переопределить можно через `FRONTEND_DIST`), поэтому достаточно одного процесса на порту 8000.

## Схема БД

| Таблица | Назначение | Ключевые поля |
|---|---|---|
| `notes` | Заметки и daily-заметки | title (уникальный, nocase), content, folder (путь через `/`), is_daily, daily_date |
| `tasks` | Задачи | status, planned_date, due_date, estimate_minutes, priority (1–5, 1 = наивысший), energy_demand (1–5), priority_score, postpone_count, last_postpone_reason, completed_at |
| `tags` | Теги | name (уникальный, nocase) |
| `note_tags`, `task_tags` | Связи M:N с тегами | — |
| `links` | Двунаправленные ссылки | source_type/source_id, target_type/target_id, UNIQUE-ребро |
| `task_logs` | Журнал событий задачи | event (created/edited/completed/reopened/postponed), at, payload (JSON: причина переноса и др.) |
| `task_templates` | Шаблоны задач | title (уникальный nocase), description, estimate_minutes, priority, energy_demand, tags (JSON-список) |

Миграции — Alembic (`backend/migrations/`, начальная ревизия прилагается); при старте приложение
применяет их программно (при недоступности Alembic — fallback `create_all`).
Для SQLite зарегистрирована юникодная функция `unicode_lower` (встроенный `lower()` не умеет кириллицу),
дубли названий заметок отсекаются и прикладной проверкой (409).

## Алгоритмы

**Приоритет** (`backend/app/services/priority.py`), пересчитывается при любом изменении задачи:

```
score = (6 - priority) * 8                          # важность, заданная пользователем
      + 15 * min(просрочка_дней, 10)                # просроченный дедлайн
      + (3 - дней_до_дедлайна) * 5  (если ≤ 2 дней) # близкий дедлайн
      + min(postpone_count, 5) * 4                  # число переносов (FR-2)
      + 3 (оценка ≥ 2 ч) / + 1 (оценка ≥ 1 ч)       # крупные задачи
      + 2 (energy_demand ≥ 4)                       # энергозатратные задачи
```

**Профиль энергии** (`backend/app/services/energy.py`): события завершения за N дней раскладываются по
локальному часу с весом `1 + min(оценка, 240)/240 * 2`; гистограмма нормализуется и сглаживается
окном 3. **Пик** — самый длинный непрерывный интервал часов со score ≥ 0.6, **спад** — со score ≤ 0.35.
План дня (`/api/energy/schedule`) раздаёт энергозатратные задачи на часы пика, рутину — на спад.

**Ссылки** (`backend/app/services/links.py`): при каждом сохранении контента парсится
`/\\[\\[([^\\]|#]+)(?:[|#][^\\]]*)?\\]\\]/g`, цели резолвятся сначала среди заметок, затем задач
(nocase); устаревшие рёбра удаляются, само-ссылки не создаются.

## Запуск в dev-режиме (два процесса)

Терминал 1 — бэкенд:

```bash
cd backend
python -m venv .venv          # пропустить, если .venv уже есть
.venv\Scripts\activate       # Windows  (Linux/macOS: source .venv/bin/activate)
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

Терминал 2 — фронтенд с горячей перезагрузкой:

```bash
cd frontend
npm install                   # ставит НАТИВНЫЙ esbuild (см. «Troubleshooting»)
npm run dev                   # http://localhost:5173, прокси /api → localhost:8000
```

Swagger UI: <http://127.0.0.1:8000/docs>.

## Docker

```bash
docker compose up --build      # приложение на http://localhost:8000
```

PostgreSQL (опционально): `docker compose --profile pg up --build` и
`DATABASE_URL=postgresql+psycopg://tempo:tempo@db:5432/tempo` (+ `pip install psycopg[binary]`).

## Тесты и проверки

```bash
cd backend && pytest -q              # 31 тест: приоритет, связи, энергия, CRUD/API
node ../tools/integration_check.mjs  # 29 сквозных проверок живого сервера (нужен запущенный бэкенд)
cd ../frontend && npm run build      # tsc --noEmit + vite build, 0 ошибок типов
```

## Troubleshooting

**«entropy source strength too weak» при `npm run dev`** — эта ошибка возникала из-за WASM-сборки
esbuild (рантайм Go вызывал `crypto.randomFillSync`, который на свежих Node падает). Сейчас проект
использует **нативный esbuild** (платформенный бинарник, без Node-криптографии). Если ошибка всё ещё
появляется, значит в `node_modules` осталась старая сборка — обновите зависимости:

```bat
cd frontend
rmdir /s /q node_modules
del package-lock.json
npm install
npm run dev
```

**npm 11.20+ спрашивает про install-scripts (esbuild postinstall)** — можно не разрешать:
бинарник esbuild приходит готовым пакетом `@esbuild/win32-x64`, postinstall лишь проверяет его.

## Структура проекта

```
practical-work-06/
├── README.md                  # этот документ
├── start.ps1 / start.cmd      # запуск одной командой: сборка + FastAPI на :8000
├── Dockerfile                 # multi-stage: сборка SPA → образ FastAPI со статикой
├── docker-compose.yml         # app (+ опциональный профиль PostgreSQL)
├── .gitignore
├── tools/
│   └── integration_check.mjs  # сквозной сценарий API (FR-1..FR-4, ссылки, граф, поиск)
├── backend/
│   ├── requirements.txt, requirements-dev.txt, pytest.ini, alembic.ini, .gitignore
│   ├── migrations/            # Alembic: env.py + versions/0001_initial.py
│   ├── app/
│   │   ├── main.py            # FastAPI, CORS, миграции при старте, статика SPA
│   │   ├── config.py          # env-конфигурация + автоопределение frontend/dist
│   │   ├── database.py        # engine, сессии, unicode_lower, get_today
│   │   ├── models.py          # notes, tasks, tags, note_tags/task_tags, links, task_logs, task_templates
│   │   ├── schemas.py         # Pydantic-контракт API v0.1.0
│   │   ├── services/          # priority (FR-2), energy (FR-3/FR-4), links, seed
│   │   └── routers/           # health, notes, daily, tasks, tags, search, graph, tree, energy, stats, dev, templates, insights
│   └── tests/                 # conftest + test_priority, test_links, test_energy, test_api (31 тест)
└── frontend/
    ├── package.json, tsconfig.json, tsconfig.node.json, vite.config.ts, index.html
    ├── tailwind.config.js, postcss.config.js   # Tailwind CSS: токены ink/sage/fg/clay/sand
    └── src/
        ├── main.tsx, App.tsx
        ├── api/               # types.ts (контракт), client.ts (fetch-обёртка)
        ├── state/store.tsx    # Context + useReducer: виды, категории, selected, тосты
        ├── lib/               # dates, links ([[...]]), force (граф), markdown (renderer'ы)
        ├── styles/global.css  # @tailwind + @layer (проза, скроллбары, чекбокс-анимация)
        └── components/
            ├── ui/            # EmptyState, Chip, SegmentPicker, PriorityBadge, EnergyMeter, MarkdownPreview
            ├── Rail.tsx, Tooltip.tsx, ToastHost.tsx, CommandPalette.tsx, BackgroundTexture.tsx
            ├── TasksView/     # категории, список задач, панель деталей, PostponeDialog (MS To Do)
            ├── NotesView/     # список заметок + Markdown-редактор + обратные ссылки
            ├── Graph/         # GraphView (force-layout, узлы sage/sand, zoom, фильтр)
            └── Energy/        # EnergyView (диаграмма пиков/спадов + план дня)
```

## Допущения и следующий шаг

- Однопользовательский режим (авторизация/пользователи — следующий этап).
- Часы энергии — локальное время сервера.
- Валидация входных данных на уровне Pydantic; API отдаёт JSON-ошибки `{"detail": ...}`.
- Roadmap: авторизация, повторяющиеся задачи, полнотекстовый поиск (FTS5/PG), экспорт Markdown.
