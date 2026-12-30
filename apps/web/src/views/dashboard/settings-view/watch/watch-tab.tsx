import {
  useSaveWatchSettingsMutation,
  useWatchSettingsQuery,
} from '@/api/watch';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import { InsightBanner } from '@/components/ui/insight-banner';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { m } from '@/paraglide/messages';
import { Plus, Trash2 } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { toast } from 'sonner';

import {
  WATCH_AUTO_LAPS,
  WATCH_DEFAULT_INTERVAL_FIELDS,
  WATCH_DEFAULT_MAP_FIELDS,
  WATCH_DEFAULT_WAYPOINT_RADIUS,
  WATCH_MAX_FIELDS,
  WATCH_MAX_INTERVAL_FIELDS,
  WATCH_MAX_MAP_FIELDS,
  WATCH_MAX_PAGES,
  WATCH_NGP_WINDOWS,
  WATCH_SPORTS,
  WATCH_WAYPOINT_RADII,
  WatchSport,
  WatchSportSettings,
  defaultWatchSportSettings,
  resizeWatchPage,
} from '@openathlete/shared';

import {
  SettingsEmpty,
  SettingsPanel,
  SettingsRow,
  SettingsRowsSkeleton,
  SettingsSection,
} from '../settings-section';
import { WatchFieldDialog } from './watch-field-dialog';
import { WATCH_SPORT_LABELS } from './watch-labels';
import { WatchLimitInput } from './watch-limit-input';
import { formatPace, parsePace, parseWhole } from './watch-limits';
import {
  WatchIntervalPreview,
  WatchMapPreview,
  WatchPagePreview,
} from './watch-page-preview';

const lapLabel = (meters: number | null) =>
  meters === null
    ? m.push_status_off()
    : meters >= 1000
      ? `${meters / 1000} km`
      : `${meters} m`;

/** A value set on the watch that is not among the app's choices stays one */
const withCurrent = <T,>(choices: readonly T[], current: T): T[] =>
  choices.includes(current) ? [...choices] : [...choices, current];

/** How the Apple Watch app records each sport, shared with the watch */
export function WatchTab() {
  const { data, isPending, isError } = useWatchSettingsQuery();
  const { mutate } = useSaveWatchSettingsMutation({
    onError: () => toast.error(m.watch_save_failed()),
  });
  const [sport, setSport] = useState<WatchSport>('running');

  if (isPending) return <SettingsRowsSkeleton count={4} />;
  if (isError && !data)
    return <SettingsEmpty>{m.watch_load_failed()}</SettingsEmpty>;

  const settings =
    data.sports.find((entry) => entry.sport === sport)?.settings ??
    defaultWatchSportSettings(sport);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        {data.sports.length === 0 && (
          <InsightBanner text={m.watch_not_synced()} />
        )}
        <SettingsPanel>
          <ChoiceRow
            id="watch-sport"
            title={m.sport()}
            value={sport}
            choices={[...WATCH_SPORTS]}
            label={(value) => WATCH_SPORT_LABELS[value]()}
            onChange={setSport}
          />
        </SettingsPanel>
        <p className="px-1 text-sm text-muted-foreground">
          {m.watch_sync_hint()}
        </p>
      </div>
      <SportSettings
        // Another sport starts on its first page
        key={sport}
        settings={settings}
        onChange={(next) => mutate({ sport, settings: next })}
        onReset={() =>
          mutate({ sport, settings: defaultWatchSportSettings(sport) })
        }
      />
    </div>
  );
}

