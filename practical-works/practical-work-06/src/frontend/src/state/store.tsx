// Глобальное состояние: кеш заметок/задач, дерево/статистика, активный вид,
// выбранный элемент, категория задач, тосты и палитра команд.
import {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";
import { tempo } from "../api/client";
import type {
  NoteOut,
  NotePatch,
  SearchResults,
  Stats,
  TaskOut,
  TaskPatch,
  TemplateOut,
  TreeData,
} from "../api/types";

export type View = "tasks" | "notes" | "graph" | "energy";
export type TaskCategory = "today" | "upcoming" | "backlog" | "done";

export interface Selected {
  kind: "note" | "task";
  id: number;
}

export type ToastTone = "info" | "success" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: number;
  text: string;
  tone: ToastTone;
  action?: ToastAction;
}

export interface AppState {
  notes: Record<number, NoteOut>;
  tasks: Record<number, TaskOut>;
  templates: TemplateOut[];
  tree: TreeData | null;
  stats: Stats | null;
  view: View;
  selected: Selected | null;
  taskCategory: TaskCategory;
  paletteOpen: boolean;
  toasts: Toast[];
}

export type AppAction =
  | { type: "setView"; view: View }
  | { type: "setCategory"; category: TaskCategory }
  | { type: "select"; selected: Selected }
  | { type: "deselect" }
  | { type: "setTree"; tree: TreeData }
  | { type: "setStats"; stats: Stats }
  | { type: "upsertNote"; note: NoteOut }
  | { type: "upsertTask"; task: TaskOut }
  | { type: "setTemplates"; templates: TemplateOut[] }
  | { type: "upsertTemplate"; template: TemplateOut }
  | { type: "removeTemplate"; id: number }
  | { type: "removeNote"; id: number }
  | { type: "removeTask"; id: number }
  | { type: "setPalette"; open: boolean }
  | { type: "togglePalette" }
  | { type: "addToast"; toast: Toast }
  | { type: "removeToast"; id: number };

const initialState: AppState = {
  notes: {},
  tasks: {},
  templates: [],
  tree: null,
  stats: null,
  view: "tasks",
  selected: null,
  taskCategory: "today",
  paletteOpen: false,
  toasts: [],
};

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "setView":
      return { ...state, view: action.view };
    case "setCategory":
      return { ...state, taskCategory: action.category };
    case "select":
      return { ...state, selected: action.selected };
    case "deselect":
      return { ...state, selected: null };
    case "setTree":
      return { ...state, tree: action.tree };
    case "setStats":
      return { ...state, stats: action.stats };
    case "upsertNote":
      return { ...state, notes: { ...state.notes, [action.note.id]: action.note } };
    case "upsertTask":
      return { ...state, tasks: { ...state.tasks, [action.task.id]: action.task } };
    case "setTemplates":
      return { ...state, templates: action.templates };
    case "upsertTemplate":
      return {
        ...state,
        templates: [
          ...state.templates.filter((t) => t.id !== action.template.id),
          action.template,
        ],
      };
    case "removeTemplate":
      return {
        ...state,
        templates: state.templates.filter((t) => t.id !== action.id),
      };
    case "removeNote": {
      const notes = { ...state.notes };
      delete notes[action.id];
      const selected =
        state.selected?.kind === "note" && state.selected.id === action.id
          ? null
          : state.selected;
      return { ...state, notes, selected };
    }
    case "removeTask": {
      const tasks = { ...state.tasks };
      delete tasks[action.id];
      const selected =
        state.selected?.kind === "task" && state.selected.id === action.id
          ? null
          : state.selected;
      return { ...state, tasks, selected };
    }
    case "setPalette":
      return { ...state, paletteOpen: action.open };
    case "togglePalette":
      return { ...state, paletteOpen: !state.paletteOpen };
    case "addToast":
      return { ...state, toasts: [...state.toasts, action.toast] };
    case "removeToast":
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };
    default:
      return state;
  }
}

