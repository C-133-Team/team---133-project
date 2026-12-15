import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, ListTodo, Search } from "lucide-react";
import type { NoteOut, TaskOut } from "../api/types";
import { tempo } from "../api/client";
import { openWithToast, useApp } from "../state/store";
import { dayLabel } from "../lib/dates";

interface Row {
  type: "note" | "task";
  item: NoteOut | TaskOut;
  key: string;
}

export function CommandPalette() {
  const { state, dispatch } = useApp();
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<NoteOut[]>([]);
  const [tasks, setTasks] = useState<TaskOut[]>([]);
  const [loading, setLoading] = useState(false);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const open = state.paletteOpen;

  // глобальные клавиши: Ctrl+K — открыть/закрыть, Esc — закрыть
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        dispatch({ type: "togglePalette" });
      } else if (e.key === "Escape") {
        dispatch({ type: "setPalette", open: false });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch]);

  const fetchResults = async (q: string) => {
    setLoading(true);
    try {
      if (q.trim()) {
        const res = await tempo.search(q.trim());
        setNotes(res.notes);
        setTasks(res.tasks);
      } else {
        const [ns, ts] = await Promise.all([
          tempo.notes.list(),
          tempo.tasks.list({ status: "all" }),
        ]);
        const byUpdated = (a: { updated_at: string }, b: { updated_at: string }) =>
          b.updated_at.localeCompare(a.updated_at);
        setNotes(ns.slice().sort(byUpdated).slice(0, 5));
        setTasks(ts.slice().sort(byUpdated).slice(0, 5));
      }
      setIndex(0);
    } catch {
      setNotes([]);
      setTasks([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());
    void fetchResults("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // debounce 150 мс на ввод
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      void fetchResults(query);
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open]);

  const rows: Row[] = useMemo(() => {
    const noteRows: Row[] = notes.map((n) => ({
      type: "note",
      item: n,
      key: "note:" + n.id,
    }));
    const taskRows: Row[] = tasks.map((t) => ({
      type: "task",
      item: t,
      key: "task:" + t.id,
    }));
    return [...noteRows, ...taskRows];
  }, [notes, tasks]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.querySelector('[data-idx="' + index + '"]')?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!open) return null;

  const openRow = (row: Row | undefined) => {
    if (!row) return;
    openWithToast(dispatch, row.type, row.item.id);
    dispatch({ type: "setPalette", open: false });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => (rows.length === 0 ? 0 : (i + 1) % rows.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) =>
        rows.length === 0 ? 0 : (i - 1 + rows.length) % rows.length,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      openRow(rows[index]);
    }
  };

  const rowCls = (active: boolean) =>
    "flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-sm transition-colors duration-75 " +
    (active ? "bg-sage-500/10 text-fg" : "text-fg-soft");

  return (
    <div
      className="fixed inset-0 z-[60] flex animate-fade-in items-start justify-center bg-black/55 px-4 pt-[14vh]"
      onClick={() => dispatch({ type: "setPalette", open: false })}
    >
      <div
        className="w-full max-w-[560px] animate-rise-in overflow-hidden rounded-card border border-line bg-ink-800 shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search size={15} className="shrink-0 text-fg-muted" />
          <input
            ref={inputRef}
            value={query}
            placeholder="Поиск заметок и задач…"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted"
          />
          <span className="kbd">Esc</span>
        </div>
        <div ref={listRef} className="max-h-[46vh] overflow-y-auto p-2">
          {loading && query.trim() ? (
            <div className="px-3 py-2 text-xs text-fg-muted">Поиск…</div>
          ) : rows.length === 0 ? (
            <div className="px-3 py-2 text-xs text-fg-muted">Ничего не найдено</div>
          ) : (
            <>
              {notes.length > 0 && (
                <>
                  <div className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-[0.08em] text-fg-muted">
                    {query.trim() ? "Заметки" : "Недавние заметки"}
                  </div>
                  {notes.map((n, i) => (
                    <button
                      key={n.id}
                      data-idx={i}
                      className={rowCls(index === i)}
                      onMouseEnter={() => setIndex(i)}
                      onClick={() => openRow(rows[i])}
                    >
                      <FileText size={14} className="shrink-0 text-fg-muted" />
                      <span className="min-w-0 flex-1 truncate">{n.title}</span>
                      {n.folder && (
                        <span className="text-xs text-fg-muted">{n.folder}</span>
                      )}
                    </button>
                  ))}
                </>
              )}
              {tasks.length > 0 && (
                <>
                  <div className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-[0.08em] text-fg-muted">
                    {query.trim() ? "Задачи" : "Недавние задачи"}
                  </div>
                  {tasks.map((t, i) => {
                    const flat = notes.length + i;
                    return (
                      <button
                        key={t.id}
                        data-idx={flat}
                        className={rowCls(index === flat)}
                        onMouseEnter={() => setIndex(flat)}
                        onClick={() => openRow(rows[flat])}
                      >
                        <ListTodo size={14} className="shrink-0 text-fg-muted" />
                        <span className="min-w-0 flex-1 truncate">{t.title}</span>
                        {t.planned_date && (
                          <span className="text-xs text-fg-muted">
                            {dayLabel(t.planned_date)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </>
              )}
            </>
          )}
        </div>
        <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-fg-muted">
          <span className="flex items-center gap-1">
            <span className="kbd">↑</span>
            <span className="kbd">↓</span> навигация
          </span>
          <span className="flex items-center gap-1">
            <span className="kbd">Enter</span> открыть
          </span>
          <span className="flex items-center gap-1">
            <span className="kbd">Esc</span> закрыть
          </span>
        </div>
      </div>
    </div>
  );
}
