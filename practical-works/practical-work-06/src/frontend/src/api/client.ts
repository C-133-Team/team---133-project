// Обёртка fetch для API Tempo: JSON, проброс ошибок {detail} из контракта.
import type {
  Backlink,
  EnergyProfile,
  EnergySchedule,
  GraphData,
  InsightsOut,
  NoteOut,
  NotePatch,
  SearchResults,
  Stats,
  TagOut,
  TaskLogEntry,
  TaskOut,
  TaskPatch,
  TemplateOut,
  TreeData,
} from "./types";

const BASE = "/api";

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      headers: { "Content-Type": "application/json" },
      ...init,
    });
  } catch {
    throw new ApiError(0, "Сервер недоступен — проверьте, что бэкенд запущен");
  }
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let detail = "HTTP " + String(res.status);
    try {
      const data: unknown = await res.json();
      if (data && typeof data === "object" && "detail" in data) {
        const d = (data as { detail: unknown }).detail;
        if (typeof d === "string") detail = d;
      }
    } catch {
      // тело ответа не JSON — оставляем код ошибки
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string): Promise<T> => request<T>(path),
  post: <T>(path: string, body?: unknown): Promise<T> =>
    request<T>(path, {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  put: <T>(path: string, body?: unknown): Promise<T> =>
    request<T>(path, {
      method: "PUT",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  patch: <T>(path: string, body: unknown): Promise<T> =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  del: <T = void>(path: string): Promise<T> =>
    request<T>(path, { method: "DELETE" }),
};

function queryString(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") sp.set(key, value);
  }
  const s = sp.toString();
  return s ? "?" + s : "";
}

// Типизированные эндпоинты Tempo (контракт v0.1.0).
export const tempo = {
  notes: {
    list: (params: { q?: string; tag?: string; folder?: string } = {}) =>
      api.get<NoteOut[]>("/notes" + queryString(params)),
    get: (id: number) => api.get<NoteOut>("/notes/" + id),
    create: (body: {
      title: string;
      content?: string;
      folder?: string | null;
      tags?: string[];
    }) => api.post<NoteOut>("/notes", body),
    update: (id: number, body: NotePatch) =>
      api.patch<NoteOut>("/notes/" + id, body),
    remove: (id: number) => api.del("/notes/" + id),
    backlinks: (id: number) =>
      api.get<Backlink[]>("/notes/" + id + "/backlinks"),
  },
  daily: {
    get: (date: string) => api.get<NoteOut>("/daily/" + date),
    update: (date: string, body: { content?: string; tags?: string[] }) =>
      api.put<NoteOut>("/daily/" + date, body),
  },
  tasks: {
    list: (params: {
      status?: string;
      date?: string;
      due_before?: string;
      q?: string;
      tag?: string;
    } = {}) => api.get<TaskOut[]>("/tasks" + queryString(params)),
    get: (id: number) => api.get<TaskOut>("/tasks/" + id),
    create: (body: {
      title: string;
      description?: string;
      planned_date?: string | null;
      due_date?: string | null;
      estimate_minutes?: number;
      priority?: number;
      energy_demand?: number;
      tags?: string[];
    }) => api.post<TaskOut>("/tasks", body),
    update: (id: number, body: TaskPatch) =>
      api.patch<TaskOut>("/tasks/" + id, body),
    remove: (id: number) => api.del("/tasks/" + id),
    complete: (id: number) =>
      api.post<TaskOut>("/tasks/" + id + "/complete", {}),
    reopen: (id: number) =>
      api.post<TaskOut>("/tasks/" + id + "/reopen", {}),
    postpone: (id: number, body: { new_date: string; reason: string }) =>
      api.post<TaskOut>("/tasks/" + id + "/postpone", body),
    logs: (id: number) =>
      api.get<TaskLogEntry[]>("/tasks/" + id + "/logs"),
  },
  templates: {
    list: () => api.get<TemplateOut[]>("/templates"),
    create: (body: {
      title: string;
      description?: string;
      estimate_minutes?: number | null;
      priority?: number;
      energy_demand?: number;
      tags?: string[];
    }) => api.post<TemplateOut>("/templates", body),
    update: (id: number, body: {
      title?: string;
      description?: string;
      estimate_minutes?: number | null;
      priority?: number;
      energy_demand?: number;
      tags?: string[];
    }) => api.patch<TemplateOut>("/templates/" + id, body),
    remove: (id: number) => api.del("/templates/" + id),
    apply: (id: number, body: { planned_date?: string | null }) =>
      api.post<TaskOut>("/templates/" + id + "/apply", body),
  },
  insights: {
    taskDefaults: (title?: string, tags?: string[]) =>
      api.get<InsightsOut>(
        "/insights/task-defaults" +
          queryString({
            title,
            tags: tags && tags.length > 0 ? tags.join(",") : undefined,
          }),
      ),
  },
  tags: {
    list: () => api.get<TagOut[]>("/tags"),
    create: (body: { name: string }) => api.post<TagOut>("/tags", body),
    remove: (id: number) => api.del("/tags/" + id),
  },
  search: (q: string) =>
    api.get<SearchResults>("/search?q=" + encodeURIComponent(q)),
  graph: () => api.get<GraphData>("/graph"),
  tree: () => api.get<TreeData>("/tree"),
  energy: {
    profile: (days = 30) =>
      api.get<EnergyProfile>("/energy/profile?days=" + days),
    schedule: (date: string) =>
      api.get<EnergySchedule>("/energy/schedule?date=" + date),
  },
  stats: () => api.get<Stats>("/stats"),
  health: () => api.get<{ status: string; version: string }>("/health"),
  seed: () =>
    api.post<{ seeded: boolean; counts: Record<string, number> }>("/dev/seed"),
};
