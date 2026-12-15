import { useEffect } from "react";
import { Pause, Play, Timer, X } from "lucide-react";
import {
  BREAK_MINUTES,
  getFocusState,
  setFocusState,
  stopFocus,
  toggleFocusPause,
  useFocus,
  WORK_MINUTES,
} from "../lib/focus";
import { showToast, useApp } from "../state/store";

// Плавающая мини-панель Pomodoro + тикающий интервал.
// Монтируется один раз в App; интерфейс не блокирует.
export function FocusTimer() {
  const focus = useFocus();
  const { dispatch } = useApp();

  useEffect(() => {
    if (!focus || !focus.running) return;
    const id = window.setInterval(() => {
      const cur = getFocusState();
      if (!cur || !cur.running) return;
      if (cur.remaining <= 1) {
        const nextPhase = cur.phase === "work" ? "break" : "work";
        const total = (nextPhase === "work" ? WORK_MINUTES : BREAK_MINUTES) * 60;
        setFocusState({ ...cur, phase: nextPhase, remaining: total, total });
        const text =
          nextPhase === "break"
            ? "Работа завершена — перерыв 5 минут"
            : "Перерыв завершён — за работу!";
        showToast(dispatch, text, "success");
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification(nextPhase === "break" ? "Tempo: перерыв" : "Tempo: пора работать", {
              body: cur.title,
            });
          } catch {
            // уведомления недоступны — игнорируем
          }
        }
      } else {
        setFocusState({ ...cur, remaining: cur.remaining - 1 });
      }
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.running, focus?.taskId, dispatch]);

  if (!focus) return null;

  const minutes = Math.floor(focus.remaining / 60);
  const seconds = focus.remaining % 60;

  return (
    <div className="fixed bottom-6 left-6 z-[70] w-[280px] rounded-card border border-line bg-ink-800 p-4 shadow-lift">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs uppercase tracking-[0.08em] text-fg-muted">
          <Timer
            size={13}
            aria-hidden="true"
            className={focus.phase === "work" ? "text-sage-300" : "text-sand"}
          />
          {focus.phase === "work" ? "Фокус" : "Перерыв"}
        </span>
        <button
          className="flex h-8 w-8 items-center justify-center rounded-md text-fg-muted transition-colors duration-150 hover:text-fg"
          title="Закрыть таймер"
          aria-label="Закрыть таймер"
          onClick={stopFocus}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-2 font-mono text-2xl tabular-nums leading-none">
        {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
      </div>
      <div className="mt-2 truncate text-sm text-fg-soft" title={focus.title}>
        {focus.title}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button className="btn-ghost btn-sm flex-1" onClick={toggleFocusPause}>
          {focus.running ? (
            <Pause size={13} aria-hidden="true" />
          ) : (
            <Play size={13} aria-hidden="true" />
          )}
          {focus.running ? "Пауза" : "Продолжить"}
        </button>
      </div>
    </div>
  );
}