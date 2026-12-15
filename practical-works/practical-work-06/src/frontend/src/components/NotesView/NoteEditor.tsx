import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, FileText, Sun, Trash2 } from "lucide-react";
import type { NoteOut } from "../../api/types";
import { tempo } from "../../api/client";
import {
  errorText,
  removeNote,
  resolveWikiTarget,
  saveNote,
  showToast,
  useApp,
} from "../../state/store";
import { Chip } from "../ui/Chip";
import { MarkdownPreview } from "../ui/MarkdownPreview";
import { Backlinks } from "./Backlinks";

type SaveStatus = "saved" | "saving" | "error";

export function NoteEditor({ note }: { note: NoteOut }) {
  const { dispatch } = useApp();
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [backlinksOpen, setBacklinksOpen] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [tagBusy, setTagBusy] = useState(false);

  const stateRef = useRef({ title: note.title, content: note.content });
  const initialRef = useRef({ title: note.title, content: note.content });
  const dirtyRef = useRef(false);
  const saveSeq = useRef(0);

  useEffect(() => {
    stateRef.current = { title, content };
  });

  const doSave = async (seq: number): Promise<void> => {
    const cur = stateRef.current;
    try {
      await saveNote(dispatch, note.id, {
        title: cur.title,
        content: cur.content,
      });
      if (seq === saveSeq.current) {
        dirtyRef.current = false;
        setStatus("saved");
      }
    } catch (err) {
      showToast(dispatch, "Не удалось сохранить: " + errorText(err), "error");
      if (seq === saveSeq.current) setStatus("error");
    }
  };

  // автосохранение с debounce 700 мс
  useEffect(() => {
    const init = initialRef.current;
    if (title === init.title && content === init.content) return;
    dirtyRef.current = true;
    setStatus("saving");
    const seq = ++saveSeq.current;
    const timer = window.setTimeout(() => {
      if (seq === saveSeq.current) void doSave(seq);
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, content]);

  // при закрытии заметки сбрасываем несохранённые правки на сервер
  useEffect(() => {
    return () => {
      if (dirtyRef.current) void doSave(++saveSeq.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleCheckbox = (line: number, checked: boolean): void => {
    const lines = content.split("\n");
    const idx = line - 1;
    if (idx < 0 || idx >= lines.length) return;
    lines[idx] = lines[idx].replace(
      /^(\s*[-*+] \[)[ xX]?(\])/,
      (_m, p1: string, p2: string) => p1 + (checked ? "x" : " ") + p2,
    );
    setContent(lines.join("\n"));
  };

  const handleDelete = async () => {
    if (!window.confirm("Удалить заметку «" + title + "»?")) return;
    try {
      await removeNote(dispatch, note.id);
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    }
  };

  const addTag = async () => {
    const name = tagInput.trim();
    if (!name || tagBusy) return;
    setTagBusy(true);
    try {
      const tag = await tempo.tags.create({ name });
      if (!note.tags.some((t) => t.toLowerCase() === tag.name.toLowerCase())) {
        await saveNote(dispatch, note.id, { tags: [...note.tags, tag.name] });
      }
      setTagInput("");
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    } finally {
      setTagBusy(false);
    }
  };

  const removeTag = (tag: string) => {
    void saveNote(dispatch, note.id, { tags: note.tags.filter((t) => t !== tag) });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-8 py-3">
        <div className="flex min-w-0 items-center gap-2 text-xs text-fg-muted">
          {note.is_daily ? <Sun size={13} className="shrink-0" /> : <FileText size={13} className="shrink-0" />}
          {note.is_daily ? "Ежедневная заметка" : "Заметка"}
          {note.folder && <span className="truncate">· {note.folder}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span
            className={
              "text-xs " +
              (status === "saving"
                ? "text-sand"
                : status === "error"
                  ? "text-clay"
                  : "text-fg-muted")
            }
          >
            {status === "saving"
              ? "Сохранение…"
              : status === "error"
                ? "Ошибка сохранения"
                : "Сохранено"}
          </span>
          <button
            className="flex h-10 w-10 items-center justify-center text-fg-muted transition-colors duration-150 hover:text-clay"
            title="Удалить заметку"
            onClick={() => void handleDelete()}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[720px] px-8 py-8">
          <input
            className="w-full bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-fg-muted/40"
            value={title}
            placeholder="Название…"
            onChange={(e) => setTitle(e.target.value)}
          />
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {note.tags.map((tag) => (
              <Chip key={tag} label={tag} onRemove={() => removeTag(tag)} />
            ))}
            <input
              value={tagInput}
              disabled={tagBusy}
              placeholder="+ тег"
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void addTag();
                }
              }}
              className="w-24 rounded-full border border-dashed border-line bg-transparent px-2.5 py-1 text-xs outline-none transition-colors duration-150 placeholder:text-fg-muted focus:border-sage-600"
            />
          </div>
          <div className="mt-5 flex items-center gap-1 border-b border-line">
            <button
              className={
                "border-b-2 px-3 py-2 text-sm transition-colors duration-150 " +
                (tab === "edit"
                  ? "border-sage-500 font-medium text-fg"
                  : "border-transparent text-fg-muted hover:text-fg-soft")
              }
              onClick={() => setTab("edit")}
            >
              Редактировать
            </button>
            <button
              className={
                "border-b-2 px-3 py-2 text-sm transition-colors duration-150 " +
                (tab === "preview"
                  ? "border-sage-500 font-medium text-fg"
                  : "border-transparent text-fg-muted hover:text-fg-soft")
              }
              onClick={() => setTab("preview")}
            >
              Просмотр
            </button>
          </div>
          <div className="mt-4">
            {tab === "edit" ? (
              <textarea
                className="min-h-[320px] w-full resize-y bg-transparent text-[15px] leading-[1.7] outline-none placeholder:text-fg-muted/40"
                value={content}
                spellCheck={false}
                placeholder="Контент в Markdown…"
                onChange={(e) => setContent(e.target.value)}
              />
            ) : (
              <MarkdownPreview
                source={content}
                onOpenWikiLink={(target) => void resolveWikiTarget(dispatch, target)}
                onToggleCheckbox={toggleCheckbox}
              />
            )}
          </div>
          <div className="mt-8 border-t border-line pt-3">
            <button
              onClick={() => setBacklinksOpen((o) => !o)}
              className="flex items-center gap-1.5 text-xs text-fg-muted transition-colors duration-150 hover:text-fg-soft"
            >
              {backlinksOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              Обратные ссылки
            </button>
            {backlinksOpen && <Backlinks noteId={note.id} updatedAt={note.updated_at} />}
          </div>
        </div>
      </div>
    </div>
  );
}
