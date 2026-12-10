import { m } from '@/paraglide/messages';

import {
  EfficiencyKind,
  EfficiencyPoint,
  TREND_MIN_RUNS,
  trendRead,
} from './efficiency-data';
import { QuickReadLine } from './quick-read';

/** What each figure measures and which way is better, in two sentences */
export const EFFICIENCY_WHAT: Record<EfficiencyKind, () => string> = {
  factor: m.statistics_efficiency_what_factor,
  powerFactor: m.statistics_efficiency_what_power,
  effectiveness: m.statistics_efficiency_what_effectiveness,
  decoupling: m.statistics_efficiency_what_decoupling,
};

type Trend = (params: {
  change: string;
  from: string;
  to: string;
  unit: string;
}) => string;

/**
 * What a rise and a fall of each figure mean. More pace or power per
 * heartbeat is better, less decoupling is. Running effectiveness is named
 * but not judged: it moves with the device and the ground.
 */
const TRENDS: Record<EfficiencyKind, { up: Trend; down: Trend }> = {
  factor: {
    up: m.statistics_efficiency_trend_factor_up,
    down: m.statistics_efficiency_trend_factor_down,
  },
  powerFactor: {
    up: m.statistics_efficiency_trend_power_up,
    down: m.statistics_efficiency_trend_power_down,
  },
  effectiveness: {
    up: m.statistics_efficiency_trend_effectiveness_up,
    down: m.statistics_efficiency_trend_effectiveness_down,
  },
  decoupling: {
    up: m.statistics_efficiency_trend_decoupling_up,
    down: m.statistics_efficiency_trend_decoupling_down,
  },
};

/**
 * The trend of the period in a sentence: a rise or a fall with what it
 * means, no clear change when the runs differ more than the line moved, or
 * that there are too few runs to say.
 */
export function efficiencyRead(
  points: EfficiencyPoint[],
  kind: EfficiencyKind,
  {
    locale,
    format,
    unit,
  }: { locale: string; format: (value: number) => string; unit: string },
): QuickReadLine[] {
  const read = trendRead(points);
  if (!read) return [];
  if (read.status === 'OPEN') {
    return [
      {
        kind: 'limit',
        text: m.statistics_efficiency_trend_open({
          count: read.runs,
          min: TREND_MIN_RUNS,
        }),
      },
    ];
  }
  // Decoupling is a percentage already, and near zero: its change is told
  // in points. The others change by a share of where they started.
  const points_ = kind === 'decoupling';
  const share = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const amount = (value: number) =>
    points_
      ? m.statistics_efficiency_points({ value: number.format(value) })
      : share.format(read.from ? value / Math.abs(read.from) : 0);
  const change = Math.abs(read.to - read.from);
  if (read.status === 'SAME') {
    return [
      {
        kind: 'observation',
        text: m.statistics_efficiency_trend_same({
          change: amount(change),
          detectable: amount(read.detectable),
        }),
      },
    ];
  }
  const text = TRENDS[kind][read.status === 'UP' ? 'up' : 'down'];
  return [
    {
      kind: 'observation',
      text: text({
        change: amount(change),
        from: format(read.from),
        to: format(read.to),
        unit,
      }),
    },
  ];
}
