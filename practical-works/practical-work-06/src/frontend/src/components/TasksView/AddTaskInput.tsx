import { useEffect, useRef, useState } from "react";
import { LayoutTemplate, Mic, Plus, Trash2 } from "lucide-react";
import { tempo } from "../../api/client";
import { addDaysISO, formatMinutes, todayISO } from "../../lib/dates";
import {
  applyTemplate,
  errorText,
  refreshAggregates,
  removeTemplate,
  showToast,
  useApp,
  type TaskCategory,
} from "../../state/store";
import { PriorityBadge } from "../ui/PriorityBadge";

interface Props {
  category: TaskCategory;
}

const PLACEHOLDERS: Record<TaskCategory, string> = {
  today: "Добавить задачу на сегодня…",
  upcoming: "Добавить задачу на завтра…",
  backlog: "Добавить задачу без даты…",
  done: "",
};

export function AddTaskInput({ category }: Props) {
  const { state, dispatch } = useApp();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<TempoSpeechRecognition | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);

  const templates = state.templates;
  const trimmed = title.trim();
  const matchingTemplate = trimmed
    ? templates.find((t) => t.title.toLowerCase() === trimmed.toLowerCase())
    : undefined;

  const plannedFor =
    category === "today"
      ? todayISO()
      : category === "upcoming"
        ? addDaysISO(todayISO(), 1)
        : null;

  const voiceSupported =
    typeof window !== "undefined" &&
    !!(window.SpeechRecognition ?? window.webkitSpeechRecognition);

  // закрытие попапа шаблонов по клику вне
  useEffect(() => {
    if (!tplOpen) return;
    const onDown = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
        setTplOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [tplOpen]);

  // остановить распознавание при размонтировании
  useEffect(() => {
    return () => {
      try {
        recRef.current?.abort();
      } catch {
        // игнорируем
      }
    };
  }, []);

  const startVoice = () => {
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = "ru-RU";
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const transcript = ev.results[0]?.[0]?.transcript ?? "";
        if (transcript.trim()) setTitle(transcript.trim());
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const add = async () => {
    const text = title.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      const body: {
        title: string;
        planned_date: string | null;
        estimate_minutes?: number;
        priority?: number;
        energy_demand?: number;
      } = { title: text, planned_date: plannedFor };
      // FR-6 (локально, без нейросети): подсказки по похожим задачам
      try {
        const ins = await tempo.insights.taskDefaults(text);
        if (ins.matched) {
          if (ins.estimate_minutes != null) body.estimate_minutes = ins.estimate_minutes;
          if (ins.priority != null) body.priority = ins.priority;
          if (ins.energy_demand != null) body.energy_demand = ins.energy_demand;
        }
      } catch {
        // подсказки необязательны
      }
      const task = await tempo.tasks.create(body);
      dispatch({ type: "upsertTask", task });
      await refreshAggregates(dispatch);
      setTitle("");
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const applyTpl = async (id: number) => {
    if (busy) return;
    setBusy(true);
    try {
      await applyTemplate(dispatch, id, plannedFor);
      showToast(dispatch, "Задача создана из шаблона", "success");
      setTplOpen(false);
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const deleteTpl = async (id: number) => {
    try {
      await removeTemplate(dispatch, id);
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-3 rounded-input border border-line bg-ink-850 px-3.5 py-2.5 transition-colors duration-150 focus-within:border-sage-600">
        <Plus size={15} className="shrink-0 text-fg-muted" aria-hidden="true" />
        <input
          value={title}
          disabled={busy}
          placeholder={PLACEHOLDERS[category]}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void add();
          }}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted"
        />
        <button
          type="button"
          className={
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors duration-150 " +
            (listening ? "text-sage-300" : "text-fg-muted hover:text-fg")
          }
          title={
            voiceSupported ? "Голосовой ввод" : "Голосовой ввод недоступен в этом браузере"
          }
          aria-label="Голосовой ввод"
          disabled={!voiceSupported || busy}
          onClick={startVoice}
        >
          <Mic size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors duration-150 hover:text-fg"
          title="Шаблоны задач"
          aria-label="Шаблоны задач"
          aria-expanded={tplOpen}
          disabled={busy}
          onClick={() => setTplOpen((o) => !o)}
        >
          <LayoutTemplate size={15} aria-hidden="true" />
        </button>
      </div>
      {matchingTemplate && !busy && (
        <button
          onClick={() => void applyTpl(matchingTemplate.id)}
          className="mt-1.5 block w-full rounded-input border border-dashed border-sage-600/40 bg-sage-500/5 px-3 py-2 text-left text-xs text-sage-300 transition-colors duration-150 hover:bg-sage-500/10"
        >
          Использовать шаблон «{matchingTemplate.title}»
        </button>
      )}
      {tplOpen && (
        <div
          ref={popupRef}
          className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-card border border-line bg-ink-800 shadow-lift"
        >
          <div className="border-b border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.08em] text-fg-muted">
            Шаблоны
          </div>
          <div className="max-h-64 overflow-y-auto p-1.5">
            {templates.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-fg-muted">
                Шаблонов пока нет — сохраните задачу как шаблон из панели деталей.
              </div>
            ) : (
              templates.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center gap-2 rounded-[10px] px-2.5 py-2 transition-colors duration-150 hover:bg-white/[0.04]"
                >
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => void applyTpl(t.id)}
                  >
                    <span className="block truncate text-sm text-fg">{t.title}</span>
                    <span className="mt-0.5 flex items-center gap-2 text-xs text-fg-muted">
                      <PriorityBadge priority={t.priority} />
                      {t.estimate_minutes != null && <span>{formatMinutes(t.estimate_minutes)}</span>}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors duration-150 hover:bg-clay/10 hover:text-clay"
                    title="Удалить шаблон"
                    aria-label={"Удалить шаблон «" + t.title + "»"}
                    onClick={() => void deleteTpl(t.id)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}