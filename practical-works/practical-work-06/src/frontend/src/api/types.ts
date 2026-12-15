// Типы данных из контракта API Tempo v0.1.0 (едины для бэкенда и фронтенда).

export interface NoteOut {
  id: number;
  title: string;
  content: string;
  folder: string | null;
  is_daily: boolean;
  daily_date: string | null;
  created_at: string;
  updated_at: string;
  tags: string[];
}

export type TaskStatus = "todo" | "done";

export interface TaskOut {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  planned_date: string | null;
  due_date: string | null;
  estimate_minutes: number | null;
  priority: number; // 1..5, 1 = наивысший
  energy_demand: number; // 1..5
  priority_score: number;
  postpone_count: number;
  last_postpone_reason: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  tags: string[];
}

export interface NotePatch {
  title?: string;
  content?: string;
  folder?: string | null;
  tags?: string[];
}

export interface TaskPatch {
  title?: string;
  description?: string;
  planned_date?: string | null;
  due_date?: string | null;
  estimate_minutes?: number | null;
  priority?: number;
  energy_demand?: number;
  tags?: string[];
}

export interface TagOut {
  id: number;
  name: string;
  note_count: number;
  task_count: number;
}

export interface Backlink {
  kind: "note" | "task";
  id: number;
  title: string;
  snippet: string;
}

export interface GraphNode {
  id: string; // "note:<id>" | "task:<id>"
  kind: "note" | "task";
  title: string;
  weight: number;
}

export interface GraphLink {
  source: string;
  target: string;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface FolderNode {
  name: string;
  children: FolderNode[];
}

export interface TreeNote {
  id: number;
  title: string;
  folder: string | null;
}

export interface TreeData {
  folders: FolderNode[];
  notes: TreeNote[];
  today: TaskOut[];
  upcoming: TaskOut[];
  backlog: TaskOut[];
  done: TaskOut[];
}

export interface EnergyBucket {
  hour: number; // 0..23
  score: number; // 0..1
  completions: number;
  minutes: number;
}

export interface EnergyRange {
  start: number;
  end: number;
  score: number;
}

export interface EnergyProfile {
  days: number;
  sample_size: number;
  has_data: boolean;
  buckets: EnergyBucket[];
  peak: EnergyRange | null;
  valley: EnergyRange | null;
}

export interface ScheduleItem {
  task: TaskOut;
  suggested_start_hour: number | null;
  source: "planned" | "backlog";
}

export interface EnergySchedule {
  date: string;
  has_data: boolean;
  items: ScheduleItem[];
}

export interface PostponeReasonStat {
  reason: string;
  count: number;
}

export interface Stats {
  notes: number;
  tasks_todo: number;
  tasks_done: number;
  tags: number;
  links: number;
  postpone_reasons: PostponeReasonStat[];
}

export type TaskLogEvent = "created" | "edited" | "completed" | "reopened" | "postponed";

export interface TaskLogEntry {
  event: TaskLogEvent;
  at: string;
  payload: Record<string, unknown>;
}

export interface SearchResults {
  notes: NoteOut[];
  tasks: TaskOut[];
}

export interface TemplateOut {
  id: number;
  title: string;
  description: string;
  estimate_minutes: number | null;
  priority: number;
  energy_demand: number;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface InsightsOut {
  estimate_minutes: number | null;
  priority: number | null;
  energy_demand: number | null;
  sample_size: number;
  matched: boolean;
}