function SportSettings({
  settings,
  onChange,
  onReset,
}: {
  settings: WatchSportSettings;
  onChange: (settings: WatchSportSettings) => void;
  onReset: () => void;
}) {
  const update = (change: Partial<WatchSportSettings>) =>
    onChange({ ...settings, ...change });
  const { alarms } = settings;
  const updateAlarms = (change: Partial<WatchSportSettings['alarms']>) =>
    update({ alarms: { ...alarms, ...change } });

  return (
    <>
      <PagesSection
        pages={settings.pages}
        onChange={(pages) => update({ pages })}
      />

      <MapSection
        shown={settings.showMap}
        fields={settings.mapFields ?? [...WATCH_DEFAULT_MAP_FIELDS]}
        onShow={(showMap) => update({ showMap })}
        onChange={(mapFields) => update({ mapFields })}
      />

      <IntervalSection
        fields={settings.intervalFields ?? [...WATCH_DEFAULT_INTERVAL_FIELDS]}
        onChange={(intervalFields) => update({ intervalFields })}
      />

      <SettingsSection title={m.watch_recording()}>
        <SettingsPanel>
          <ChoiceRow
            id="watch-auto-lap"
            title={m.watch_auto_lap()}
            value={settings.autoLapMeters}
            choices={withCurrent(WATCH_AUTO_LAPS, settings.autoLapMeters)}
            label={lapLabel}
            onChange={(autoLapMeters) => update({ autoLapMeters })}
          />
          <SwitchRow
            id="watch-waypoint-laps"
            title={m.watch_waypoint_laps()}
            description={m.watch_waypoint_laps_description()}
            checked={settings.waypointLaps ?? true}
            onChange={(waypointLaps) => update({ waypointLaps })}
          />
          <ChoiceRow
            id="watch-waypoint-radius"
            title={m.watch_waypoint_radius()}
            description={m.watch_waypoint_radius_description()}
            value={settings.waypointRadius ?? WATCH_DEFAULT_WAYPOINT_RADIUS}
            choices={withCurrent<number>(
              WATCH_WAYPOINT_RADII,
              settings.waypointRadius ?? WATCH_DEFAULT_WAYPOINT_RADIUS,
            )}
            label={(meters) => `${meters} m`}
            onChange={(waypointRadius) => update({ waypointRadius })}
          />
          <SwitchRow
            id="watch-off-route"
            title={m.watch_off_route()}
            description={m.watch_off_route_description()}
            checked={settings.offRouteAlerts ?? true}
            onChange={(offRouteAlerts) => update({ offRouteAlerts })}
          />
          <SwitchRow
            id="watch-route-profile"
            title={m.watch_route_profile()}
            description={m.watch_route_profile_description()}
            checked={settings.routeProfile ?? true}
            onChange={(routeProfile) => update({ routeProfile })}
          />
          <SwitchRow
            id="watch-climb-alerts"
            title={m.watch_climb_alerts()}
            description={m.watch_climb_alerts_description()}
            checked={settings.climbAlerts ?? true}
            onChange={(climbAlerts) => update({ climbAlerts })}
          />
          <ChoiceRow
            id="watch-ngp-window"
            title={m.watch_ngp_window()}
            description={m.watch_ngp_window_description()}
            value={settings.ngpWindow}
            choices={withCurrent<number>(WATCH_NGP_WINDOWS, settings.ngpWindow)}
            label={(minutes) => `${minutes} min`}
            onChange={(ngpWindow) => update({ ngpWindow })}
          />
          <SwitchRow
            id="watch-coloured"
            title={m.watch_coloured()}
            description={m.watch_coloured_description()}
            checked={settings.colouredValues}
            onChange={(colouredValues) => update({ colouredValues })}
          />
          <SwitchRow
            id="watch-interval-alerts"
            title={m.watch_interval_alerts()}
            description={m.watch_interval_alerts_description()}
            checked={settings.intervalAlerts}
            onChange={(intervalAlerts) => update({ intervalAlerts })}
          />
        </SettingsPanel>
      </SettingsSection>

      <SettingsSection
        title={m.watch_alarms()}
        description={m.watch_alarms_description()}
      >
        <SettingsPanel>
          <SwitchRow
            id="watch-alarm-heart-rate"
            title={m.watch_alarm_heart_rate()}
            checked={alarms.heartRateEnabled}
            onChange={(heartRateEnabled) => updateAlarms({ heartRateEnabled })}
          />
          {alarms.heartRateEnabled && (
            <>
              <LimitRow id="watch-hr-low" title={m.watch_alarm_lowest()}>
                <WatchLimitInput
                  id="watch-hr-low"
                  value={alarms.heartRateLow}
                  min={60}
                  max={alarms.heartRateHigh}
                  format={(bpm) => String(Math.round(bpm))}
                  parse={parseWhole}
                  unit="bpm"
                  onChange={(heartRateLow) => updateAlarms({ heartRateLow })}
                />
              </LimitRow>
              <LimitRow id="watch-hr-high" title={m.watch_alarm_highest()}>
                <WatchLimitInput
                  id="watch-hr-high"
                  value={alarms.heartRateHigh}
                  min={alarms.heartRateLow}
                  max={220}
                  format={(bpm) => String(Math.round(bpm))}
                  parse={parseWhole}
                  unit="bpm"
                  onChange={(heartRateHigh) => updateAlarms({ heartRateHigh })}
                />
              </LimitRow>
            </>
          )}
          <SwitchRow
            id="watch-alarm-pace"
            title={m.watch_alarm_pace()}
            checked={alarms.paceEnabled}
            onChange={(paceEnabled) => updateAlarms({ paceEnabled })}
          />
          {alarms.paceEnabled && (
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
                  onChange={(paceSlowest) => updateAlarms({ paceSlowest })}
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
                  onChange={(paceFastest) => updateAlarms({ paceFastest })}
                />
              </LimitRow>
            </>
          )}
        </SettingsPanel>
      </SettingsSection>

      <ResetButton onReset={onReset} />
    </>
  );
}

