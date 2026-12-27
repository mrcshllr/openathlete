import { m } from '@/paraglide/messages';
import { cn } from '@/utils/shadcn';

import {
  isGraphicWatchField,
  watchMapRows,
  watchPageRows,
} from '@openathlete/shared';

import { WatchGraphic } from './watch-graphic';
import { watchFieldLabel, watchFieldSample } from './watch-labels';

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
                        <WatchGraphic
                          field={field}
                          halfRow={slots.length > 1}
                          className={
                            slots.length > 1 ? 'h-11 w-full' : 'h-16 w-full'
                          }
                        />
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

/**
 * The map page as on the watch: the map always keeps its size, and the values
 * under it share the rest. Each value is a button that changes it.
 */
export function WatchMapPreview({
  fields,
  onSelect,
}: {
  fields: string[];
  onSelect: (slot: number) => void;
}) {
  return (
    <div className="mx-auto flex h-88 w-full max-w-72 flex-col overflow-hidden rounded-[2.5rem] border-4 border-border bg-black text-white">
      <svg
        aria-hidden="true"
        viewBox="0 0 280 218"
        preserveAspectRatio="xMidYMid slice"
        className="min-h-0 w-full flex-[1.7]"
      >
        <rect width="280" height="218" fill="#cfe3a4" />
        <g fill="none" stroke="#b98a4e" strokeWidth="1" opacity="0.7">
          <path d="M-5 60C60 30 90 90 150 60S240 20 290 50" />
          <path d="M-5 95C60 65 95 125 155 92S240 55 290 85" />
          <path d="M-5 130C60 100 100 160 160 126S240 90 290 120" />
          <path d="M-5 165C60 135 105 195 165 160S240 125 290 155" />
          <path d="M-5 200C60 170 110 230 170 195S240 160 290 190" />
        </g>
        <path
          d="M235 -5C225 60 250 110 210 225"
          fill="none"
          stroke="#3b6fe0"
          strokeWidth="3"
        />
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M190 -5L165 45L175 80L140 118"
            stroke="#fff"
            strokeWidth="8"
          />
          <path
            d="M190 -5L165 45L175 80L140 118"
            stroke="#f26a00"
            strokeWidth="5"
          />
        </g>
        <circle
          cx="140"
          cy="118"
          r="9"
          fill="#0a6cff"
          stroke="#fff"
          strokeWidth="3"
        />
      </svg>
      <div className="flex min-h-0 flex-1 flex-col px-3 pt-1 pb-3">
        <ValueRows fields={fields} slotName="map" onSelect={onSelect} />
      </div>
    </div>
  );
}

/**
 * The page of a planned session's step: what it asks for on top, a sample
 * here, then the values, and the step to come.
 */
export function WatchIntervalPreview({
  fields,
  onSelect,
}: {
  fields: string[];
  onSelect: (slot: number) => void;
}) {
  return (
    <div className="mx-auto flex h-80 w-full max-w-72 flex-col gap-2 overflow-hidden rounded-[2.5rem] border-4 border-border bg-black px-4 pt-6 pb-5 text-white">
      <div className="flex items-baseline justify-between px-2 text-sm font-semibold">
        <span className="text-orange-400">{m.ui_interval()} 2/6</span>
        <span>309–315 W</span>
      </div>
      <div aria-hidden="true" className="flex h-3 gap-1 px-2">
        <span className="flex-3 rounded bg-blue-500/30" />
        <span className="flex flex-4 justify-center rounded bg-green-500">
          <span className="-my-1 w-1.5 rounded bg-white" />
        </span>
        <span className="flex-3 rounded bg-red-500/30" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <ValueRows fields={fields} slotName="interval" onSelect={onSelect} />
      </div>
    </div>
  );
}

/** Values without graphics, in one row or two; each is a button */
function ValueRows({
  fields,
  slotName,
  onSelect,
}: {
  fields: string[];
  slotName: 'map' | 'interval';
  onSelect: (slot: number) => void;
}) {
  const rows = watchMapRows(fields);
  return (
    <>
      {rows.map((slots) => (
        <div key={slots[0]} className="flex min-h-0 flex-1">
          {slots.map((slot) => {
            const label = watchFieldLabel(fields[slot]);
            return (
              // role: the settings page gives plain buttons a fixed height
              <div key={slot} className="flex min-w-0 flex-1">
                <button
                  type="button"
                  role="button"
                  {...{ [`data-watch-${slotName}-slot`]: slot }}
                  aria-label={`${m.watch_field_choose()}: ${label}`}
                  onClick={() => onSelect(slot)}
                  className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-lg px-1 transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-hidden"
                >
                  <span className="w-full truncate text-center text-[11px] leading-tight text-white/70">
                    {label}
                  </span>
                  <span
                    className={cn(
                      'font-semibold tabular-nums',
                      rows.length === 1 ? 'text-4xl' : 'text-xl leading-tight',
                    )}
                  >
                    {watchFieldSample(fields[slot])}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}
