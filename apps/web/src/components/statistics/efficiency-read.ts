import { m } from '@/paraglide/messages';

import {
  EfficiencyKind,
  EfficiencyPoint,
  STATUS_RECENT_RUNS,
  YEAR_MIN_RUNS,
  efficiencyStatus,
  yearChange,
} from './efficiency-data';
import { QuickReadLine } from './quick-read';

/** What each figure measures and which way is better, in two sentences */
export const EFFICIENCY_WHAT: Record<EfficiencyKind, () => string> = {
  factor: m.statistics_efficiency_what_factor,
  powerFactor: m.statistics_efficiency_what_power,
  effectiveness: m.statistics_efficiency_what_effectiveness,
  decoupling: m.statistics_efficiency_what_decoupling,
};

/**
 * Decoupling compares the two halves of one run: it is read run by run,
 * without an average or a range over runs whose halves differ in ground.
 */
export const readOverRuns = (kind: EfficiencyKind) => kind !== 'decoupling';

const STATUS = {
  BELOW: m.statistics_efficiency_status_below,
  WITHIN: m.statistics_efficiency_status_within,
  ABOVE: m.statistics_efficiency_status_above,
};

/**
 * What the card says of a figure: where the latest steady runs stand in
 * the athlete's usual range, and for pace per heartbeat alone, the one
 * figure studies follow over time, how the period compares with the same
 * one a year before. See efficiency-data.ts for what this rests on.
 */
export function efficiencyRead(
  points: EfficiencyPoint[],
  kind: EfficiencyKind,
  {
    locale,
    format,
    unit,
    yearBefore,
  }: {
    locale: string;
    format: (value: number) => string;
    unit: string;
    /** The same period a year before; absent when it is not compared */
    yearBefore?: EfficiencyPoint[];
  },
): QuickReadLine[] {
  if (!readOverRuns(kind)) {
    return [
      { kind: 'limit', text: m.statistics_efficiency_decoupling_limit() },
    ];
  }
  const lines: QuickReadLine[] = [];
  const status = efficiencyStatus(points);
  if (status) {
    lines.push({
      kind: 'observation',
      text: STATUS[status.state]({
        count: STATUS_RECENT_RUNS,
        value: format(status.value),
        low: format(status.low),
        high: format(status.high),
        unit,
      }),
    });
  }
  if (kind !== 'factor') {
    lines.push({ kind: 'limit', text: m.statistics_efficiency_power_limit() });
    return lines;
  }
  if (!yearBefore) return lines;
  const change = yearChange(points, yearBefore);
  const share = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  if (change.status === 'OPEN') {
    lines.push({
      kind: 'limit',
      text: m.statistics_efficiency_year_open({
        now: change.runs[0],
        before: change.runs[1],
        min: YEAR_MIN_RUNS,
      }),
    });
    return lines;
  }
  const figures = {
    now: format(change.now),
    before: format(change.before),
    unit,
  };
  const text =
    change.status === 'SAME'
      ? m.statistics_efficiency_year_same({
          ...figures,
          detectable: share.format(change.detectable / change.before),
        })
      : (change.status === 'UP'
          ? m.statistics_efficiency_year_better
          : m.statistics_efficiency_year_worse)({
          ...figures,
          change: share.format(
            Math.abs(change.now - change.before) / change.before,
          ),
        });
  lines.push({ kind: 'observation', text });
  return lines;
}
