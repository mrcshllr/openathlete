import {
  useMapAreasQuery,
  useRebuildMapAreaMutation,
  useRemoveMapAreaMutation,
  useUpdateMapAreaMutation,
} from '@/api/map-area';
import { useRouteQuery } from '@/api/route';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { m } from '@/paraglide/messages';
import { getLocale } from '@/paraglide/runtime';
import { cn } from '@/utils/shadcn';
import {
  Check,
  ChevronRight,
  CircleAlert,
  Download,
  Map as MapIcon,
  MapPin,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { ReactNode, Suspense, lazy, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { MapAreaDto, UpdateMapAreaDto } from '@openathlete/shared';

import {
  SettingsEmpty,
  SettingsPanel,
  SettingsRow,
  SettingsRowsSkeleton,
} from '../../settings-section';
import { watchPagePath } from '../watch-page-path';
import { LinkRow } from '../watch-rows';
import { TONES, areaLabel, areaState, poisLabel } from './area-text';
import { PoisDialog } from './pois-dialog';

const AreaMap = lazy(() => import('./area-map'));

/** One map on its way to the watch, and what can be done with it */
export function AreaPage({ mapAreaId }: { mapAreaId: number }) {
  const { data, isPending } = useMapAreasQuery();
  if (isPending) return <SettingsRowsSkeleton count={4} />;
  const area = data?.areas.find((item) => item.mapAreaId === mapAreaId);
  if (!area)
    return (
      <SettingsEmpty>
        {data ? m.watch_maps_empty() : m.watch_maps_load_failed()}
      </SettingsEmpty>
    );
  return <Area area={area} />;
}

function Area({ area }: { area: MapAreaDto }) {
  const navigate = useNavigate();
  const update = useUpdateMapAreaMutation(area.mapAreaId);
  const rebuild = useRebuildMapAreaMutation();
  const remove = useRemoveMapAreaMutation();
  const route = useRouteQuery(area.routeId ?? 0, area.routeId !== null);
  const [open, setOpen] = useState<'name' | 'pois' | 'remove' | null>(null);
  const onError = () => toast.error(m.watch_maps_save_failed());
  const change = (body: UpdateMapAreaDto) =>
    update.mutate(body, { onError, onSuccess: () => setOpen(null) });
  const state = areaState(area);
  const StateIcon = { busy: Download, done: Check, failed: CircleAlert }[
    state.tone
  ];

  return (
    <div className="space-y-6">
      <div className="h-52 overflow-hidden rounded-2xl border">
        <Suspense fallback={<Skeleton className="size-full" />}>
          <AreaMap
            key={area.version}
            bounds={area.bbox}
            strip={
              area.width !== null && route.data
                ? { line: route.data.profile.latlng, width: area.width }
                : null
            }
            focus={area.bbox}
          />
        </Suspense>
      </div>

      <div className="space-y-2">
        <SettingsPanel>
          <div className="space-y-2 p-4" role="status" data-map-state>
            <p
              className={cn(
                'flex items-center gap-2 text-sm font-medium',
                TONES[state.tone],
              )}
            >
              <StateIcon className="size-4 shrink-0" />
              {state.text}
            </p>
            {state.percent !== null && (
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-blue-700 transition-[width] dark:bg-blue-400"
                  style={{ width: `${state.percent}%` }}
                />
              </div>
            )}
          </div>
        </SettingsPanel>
        {state.tone === 'busy' && (
          <p className="px-1 text-sm text-muted-foreground">
            {m.watch_map_waiting_hint()}
          </p>
        )}
      </div>

      <SettingsPanel>
        <OpenRow
          icon={<Pencil className="size-5" />}
          title={m.name()}
          value={area.name}
          onOpen={() => setOpen('name')}
        />
        <OpenRow
          icon={<MapPin className="size-5" />}
          title={m.watch_pois()}
          value={poisLabel(area.pois)}
          onOpen={() => setOpen('pois')}
        />
        <LinkRow
          to={watchPagePath('map-area-shape', { area: area.mapAreaId })}
          icon={<MapIcon className="size-5" />}
          title={m.watch_maps_section()}
          description={areaLabel(area)}
        />
      </SettingsPanel>

      <div className="space-y-2">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            disabled={rebuild.isPending || area.status === 'BUILDING'}
            onClick={() => rebuild.mutate(area.mapAreaId, { onError })}
          >
            <RefreshCw className="size-4" />
            {m.watch_map_update()}
          </Button>
          <Button
            variant="outline"
            className="text-destructive"
            onClick={() => setOpen('remove')}
          >
            <Trash2 className="size-4" />
            {m.watch_map_remove()}
          </Button>
        </div>
        {area.dataFrom && (
          <p className="px-1 text-sm text-muted-foreground">
            {m.watch_map_data_from({
              date: new Date(area.dataFrom).toLocaleDateString(getLocale(), {
                dateStyle: 'medium',
              }),
            })}
          </p>
        )}
        {area.sources.length > 0 && (
          <details className="px-1 text-xs text-muted-foreground">
            <summary className="cursor-pointer py-1">
              {m.watch_map_sources()}
            </summary>
            <ul className="space-y-1">
              {area.sources.map(({ name, producer, license, website }) => (
                <li key={`${name}-${producer}`}>
                  <a
                    href={website}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    {name}
                  </a>
                  {`, ${producer}, ${license}`}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {open === 'name' && (
        <RenameDialog
          name={area.name}
          pending={update.isPending}
          onSave={(name) => change({ name })}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'pois' && (
        <PoisDialog
          pois={area.pois}
          pending={update.isPending}
          onApply={(pois) => change({ pois })}
          onClose={() => setOpen(null)}
        />
      )}
      <ConfirmAction
        open={open === 'remove'}
        onClose={() => setOpen(null)}
        onConfirm={() =>
          remove.mutate(area.mapAreaId, {
            onError,
            onSuccess: () => navigate(watchPagePath('maps'), { replace: true }),
          })
        }
        isLoading={remove.isPending}
        title={m.watch_map_remove()}
        message={m.watch_map_remove_confirm()}
      />
    </div>
  );
}

export function OpenRow({
  icon,
  title,
  value,
  onOpen,
}: {
  icon: ReactNode;
  title: string;
  value: string;
  onOpen: () => void;
}) {
  return (
    <button
      // Not a small control: it keeps the height of its row on a phone
      role="link"
      type="button"
      onClick={onOpen}
      className="block w-full text-left outline-none hover:bg-accent/50 focus-visible:bg-accent"
    >
      <SettingsRow leading={icon} title={title} description={value}>
        <ChevronRight className="size-4 text-muted-foreground" />
      </SettingsRow>
    </button>
  );
}

function RenameDialog({
  name,
  pending,
  onSave,
  onClose,
}: {
  name: string;
  pending: boolean;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(name);
  const next = text.trim();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.watch_map_rename()}</DialogTitle>
          <DialogDescription>{m.watch_map_rename_hint()}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (next) onSave(next);
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="watch-map-name">{m.name()}</Label>
            <Input
              id="watch-map-name"
              value={text}
              maxLength={60}
              autoComplete="off"
              onChange={(change) => setText(change.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {m.cancel()}
            </Button>
            <Button type="submit" disabled={!next || pending}>
              {m.save()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
