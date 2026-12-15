import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, History, LayoutTemplate, Timer, Trash2, X } from "lucide-react";
import type { TaskLogEntry, TaskLogEvent, TaskOut } from "../../api/types";
import { tempo } from "../../api/client";
import {
  completeTask,
  createTemplate,
  errorText,
  removeTask,
  reopenTask,
  resolveWikiTarget,
  saveTask,
  saveTaskAsTemplate,
  showToast,
  useApp,
} from "../../state/store";
import { startFocus } from "../../lib/focus";
import { daysFromToday, formatDateTime } from "../../lib/dates";
import { Chip } from "../ui/Chip";
import { MarkdownPreview } from "../ui/MarkdownPreview";
import { PriorityBadge } from "../ui/PriorityBadge";
import { SegmentPicker } from "../ui/SegmentPicker";
import { PostponeDialog } from "./PostponeDialog";

type SaveStatus = "saved" | "saving" | "error";

interface TaskFieldPatch {
  planned_date?: string | null;
  due_date?: string | null;
  estimate_minutes?: number | null;
  priority?: number;
  energy_demand?: number;
}

const EVENT_LABELS: Record<TaskLogEvent, string> = {
  created: "Создана",
  edited: "Изменена",
  completed: "Выполнена",
  reopened: "Переоткрыта",
  postponed: "Перенесена",
};

