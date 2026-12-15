interface Props {
  priority: number;
}

// Шкала приоритетов (без clay — он зарезервирован за просрочкой):
// P1–P2 — заливка sand (высокий), P3 — контур sand, P4–P5 — нейтральные.
export function PriorityBadge({ priority }: Props) {
  const cls =
    priority <= 2
      ? "border-sand/40 bg-sand/15 text-sand"
      : priority === 3
        ? "border-sand/30 text-sand/80"
        : "border-line bg-white/[0.04] text-fg-soft";
  return (
    <span
      className={"rounded-full border px-2 py-0.5 text-xs font-medium leading-4 " + cls}
      title={"Приоритет " + priority + " из 5 (1 — наивысший)"}
    >
      P{priority}
    </span>
  );
}
