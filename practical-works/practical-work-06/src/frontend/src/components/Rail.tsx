import {
  Activity,
  FileText,
  ListTodo,
  Search,
  Sun,
  Timer,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import {
  errorText,
  openDailyNote,
  showToast,
  useApp,
  type View,
} from "../state/store";
import { todayISO } from "../lib/dates";
import { useFocus } from "../lib/focus";
import { Tooltip } from "./Tooltip";

const TABS: Array<{ id: View; label: string; icon: LucideIcon }> = [
  { id: "tasks", label: "Мои задачи", icon: ListTodo },
  { id: "notes", label: "Заметки", icon: FileText },
  { id: "graph", label: "Граф связей", icon: Waypoints },
  { id: "energy", label: "Энергия", icon: Activity },
];

export function Rail() {
  const { state, dispatch } = useApp();
  const stats = state.stats;
  const focus = useFocus();

  const openDaily = () => {
    openDailyNote(dispatch, todayISO()).catch((err: unknown) =>
      showToast(dispatch, errorText(err), "error"),
    );
  };

  return (
    <nav
      className="z-10 flex h-full w-16 shrink-0 flex-col items-center border-r border-line bg-ink-900/95 py-4"
      aria-label="Основная навигация"
    >
      <div className="font-display text-[13px] italic leading-none text-sage-300" title="Tempo">
        Tempo
      </div>
      <div className="mt-6 flex flex-col items-center gap-1.5">
        {TABS.map((tab) => {
          const active = state.view === tab.id;
          return (
            <Tooltip key={tab.id} label={tab.label}>
              <button
                className={active ? "rail-btn active" : "rail-btn"}
                aria-label={tab.label}
                aria-current={active ? "page" : undefined}
                onClick={() => dispatch({ type: "setView", view: tab.id })}
              >
                <tab.icon size={18} strokeWidth={1.7} aria-hidden="true" />
              </button>
            </Tooltip>
          );
        })}
        <div className="my-2 h-px w-6 bg-line" />
        <Tooltip label="Поиск (Ctrl+K)">
          <button
            className="rail-btn"
            aria-label="Поиск (Ctrl+K)"
            onClick={() => dispatch({ type: "setPalette", open: true })}
          >
            <Search size={18} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </Tooltip>
        <Tooltip label="Сегодняшняя заметка">
          <button
            className="rail-btn"
            aria-label="Сегодняшняя заметка"
            onClick={openDaily}
          >
            <Sun size={18} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </Tooltip>
      </div>
      <div className="mt-auto flex flex-col items-center gap-3.5">
        {focus && (
          <Tooltip label={"Фокус: " + focus.title}>
            <div
              className="flex flex-col items-center gap-1"
              role="img"
              aria-label={"Фокус-таймер: " + focus.title}
            >
              <Timer
                size={14}
                strokeWidth={1.7}
                aria-hidden="true"
                className={focus.running ? "text-sage-300" : "text-fg-muted"}
              />
              <span className="text-xs leading-none text-fg-muted">
                {Math.max(1, Math.ceil(focus.remaining / 60))}
              </span>
            </div>
          </Tooltip>
        )}
        {stats && (
          <>
            <Tooltip
              label={stats.tasks_todo + " активных · " + stats.tasks_done + " выполнено"}
            >
              <div
                className="flex flex-col items-center gap-1"
                role="img"
                aria-label={stats.tasks_todo + stats.tasks_done + " задач всего"}
              >
                <ListTodo size={14} strokeWidth={1.7} className="text-fg-muted" aria-hidden="true" />
                <span className="text-xs leading-none text-fg-muted">
                  {stats.tasks_todo + stats.tasks_done}
                </span>
              </div>
            </Tooltip>
            <Tooltip label={"Заметок: " + stats.notes}>
              <div
                className="flex flex-col items-center gap-1"
                role="img"
                aria-label={"Заметок: " + stats.notes}
              >
                <FileText size={14} strokeWidth={1.7} className="text-fg-muted" aria-hidden="true" />
                <span className="text-xs leading-none text-fg-muted">{stats.notes}</span>
              </div>
            </Tooltip>
          </>
        )}
      </div>
    </nav>
  );
}
