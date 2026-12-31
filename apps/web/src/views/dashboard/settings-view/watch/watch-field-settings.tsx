import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { m } from '@/paraglide/messages';
import { cn } from '@/utils/shadcn';
import { ReactNode, useState } from 'react';

import {
  WATCH_TREND_MINUTES,
  WatchFieldStyle,
  WatchPage,
  isGraphicWatchField,
} from '@openathlete/shared';

import { SettingsPanel } from '../settings-section';
import {
  FaceStyle,
  isPictureLeading,
  quantityColour,
} from './watch-face-layout';
import { WatchFieldDialog } from './watch-field-dialog';
import {
  WatchDisplay,
  WatchValueKind,
  displays,
  hasZones,
  isTrend,
  targetOf,
  valueKinds,
} from './watch-field-options';
import { watchFieldExplanation, watchFieldLabel } from './watch-labels';
import { setPageField } from './watch-page-edit';
import { WatchFieldPicture } from './watch-page-preview';
import {
  CadenceRange,
  HeartRateRange,
  PaceRange,
  RangeProps,
} from './watch-ranges';

interface P extends RangeProps {
  page: WatchPage;
  /** The field to set up; none keeps it closed */
  slot: number | null;
  style: FaceStyle;
  onChange: (page: WatchPage) => void;
  onClose: () => void;
}

const DISPLAY_LABELS: Record<WatchDisplay, () => string> = {
  number: () => m.watch_style_display_number(),
  both: () => m.watch_style_display_both(),
  graph: () => m.watch_style_display_graph(),
};
const VALUE_LABELS: Record<WatchValueKind, () => string> = {
  now: () => m.watch_style_value_now(),
  lap: () => m.watch_style_value_lap(),
  average: () => m.watch_style_value_average(),
};

