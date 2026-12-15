import { useMemo, useState, type ReactElement } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Plus,
  Search,
  Sun,
} from "lucide-react";
import type { FolderNode, TreeNote } from "../../api/types";
import { tempo } from "../../api/client";
import { looksLikeDailyTitle, todayISO } from "../../lib/dates";
import {
  errorText,
  openDailyNote,
  openWithToast,
  refreshAggregates,
  showToast,
  useApp,
} from "../../state/store";

interface FlatFolder {
  name: string;
  path: string;
  children: FlatFolder[];
}

export function NotesList() {
  const { state, dispatch } = useApp();
  const tree = state.tree;
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const q = query.trim().toLowerCase();

  const structure = useMemo(() => {
    const byFolder = new Map<string, TreeNote[]>();
    const rootNotes: TreeNote[] = [];
    if (tree) {
      for (const n of tree.notes) {
        // ежедневные заметки доступны отдельным пунктом сверху
        if (looksLikeDailyTitle(n.title)) continue;
        const key = n.folder ?? "";
        if (key === "") rootNotes.push(n);
        else {
          const list = byFolder.get(key);
          if (list) list.push(n);
          else byFolder.set(key, [n]);
        }
      }
    }
    rootNotes.sort((a, b) => a.title.localeCompare(b.title, "ru"));
    const convert = (f: FolderNode, parentPath: string): FlatFolder => {
      const path = parentPath ? parentPath + "/" + f.name : f.name;
      return { name: f.name, path, children: f.children.map((c) => convert(c, path)) };
    };
    const folders = tree ? tree.folders.map((f) => convert(f, "")) : [];
    return { byFolder, rootNotes, folders };
  }, [tree]);

  const allNotes = useMemo(() => {
    if (!tree) return [];
    return tree.notes.filter((n) => !looksLikeDailyTitle(n.title));
  }, [tree]);

  const flatFiltered = q ? allNotes.filter((n) => n.title.toLowerCase().includes(q)) : null;
  const filteredRoot = q
    ? structure.rootNotes.filter((n) => n.title.toLowerCase().includes(q))
    : structure.rootNotes;

  const createNote = async () => {
    setBusy(true);
    try {
      let maxN = 0;
      for (const n of allNotes) {
        const m = /^Новая заметка (\d+)$/.exec(n.title);
        if (m) maxN = Math.max(maxN, Number(m[1]));
      }
      const note = await tempo.notes.create({
        title: "Новая заметка " + (maxN + 1),
        content: "",
      });
      dispatch({ type: "upsertNote", note });
      dispatch({ type: "select", selected: { kind: "note", id: note.id } });
      void refreshAggregates(dispatch);
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const openDaily = () => {
    openDailyNote(dispatch, todayISO()).catch((err: unknown) =>
      showToast(dispatch, errorText(err), "error"),
    );
  };

  const toggle = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const renderNoteRow = (n: TreeNote) => {
    const isActive =
      state.selected?.kind === "note" && state.selected.id === n.id;
    return (
      <button
        key={"n" + n.id}
        onClick={() => openWithToast(dispatch, "note", n.id)}
        className={
          "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2.5 text-left text-sm transition-colors duration-150 " +
          (isActive
            ? "bg-white/[0.06] text-fg"
            : "text-fg-soft hover:bg-white/[0.04] hover:text-fg")
        }
      >
        <FileText size={13} className="shrink-0 text-fg-muted" />
        <span className="min-w-0 flex-1 truncate">{n.title}</span>
      </button>
    );
  };

  const renderFolder = (f: FlatFolder): ReactElement => {
    const notes = structure.byFolder.get(f.path) ?? [];
    const isCollapsed = collapsed.has(f.path);
    return (
      <div key={f.path}>
        <button
          className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-sm text-fg-soft transition-colors duration-150 hover:bg-white/[0.04]"
          title={f.path}
          onClick={() => toggle(f.path)}
        >
          {isCollapsed ? (
            <ChevronRight size={12} className="shrink-0 text-fg-muted" />
          ) : (
            <ChevronDown size={12} className="shrink-0 text-fg-muted" />
          )}
          <Folder size={13} className="shrink-0 text-fg-muted" />
          <span className="min-w-0 flex-1 truncate">{f.name}</span>
          <span className="text-xs text-fg-muted">{notes.length}</span>
        </button>
        {!isCollapsed && (
          <div className="ml-3.5 border-l border-line pl-1.5">
            {f.children.map(renderFolder)}
            {notes
              .slice()
              .sort((a, b) => a.title.localeCompare(b.title, "ru"))
              .map(renderNoteRow)}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="flex w-[280px] shrink-0 flex-col gap-2.5 border-r border-line bg-ink-850/60 p-4">
      <button
        type="button"
        disabled={busy}
        onClick={() => void createNote()}
        className="btn-primary w-full"
      >
        <Plus size={15} strokeWidth={2.2} /> Новая заметка
      </button>
      <div className="flex items-center gap-2 rounded-input border border-line bg-ink-900/60 px-3 py-2 transition-colors duration-150 focus-within:border-sage-600">
        <Search size={13} className="shrink-0 text-fg-muted" />
        <input
          value={query}
          placeholder="Найти заметку…"
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <button
          onClick={openDaily}
          className="mb-1 flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2.5 text-left text-sm text-sage-300 transition-colors duration-150 hover:bg-white/[0.04]"
        >
          <Sun size={13} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">Сегодняшняя заметка</span>
        </button>
        {!tree ? (
          <div className="px-2.5 py-2 text-xs text-fg-muted">Загрузка…</div>
        ) : flatFiltered ? (
          flatFiltered.length === 0 ? (
            <div className="px-2.5 py-2 text-xs text-fg-muted">Ничего не найдено</div>
          ) : (
            flatFiltered.map(renderNoteRow)
          )
        ) : (
          <>
            {filteredRoot.map(renderNoteRow)}
            {structure.folders.map(renderFolder)}
          </>
        )}
      </div>
    </aside>
  );
}