function ResetButton({ onReset }: { onReset: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {m.watch_reset()}
      </Button>
      <ConfirmAction
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => {
          onReset();
          setOpen(false);
        }}
        title={m.watch_reset()}
        message={m.watch_reset_confirm()}
      />
    </>
  );
}

function PagesSection({
  pages,
  onChange,
}: {
  pages: WatchSportSettings['pages'];
  onChange: (pages: WatchSportSettings['pages']) => void;
}) {
  const [selected, setSelected] = useState(0);
  const [slot, setSlot] = useState<number | null>(null);
  // The watch may have removed the page meanwhile
  const index = Math.min(selected, pages.length - 1);
  const { fields } = pages[index];

  const setFields = (next: string[]) =>
    onChange(
      pages.map((page, i) => (i === index ? { ...page, fields: next } : page)),
    );

  return (
    <SettingsSection title={m.watch_pages()} description={m.watch_pages_hint()}>
      <SettingsPanel>
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-2">
            {pages.map((_, i) => (
              <Button
                key={i}
                size="sm"
                variant={i === index ? 'default' : 'outline'}
                aria-pressed={i === index}
                onClick={() => setSelected(i)}
              >
                {m.watch_page_number({ number: i + 1 })}
              </Button>
            ))}
            {pages.length < WATCH_MAX_PAGES && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  onChange([
                    ...pages,
                    { fields: ['time', 'distance', 'heartRate'] },
                  ]);
                  setSelected(pages.length);
                }}
              >
                <Plus className="size-4" />
                {m.watch_page_add()}
              </Button>
            )}
          </div>
          <WatchPagePreview fields={fields} onSelect={setSlot} />
        </div>
        <ChoiceRow
          id="watch-field-count"
          title={m.watch_field_count()}
          value={fields.length}
          choices={Array.from({ length: WATCH_MAX_FIELDS }, (_, i) => i + 1)}
          label={String}
          onChange={(count) => setFields(resizeWatchPage(fields, count))}
        />
        {pages.length > 1 && (
          <div className="px-2 py-1.5">
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={() => {
                onChange(pages.filter((_, i) => i !== index));
                setSelected(Math.max(0, index - 1));
              }}
            >
              <Trash2 className="size-4" />
              {m.watch_page_remove()}
            </Button>
          </div>
        )}
      </SettingsPanel>
      <WatchFieldDialog
        selected={slot === null ? null : (fields[slot] ?? null)}
        onPick={(field) => {
          setFields(fields.map((current, i) => (i === slot ? field : current)));
          setSlot(null);
        }}
        onClose={() => setSlot(null)}
      />
    </SettingsSection>
  );
}

