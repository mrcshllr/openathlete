import { MapChoiceFields } from '@/components/outdoor-map/map-choice-fields';
import {
  MAP_LABELS,
  MAP_SPORT_LABELS,
  OVERLAY_LABELS,
} from '@/components/outdoor-map/map-labels';
import { useMapSettings } from '@/components/outdoor-map/use-map-choice';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { m } from '@/paraglide/messages';
import { ChevronDown } from 'lucide-react';

import {
  MAP_SPORTS,
  MapChoice,
  OVERLAYS_OF_MAP,
  mapChoiceFor,
} from '@openathlete/shared';

import { SettingsPanel, SettingsRow } from './settings-section';

const summary = ({ map, overlays }: MapChoice) =>
  [
    MAP_LABELS[map](),
    ...OVERLAYS_OF_MAP[map]
      .filter((overlay) => overlays.includes(overlay))
      .map((overlay) => OVERLAY_LABELS[overlay]()),
  ].join(', ');

/** The map each sport opens with */
export function MapsTab() {
  const { settings, save } = useMapSettings();
  return (
    <SettingsPanel>
      {MAP_SPORTS.map((sport) => {
        const choice = mapChoiceFor(settings, sport);
        return (
          <Collapsible key={sport}>
            <CollapsibleTrigger className="group block w-full text-left outline-none hover:bg-accent/50 focus-visible:bg-accent max-md:!h-auto">
              <SettingsRow
                title={MAP_SPORT_LABELS[sport]()}
                description={summary(choice)}
              >
                <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
              </SettingsRow>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 px-4 pt-1 pb-4">
              <MapChoiceFields
                sport={sport}
                choice={choice}
                onChange={(next) => save(sport, next)}
              />
              {settings[sport] && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => save(sport, null)}
                >
                  {m.map_choice_suggest()}
                </Button>
              )}
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </SettingsPanel>
  );
}
