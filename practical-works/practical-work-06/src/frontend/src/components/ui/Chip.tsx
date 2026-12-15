import { X } from "lucide-react";

interface Props {
  label: string;
  onRemove?: () => void;
}

export function Chip({ label, onRemove }: Props) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white/[0.04] px-2.5 py-1 text-xs text-fg-soft">
      #{label}
      {onRemove && (
        <button
          type="button"
          className="text-fg-muted transition-colors duration-150 hover:text-clay"
          onClick={onRemove}
          title={"Убрать тег «" + label + "»"}
          aria-label={"Убрать тег «" + label + "»"}
        >
          <X size={12} strokeWidth={2.5} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
