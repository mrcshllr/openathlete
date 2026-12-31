import { LEVEL_COLORS, levelText } from './avalanche-text';

/** A level of the European danger scale in its colour */
export function DangerLevel({ level }: { level: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className="size-3 rounded-sm border"
        style={{ backgroundColor: LEVEL_COLORS[level] ?? LEVEL_COLORS[0] }}
      />
      {levelText(level)}
    </span>
  );
}
