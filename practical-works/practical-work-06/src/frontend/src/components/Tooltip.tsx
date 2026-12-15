import type { ReactNode } from "react";

interface Props {
  label: string;
  children: ReactNode;
  side?: "right" | "bottom";
}

// Подсказка работает и с клавиатуры: показывается по hover и по focus
// любого элемента внутри (group-focus-within).
export function Tooltip({ label, children, side = "right" }: Props) {
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span
        aria-hidden="true"
        className={
          "pointer-events-none absolute z-50 whitespace-nowrap rounded-md bg-ink-700 px-2 py-1 text-xs text-fg-soft opacity-0 shadow-lift transition-opacity duration-150 group-hover/tt:opacity-100 group-focus-within/tt:opacity-100 " +
          (side === "right"
            ? "left-full top-1/2 ml-3 -translate-y-1/2"
            : "left-1/2 top-full mt-2 -translate-x-1/2")
        }
      >
        {label}
      </span>
    </span>
  );
}