export function TaskDetailPanel({ task }: { task: TaskOut }) {
  const { state, dispatch } = useApp();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [fields, setFields] = useState<TaskFieldPatch>({});
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [postponeOpen, setPostponeOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<TaskLogEntry[] | null>(null);
  const [tagInput, setTagInput] = useState("");

  const stateRef = useRef({
    title: task.title,
    description: task.description ?? "",
    fields: {} as TaskFieldPatch,
  });
  const initialRef = useRef({
    title: task.title,
    description: task.description ?? "",
  });
  const dirtyRef = useRef(false);
  const saveSeq = useRef(0);

  useEffect(() => {
    stateRef.current = { title, description, fields };
  });

  const doSave = async (seq: number): Promise<void> => {
    const cur = stateRef.current;
    try {
      await saveTask(dispatch, task.id, {
        title: cur.title,
        description: cur.description,
        ...cur.fields,
      });
      if (seq === saveSeq.current) {
        dirtyRef.current = false;
        setStatus("saved");
      }
    } catch (err) {
      showToast(dispatch, "Не удалось сохранить: " + errorText(err), "error");
      if (seq === saveSeq.current) setStatus("error");
    }
  };

  // автосохранение с debounce 700 мс
  useEffect(() => {
    const init = initialRef.current;
    const hasChanges =
      title !== init.title ||
      description !== init.description ||
      Object.keys(fields).length > 0;
    if (!hasChanges) return;
    dirtyRef.current = true;
    setStatus("saving");
    const seq = ++saveSeq.current;
    const timer = window.setTimeout(() => {
      if (seq === saveSeq.current) void doSave(seq);
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, description, fields]);

  // при закрытии панели сбрасываем несохранённые правки на сервер
  useEffect(() => {
    return () => {
      if (dirtyRef.current) void doSave(++saveSeq.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // история — подгружается при раскрытии и после изменений
  useEffect(() => {
    if (!historyOpen) return;
    let cancelled = false;
    setLogs(null);
    tempo.tasks
      .logs(task.id)
      .then((r) => {
        if (!cancelled) setLogs(r);
      })
      .catch(() => {
        if (!cancelled) setLogs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [historyOpen, task.id, task.updated_at]);

  const handleToggle = async () => {
    setBusy(true);
    try {
      if (task.status === "done") {
        await reopenTask(dispatch, task.id);
      } else {
        const updated = await completeTask(dispatch, task.id);
        const hasTemplate = state.templates.some(
          (t) => t.title.toLowerCase() === task.title.trim().toLowerCase(),
        );
        showToast(
          dispatch,
          "Задача выполнена · приоритет " + updated.priority_score.toFixed(2),
          "success",
          hasTemplate
            ? undefined
            : {
                label: "Сохранить как шаблон",
                onClick: () => {
                  void saveTaskAsTemplate(dispatch, updated);
                },
              },
        );
      }
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Удалить задачу «" + title + "»?")) return;
    try {
      await removeTask(dispatch, task.id);
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    }
  };

  const addTag = async () => {
    const name = tagInput.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const tag = await tempo.tags.create({ name });
      if (!task.tags.some((t) => t.toLowerCase() === tag.name.toLowerCase())) {
        await saveTask(dispatch, task.id, { tags: [...task.tags, tag.name] });
      }
      setTagInput("");
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const removeTag = (tag: string) => {
    void saveTask(dispatch, task.id, { tags: task.tags.filter((t) => t !== tag) });
  };

  const toggleCheckbox = (line: number, checked: boolean): void => {
    const lines = description.split("\n");
    const idx = line - 1;
    if (idx < 0 || idx >= lines.length) return;
    lines[idx] = lines[idx].replace(
      /^(\s*[-*+] \[)[ xX]?(\])/,
      (_m, p1: string, p2: string) => p1 + (checked ? "x" : " ") + p2,
    );
    setDescription(lines.join("\n"));
  };

  const planned = fields.planned_date !== undefined ? fields.planned_date : task.planned_date;
  const due = fields.due_date !== undefined ? fields.due_date : task.due_date;
  const estimate =
    fields.estimate_minutes !== undefined ? fields.estimate_minutes : task.estimate_minutes;
  const priority = fields.priority ?? task.priority;
  const energy = fields.energy_demand ?? task.energy_demand;
  const overdue = task.status === "todo" && due != null && daysFromToday(due) < 0;
  const hasTemplate = state.templates.some(
    (t) => t.title.toLowerCase() === title.trim().toLowerCase(),
  );

  const saveAsTemplate = async () => {
    try {
      await createTemplate(dispatch, {
        title: title.trim(),
        description,
        estimate_minutes: estimate,
        priority,
        energy_demand: energy,
        tags: task.tags,
      });
      showToast(dispatch, "Шаблон сохранён", "success");
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    }
  };

  return (
    <div className="absolute inset-0 z-20">
      <div
        className="absolute inset-0 animate-fade-in bg-black/45 lg:hidden"
        onClick={() => dispatch({ type: "deselect" })}
      />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-[420px] animate-panel-in flex-col border-l border-line bg-ink-850 shadow-lift sm:w-[360px]">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="flex items-center gap-2 text-xs uppercase tracking-[0.08em] text-fg-muted">
            <span
              className={
                "h-1.5 w-1.5 rounded-full " +
                (task.status === "done" ? "bg-sage-400" : "bg-sand")
              }
            />
            {task.status === "done" ? "Выполнена" : "Задача"}
          </div>
          <div className="flex items-center gap-2.5">
            <span
              className={
                "text-xs " +
                (status === "saving"
                  ? "text-sand"
                  : status === "error"
                    ? "text-clay"
                    : "text-fg-muted")
              }
            >
              {status === "saving"
                ? "Сохранение…"
                : status === "error"
                  ? "Ошибка"
                  : "Сохранено"}
            </span>
            <button
              className="flex h-10 w-10 items-center justify-center text-fg-muted transition-colors duration-150 hover:text-fg"
              title="Закрыть панель"
              onClick={() => dispatch({ type: "deselect" })}
            >
              <X size={15} />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <input
            className="w-full bg-transparent text-lg font-semibold tracking-tight outline-none placeholder:text-fg-muted/40"
            value={title}
            placeholder="Название задачи…"
            onChange={(e) => setTitle(e.target.value)}
          />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <PriorityBadge priority={task.priority} />
            <span
              className="rounded-full border border-sage-500/25 bg-sage-500/10 px-2 py-0.5 text-xs font-medium text-sage-300"
              title="Пересчитывается автоматически по формуле"
            >
              score {task.priority_score.toFixed(2)}
            </span>
            {task.postpone_count > 0 && (
              <span className="text-xs text-fg-muted">
                переносов: {task.postpone_count}
              </span>
            )}
            {task.completed_at && (
              <span className="text-xs text-fg-muted">
                выполнена {formatDateTime(task.completed_at)}
              </span>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              className="btn-ghost btn-sm"
              onClick={() => startFocus(task.id, task.title)}
            >
              <Timer size={13} aria-hidden="true" /> Фокус
            </button>
            {!hasTemplate && (
              <button className="btn-ghost btn-sm" onClick={() => void saveAsTemplate()}>
                <LayoutTemplate size={13} aria-hidden="true" /> Сохранить как шаблон
              </button>
            )}
          </div>
          {overdue && due != null && (
            <div className="mt-2 text-xs text-clay">
              Срок просрочен на {Math.abs(daysFromToday(due))} дн.
            </div>
          )}

          <div className="mt-4 flex items-center gap-1 border-b border-line">
            <button
              className={
                "border-b-2 px-3 py-2 text-sm transition-colors duration-150 " +
                (tab === "edit"
                  ? "border-sage-500 font-medium text-fg"
                  : "border-transparent text-fg-muted hover:text-fg-soft")
              }
              onClick={() => setTab("edit")}
            >
              Редактировать
            </button>
            <button
              className={
                "border-b-2 px-3 py-2 text-sm transition-colors duration-150 " +
                (tab === "preview"
                  ? "border-sage-500 font-medium text-fg"
                  : "border-transparent text-fg-muted hover:text-fg-soft")
              }
              onClick={() => setTab("preview")}
            >
              Просмотр
            </button>
          </div>
          <div className="mt-3">
            {tab === "edit" ? (
              <textarea
                rows={6}
                className="w-full resize-y rounded-input border border-line bg-ink-900/60 px-3 py-2.5 text-[15px] leading-[1.7] outline-none transition-colors duration-150 focus:border-sage-600"
                value={description}
                spellCheck={false}
                placeholder="Описание в Markdown…"
                onChange={(e) => setDescription(e.target.value)}
              />
            ) : (
              <MarkdownPreview
                source={description}
                onOpenWikiLink={(target) => void resolveWikiTarget(dispatch, target)}
                onToggleCheckbox={toggleCheckbox}
              />
            )}
          </div>

          <section className="mt-5">
            <h3 className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-fg-muted">
              Свойства
            </h3>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs text-fg-muted">Плановая дата</span>
                  <input
                    type="date"
                    className="field-input"
                    value={planned ?? ""}
                    onChange={(e) =>
                      setFields((f) => ({ ...f, planned_date: e.target.value || null }))
                    }
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-fg-muted">Срок</span>
                  <span className="flex items-center gap-1">
                    <input
                      type="date"
                      className="field-input"
                      value={due ?? ""}
                      onChange={(e) =>
                        setFields((f) => ({ ...f, due_date: e.target.value || null }))
                      }
                    />
                    {due != null && (
                      <button
                        className="shrink-0 text-fg-muted transition-colors duration-150 hover:text-clay"
                        title="Убрать срок"
                        onClick={() => setFields((f) => ({ ...f, due_date: null }))}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </span>
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-xs text-fg-muted">Оценка, минут</span>
                <input
                  type="number"
                  min={0}
                  step={5}
                  className="field-input"
                  placeholder="—"
                  value={estimate ?? ""}
                  onChange={(e) =>
                    setFields((f) => ({
                      ...f,
                      estimate_minutes:
                        e.target.value === "" ? null : Math.max(0, Number(e.target.value)),
                    }))
                  }
                />
              </label>
              <div>
                <span className="mb-1 block text-xs text-fg-muted">
                  Приоритет (1 — наивысший)
                </span>
                <SegmentPicker
                  value={priority}
                  max={5}
                  onChange={(v) => setFields((f) => ({ ...f, priority: v }))}
                  format={(v) => "P" + v}
                />
              </div>
              <div>
                <span className="mb-1 block text-xs text-fg-muted">Требует энергии</span>
                <SegmentPicker
                  value={energy}
                  max={5}
                  onChange={(v) => setFields((f) => ({ ...f, energy_demand: v }))}
                />
              </div>
            </div>
          </section>

          <section className="mt-5">
            <h3 className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-fg-muted">
              Теги
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {task.tags.map((tag) => (
                <Chip key={tag} label={tag} onRemove={() => removeTag(tag)} />
              ))}
              <input
                value={tagInput}
                disabled={busy}
                placeholder="+ тег"
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void addTag();
                  }
                }}
                className="w-24 rounded-full border border-dashed border-line bg-transparent px-2.5 py-1 text-xs outline-none transition-colors duration-150 placeholder:text-fg-muted focus:border-sage-600"
              />
            </div>
          </section>

          <section className="mt-5">
            <button
              onClick={() => setHistoryOpen((o) => !o)}
              className="flex w-full items-center justify-between rounded-card border border-line bg-white/[0.02] px-3 py-2.5 text-sm text-fg-soft transition-colors duration-150 hover:bg-white/[0.05]"
            >
              <span className="flex items-center gap-2">
                <History size={13} className="text-fg-muted" /> История
              </span>
              {historyOpen ? (
                <ChevronDown size={13} className="text-fg-muted" />
              ) : (
                <ChevronRight size={13} className="text-fg-muted" />
              )}
            </button>
            {historyOpen && (
              <div className="mt-2 space-y-2 pl-1">
                {!logs ? (
                  <div className="text-xs text-fg-muted">Загрузка…</div>
                ) : logs.length === 0 ? (
                  <div className="text-xs text-fg-muted">Событий пока нет</div>
                ) : (
                  logs.map((entry, i) => (
                    <div key={i} className="border-l-2 border-line pl-3">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-fg-soft">
                          {EVENT_LABELS[entry.event] ?? entry.event}
                        </span>
                        <span className="text-xs text-fg-muted">
                          {formatDateTime(entry.at)}
                        </span>
                      </div>
                      {entry.event === "postponed" &&
                        typeof entry.payload.reason === "string" && (
                          <div className="mt-0.5 text-xs text-fg-muted">
                            Причина: {entry.payload.reason}
                          </div>
                        )}
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
        <footer className="flex shrink-0 items-center gap-2 border-t border-line px-5 py-3">
          {task.status === "todo" ? (
            <button className="btn-primary btn-sm flex-1" onClick={() => void handleToggle()} disabled={busy}>
              <Check size={14} strokeWidth={2.5} /> Выполнено
            </button>
          ) : (
            <button className="btn-ghost btn-sm flex-1" onClick={() => void handleToggle()} disabled={busy}>
              Вернуть в работу
            </button>
          )}
          {task.status === "todo" && (
            <button
              className="btn-ghost btn-sm"
              onClick={() => setPostponeOpen(true)}
              disabled={busy}
            >
              Перенести
            </button>
          )}
          <button
            className="flex h-10 w-10 items-center justify-center rounded-input text-fg-muted transition-colors duration-150 hover:bg-clay/10 hover:text-clay"
            title="Удалить задачу"
            disabled={busy}
            onClick={() => void handleDelete()}
          >
            <Trash2 size={15} />
          </button>
        </footer>
      </aside>
      {postponeOpen && (
        <PostponeDialog
          task={task}
          onClose={() => setPostponeOpen(false)}
          onDone={() => {
            setPostponeOpen(false);
            setFields((f) => ({ ...f, planned_date: undefined }));
          }}
        />
      )}
    </div>
  );
}
