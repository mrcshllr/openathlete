import { m } from '@/paraglide/messages';
import { cn } from '@/utils/shadcn';
import {
  AreaChart,
  ChartColumn,
  ChartLine,
  Gauge,
  LucideIcon,
  Triangle,
} from 'lucide-react';

import { isGraphicWatchField, watchPageRows } from '@openathlete/shared';

import { watchFieldLabel, watchFieldSample } from './watch-labels';

const GRAPHIC_ICONS: Record<string, LucideIcon> = {
  heartRateZoneArc: Gauge,
  powerZoneArc: Gauge,
  paceAgainstAverage: Gauge,
  cadenceBand: Gauge,
  timeInZones: ChartColumn,
  lapBars: ChartColumn,
  altitudeProfile: AreaChart,
  gradeSlope: Triangle,
};

/**
 * The page laid out as on the watch, on its black display in either theme,
 * with sample values. Each field is a button that changes it.
 */
export function WatchPagePreview({
  fields,
  onSelect,
}: {
  fields: string[];
  onSelect: (slot: number) => void;
}) {
  const rows = watchPageRows(fields);
  return (
    <div className="mx-auto w-full max-w-72 rounded-[2.5rem] border-4 border-border bg-black p-3 text-white">
      <div className="flex min-h-80 flex-col divide-y divide-white/15">
        {rows.map((slots) => {
          const large = slots.length === 1 && rows[0].length > 1;
          return (
            <div
              key={slots[0]}
              className={cn(
                'flex min-h-16 divide-x divide-white/15',
                large ? 'flex-[1.3]' : 'flex-1',
              )}
            >
              {slots.map((slot) => {
                const field = fields[slot];
                const Icon = GRAPHIC_ICONS[field] ?? ChartLine;
                return (
                  // role: the settings page gives plain buttons a fixed height
                  <div key={slot} className="flex min-w-0 flex-1">
                    <button
                      type="button"
                      role="button"
                      data-watch-slot={slot}
                      aria-label={`${m.watch_field_choose()}: ${watchFieldLabel(field)}`}
                      onClick={() => onSelect(slot)}
                      className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-hidden"
                    >
                      <span className="line-clamp-2 w-full text-center text-[11px] leading-tight text-white/70">
                        {watchFieldLabel(field)}
                      </span>
                      {isGraphicWatchField(field) ? (
                        <Icon aria-hidden className="size-7" />
                      ) : (
                        <span
                          className={cn(
                            'font-semibold tabular-nums',
                            slots.length === 1 ? 'text-3xl' : 'text-2xl',
                            field === 'stepTarget' &&
                              slots.length > 1 &&
                              'text-lg',
                          )}
                        >
                          {watchFieldSample(field)}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
