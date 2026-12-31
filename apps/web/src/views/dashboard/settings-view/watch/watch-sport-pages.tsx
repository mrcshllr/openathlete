import { ChoiceChip } from '@/components/ui/choice-chip';
import { m } from '@/paraglide/messages';
import { ReactNode, useState } from 'react';

import {
  WATCH_AUTO_LAPS,
  WATCH_DEFAULT_INTERVAL_FIELDS,
  WATCH_DEFAULT_MAP_FIELDS,
  WATCH_DEFAULT_WAYPOINT_RADIUS,
  WATCH_MAP_LAYERS,
  WATCH_MAP_OVERLAYS,
  WATCH_MAP_SEASONS,
  WATCH_MAX_INTERVAL_FIELDS,
  WATCH_MAX_MAP_FIELDS,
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
import { FaceStyle, faceStyle } from './watch-face-layout';
import { WatchFieldDialog } from './watch-field-dialog';
import { lapLabel } from './watch-labels';
import { WatchIntervalPreview, WatchMapPreview } from './watch-page-preview';
import { HeartRateRange, PaceRange, RangeProps } from './watch-ranges';
import { ChoiceRow, SwitchRow } from './watch-rows';

export type SportPageProps = RangeProps;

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

export function MapPage({ sport, settings, update }: SportPageProps) {
  return (
    <MapSection
      style={faceStyle(sport, settings)}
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

export function IntervalPage({ sport, settings, update }: SportPageProps) {
  return (
    <IntervalSection
      style={faceStyle(sport, settings)}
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

export function AlertsPage(range: SportPageProps) {
  const { settings, update } = range;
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
      <SettingsSection title={m.weather()}>
        <SettingsPanel>
          <SwitchRow
            id="watch-weather-alerts"
            title={m.watch_weather_alerts()}
            description={m.watch_weather_alerts_description()}
            checked={settings.weatherAlerts ?? true}
            onChange={(weatherAlerts) => update({ weatherAlerts })}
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
          {alarms.heartRateEnabled && <HeartRateRange {...range} />}
          <SwitchRow
            id="watch-alarm-pace"
            title={m.watch_alarm_pace()}
            checked={alarms.paceEnabled}
            onChange={(paceEnabled) => updateAlarms({ paceEnabled })}
          />
          {alarms.paceEnabled && <PaceRange {...range} />}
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

/** The map page and the values under it */
function MapSection({
  style,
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
  style: FaceStyle;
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
              <WatchMapPreview
                style={style}
                fields={fields}
                onSelect={setSlot}
              />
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
        page={{ fields }}
        slot={slot}
        style={style}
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
  style,
  fields,
  onChange,
}: {
  style: FaceStyle;
  fields: string[];
  onChange: (fields: string[]) => void;
}) {
  const [slot, setSlot] = useState<number | null>(null);
  return (
    <PageHint text={m.watch_interval_page_hint()}>
      <SettingsPanel>
        <div className="p-4">
          <WatchIntervalPreview
            style={style}
            fields={fields}
            onSelect={setSlot}
          />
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
        page={{ fields }}
        slot={slot}
        style={style}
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
