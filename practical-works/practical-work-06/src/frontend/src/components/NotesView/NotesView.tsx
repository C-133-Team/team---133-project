import { FileText } from "lucide-react";
import { useApp } from "../../state/store";
import { EmptyState } from "../ui/EmptyState";
import { NotesList } from "./NotesList";
import { NoteEditor } from "./NoteEditor";

export function NotesView() {
  const { state } = useApp();
  const sel = state.selected;
  const note = sel && sel.kind === "note" ? state.notes[sel.id] : undefined;

  return (
    <div className="flex h-full min-h-0">
      <NotesList />
      <section className="min-w-0 flex-1">
        {note ? (
          <NoteEditor key={note.id} note={note} />
        ) : (
          <div className="flex h-full items-center justify-center">
            <EmptyState
              icon={FileText}
              title="Выберите заметку"
              hint="Откройте заметку из списка слева или создайте новую."
            />
          </div>
        )}
      </section>
    </div>
  );
}
