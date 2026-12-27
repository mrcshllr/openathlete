import {
  useCreateRouteMutation,
  useRoutePlannerQuery,
  useRoutesQuery,
} from '@/api/route';
import { Button } from '@/components/ui/button';
import { useUnits } from '@/hooks/use-units';
import { m } from '@/paraglide/messages';
import { routePlannerPath } from '@/routes/paths';
import {
  ChevronDown,
  ChevronUp,
  MapPinned,
  PencilLine,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { RouteSummaryDto } from '@openathlete/shared';

import {
  SettingsEmpty,
  SettingsPanel,
  SettingsRow,
  SettingsRowsSkeleton,
} from '../settings-section';
import { RouteDetails } from './route-details';

/** The routes the athlete follows on the watch, one of them open at a time */
export function RoutesTab() {
  const { data: list, isPending } = useRoutesQuery();
  const create = useCreateRouteMutation();
  const planner = useRoutePlannerQuery();
  const [search] = useSearchParams();
  // The planner comes back to the route it saved
  const [open, setOpen] = useState<number | null>(
    Number(search.get('route')) || null,
  );
  const picker = useRef<HTMLInputElement>(null);

  const pick = (file: File | undefined) => {
    if (!file) return;
    create.mutate(file, {
      onSuccess: (route) => setOpen(route.routeId),
      onError: () => toast.error(m.routes_import_failed()),
    });
  };

  return (
    <div className="space-y-4">
      <input
        ref={picker}
        type="file"
        accept=".gpx,application/gpx+xml"
        className="hidden"
        data-route-file
        onChange={(change) => {
          pick(change.target.files?.[0]);
          change.target.value = '';
        }}
      />
      <div className="flex flex-wrap gap-2">
        {planner.data?.available && (
          <Button asChild>
            <Link to={routePlannerPath()}>
              <PencilLine className="size-4" />
              {m.route_planner_open()}
            </Link>
          </Button>
        )}
        <Button
          variant={planner.data?.available ? 'outline' : 'default'}
          onClick={() => picker.current?.click()}
          disabled={create.isPending}
        >
          <Upload className="size-4" />
          {m.routes_import()}
        </Button>
      </div>
      {isPending ? (
        <SettingsRowsSkeleton />
      ) : !list ? (
        <SettingsEmpty>{m.routes_load_failed()}</SettingsEmpty>
      ) : list.length === 0 ? (
        <SettingsEmpty>
          {planner.data?.available ? m.routes_empty_draw() : m.routes_empty()}
        </SettingsEmpty>
      ) : (
        <SettingsPanel>
          {list.map((route) => (
            <RouteRow
              key={route.routeId}
              route={route}
              open={open === route.routeId}
              onToggle={() =>
                setOpen(open === route.routeId ? null : route.routeId)
              }
              onRemoved={() => setOpen(null)}
            />
          ))}
        </SettingsPanel>
      )}
    </div>
  );
}

function RouteRow({
  route,
  open,
  onToggle,
  onRemoved,
}: {
  route: RouteSummaryDto;
  open: boolean;
  onToggle: () => void;
  onRemoved: () => void;
}) {
  const units = useUnits();
  const climb = (metres: number) =>
    `${Math.round(units.elevation(metres)).toLocaleString()} ${units.elevationLabel}`;
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <div data-route={route.routeId}>
      <SettingsRow
        leading={<MapPinned className="size-5" />}
        title={route.name}
        description={[
          `${units.formatDist(route.distance)} ${units.distanceLabel}`,
          `D+ ${climb(route.climb)}`,
          `D- ${climb(route.descent)}`,
          ...(route.map?.status === 'READY' ? [m.routes_map()] : []),
        ].join(' · ')}
      >
        <Button
          variant="ghost"
          size="icon"
          className="max-md:w-11"
          aria-expanded={open}
          aria-label={m.routes_open({ name: route.name })}
          onClick={onToggle}
        >
          <Chevron className="size-4" />
        </Button>
      </SettingsRow>
      {open && <RouteDetails route={route} onRemoved={onRemoved} />}
    </div>
  );
}
