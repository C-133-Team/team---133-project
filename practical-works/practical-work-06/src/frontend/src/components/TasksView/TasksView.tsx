import { useState } from "react";
import { CalendarDays, Check, Inbox, Moon, Sun, type LucideIcon } from "lucide-react";
import { showToast, useApp, type TaskCategory } from "../../state/store";
import { formatDateLongRu, todayISO } from "../../lib/dates";
import { EmptyState } from "../ui/EmptyState";
import { AddTaskInput } from "./AddTaskInput";
import { EndDayDialog } from "./EndDayDialog";
import { TaskRow } from "./TaskRow";
import { TaskDetailPanel } from "./TaskDetailPanel";

const CATEGORIES: Array<{ id: TaskCategory; label: string; icon: LucideIcon }> = [
  { id: "today", label: "Сегодня", icon: Sun },
  { id: "upcoming", label: "Предстоящие", icon: CalendarDays },
  { id: "backlog", label: "Без даты", icon: Inbox },
  { id: "done", label: "Выполнено", icon: Check },
];

const SUBTITLES: Record<TaskCategory, string> = {
  today: formatDateLongRu(todayISO()),
  upcoming: "Ближайшие 14 дней",
  backlog: "Задачи без плановой даты",
  done: "Последние 10 завершённых задач",
};

export function TasksView() {
  const { state, dispatch } = useApp();
  const [endDayOpen, setEndDayOpen] = useState(false);
  const tree = state.tree;
  const category = state.taskCategory;
  const active = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0];

  const counts: Record<TaskCategory, number> = {
    today: tree?.today.length ?? 0,
    upcoming: tree?.upcoming.length ?? 0,
    backlog: tree?.backlog.length ?? 0,
    done: tree?.done.length ?? 0,
  };

  const tasks =
    category === "today"
      ? tree?.today ?? []
      : category === "upcoming"
        ? tree?.upcoming ?? []
        : category === "backlog"
          ? tree?.backlog ?? []
          : tree?.done ?? [];

  const sel = state.selected;
  const selectedTask =
    sel && sel.kind === "task" ? state.tasks[sel.id] : undefined;

  const handleEndDay = () => {
    const todayTasks = tree?.today ?? [];
    if (todayTasks.length === 0) {
      showToast(dispatch, "На сегодня задач нет", "info");
      return;
    }
    setEndDayOpen(true);
  };

  return (
    <div className="relative flex h-full min-h-0">
      <aside className="w-[280px] shrink-0 overflow-y-auto border-r border-line bg-ink-850/60 px-4 py-5">
        <div className="px-2 pb-2 text-xs font-medium uppercase tracking-[0.08em] text-fg-muted">
          Задачи
        </div>
        <div className="flex flex-col gap-0.5">
          {CATEGORIES.map((c) => {
            const isActive = c.id === category;
            return (
              <button
                key={c.id}
                onClick={() => dispatch({ type: "setCategory", category: c.id })}
                className={
                  "flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-sm transition-colors duration-150 " +
                  (isActive
                    ? "bg-white/[0.05] text-fg"
                    : "text-fg-soft hover:bg-white/[0.04] hover:text-fg")
                }
              >
                <c.icon
                  size={15}
                  strokeWidth={1.7}
                  className={isActive ? "text-sage-300" : "text-fg-muted"}
                />
                <span className="flex-1 text-left">{c.label}</span>
                <span className={"text-xs " + (isActive ? "text-sage-300" : "text-fg-muted")}>
                  {counts[c.id]}
                </span>
              </button>
            );
          })}
        </div>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-start justify-between gap-4 px-6 pb-5 pt-8">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{active.label}</h1>
            <p className="mt-1 text-sm text-fg-muted">{SUBTITLES[category]}</p>
          </div>
          {category === "today" && (
            <button className="btn-ghost btn-sm mt-1" onClick={handleEndDay}>
              <Moon size={14} aria-hidden="true" /> Завершить день
            </button>
          )}
        </header>
        {category !== "done" && (
          <div className="px-6 pb-3">
            <AddTaskInput category={category} />
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-16">
          {!tree ? (
            <div className="text-sm text-fg-muted">Загрузка…</div>
          ) : tasks.length === 0 ? (
            <EmptyState
              icon={active.icon}
              title={category === "done" ? "Выполненных задач пока нет" : "Здесь пока пусто"}
              hint={
                category === "today"
                  ? "Добавьте задачу выше — и она появится в списке на сегодня."
                  : "Задачи появятся здесь по мере планирования."
              }
            />
          ) : (
            <>
              <div className="mb-2 text-xs text-fg-muted">{tasks.length} задач</div>
              <ul className="space-y-px">
                {tasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    showDate={category === "upcoming"}
                  />
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
      {selectedTask && <TaskDetailPanel key={selectedTask.id} task={selectedTask} />}
      {endDayOpen && tree && (
        <EndDayDialog tasks={tree.today} onClose={() => setEndDayOpen(false)} />
      )}
    </div>
  );
}
