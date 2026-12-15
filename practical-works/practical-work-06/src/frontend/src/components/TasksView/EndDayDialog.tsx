import { useState } from "react";
import { Check, Moon, X } from "lucide-react";
import type { TaskOut } from "../../api/types";
import { addDaysISO, todayISO } from "../../lib/dates";
import {
  postponeTask,
  refreshAggregates,
  showToast,
  useApp,
} from "../../state/store";

interface Props {
  tasks: TaskOut[];
  onClose: () => void;
}

// «Завершить день»: выбранные задачи переносятся на завтра
// с причиной «Завершение дня» (последовательно, FR-1).
export function EndDayDialog({ tasks, onClose }: Props) {
  const { dispatch } = useApp();
  const [checked, setChecked] = useState<Set<number>>(
    () => new Set(tasks.map((t) => t.id)),
  );
  const [busy, setBusy] = useState(false);

  const toggle = (id: number) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submit = async () => {
    const selected = tasks.filter((t) => checked.has(t.id));
    if (selected.length === 0) {
      onClose();
      return;
    }
    if (busy) return;
    setBusy(true);
    let ok = 0;
    let fail = 0;
    const tomorrow = addDaysISO(todayISO(), 1);
    for (const t of selected) {
      try {
        await postponeTask(dispatch, t.id, tomorrow, "Завершение дня");
        ok += 1;
      } catch {
        fail += 1;
      }
    }
    await refreshAggregates(dispatch);
    if (fail > 0) {
      showToast(
        dispatch,
        "Перенесено " + ok + ", не удалось " + fail,
        "error",
      );
    } else {
      showToast(dispatch, "Перенесено " + ok + " задач на завтра", "success");
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex animate-fade-in items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md animate-rise-in rounded-card border border-line bg-ink-800 shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <Moon size={15} className="text-sage-300" aria-hidden="true" /> Завершить день
          </h2>
          <button
            className="flex h-10 w-10 items-center justify-center text-fg-muted transition-colors duration-150 hover:text-fg"
            title="Закрыть"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
        <div className="max-h-[50vh] overflow-y-auto px-5 py-4">
          <p className="mb-3 text-sm text-fg-muted">
            Выбранные задачи будут перенесены на завтра с причиной «Завершение дня»:
          </p>
          <ul className="space-y-0.5">
            {tasks.map((t) => {
              const isChecked = checked.has(t.id);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    aria-label={t.title}
                    onClick={() => toggle(t.id)}
                    disabled={busy}
                    className="flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors duration-150 hover:bg-white/[0.04]"
                  >
                    <span className={"task-check-btn" + (isChecked ? " checked" : "")}>
                      {isChecked ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-fg">{t.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          <button className="btn-ghost btn-sm" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button className="btn-primary btn-sm" onClick={() => void submit()} disabled={busy}>
            {busy ? "Перенос…" : "Перенести задачи"}
          </button>
        </div>
      </div>
    </div>
  );
}