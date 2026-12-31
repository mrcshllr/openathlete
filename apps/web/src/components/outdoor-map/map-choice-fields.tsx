import { m } from '@/paraglide/messages';

import {
  APP_MAPS,
  type AppMapOverlay,
  type MapChoice,
  type MapSport,
  OVERLAYS_OF_MAP,
  suggestedOverlays,
} from '@openathlete/shared';

import { ChoiceChip } from '../ui/choice-chip';
import { MAP_LABELS, OVERLAY_HINTS, OVERLAY_LABELS } from './map-labels';

/** Which map, and what it shows: on a map and in the settings */
export function MapChoiceFields({
  sport,
  choice,
  without = [],
  onChange,
}: {
  sport: MapSport;
  choice: MapChoice;
  /** Overlays this map cannot show, such as the gradient without heights */
  without?: readonly AppMapOverlay[];
  onChange: (choice: MapChoice) => void;
}) {
  const overlays = OVERLAYS_OF_MAP[choice.map].filter(
    (overlay) => !without.includes(overlay),
  );
  const shown = overlays.filter((overlay) => choice.overlays.includes(overlay));
  const hints = [
    ...(choice.map === 'official' ? [m.map_official_hint()] : []),
    ...shown.flatMap((overlay) => OVERLAY_HINTS[overlay]?.() ?? []),
  ];
  return (
    <div className="space-y-4">
      <div
        role="group"
        aria-label={m.map_choice_map()}
        className="flex flex-wrap gap-2"
      >
        {APP_MAPS.map((map) => (
          <ChoiceChip
            key={map}
            label={MAP_LABELS[map]()}
            selected={map === choice.map}
            onToggle={() => {
              if (map !== choice.map)
                onChange({ map, overlays: suggestedOverlays(map, sport) });
            }}
          />
        ))}
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">{m.map_choice_overlays()}</p>
        <div
          role="group"
          aria-label={m.map_choice_overlays()}
          className="flex flex-wrap gap-2"
        >
          {overlays.map((overlay) => (
            <ChoiceChip
              key={overlay}
              label={OVERLAY_LABELS[overlay]()}
              selected={shown.includes(overlay)}
              onToggle={() =>
                onChange({
                  map: choice.map,
                  overlays: choice.overlays.includes(overlay)
                    ? choice.overlays.filter((other) => other !== overlay)
                    : [...choice.overlays, overlay],
                })
              }
            />
          ))}
        </div>
      </div>
      {hints.length > 0 && (
        <div className="space-y-1 text-xs text-muted-foreground">
          {hints.map((hint) => (
            <p key={hint}>{hint}</p>
          ))}
        </div>
      )}
    </div>
  );
}
