import { Button } from '@/components/ui/button';
import { ChoiceChip } from '@/components/ui/choice-chip';
import { m } from '@/paraglide/messages';
import { Plus, Trash2 } from 'lucide-react';
import { ReactNode, useState } from 'react';

import {
  WATCH_AUTO_LAPS,
  WATCH_DEFAULT_INTERVAL_FIELDS,
  WATCH_DEFAULT_MAP_FIELDS,
  WATCH_DEFAULT_WAYPOINT_RADIUS,
  WATCH_MAP_LAYERS,
  WATCH_MAP_OVERLAYS,
  WATCH_MAP_SEASONS,
  WATCH_MAX_FIELDS,
  WATCH_MAX_INTERVAL_FIELDS,
  WATCH_MAX_MAP_FIELDS,
  WATCH_MAX_PAGES,
  WATCH_NGP_WINDOWS,
  WATCH_WAYPOINT_RADII,
  WatchMapLayer,
  WatchSportSettings,
  resizeWatchPage,
} from '@openathlete/shared';

import {
  SettingsPanel,
  SettingsRow,
  SettingsSection,
} from '../settings-section';
import { WatchFieldDialog } from './watch-field-dialog';
import { lapLabel } from './watch-labels';
import { WatchLimitInput } from './watch-limit-input';
import { formatPace, parsePace, parseWhole } from './watch-limits';
import {
  WatchIntervalPreview,
  WatchMapPreview,
  WatchPagePreview,
} from './watch-page-preview';
import { ChoiceRow, LimitRow, SwitchRow } from './watch-rows';

export interface SportPageProps {
  settings: WatchSportSettings;
  update: (change: Partial<WatchSportSettings>) => void;
}

/** A value set on the watch that is not among the app's choices stays one */
const withCurrent = <T,>(choices: readonly T[], current: T): T[] =>
  choices.includes(current) ? [...choices] : [...choices, current];

/** One only a newer watch app knows keeps its name */
const overlayLabel = (overlay: string): string => {
  switch (overlay) {
    case 'none':
      return m.watch_map_overlay_none();
    case 'slope':
      return m.watch_map_overlay_slope();
    case 'avalanche':
      return m.watch_map_overlay_avalanche();
    default:
      return overlay;
  }
};

const seasonLabel = (season: string): string => {
  switch (season) {
    case 'summer':
      return m.watch_map_season_summer();
    case 'winter':
      return m.watch_map_season_winter();
    case 'bike':
      return m.watch_map_season_bike();
    default:
      return season;
  }
};

const LAYER_LABELS: Record<WatchMapLayer, () => string> = {
  contours: () => m.map_layer_contours(),
  hikingRoutes: () => m.watch_map_layer_hiking_routes(),
  cycleRoutes: () => m.map_layer_cycle_routes(),
  mtbRoutes: () => m.map_layer_mtb_routes(),
  skiTours: () => m.map_layer_ski_tours(),
  pistes: () => m.map_layer_pistes(),
  nordic: () => m.map_layer_nordic(),
  pois: () => m.watch_map_layer_pois(),
};

/** A look only a newer watch app knows has layers this app does not */
const layersOf = (season: string): readonly WatchMapLayer[] =>
  WATCH_MAP_SEASONS.flatMap((known) =>
    known === season ? [...WATCH_MAP_LAYERS[known]] : [],
  );

export function PagesPage({ settings, update }: SportPageProps) {
  return (
    <div className="space-y-8">
      <PagesSection
        pages={settings.pages}
        onChange={(pages) => update({ pages })}
      />
      <SettingsPanel>
        <SwitchRow
          id="watch-route-profile"
          title={m.watch_route_profile()}
          description={m.watch_route_profile_description()}
          checked={settings.routeProfile ?? true}
          onChange={(routeProfile) => update({ routeProfile })}
        />
      </SettingsPanel>
    </div>
  );
}

export function MapPage({ settings, update }: SportPageProps) {
  return (
    <MapSection
      shown={settings.showMap}
      turns={settings.mapHeadingUp ?? false}
      season={settings.mapSeason ?? 'summer'}
      overlay={settings.mapOverlay ?? 'none'}
      hidden={settings.mapHiddenLayers ?? []}
      fields={settings.mapFields ?? [...WATCH_DEFAULT_MAP_FIELDS]}
      onShow={(showMap) => update({ showMap })}
      onTurn={(mapHeadingUp) => update({ mapHeadingUp })}
      onSeason={(mapSeason) => update({ mapSeason })}
      onOverlay={(mapOverlay) => update({ mapOverlay })}
      onHidden={(mapHiddenLayers) => update({ mapHiddenLayers })}
      onChange={(mapFields) => update({ mapFields })}
    />
  );
}

