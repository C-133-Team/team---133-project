// Сквозная проверка API Tempo. Запуск: node tools/integration_check.mjs
// Сервер должен работать на http://127.0.0.1:8000 (TEMPO_ALLOW_SEED=1).
const BASE = process.env.TEMPO_BASE ?? "http://127.0.0.1:8000";
const API = BASE + "/api";

let failures = 0;
const check = (name, cond, extra = "") => {
  const ok = !!cond;
  if (!ok) failures++;
  console.log((ok ? "PASS" : "FAIL") + "  " + name + (extra ? "   | " + String(extra).slice(0, 140) : ""));
};

const localISO = (d = new Date()) => {
  const t = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return t.toISOString().slice(0, 10);
};
const today = localISO();
const tomorrow = localISO(new Date(Date.now() + 86400000));

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = text.slice(0, 120); }
  return { status: res.status, json };
}

// 1. Health
let r = await call("GET", "/health");
check("GET /health = 200 ok", r.status === 200 && r.json?.status === "ok", JSON.stringify(r.json));

// 2. Seed (идемпотентный)
r = await call("POST", "/dev/seed");
check("POST /dev/seed", r.status === 200 && r.json?.seeded === true, JSON.stringify(r.json?.counts));

r = await call("POST", "/dev/seed");
check("Seed идемпотентен (повторный вызов ok)", r.status === 200);

// 3. Stats
r = await call("GET", "/stats");
check("GET /stats с ненулевыми счётчиками", r.status === 200 && r.json?.notes > 0 && r.json?.tasks_todo > 0, JSON.stringify(r.json));

// 4. Энергия (FR-3/FR-4)
r = await call("GET", "/energy/profile?days=30");
const prof = r.json;
check("GET /energy/profile: has_data, 24 бакета", r.status === 200 && prof?.has_data === true && prof?.buckets?.length === 24);
check("Профиль: пик определён", prof?.peak?.start != null && prof.peak.end >= prof.peak.start, JSON.stringify(prof?.peak));
check("Профиль: спад определён", prof?.valley?.start != null, JSON.stringify(prof?.valley));

r = await call("GET", "/energy/schedule?date=" + today);
check("GET /energy/schedule: есть пункты плана", r.status === 200 && r.json?.items?.length > 0, "items=" + r.json?.items?.length);

// 5. Задача + перенос (FR-1/FR-2)
r = await call("POST", "/tasks", { title: "Интеграционная задача", priority: 3, planned_date: today, estimate_minutes: 90, energy_demand: 4 });
check("POST /tasks = 201", r.status === 201, JSON.stringify(r.json));
const taskId = r.json?.id;
const scoreBefore = r.json?.priority_score;

r = await call("POST", "/tasks/" + taskId + "/postpone", {});
check("Postpone без reason → 422", r.status === 422);

r = await call("POST", "/tasks/" + taskId + "/postpone", { new_date: tomorrow, reason: "Не хватило времени" });
const t = r.json;
check("Postpone с reason → 200, дата и счётчик обновлены", r.status === 200 && t?.postpone_count === 1 && t?.planned_date === tomorrow, JSON.stringify({ pp: t?.planned_date, c: t?.postpone_count }));
check("FR-2: priority_score вырос после переноса", typeof t?.priority_score === "number" && t.priority_score > scoreBefore, scoreBefore + " -> " + t?.priority_score);
check("FR-1: причина сохранена", t?.last_postpone_reason === "Не хватило времени");

r = await call("GET", "/tasks/" + taskId + "/logs");
check("Лог задачи содержит postponed с причиной", r.status === 200 && r.json?.some(e => e.event === "postponed" && e.payload?.reason === "Не хватило времени"));

// 6. Заметка + двунаправленные ссылки
r = await call("POST", "/notes", { title: "Интеграционная заметка", content: "Связана с [[Интеграционная задача]] и [[Старт]]." });
check("POST /notes = 201", r.status === 201, JSON.stringify(r.json?.id));
const noteId = r.json?.id;

r = await call("POST", "/notes", { title: "Интеграционная заметка", content: "дубль" });
check("Дубль названия заметки → 409", r.status === 409);

r = await call("GET", "/graph");
const g = r.json;
check("GET /graph: есть узлы и рёбра", r.status === 200 && g?.nodes?.length > 0 && g?.links?.length > 0, "nodes=" + g?.nodes?.length + " links=" + g?.links?.length);
const edge = g?.links?.find(l => (l.source === "note:" + noteId && l.target === "task:" + taskId) || (l.target === "note:" + noteId && l.source === "task:" + taskId));
check("Граф: ребро заметка↔задача создано из [[ссылки]]", !!edge, JSON.stringify(edge));

// 7. Обратные ссылки через daily-заметку
r = await call("GET", "/daily/" + today);
check("GET /daily/<сегодня> автосоздаёт", r.status === 200 && r.json?.is_daily === true, JSON.stringify(r.json?.title));
const dailyId = r.json?.id;
await call("PUT", "/daily/" + today, { content: "Сегодня работал над [[Интеграционная заметка]]." });
r = await call("GET", "/notes/" + noteId + "/backlinks");
check("Backlinks: daily-заметка ссылается на заметку", r.status === 200 && r.json?.some(b => b.kind === "note" && b.id === dailyId), JSON.stringify(r.json?.map(b => b.id)));

// 8. Завершение и поиск
r = await call("POST", "/tasks/" + taskId + "/complete", {});
check("POST complete → status done", r.status === 200 && r.json?.status === "done", r.json?.status);

r = await call("GET", "/search?q=" + encodeURIComponent("Интеграционная"));
check("GET /search находит заметку и задачу", r.status === 200 && r.json?.notes?.some(n => n.id === noteId) && r.json?.tasks?.some(x => x.id === taskId));

// 9. Дерево и теги
r = await call("GET", "/tree");
check("GET /tree: папки/заметки/секции задач", r.status === 200 && Array.isArray(r.json?.folders) && Array.isArray(r.json?.today) && Array.isArray(r.json?.backlog));

r = await call("POST", "/tags", { name: "интеграция" });
const tagId = r.json?.id;
check("POST /tags = 201", r.status === 201 && tagId != null, JSON.stringify(r.json));
r = await call("PATCH", "/notes/" + noteId, { tags: ["интеграция"] });
check("PATCH note с тегом", r.status === 200 && r.json?.tags?.includes("интеграция"));
r = await call("GET", "/tags");
check("GET /tags содержит note_count", r.status === 200 && r.json?.some(x => x.name === "интеграция" && x.note_count >= 1));

// 10. Раздача собранного фронтенда (корень — вне /api)
{
  const res = await fetch(BASE + "/");
  const html = await res.text();
  const isSpa = html.includes("id=\"root\"") || html.includes("api");
  check("GET / отдаёт собранный SPA (или JSON-инфо без сборки)", res.status === 200 && isSpa, "status=" + res.status + " ct=" + res.headers.get("content-type"));
}

console.log("\n=== ИТОГ: " + (failures === 0 ? "ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ" : failures + " ПРОВЕРОК УПАЛО") + " ===");
process.exitCode = failures === 0 ? 0 : 1;
