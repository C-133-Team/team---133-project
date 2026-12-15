import { useEffect, useState } from "react";
import { FileText, ListTodo } from "lucide-react";
import type { Backlink } from "../../api/types";
import { tempo } from "../../api/client";
import { openWithToast, useApp } from "../../state/store";

interface Props {
  noteId: number;
  updatedAt: string;
}

export function Backlinks({ noteId, updatedAt }: Props) {
  const { dispatch } = useApp();
  const [items, setItems] = useState<Backlink[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setFailed(false);
    tempo.notes
      .backlinks(noteId)
      .then((res) => {
        if (!cancelled) setItems(res);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [noteId, updatedAt]);

  return (
    <div className="mt-2">
      {failed ? (
        <div className="text-xs text-fg-muted">Не удалось загрузить</div>
      ) : !items ? (
        <div className="text-xs text-fg-muted">Загрузка…</div>
      ) : items.length === 0 ? (
        <div className="text-xs text-fg-muted">
          Пока никто не ссылается на эту заметку
        </div>
      ) : (
        <ul className="space-y-0.5">
          {items.map((link) => (
            <li key={link.kind + ":" + link.id}>
              <button
                onClick={() => openWithToast(dispatch, link.kind, link.id)}
                className="flex w-full flex-col gap-0.5 rounded-[10px] px-2.5 py-2.5 text-left transition-colors duration-150 hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-2 text-sm text-fg-soft">
                  {link.kind === "note" ? (
                    <FileText size={12} className="shrink-0 text-fg-muted" />
                  ) : (
                    <ListTodo size={12} className="shrink-0 text-fg-muted" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{link.title}</span>
                </span>
                {link.snippet && (
                  <span className="truncate pl-[20px] text-xs text-fg-muted">
                    {link.snippet}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
