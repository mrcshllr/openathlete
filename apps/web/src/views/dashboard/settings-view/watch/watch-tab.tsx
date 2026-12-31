import { isOnWatch, useMapAreasQuery } from '@/api/map-area';
import {
  useSaveWatchSettingsMutation,
  useWatchSettingsQuery,
} from '@/api/watch';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import { InsightBanner } from '@/components/ui/insight-banner';
import { PageTitle } from '@/components/ui/page-title';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { m } from '@/paraglide/messages';
import {
  BellRing,
  ChevronLeft,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Palette,
  Repeat,
  RotateCcw,
  Route,
  Timer,
} from 'lucide-react';
import { ComponentType, ReactNode, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
  WATCH_DEFAULT_INTERVAL_FIELDS,
  WATCH_DEFAULT_MAP_FIELDS,
  WATCH_SPORTS,
  WatchSport,
  WatchSportSettings,
  defaultWatchSportSettings,
} from '@openathlete/shared';

import {
  SettingsEmpty,
  SettingsPanel,
  SettingsRowsSkeleton,
  SettingsSection,
} from '../settings-section';
import { AreaPage } from './maps/area-page';
import { AreaShapePage } from './maps/area-shape-page';
import { megabytes } from './maps/area-text';
import { MapsPage } from './maps/maps-page';
import { WATCH_SPORT_LABELS, lapLabel } from './watch-labels';
import {
  WatchPage,
  watchDataPage,
  watchPage,
  watchPagePath,
  watchPageTitle,
} from './watch-page-path';
import { PagesPage } from './watch-pages';
import { LinkRow } from './watch-rows';
import {
  AlertsPage,
  IntervalPage,
  LapsPage,
  MapPage,
  SportPageProps,
  ValuesPage,
} from './watch-sport-pages';

/** The pages that hold for the chosen sport */
const SPORT_PAGES: Partial<Record<WatchPage, ComponentType<SportPageProps>>> = {
  pages: PagesPage,
  map: MapPage,
  intervals: IntervalPage,
  laps: LapsPage,
  alerts: AlertsPage,
  values: ValuesPage,
};

/**
 * What the Apple Watch app holds and how it records each sport, shared with
 * the watch: a menu, and a page for each of its entries
 */
export function WatchTab() {
  const [search] = useSearchParams();
  const page = watchPage(search);
  const sport =
    WATCH_SPORTS.find((name) => name === search.get('sport')) ?? 'running';
  if (page === 'maps')
    return (
      <Subpage parent={watchPagePath(null)}>
        <MapsPage />
      </Subpage>
    );
  const area = Number(search.get('area')) || null;
  if (page === 'map-area' && area)
    return (
      <Subpage parent={watchPagePath('maps')}>
        <AreaPage key={area} mapAreaId={area} />
      </Subpage>
    );
  if (page === 'map-area-shape')
    return (
      <Subpage
        parent={
          area ? watchPagePath('map-area', { area }) : watchPagePath('maps')
        }
      >
        <AreaShapePage key={area} mapAreaId={area} />
      </Subpage>
    );
  return <Sports page={page} sport={sport} />;
}

/** The phone has the title and the way back in its bar */
function Subpage({
  parent,
  note,
  children,
}: {
  parent: string;
  note?: string;
  children: ReactNode;
}) {
  const [search] = useSearchParams();
  return (
    <div className="space-y-6">
      <header className="flex items-center gap-2 max-md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link to={parent} aria-label={m.ui_back()}>
            <ChevronLeft className="size-5" />
          </Link>
        </Button>
        <PageTitle className="text-xl">{watchPageTitle(search)}</PageTitle>
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
      </header>
      {note && (
        <p className="px-1 text-sm font-medium md:hidden" data-watch-sport>
          {note}
        </p>
      )}
      {children}
    </div>
  );
}

function Sports({
  page,
  sport,
}: {
  page: WatchPage | null;
  sport: WatchSport;
}) {
  const [search] = useSearchParams();
  const isDataPage = page === 'pages' && watchDataPage(search) !== null;
  const { data, isPending, isError } = useWatchSettingsQuery();
  const { mutate } = useSaveWatchSettingsMutation({
    onError: () => toast.error(m.watch_save_failed()),
  });

  if (isPending) return <SettingsRowsSkeleton count={4} />;
  if (isError && !data)
    return <SettingsEmpty>{m.watch_load_failed()}</SettingsEmpty>;

  const settings =
    data.sports.find((entry) => entry.sport === sport)?.settings ??
    defaultWatchSportSettings(sport);
  const Page = page && SPORT_PAGES[page];
  if (Page)
    return (
      <Subpage
        parent={watchPagePath(isDataPage ? 'pages' : null, { sport })}
        note={WATCH_SPORT_LABELS[sport]()}
      >
        <Page
          key={sport}
          sport={sport}
          settings={settings}
          update={(change) =>
            mutate({ sport, settings: { ...settings, ...change } })
          }
        />
      </Subpage>
    );
  return (
    <Menu
      sport={sport}
      settings={settings}
      synced={data.sports.length > 0}
      onReset={() =>
        mutate({ sport, settings: defaultWatchSportSettings(sport) })
      }
    />
  );
}

