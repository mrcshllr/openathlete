import {
  useMapAreasQuery,
  useMapCoverageQuery,
  useSaveMapKindMutation,
} from '@/api/map-area';
import { Button } from '@/components/ui/button';
import { m } from '@/paraglide/messages';
import { cn } from '@/utils/shadcn';
import { ChevronRight, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { MAX_MAP_AREAS, MapAreaDto, WatchMapKind } from '@openathlete/shared';

import {
  SettingsEmpty,
  SettingsPanel,
  SettingsRow,
  SettingsRowsSkeleton,
  SettingsSection,
} from '../../settings-section';
import { watchPagePath } from '../watch-page-path';
import { ChoiceRow } from '../watch-rows';
import { AreaPicture } from './area-picture';
import { TONES, areaLabel, areaState } from './area-text';

/** The vector maps on the watch */
export function MapsPage() {
  const { data, isPending } = useMapAreasQuery();
  const coverage = useMapCoverageQuery();
  const saveKind = useSaveMapKindMutation({
    onError: () => toast.error(m.watch_maps_save_failed()),
  });
  if (isPending) return <SettingsRowsSkeleton count={3} />;
  if (!data) return <SettingsEmpty>{m.watch_maps_load_failed()}</SettingsEmpty>;
  const { areas, settings } = data;
  const full = areas.length >= MAX_MAP_AREAS;

  return (
    <div className="space-y-8">
      <SettingsSection
        title={m.watch_maps_areas()}
        description={m.watch_maps_areas_hint()}
      >
        {areas.length ? (
          <SettingsPanel>
            {areas.map((area) => (
              <AreaRow key={area.mapAreaId} area={area} />
            ))}
          </SettingsPanel>
        ) : (
          <SettingsEmpty>{m.watch_maps_empty()}</SettingsEmpty>
        )}
        {full ? (
          <p className="px-1 text-sm text-muted-foreground">
            {m.watch_maps_limit({ count: MAX_MAP_AREAS })}
          </p>
        ) : (
          <Button asChild className="max-sm:w-full">
            <Link to={watchPagePath('map-area-shape')}>
              <Plus className="size-4" />
              {m.watch_maps_add()}
            </Link>
          </Button>
        )}
      </SettingsSection>

      <SettingsSection title={m.watch_maps_look()}>
        <SettingsPanel>
          <ChoiceRow<WatchMapKind>
            id="watch-map-kind"
            title={m.watch_maps_kind()}
            description={
              settings.kind === 'VECTOR'
                ? m.watch_maps_kind_vector_hint()
                : m.watch_maps_kind_picture_hint()
            }
            value={settings.kind}
            choices={['VECTOR', 'PICTURE']}
            label={(kind) =>
              kind === 'VECTOR'
                ? m.watch_maps_kind_vector()
                : m.watch_maps_kind_picture()
            }
            onChange={(kind) => saveKind.mutate(kind)}
          />
        </SettingsPanel>
      </SettingsSection>

      <SettingsSection title={m.watch_maps_coverage()}>
        {coverage.data ? (
          <SettingsPanel>
            {coverage.data.regions.map(({ name }) => (
              <SettingsRow key={name} title={name} />
            ))}
          </SettingsPanel>
        ) : coverage.isPending ? (
          <SettingsRowsSkeleton count={1} />
        ) : (
          <SettingsEmpty>{m.watch_maps_coverage_failed()}</SettingsEmpty>
        )}
        <p className="px-1 text-xs text-muted-foreground">
          {m.watch_maps_credits()}
        </p>
      </SettingsSection>
    </div>
  );
}

function AreaRow({ area }: { area: MapAreaDto }) {
  const state = areaState(area);
  return (
    <Link
      to={watchPagePath('map-area', { area: area.mapAreaId })}
      data-map-area={area.mapAreaId}
      className="block outline-none hover:bg-accent/50 focus-visible:bg-accent"
    >
      <SettingsRow
        leading={<AreaPicture bounds={area.bbox} />}
        title={area.name}
        description={
          <>
            {areaLabel(area)}
            <span className={cn('block font-medium', TONES[state.tone])}>
              {state.text}
            </span>
          </>
        }
      >
        <ChevronRight className="size-4 text-muted-foreground" />
      </SettingsRow>
    </Link>
  );
}
