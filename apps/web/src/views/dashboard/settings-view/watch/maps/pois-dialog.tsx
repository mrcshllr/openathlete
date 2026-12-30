import mapExample from '@/assets/watch/map-example.webp';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { m } from '@/paraglide/messages';
import {
  Binoculars,
  Bus,
  CableCar,
  CircleParking,
  Droplet,
  House,
  LucideIcon,
  MountainSnow,
  Toilet,
  Utensils,
} from 'lucide-react';
import { useState } from 'react';

import { MAP_POI_CATEGORIES, MapPoiCategory } from '@openathlete/shared';

import { POI_TEXTS } from './area-text';

const COLORS: Record<MapPoiCategory, string> = {
  WATER: '#1f6fc4',
  SUMMIT: '#7a4b1e',
  FOOD: '#a8321e',
  STOP: '#2f3550',
  OTHER: '#5b6472',
};

const ICONS: Record<MapPoiCategory, LucideIcon> = {
  WATER: Droplet,
  SUMMIT: MountainSnow,
  FOOD: House,
  STOP: Bus,
  OTHER: CircleParking,
};

/** Places of the example picture, in percent of its width and height */
const EXAMPLES: [MapPoiCategory, number, number, string?, LucideIcon?][] = [
  ['FOOD', 87.8, 56.8, 'Wank-Haus'],
  ['WATER', 77, 6.1],
  ['WATER', 17.2, 72.2],
  ['WATER', 42.9, 48.7],
  ['SUMMIT', 79.6, 43.4],
  ['SUMMIT', 52, 79.6, 'Schafkopf 1164'],
  ['FOOD', 12.2, 23.3, undefined, Utensils],
  ['FOOD', 15.9, 55.6, undefined, Utensils],
  ['FOOD', 23.6, 89, undefined, Utensils],
  ['STOP', 23, 22.4],
  ['STOP', 5.7, 30],
  ['STOP', 13.5, 89.8],
  ['OTHER', 9.1, 72, undefined, Toilet],
  ['OTHER', 58.5, 73, undefined, Binoculars],
  ['OTHER', 25.1, 9],
  ['OTHER', 46.3, 12.3, undefined, CableCar],
  ['OTHER', 20.1, 44],
  ['OTHER', 69, 54, undefined, Binoculars],
];

function Sign({ poi, icon }: { poi: MapPoiCategory; icon?: LucideIcon }) {
  const Icon = icon ?? ICONS[poi];
  return (
    <span
      className="flex size-6 items-center justify-center rounded-full border-2 border-white text-white shadow-sm"
      style={{ backgroundColor: COLORS[poi] }}
    >
      <Icon className="size-3.5" />
    </span>
  );
}

/** What the watch marks on a map, shown on an example as it is chosen */
export function PoisDialog({
  pois,
  pending,
  onApply,
  onClose,
}: {
  pois: MapPoiCategory[];
  pending?: boolean;
  onApply: (pois: MapPoiCategory[]) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState(pois);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{m.watch_pois()}</DialogTitle>
          <DialogDescription>{m.watch_pois_hint()}</DialogDescription>
        </DialogHeader>
        <figure className="space-y-1">
          <div className="relative overflow-hidden rounded-xl border">
            <img
              src={mapExample}
              alt={m.watch_pois_example()}
              className="aspect-[900/692] w-full"
            />
            {EXAMPLES.filter(([poi]) => chosen.includes(poi)).map(
              ([poi, left, top, name, icon]) => (
                <span
                  key={`${left}-${top}`}
                  aria-hidden
                  data-poi-example={poi}
                  className="absolute -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${left}%`, top: `${top}%` }}
                >
                  <Sign poi={poi} icon={icon} />
                  {name && (
                    <span className="absolute top-full left-1/2 -translate-x-1/2 text-[10px] leading-tight font-semibold whitespace-nowrap text-black [text-shadow:0_0_2px_#fff,0_0_2px_#fff,0_0_3px_#fff]">
                      {name}
                    </span>
                  )}
                </span>
              ),
            )}
          </div>
          <figcaption className="px-1 text-xs text-muted-foreground">
            © OpenStreetMap, Mapterhorn
          </figcaption>
        </figure>
        <div className="divide-y rounded-xl border">
          {MAP_POI_CATEGORIES.map((poi) => (
            <div key={poi} className="flex items-center gap-3 px-3 py-2.5">
              <Sign poi={poi} />
              <div className="min-w-0 flex-1">
                <Label htmlFor={`watch-poi-${poi}`}>
                  {POI_TEXTS[poi].title()}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {POI_TEXTS[poi].hint()}
                </p>
              </div>
              <Switch
                id={`watch-poi-${poi}`}
                checked={chosen.includes(poi)}
                onCheckedChange={(on) =>
                  setChosen(
                    MAP_POI_CATEGORIES.filter((other) =>
                      other === poi ? on : chosen.includes(other),
                    ),
                  )
                }
              />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {m.cancel()}
          </Button>
          <Button disabled={pending} onClick={() => onApply(chosen)}>
            {m.save()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
