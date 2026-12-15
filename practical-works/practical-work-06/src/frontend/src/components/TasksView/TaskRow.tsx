import { useState } from "react";
import { CalendarDays, Check, Clock, Timer } from "lucide-react";
import type { TaskOut } from "../../api/types";
import {
  completeTask,
  errorText,
  openWithToast,
  reopenTask,
  saveTaskAsTemplate,
  showToast,
  useApp,
} from "../../state/store";
import {
  dayLabel,
  daysFromToday,
  formatMinutes,
  formatShortDate,
} from "../../lib/dates";
import { startFocus } from "../../lib/focus";
import { EnergyMeter } from "../ui/EnergyMeter";
import { PriorityBadge } from "../ui/PriorityBadge";

interface Props {
  task: TaskOut;
  showDate?: boolean;
}

export function TaskRow({ task, showDate }: Props) {
  const { state, dispatch } = useApp();
  const [busy, setBusy] = useState(false);
  const done = task.status === "done";
  const overdue = !done && task.due_date != null && daysFromToday(task.due_date) < 0;

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (done) {
        await reopenTask(dispatch, task.id);
      } else {
        const updated = await completeTask(dispatch, task.id);
        const hasTemplate = state.templates.some(
          (t) => t.title.toLowerCase() === task.title.trim().toLowerCase(),
        );
        showToast(
          dispatch,
          "Задача выполнена",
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

  const checkLabel = (done ? "Вернуть в работу: " : "Выполнить: ") + task.title;

  return (
    <li
      className={
        "group flex items-center gap-3 rounded-card px-3 py-2.5 transition-all duration-300 hover:bg-white/[0.04]" +
        (done ? " opacity-70" : "")
      }
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={checkLabel}
        disabled={busy}
        onClick={() => void toggle()}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] transition-colors duration-150 hover:bg-white/[0.05]"
      >
        <span className={"task-check-btn" + (done ? " checked" : "")}>
          <Check size={13} strokeWidth={3} aria-hidden="true" />
        </span>
      </button>
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={() => openWithToast(dispatch, "task", task.id)}
      >
        <span
          className={
            "block truncate text-sm " +
            (done ? "text-fg-muted line-through decoration-fg-muted/60" : "text-fg")
          }
        >
          {task.title}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
          {!done && showDate && task.planned_date != null && (
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={12} aria-hidden="true" />
              {dayLabel(task.planned_date)}
            </span>
          )}
          {done && task.completed_at != null && (
            <span className="inline-flex items-center gap-1">
              <Check size={12} aria-hidden="true" />
              {formatShortDate(task.completed_at.slice(0, 10))}
            </span>
          )}
          {task.due_date != null && !done && (
            <span className={"inline-flex items-center gap-1 " + (overdue ? "text-clay" : "")}>
              <Clock size={12} aria-hidden="true" />
              до {formatShortDate(task.due_date)}
              {overdue && " · просрочено"}
            </span>
          )}
          <PriorityBadge priority={task.priority} />
          {task.estimate_minutes != null && (
            <span className="inline-flex items-center gap-1">
              <Timer size={12} aria-hidden="true" />
              {formatMinutes(task.estimate_minutes)}
            </span>
          )}
          <EnergyMeter level={task.energy_demand} />
        </span>
      </button>
      {!done && (
        <button
          type="button"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-fg-muted opacity-0 transition-opacity duration-150 hover:bg-sage-500/10 hover:text-sage-300 focus-visible:opacity-100 group-hover:opacity-100"
          title="Фокус-таймер (25 минут)"
          aria-label={"Фокус на задаче: " + task.title}
          onClick={() => startFocus(task.id, task.title)}
        >
          <Timer size={15} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}