export function IntervalPage({ settings, update }: SportPageProps) {
  return (
    <IntervalSection
      fields={settings.intervalFields ?? [...WATCH_DEFAULT_INTERVAL_FIELDS]}
      onChange={(intervalFields) => update({ intervalFields })}
    />
  );
}

export function LapsPage({ settings, update }: SportPageProps) {
  return (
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
    </SettingsPanel>
  );
}

export function ValuesPage({ settings, update }: SportPageProps) {
  return (
    <SettingsPanel>
      <SwitchRow
        id="watch-coloured"
        title={m.watch_coloured()}
        description={m.watch_coloured_description()}
        checked={settings.colouredValues}
        onChange={(colouredValues) => update({ colouredValues })}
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
    </SettingsPanel>
  );
}

export function AlertsPage({ settings, update }: SportPageProps) {
  const { alarms } = settings;
  const updateAlarms = (change: Partial<WatchSportSettings['alarms']>) =>
    update({ alarms: { ...alarms, ...change } });
  return (
    <div className="space-y-8">
      <SettingsSection title={m.watch_alerts_on_route()}>
        <SettingsPanel>
          <SwitchRow
            id="watch-off-route"
            title={m.watch_off_route()}
            description={m.watch_off_route_description()}
            checked={settings.offRouteAlerts ?? true}
            onChange={(offRouteAlerts) => update({ offRouteAlerts })}
          />
          <SwitchRow
            id="watch-climb-alerts"
            title={m.watch_climb_alerts()}
            description={m.watch_climb_alerts_description()}
            checked={settings.climbAlerts ?? true}
            onChange={(climbAlerts) => update({ climbAlerts })}
          />
          <SwitchRow
            id="watch-steep-alerts"
            title={m.watch_steep_alerts()}
            description={m.watch_steep_alerts_description()}
            checked={settings.steepAlerts ?? false}
            onChange={(steepAlerts) => update({ steepAlerts })}
          />
        </SettingsPanel>
      </SettingsSection>
      <SettingsSection title={m.watch_alerts_in_session()}>
        <SettingsPanel>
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
        title={m.watch_alerts_free()}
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
    </div>
  );
}

/** What to do on a page, above it */
function PageHint({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <p className="px-1 text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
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
    <PageHint text={m.watch_pages_hint()}>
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
    </PageHint>
  );
}

/** The map page and the values under it */
function MapSection({
  shown,
  turns,
  season,
  overlay,
  hidden,
  fields,
  onShow,
  onTurn,
  onSeason,
  onOverlay,
  onHidden,
  onChange,
}: {
  shown: boolean;
  turns: boolean;
  season: string;
  overlay: string;
  hidden: string[];
  fields: string[];
  onShow: (shown: boolean) => void;
  onTurn: (turns: boolean) => void;
  onSeason: (season: string) => void;
  onOverlay: (overlay: string) => void;
  onHidden: (hidden: string[]) => void;
  onChange: (fields: string[]) => void;
}) {
  const [slot, setSlot] = useState<number | null>(null);
  return (
    <PageHint text={m.watch_map_hint()}>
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
            <SwitchRow
              id="watch-map-heading"
              title={m.watch_map_heading()}
              description={m.watch_map_heading_description()}
              checked={turns}
              onChange={onTurn}
            />
            <ChoiceRow
              id="watch-map-season"
              title={m.watch_map_season()}
              description={m.watch_map_season_description()}
              value={season}
              choices={withCurrent<string>(WATCH_MAP_SEASONS, season)}
              label={seasonLabel}
              onChange={onSeason}
            />
            {layersOf(season).length > 0 && (
              <SettingsRow
                stacked
                className="sm:flex-col sm:items-stretch"
                title={m.watch_map_layers()}
                description={m.watch_map_layers_hint()}
              >
                <div
                  role="group"
                  aria-label={m.watch_map_layers()}
                  className="flex flex-wrap gap-2"
                >
                  {layersOf(season).map((layer) => (
                    <ChoiceChip
                      key={layer}
                      label={LAYER_LABELS[layer]()}
                      selected={!hidden.includes(layer)}
                      onToggle={() =>
                        onHidden(
                          hidden.includes(layer)
                            ? hidden.filter((other) => other !== layer)
                            : [...hidden, layer],
                        )
                      }
                    />
                  ))}
                </div>
              </SettingsRow>
            )}
            <ChoiceRow
              id="watch-map-overlay"
              title={m.watch_map_overlay()}
              description={m.watch_map_overlay_description()}
              value={overlay}
              choices={withCurrent<string>(WATCH_MAP_OVERLAYS, overlay)}
              label={overlayLabel}
              onChange={onOverlay}
            />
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
    </PageHint>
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
    <PageHint text={m.watch_interval_page_hint()}>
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
    </PageHint>
  );
}