/** One field of a page: what it shows, and how */
export function WatchFieldSettings(props: P) {
  const { slot, onClose } = props;
  return (
    <Dialog open={slot !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent mobileFullscreen aria-describedby={undefined}>
        {slot !== null && <Content {...props} slot={slot} />}
      </DialogContent>
    </Dialog>
  );
}

function Content({
  page,
  slot,
  style,
  sport,
  settings,
  update,
  onChange,
}: P & { slot: number }) {
  const [choosing, setChoosing] = useState(false);
  const field = page.fields[slot];
  const look = page.styles?.[slot] ?? null;
  const set = (next: string, nextLook: WatchFieldStyle | null) =>
    onChange(setPageField(page, slot, next, nextLook));
  const setLook = (next: WatchFieldStyle) => set(field, { ...look, ...next });

  const forms = displays(field, look, style.pace);
  const leads = isPictureLeading(field, page, slot, style);
  const offered = (['number', 'both', 'graph'] as const).filter(
    // Across the page some pictures are drawn the same either way
    (form) => forms.fields[form] && !(leads && form === 'graph'),
  );
  const form = leads && forms.current === 'graph' ? 'both' : forms.current;
  const lookOf = (next: WatchDisplay): WatchFieldStyle => ({
    ...look,
    display: next === 'graph' ? 'graph' : undefined,
    // The averages are fields of their own; the rest belongs to the trend
    ...(next === 'number' && {
      value: undefined,
      minutes: undefined,
      line: undefined,
    }),
  });

  const kinds = valueKinds(field, look, style.pace);
  const trend = isTrend(field);
  const colour =
    look?.colour ??
    (field === 'heartRateTrend'
      ? 'zone'
      : style.coloured
        ? 'quantity'
        : 'white');
  // A picture on its own has colours of its own, but for a trend's line
  const hasColour =
    quantityColour(field) !== '#fff' &&
    (trend ||
      !isGraphicWatchField(field) ||
      (!leads && forms.current === 'both'));
  const target = targetOf(field, look);
  const range = { sport, settings, update };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-8">{watchFieldLabel(field)}</DialogTitle>
      </DialogHeader>
      <div className="space-y-5">
        <div className="rounded-2xl bg-black p-3">
          <WatchFieldPicture
            field={field}
            page={page}
            slot={slot}
            style={style}
            look={look}
            className="mx-auto h-32 w-full"
          />
        </div>
        <div className="space-y-1.5">
          <Button
            variant="outline"
            className="w-full"
            onClick={() => setChoosing(true)}
          >
            {m.watch_field_change()}
          </Button>
          {watchFieldExplanation(field as never) && (
            <p className="text-sm text-muted-foreground">
              {watchFieldExplanation(field as never)}
            </p>
          )}
        </div>
        {offered.length > 1 && (
          <Option title={m.watch_style_display()}>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${offered.length}, minmax(0, 1fr))`,
              }}
            >
              {offered.map((next) => (
                <button
                  key={next}
                  type="button"
                  role="button"
                  aria-pressed={next === form}
                  data-watch-display={next}
                  onClick={() => set(forms.fields[next]!, lookOf(next))}
                  className="space-y-1.5 text-center text-sm outline-none"
                >
                  <span
                    className={cn(
                      'block rounded-xl bg-black p-1.5 ring-2 ring-transparent',
                      next === form && 'ring-primary',
                    )}
                  >
                    <WatchFieldPicture
                      field={forms.fields[next]!}
                      page={page}
                      slot={slot}
                      style={style}
                      look={lookOf(next)}
                      className="h-14 w-full"
                    />
                  </span>
                  <span className={cn(next === form && 'font-semibold')}>
                    {DISPLAY_LABELS[next]()}
                  </span>
                </button>
              ))}
            </div>
          </Option>
        )}
        {(trend || field === 'paceHeartRate') && (
          <Option title={m.watch_style_minutes()}>
            <Segments
              value={look?.minutes ?? (trend ? 5 : 0)}
              choices={[...WATCH_TREND_MINUTES]}
              label={(minutes) =>
                minutes === 0 ? m.watch_style_minutes_all() : `${minutes} min`
              }
              onChange={(minutes) => setLook({ minutes })}
            />
          </Option>
        )}
        {kinds && (
          <Option title={m.watch_style_value()}>
            <Segments
              value={kinds.current}
              choices={['now', 'lap', 'average']}
              label={(kind) => VALUE_LABELS[kind]()}
              onChange={(kind) => {
                if (kind === kinds.current) return;
                if (trend)
                  setLook({ value: kind === 'now' ? undefined : kind });
                else set(kinds.fields[kind], look);
              }}
            />
          </Option>
        )}
        {hasColour && (
          <Option title={m.watch_style_colour()}>
            <Segments
              value={colour}
              choices={[
                'white',
                'quantity',
                ...(hasZones(field) ? ['zone'] : []),
              ]}
              label={(name) =>
                name === 'white'
                  ? m.watch_style_colour_white()
                  : name === 'quantity'
                    ? m.watch_style_colour_quantity()
                    : m.watch_style_colour_zone()
              }
              onChange={(name) => setLook({ colour: name })}
            />
          </Option>
        )}
        {trend && (
          <Option title={m.watch_style_line()}>
            <Segments
              value={look?.line ?? 'none'}
              choices={['none', 'average', 'target']}
              label={(name) =>
                name === 'none'
                  ? m.watch_style_line_none()
                  : name === 'average'
                    ? m.watch_style_line_average()
                    : m.watch_style_line_target()
              }
              onChange={(name) =>
                setLook({ line: name === 'none' ? undefined : name })
              }
            />
          </Option>
        )}
        {target && (
          <Option
            title={m.watch_style_line_target()}
            hint={`${target === 'cadence' ? '' : `${m.watch_target_range_alarm_hint()} `}${m.watch_target_range_hint()}`}
          >
            <SettingsPanel>
              {target === 'cadence' && <CadenceRange {...range} />}
              {target === 'pace' && <PaceRange {...range} />}
              {target === 'heartRate' && <HeartRateRange {...range} />}
            </SettingsPanel>
          </Option>
        )}
      </div>
      <WatchFieldDialog
        page={page}
        slot={choosing ? slot : null}
        style={style}
        onPick={(next) => {
          if (next !== field) set(next, null);
          setChoosing(false);
        }}
        onClose={() => setChoosing(false)}
      />
    </>
  );
}

function Option({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </section>
  );
}

function Segments<T extends string | number>({
  value,
  choices,
  label,
  onChange,
}: {
  value: T;
  choices: T[];
  label: (choice: T) => string;
  onChange: (choice: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-muted p-1">
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          role="button"
          aria-pressed={choice === value}
          onClick={() => onChange(choice)}
          className={cn(
            'min-h-10 flex-1 rounded-lg px-1.5 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
            choice === value && 'bg-background text-foreground shadow-sm',
          )}
        >
          {label(choice)}
        </button>
      ))}
    </div>
  );
}
