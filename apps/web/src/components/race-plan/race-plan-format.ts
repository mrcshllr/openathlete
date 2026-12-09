/** 45 000 s as "12:30": hours and minutes of a race, however many hours */
export function formatRaceTime(seconds: number): string {
  const minutes = Math.round(Math.abs(seconds) / 60);
  const text = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
  return seconds < 0 ? `-${text}` : text;
}

/**
 * "12:30" or "12h30" as seconds; a bare number is hours. Null when it reads
 * as no time, undefined when left empty.
 */
export function parseRaceTime(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const match = /^(\d{1,3})(?:\s*[:h.]\s*(\d{1,2}))?\s*h?$/i.exec(trimmed);
  if (!match) return null;
  const minutes = Number(match[2] ?? 0);
  if (minutes > 59) return null;
  return Number(match[1]) * 3600 + minutes * 60;
}

/**
 * The time of day so long after the start, with the days gone by since:
 * "06:45 +1" the morning after.
 */
export function clockAfter(
  start: Date,
  seconds: number,
  locale: string,
): string {
  const at = new Date(start.getTime() + seconds * 1000);
  const day = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((day(at) - day(start)) / 86_400_000);
  const time = at.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return days > 0 ? `${time} +${days}` : time;
}