interface AppContextValue {
  state: AppState;
  dispatch: Dispatch<AppAction>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  return (
    <AppContext.Provider value={{ state, dispatch }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp должен использоваться внутри AppProvider");
  }
  return ctx;
}

// ---------- тосты ----------

let toastSeq = 1;

export function showToast(
  dispatch: Dispatch<AppAction>,
  text: string,
  tone: ToastTone = "info",
  action?: ToastAction,
): void {
  const id = toastSeq++;
  dispatch({ type: "addToast", toast: { id, text, tone, action } });
  window.setTimeout(() => dispatch({ type: "removeToast", id }), 4200);
}

// ---------- вспомогательные ----------

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : "Неизвестная ошибка";
}

/** Поля, влияющие на дерево/статистику — после их изменения агрегаты перезагружаются. */
const AGGREGATE_AFFECTING = new Set([
  "title",
  "folder",
  "tags",
  "status",
  "planned_date",
  "due_date",
]);

function affectsAggregates(patch: object): boolean {
  return Object.keys(patch).some((key) => AGGREGATE_AFFECTING.has(key));
}

export async function refreshAggregates(
  dispatch: Dispatch<AppAction>,
): Promise<void> {
  try {
    const [tree, stats] = await Promise.all([tempo.tree(), tempo.stats()]);
    dispatch({ type: "setTree", tree });
    dispatch({ type: "setStats", stats });
  } catch {
    // фоновая перезагрузка дерева не критична
  }
  try {
    const templates = await tempo.templates.list();
    dispatch({ type: "setTemplates", templates });
  } catch {
    // шаблоны — дополнительный раздел, его недоступность не критична
  }
}

export async function loadInitial(dispatch: Dispatch<AppAction>): Promise<void> {
  await refreshAggregates(dispatch);
}

// ---------- открытие элементов ----------

export async function openNote(
  dispatch: Dispatch<AppAction>,
  id: number,
): Promise<void> {
  const note = await tempo.notes.get(id);
  dispatch({ type: "upsertNote", note });
  dispatch({ type: "select", selected: { kind: "note", id } });
  dispatch({ type: "setView", view: "notes" });
}

export async function openTask(
  dispatch: Dispatch<AppAction>,
  id: number,
): Promise<void> {
  const task = await tempo.tasks.get(id);
  dispatch({ type: "upsertTask", task });
  dispatch({ type: "select", selected: { kind: "task", id } });
  dispatch({ type: "setView", view: "tasks" });
}

export function openWithToast(
  dispatch: Dispatch<AppAction>,
  kind: "note" | "task",
  id: number,
): void {
  const promise =
    kind === "note" ? openNote(dispatch, id) : openTask(dispatch, id);
  promise.catch((err: unknown) => showToast(dispatch, errorText(err), "error"));
}

export async function openDailyNote(
  dispatch: Dispatch<AppAction>,
  date: string,
): Promise<void> {
  const note = await tempo.daily.get(date);
  dispatch({ type: "upsertNote", note });
  dispatch({ type: "select", selected: { kind: "note", id: note.id } });
  dispatch({ type: "setView", view: "notes" });
  void refreshAggregates(dispatch);
}

// ---------- сохранение и мутации ----------

export async function saveNote(
  dispatch: Dispatch<AppAction>,
  id: number,
  patch: NotePatch,
): Promise<NoteOut> {
  const note = await tempo.notes.update(id, patch);
  dispatch({ type: "upsertNote", note });
  if (affectsAggregates(patch)) void refreshAggregates(dispatch);
  return note;
}

export async function saveTask(
  dispatch: Dispatch<AppAction>,
  id: number,
  patch: TaskPatch,
): Promise<TaskOut> {
  const task = await tempo.tasks.update(id, patch);
  dispatch({ type: "upsertTask", task });
  if (affectsAggregates(patch)) void refreshAggregates(dispatch);
  return task;
}

