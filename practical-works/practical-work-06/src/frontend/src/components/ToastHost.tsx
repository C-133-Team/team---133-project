import { useApp, type ToastTone } from "../state/store";

function toneCls(tone: ToastTone): string {
  return tone === "error" ? "border-l-clay" : "border-l-sage-500";
}

export function ToastHost() {
  const { state } = useApp();
  if (state.toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[90] flex flex-col items-center gap-2">
      {state.toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={
            "pointer-events-auto flex max-w-lg items-center gap-3 rounded-lg border border-line border-l-2 bg-ink-800 px-4 py-2.5 text-sm text-fg shadow-lift animate-rise-in " +
            toneCls(t.tone)
          }
        >
          <span className="min-w-0">{t.text}</span>
          {t.action && (
            <button
              className="shrink-0 rounded-md bg-sage-500/15 px-2 py-1 text-xs font-medium text-sage-300 transition-colors duration-150 hover:bg-sage-500/25"
              onClick={t.action.onClick}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
