import { m } from '@/paraglide/messages';
import { getLocale } from '@/paraglide/runtime';

/** The colours of the European danger scale, 0 for no level */
export const LEVEL_COLORS = [
  '#9a9a9a',
  '#ccff66',
  '#ffff00',
  '#ff9900',
  '#ff0000',
  '#a00000',
];

const LEVELS = [
  () => m.avalanche_level_none(),
  () => m.avalanche_level_1(),
  () => m.avalanche_level_2(),
  () => m.avalanche_level_3(),
  () => m.avalanche_level_4(),
  () => m.avalanche_level_5(),
];
export const levelText = (level: number) => (LEVELS[level] ?? LEVELS[0])();

const PROBLEMS: Record<string, () => string> = {
  new_snow: () => m.avalanche_problem_new_snow(),
  wind_slab: () => m.avalanche_problem_wind_slab(),
  persistent_weak_layers: () => m.avalanche_problem_persistent(),
  wet_snow: () => m.avalanche_problem_wet_snow(),
  gliding_snow: () => m.avalanche_problem_gliding(),
  cornices: () => m.avalanche_problem_cornices(),
  no_distinct_avalanche_problem: () => m.avalanche_problem_none(),
  favourable_situation: () => m.avalanche_problem_favourable(),
};
export const problemText = (kind: string) => PROBLEMS[kind]?.() ?? kind;

const height = (value: string) =>
  value === 'treeline' ? m.avalanche_treeline() : `${value} m`;

/** Where and when a rating or a problem holds */
export function placeText({
  lower,
  upper,
  period,
}: {
  lower: string | null;
  upper: string | null;
  period: string;
}): string {
  const heights =
    lower !== null && upper !== null
      ? m.avalanche_between({ lower: height(lower), upper: height(upper) })
      : lower !== null
        ? m.avalanche_above({ height: height(lower) })
        : upper !== null
          ? m.avalanche_below({ height: height(upper) })
          : m.avalanche_all_heights();
  const time =
    period === 'earlier'
      ? m.avalanche_earlier()
      : period === 'later'
        ? m.avalanche_later()
        : null;
  return time ? `${heights}, ${time}` : heights;
}

/** The day a bulletin is for: it ends on it */
export const dayText = (date: string) =>
  new Intl.DateTimeFormat(getLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
  }).format(new Date(date));

export const timeText = (date: string) =>
  new Intl.DateTimeFormat(getLocale(), {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));

export const oldText = (days: number) =>
  days <= 0
    ? m.avalanche_old_today()
    : days === 1
      ? m.avalanche_old_yesterday()
      : m.avalanche_old_two_days();