/** The map page and the values under it */
function MapSection({
  shown,
  fields,
  onShow,
  onChange,
}: {
  shown: boolean;
  fields: string[];
  onShow: (shown: boolean) => void;
  onChange: (fields: string[]) => void;
}) {
  const [slot, setSlot] = useState<number | null>(null);
  return (
    <SettingsSection title={m.ui_map()} description={m.watch_map_hint()}>
      <SettingsPanel>
        <SwitchRow
          id="watch-map"
          title={m.watch_map_show()}
          description={m.watch_map_description()}
          checked={shown}
          onChange={onShow}
        />
        {shown && (
          <>
            <div className="p-4">
              <WatchMapPreview fields={fields} onSelect={setSlot} />
            </div>
            <ChoiceRow
              id="watch-map-field-count"
              title={m.watch_field_count()}
              value={fields.length}
              choices={Array.from(
                { length: WATCH_MAX_MAP_FIELDS },
                (_, i) => i + 1,
              )}
              label={String}
              onChange={(count) => onChange(resizeWatchPage(fields, count))}
            />
          </>
        )}
      </SettingsPanel>
      <WatchFieldDialog
        selected={slot === null ? null : (fields[slot] ?? null)}
        withGraphics={false}
        onPick={(field) => {
          onChange(fields.map((current, i) => (i === slot ? field : current)));
          setSlot(null);
        }}
        onClose={() => setSlot(null)}
      />
    </SettingsSection>
  );
}

/** The page of a planned session's step, and the values on it */
function IntervalSection({
  fields,
  onChange,
}: {
  fields: string[];
  onChange: (fields: string[]) => void;
}) {
  const [slot, setSlot] = useState<number | null>(null);
  return (
    <SettingsSection
      title={m.watch_interval_page()}
      description={m.watch_interval_page_hint()}
    >
      <SettingsPanel>
        <div className="p-4">
          <WatchIntervalPreview fields={fields} onSelect={setSlot} />
        </div>
        <ChoiceRow
          id="watch-interval-field-count"
          title={m.watch_field_count()}
          value={fields.length}
          choices={Array.from(
            { length: WATCH_MAX_INTERVAL_FIELDS },
            (_, i) => i + 1,
          )}
          label={String}
          onChange={(count) => onChange(resizeWatchPage(fields, count))}
        />
      </SettingsPanel>
      <WatchFieldDialog
        selected={slot === null ? null : (fields[slot] ?? null)}
        withGraphics={false}
        onPick={(field) => {
          onChange(fields.map((current, i) => (i === slot ? field : current)));
          setSlot(null);
        }}
        onClose={() => setSlot(null)}
      />
    </SettingsSection>
  );
}

function SwitchRow({
  id,
  title,
  description,
  checked,
  onChange,
}: {
  id: string;
  title: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <SettingsRow
      title={<Label htmlFor={id}>{title}</Label>}
      description={description}
    >
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </SettingsRow>
  );
}

function LimitRow({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <SettingsRow
      title={
        <Label htmlFor={id} className="font-normal">
          {title}
        </Label>
      }
    >
      {children}
    </SettingsRow>
  );
}

function ChoiceRow<T extends string | number | null>({
  id,
  title,
  description,
  value,
  choices,
  label,
  onChange,
}: {
  id: string;
  title: string;
  description?: string;
  value: T;
  choices: T[];
  label: (choice: T) => string;
  onChange: (choice: T) => void;
}) {
  return (
    <SettingsRow
      title={<Label htmlFor={id}>{title}</Label>}
      description={description}
    >
      <Select
        value={String(value)}
        onValueChange={(picked) => {
          const choice = choices.find((item) => String(item) === picked);
          if (choice !== undefined) onChange(choice);
        }}
      >
        <SelectTrigger id={id} className="max-w-48 min-w-28">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={String(choice)} value={String(choice)}>
              {label(choice)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingsRow>
  );
}