export async function completeTask(
  dispatch: Dispatch<AppAction>,
  id: number,
): Promise<TaskOut> {
  const task = await tempo.tasks.complete(id);
  dispatch({ type: "upsertTask", task });
  void refreshAggregates(dispatch);
  return task;
}

export async function reopenTask(
  dispatch: Dispatch<AppAction>,
  id: number,
): Promise<TaskOut> {
  const task = await tempo.tasks.reopen(id);
  dispatch({ type: "upsertTask", task });
  void refreshAggregates(dispatch);
  return task;
}

export async function postponeTask(
  dispatch: Dispatch<AppAction>,
  id: number,
  newDate: string,
  reason: string,
): Promise<TaskOut> {
  const task = await tempo.tasks.postpone(id, { new_date: newDate, reason });
  dispatch({ type: "upsertTask", task });
  void refreshAggregates(dispatch);
  return task;
}

export async function removeNote(
  dispatch: Dispatch<AppAction>,
  id: number,
): Promise<void> {
  await tempo.notes.remove(id);
  dispatch({ type: "removeNote", id });
  void refreshAggregates(dispatch);
}

export async function removeTask(
  dispatch: Dispatch<AppAction>,
  id: number,
): Promise<void> {
  await tempo.tasks.remove(id);
  dispatch({ type: "removeTask", id });
  void refreshAggregates(dispatch);
}

// ---------- резолв wiki-ссылок ----------

/** Открывает заметку или задачу по точному совпадению title (nocase). */
export async function resolveWikiTarget(
  dispatch: Dispatch<AppAction>,
  target: string,
): Promise<void> {
  const needle = target.trim().toLowerCase();
  try {
    const res: SearchResults = await tempo.search(target.trim());
    const note = res.notes.find((n) => n.title.toLowerCase() === needle);
    if (note) {
      dispatch({ type: "upsertNote", note });
      dispatch({ type: "select", selected: { kind: "note", id: note.id } });
      dispatch({ type: "setView", view: "notes" });
      return;
    }
    const task = res.tasks.find((t) => t.title.toLowerCase() === needle);
    if (task) {
      dispatch({ type: "upsertTask", task });
      dispatch({ type: "select", selected: { kind: "task", id: task.id } });
      dispatch({ type: "setView", view: "tasks" });
      return;
    }
    showToast(dispatch, "Не найдено: " + target, "error");
  } catch (err) {
    showToast(dispatch, errorText(err), "error");
  }
}

// ---------- шаблоны задач (FR-7) ----------

export interface TemplatePayload {
  title: string;
  description?: string;
  estimate_minutes?: number | null;
  priority?: number;
  energy_demand?: number;
  tags?: string[];
}

export async function createTemplate(
  dispatch: Dispatch<AppAction>,
  payload: TemplatePayload,
): Promise<TemplateOut> {
  const template = await tempo.templates.create(payload);
  dispatch({ type: "upsertTemplate", template });
  return template;
}

/** Сохраняет задачу как шаблон и показывает тост. */
export async function saveTaskAsTemplate(
  dispatch: Dispatch<AppAction>,
  task: TaskOut,
): Promise<TemplateOut> {
  const template = await createTemplate(dispatch, {
    title: task.title,
    description: task.description || undefined,
    estimate_minutes: task.estimate_minutes,
    priority: task.priority,
    energy_demand: task.energy_demand,
    tags: task.tags,
  });
  showToast(dispatch, "Шаблон сохранён", "success");
  return template;
}

export async function applyTemplate(
  dispatch: Dispatch<AppAction>,
  id: number,
  plannedDate: string | null,
): Promise<TaskOut> {
  const task = await tempo.templates.apply(id, { planned_date: plannedDate });
  dispatch({ type: "upsertTask", task });
  void refreshAggregates(dispatch);
  return task;
}

export async function removeTemplate(
  dispatch: Dispatch<AppAction>,
  id: number,
): Promise<void> {
  await tempo.templates.remove(id);
  dispatch({ type: "removeTemplate", id });
}
