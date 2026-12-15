interface Props {
  value: number;
  max: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}

export function SegmentPicker({ value, max, onChange, format }: Props) {
  return (
    <div className="flex gap-1">
      {Array.from({ length: max }, (_, i) => i + 1).map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={v === value}
          className={
            v === value
              ? "h-8 min-w-[32px] rounded-md bg-sage-600 px-1.5 text-xs font-medium text-ink-950"
              : "h-8 min-w-[32px] rounded-md border border-line bg-white/[0.03] px-1.5 text-xs text-fg-soft transition-colors duration-150 hover:bg-white/[0.07]"
          }
        >
          {format ? format(v) : v}
        </button>
      ))}
    </div>
  );
}
