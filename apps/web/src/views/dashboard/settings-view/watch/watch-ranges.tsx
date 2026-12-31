import { m } from '@/paraglide/messages';

import {
  WatchSport,
  WatchSportSettings,
  defaultWatchCadence,
} from '@openathlete/shared';

import { WatchLimitInput } from './watch-limit-input';
import { formatPace, parsePace, parseWhole } from './watch-limits';
import { LimitRow } from './watch-rows';

export interface RangeProps {
  sport: WatchSport;
  settings: WatchSportSettings;
  update: (change: Partial<WatchSportSettings>) => void;
}

const whole = (value: number) => String(Math.round(value));

export function HeartRateRange({ settings, update }: RangeProps) {
  const { alarms } = settings;
  return (
    <>
      <LimitRow id="watch-hr-low" title={m.watch_alarm_lowest()}>
        <WatchLimitInput
          id="watch-hr-low"
          value={alarms.heartRateLow}
          min={60}
          max={alarms.heartRateHigh}
          format={whole}
          parse={parseWhole}
          unit="bpm"
          onChange={(heartRateLow) =>
            update({ alarms: { ...alarms, heartRateLow } })
          }
        />
      </LimitRow>
      <LimitRow id="watch-hr-high" title={m.watch_alarm_highest()}>
        <WatchLimitInput
          id="watch-hr-high"
          value={alarms.heartRateHigh}
          min={alarms.heartRateLow}
          max={220}
          format={whole}
          parse={parseWhole}
          unit="bpm"
          onChange={(heartRateHigh) =>
            update({ alarms: { ...alarms, heartRateHigh } })
          }
        />
      </LimitRow>
    </>
  );
}

export function PaceRange({ settings, update }: RangeProps) {
  const { alarms } = settings;
  return (
    <>
      <LimitRow id="watch-pace-slow" title={m.watch_alarm_slowest()}>
        <WatchLimitInput
          id="watch-pace-slow"
          value={alarms.paceSlowest}
          min={alarms.paceFastest}
          max={900}
          format={formatPace}
          parse={parsePace}
          unit="min/km"
          onChange={(paceSlowest) =>
            update({ alarms: { ...alarms, paceSlowest } })
          }
        />
      </LimitRow>
      <LimitRow id="watch-pace-fast" title={m.watch_alarm_fastest()}>
        <WatchLimitInput
          id="watch-pace-fast"
          value={alarms.paceFastest}
          min={120}
          max={alarms.paceSlowest}
          format={formatPace}
          parse={parsePace}
          unit="min/km"
          onChange={(paceFastest) =>
            update({ alarms: { ...alarms, paceFastest } })
          }
        />
      </LimitRow>
    </>
  );
}

export function CadenceRange({ sport, settings, update }: RangeProps) {
  const usual = defaultWatchCadence(sport);
  const low = settings.cadenceLow ?? usual.low;
  const high = settings.cadenceHigh ?? usual.high;
  // Both together: the other one's default must not end up on the wrong side
  const set = (change: { cadenceLow?: number; cadenceHigh?: number }) =>
    update({ cadenceLow: low, cadenceHigh: high, ...change });
  return (
    <>
      <LimitRow id="watch-cadence-low" title={m.watch_alarm_lowest()}>
        <WatchLimitInput
          id="watch-cadence-low"
          value={low}
          min={20}
          max={high - 1}
          format={whole}
          parse={parseWhole}
          unit="/min"
          onChange={(cadenceLow) => set({ cadenceLow })}
        />
      </LimitRow>
      <LimitRow id="watch-cadence-high" title={m.watch_alarm_highest()}>
        <WatchLimitInput
          id="watch-cadence-high"
          value={high}
          min={low + 1}
          max={260}
          format={whole}
          parse={parseWhole}
          unit="/min"
          onChange={(cadenceHigh) => set({ cadenceHigh })}
        />
      </LimitRow>
    </>
  );
}
