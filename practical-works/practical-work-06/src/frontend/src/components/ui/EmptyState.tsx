import type { LucideIcon } from "lucide-react";

interface Props {
  title: string;
  hint?: string;
  icon?: LucideIcon;
  action?: { label: string; onClick: () => void };
}

export function EmptyState({ title, hint, icon: Icon, action }: Props) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      {Icon && <Icon size={20} strokeWidth={1.6} className="text-fg-muted" aria-hidden="true" />}
      <div className="text-sm font-medium text-fg-soft">{title}</div>
      {hint && (
        <div className="max-w-md text-sm leading-relaxed text-fg-muted">{hint}</div>
      )}
      {action && (
        <button className="btn-primary mt-2" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
