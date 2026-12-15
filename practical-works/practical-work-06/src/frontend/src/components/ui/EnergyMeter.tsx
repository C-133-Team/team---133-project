interface Props {
  level: number;
}

// Индикатор энергии: 5 вертикальных штрихов 4×14px, залитые = уровень.
export function EnergyMeter({ level }: Props) {
  return (
    <span
      className="flex items-end gap-[3px]"
      role="img"
      aria-label={"Требует энергии " + level + " из 5"}
      title={"Требует энергии: " + level + " из 5"}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={
            "h-[14px] w-1 rounded-full " +
            (i <= level ? "bg-sage-400" : "bg-fg-muted/25")
          }
        />
      ))}
    </span>
  );
}
