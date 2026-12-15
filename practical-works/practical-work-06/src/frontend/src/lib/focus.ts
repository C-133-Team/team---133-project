// Фокус-таймер (Pomodoro): 25 минут работы / 5 минут перерыва.
// Состояние хранится в localStorage ('tempo.focus') и доступно всем
// компонентам через useSyncExternalStore (перерисовываются только подписчики).
import { useSyncExternalStore } from "react";

export const WORK_MINUTES = 25;
export const BREAK_MINUTES = 5;

const STORAGE_KEY = "tempo.focus";

export interface FocusState {
  taskId: number;
  title: string;
  phase: "work" | "break";
  remaining: number; // секунды
  total: number; // секунды
  running: boolean;
}

function loadState(): FocusState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FocusState;
    if (
      typeof parsed.remaining !== "number" ||
      typeof parsed.total !== "number" ||
      typeof parsed.running !== "boolean" ||
      typeof parsed.taskId !== "number" ||
      typeof parsed.title !== "string"
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

let state: FocusState | null = loadState();
const listeners = new Set<() => void>();

function persist(): void {
  try {
    if (state) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // приватный режим — игнорируем
  }
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function getFocusState(): FocusState | null {
  return state;
}

export function subscribeFocus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFocus(): FocusState | null {
  return useSyncExternalStore(subscribeFocus, getFocusState);
}

export function startFocus(taskId: number, title: string): void {
  state = {
    taskId,
    title,
    phase: "work",
    remaining: WORK_MINUTES * 60,
    total: WORK_MINUTES * 60,
    running: true,
  };
  persist();
  notify();
  // запросим разрешение на уведомления заранее (если API доступен)
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    try {
      void Notification.requestPermission();
    } catch {
      // игнорируем
    }
  }
}

export function toggleFocusPause(): void {
  if (!state) return;
  state = { ...state, running: !state.running };
  persist();
  notify();
}

export function stopFocus(): void {
  state = null;
  persist();
  notify();
}

export function setFocusState(next: FocusState | null): void {
  state = next;
  persist();
  notify();
}