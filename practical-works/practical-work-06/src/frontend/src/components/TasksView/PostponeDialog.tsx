import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { TaskOut } from "../../api/types";
import { addDaysISO, todayISO } from "../../lib/dates";
import { errorText, postponeTask, showToast, useApp } from "../../state/store";

const REASONS = [
  "Не хватило времени",
  "Слишком большая задача",
  "Изменились приоритеты",
  "Жду внешнюю зависимость",
  "Другое",
];

interface Props {
  task: TaskOut;
  onClose: () => void;
  onDone?: () => void;
}

export function PostponeDialog({ task, onClose, onDone }: Props) {
  const { state, dispatch } = useApp();
  const [reason, setReason] = useState(REASONS[0]);
  const [custom, setCustom] = useState("");
  const [newDate, setNewDate] = useState(addDaysISO(todayISO(), 1));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finalReason = (reason === "Другое" ? custom : reason).trim();

  // FR-6: топ-3 частые причины из статистики как быстрые чипы
  const topReasons = useMemo(() => {
    const reasons = state.stats?.postpone_reasons ?? [];
    return [...reasons]
      .filter((r) => r.reason.trim())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);
  }, [state.stats]);

  const pickReason = (r: string) => {
    if (REASONS.includes(r)) {
      setReason(r);
      setCustom("");
    } else {
      setReason("Другое");
      setCustom(r);
    }
  };

  const submit = async () => {
    if (!finalReason) {
      setError("Укажите причину переноса");
      return;
    }
    if (!newDate) {
      setError("Укажите новую дату");
      return;
    }
    setSubmitting(true);
    setError(null);
    const oldScore = task.priority_score;
    try {
      const updated = await postponeTask(dispatch, task.id, newDate, finalReason);
      showToast(
        dispatch,
        "Приоритет пересчитан: " +
          oldScore.toFixed(2) +
          " → " +
          updated.priority_score.toFixed(2),
        "success",
      );
      onDone?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSubmitting(false);
    }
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
          <h2 className="text-base font-semibold tracking-tight">Перенести задачу</h2>
          <button
            className="flex h-10 w-10 items-center justify-center text-fg-muted transition-colors duration-150 hover:text-fg"
            title="Закрыть"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        <div className="flex flex-col gap-3.5 px-5 py-4">
          <p className="truncate text-sm text-fg-muted">{task.title}</p>
          {topReasons.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-fg-muted">Частые причины:</span>
              {topReasons.map((r) => (
                <button
                  key={r.reason}
                  type="button"
                  onClick={() => pickReason(r.reason)}
                  className="rounded-full border border-line bg-white/[0.04] px-2.5 py-1 text-xs text-fg-soft transition-colors duration-150 hover:bg-sage-500/10 hover:text-sage-300"
                  title={"Использовалась " + r.count + " раз"}
                >
                  {r.reason}
                </button>
              ))}
            </div>
          )}
          <label className="block">
            <span className="mb-1 block text-xs text-fg-muted">Причина переноса *</span>
            <select
              className="field-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          {reason === "Другое" && (
            <label className="block">
              <span className="mb-1 block text-xs text-fg-muted">Своя причина *</span>
              <input
                className="field-input"
                autoFocus
                value={custom}
                placeholder="Опишите причину…"
                onChange={(e) => setCustom(e.target.value)}
              />
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-xs text-fg-muted">Новая плановая дата *</span>
            <input
              type="date"
              className="field-input"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
          </label>
          {error && <div className="text-xs text-clay">{error}</div>}
          <p className="text-xs leading-relaxed text-fg-muted">
            Причина попадёт в историю задачи, а приоритет будет пересчитан — переносы повышают его вес.
          </p>
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          <button className="btn-ghost btn-sm" onClick={onClose} disabled={submitting}>
            Отмена
          </button>
          <button
            className="btn-primary btn-sm"
            onClick={() => void submit()}
            disabled={submitting}
          >
            {submitting ? "Перенос…" : "Перенести"}
          </button>
        </div>
      </div>
    </div>
  );
}
