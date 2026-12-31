import { m } from '@/paraglide/messages';
import { cn } from '@/utils/shadcn';
import { Layers } from 'lucide-react';
import { toast } from 'sonner';

import type { AppMapOverlay, MapSport } from '@openathlete/shared';

import { Button } from '../ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { MapChoiceFields } from './map-choice-fields';
import { MAP_SPORT_LABELS } from './map-labels';
import { switchMap, useMapChoice } from './use-map-choice';

/** The button on a map that switches it, here and now or as the standard */
export function MapPicker({
  sport,
  without,
  className,
}: {
  sport: MapSport;
  without?: readonly AppMapOverlay[];
  className?: string;
}) {
  const { choice, isSwitched, save } = useMapChoice(sport);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={m.map_choice_open()}
          title={m.map_choice_open()}
          className={cn('bg-background shadow-md max-md:size-11', className)}
        >
          <Layers className="size-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        className="max-h-(--radix-popover-content-available-height) w-84 max-w-[calc(100vw-1.5rem)] space-y-4 overflow-y-auto"
      >
        <MapChoiceFields
          sport={sport}
          choice={choice}
          without={without}
          onChange={(next) => switchMap(sport, next)}
        />
        {isSwitched && (
          <div className="flex flex-col gap-2 border-t pt-4">
            <Button
              className="h-auto min-h-9 whitespace-normal max-md:min-h-11"
              onClick={() => {
                save(sport, choice);
                toast.success(m.map_choice_saved());
              }}
            >
              {m.map_choice_save({ sport: MAP_SPORT_LABELS[sport]() })}
            </Button>
            <Button
              variant="ghost"
              className="max-md:h-11"
              onClick={() => switchMap(sport, null)}
            >
              {m.map_choice_back()}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
