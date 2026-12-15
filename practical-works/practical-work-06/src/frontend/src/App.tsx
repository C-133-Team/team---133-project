import { useEffect } from "react";
import {
  AppProvider,
  errorText,
  loadInitial,
  showToast,
  useApp,
} from "./state/store";
import { BackgroundTexture } from "./components/BackgroundTexture";
import { Rail } from "./components/Rail";
import { TasksView } from "./components/TasksView/TasksView";
import { NotesView } from "./components/NotesView/NotesView";
import { GraphView } from "./components/Graph/GraphView";
import { EnergyView } from "./components/Energy/EnergyView";
import { CommandPalette } from "./components/CommandPalette";
import { FocusTimer } from "./components/FocusTimer";
import { ToastHost } from "./components/ToastHost";

function Shell() {
  const { state, dispatch } = useApp();

  useEffect(() => {
    loadInitial(dispatch).catch((err: unknown) =>
      showToast(dispatch, "Не удалось загрузить данные: " + errorText(err), "error"),
    );
  }, [dispatch]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-ink-900 text-fg">
      <BackgroundTexture />
      <div className="relative z-10 flex h-full">
        <Rail />
        <main className="min-w-0 flex-1">
          {state.view === "tasks" && <TasksView />}
          {state.view === "notes" && <NotesView />}
          {state.view === "graph" && <GraphView />}
          {state.view === "energy" && <EnergyView />}
        </main>
      </div>
      <CommandPalette />
      <ToastHost />
      <FocusTimer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