/** The alerts and alarms that are on, in a few words */
function alertsSummary(settings: WatchSportSettings): string {
  const { alarms } = settings;
  const on = [
    (settings.offRouteAlerts ?? true) && m.watch_off_route(),
    settings.intervalAlerts && m.watch_interval_alerts(),
    alarms.heartRateEnabled && m.watch_alarm_heart_rate(),
    alarms.paceEnabled && m.watch_alarm_pace(),
  ].filter(Boolean);
  return on.length ? on.join(', ') : m.push_status_off();
}

function Menu({
  sport,
  settings,
  synced,
  onReset,
}: {
  sport: WatchSport;
  settings: WatchSportSettings;
  synced: boolean;
  onReset: () => void;
}) {
  const [, setSearch] = useSearchParams();
  const to = (page: WatchPage) => watchPagePath(page, { sport });
  const icon = 'size-5';
  const laps = settings.autoLapMeters;
  return (
    <div className="space-y-8">
      <SettingsSection
        title={m.watch_on_watch()}
        description={m.watch_on_watch_hint()}
      >
        <SettingsPanel>
          <MapsRow />
          <LinkRow
            to="?tab=routes"
            icon={<Route className={icon} />}
            title={m.routes_tab()}
            description={m.watch_routes_summary()}
          />
        </SettingsPanel>
      </SettingsSection>

      <SettingsSection
        title={m.watch_while_recording()}
        description={m.watch_while_recording_hint()}
        action={
          <Select
            value={sport}
            onValueChange={(value) =>
              // The way back from a page leads to the sport it was opened for
              setSearch({ tab: 'watch', sport: value }, { replace: true })
            }
          >
            <SelectTrigger
              id="watch-sport"
              aria-label={m.sport()}
              className="min-w-36 max-sm:w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WATCH_SPORTS.map((name) => (
                <SelectItem key={name} value={name}>
                  {WATCH_SPORT_LABELS[name]()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      >
        {!synced && <InsightBanner text={m.watch_not_synced()} />}
        <SettingsPanel>
          <LinkRow
            to={to('pages')}
            icon={<LayoutGrid className={icon} />}
            title={m.watch_pages()}
            description={m.watch_pages_summary({
              count: settings.pages.length,
            })}
          />
          <LinkRow
            to={to('map')}
            icon={<MapPin className={icon} />}
            title={m.watch_map_page()}
            description={
              settings.showMap
                ? m.watch_values_summary({
                    count: (settings.mapFields ?? WATCH_DEFAULT_MAP_FIELDS)
                      .length,
                  })
                : m.push_status_off()
            }
          />
          <LinkRow
            to={to('intervals')}
            icon={<Timer className={icon} />}
            title={m.watch_interval_page()}
            description={m.watch_values_summary({
              count: (settings.intervalFields ?? WATCH_DEFAULT_INTERVAL_FIELDS)
                .length,
            })}
          />
          <LinkRow
            to={to('laps')}
            icon={<Repeat className={icon} />}
            title={m.watch_laps()}
            description={[
              laps === null
                ? m.push_status_off()
                : m.watch_laps_every({ distance: lapLabel(laps) }),
              ...((settings.waypointLaps ?? true)
                ? [m.watch_laps_waypoints()]
                : []),
            ].join(', ')}
          />
          <LinkRow
            to={to('alerts')}
            icon={<BellRing className={icon} />}
            title={m.watch_alerts()}
            description={alertsSummary(settings)}
          />
          <LinkRow
            to={to('values')}
            icon={<Palette className={icon} />}
            title={m.watch_values()}
            description={[
              ...(settings.colouredValues ? [m.watch_coloured()] : []),
              `NGP Ø ${settings.ngpWindow} min`,
            ].join(', ')}
          />
        </SettingsPanel>
      </SettingsSection>

      <div className="space-y-3">
        <ResetButton onReset={onReset} />
        <p className="px-1 text-sm text-muted-foreground">
          {m.watch_sync_hint()}
        </p>
      </div>
    </div>
  );
}

function MapsRow() {
  const { data } = useMapAreasQuery();
  const areas = data?.areas ?? [];
  const bytes = areas
    .filter(isOnWatch)
    .reduce((sum, area) => sum + area.mapBytes + area.heightBytes, 0);
  return (
    <LinkRow
      to={watchPagePath('maps')}
      icon={<MapIcon className="size-5" />}
      title={m.watch_maps()}
      description={
        data &&
        (areas.length
          ? m.watch_maps_summary({
              count: areas.length,
              size: bytes ? megabytes(bytes) : '0',
            })
          : m.watch_maps_none())
      }
    />
  );
}

function ResetButton({ onReset }: { onReset: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <RotateCcw className="size-4" />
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
