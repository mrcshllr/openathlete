import { describe, expect, it } from 'vitest';

import { SPORT_TYPE } from '../../misc';
import {
  APP_MAPS,
  MAP_SPORTS,
  OVERLAYS_OF_MAP,
  mapChoiceFor,
  mapSettingsSchema,
  mapSportOf,
  readMapSettings,
  suggestedMapChoice,
  suggestedOverlays,
  toggleOverlay,
} from './map-settings.dto';

describe('map settings', () => {
  it('suggests only overlays the map has', () => {
    for (const sport of MAP_SPORTS)
      for (const map of APP_MAPS)
        expect(OVERLAYS_OF_MAP[map]).toEqual(
          expect.arrayContaining(suggestedOverlays(map, sport)),
        );
  });

  it('gives each sport its map', () => {
    expect(suggestedMapChoice('mountainBike')).toMatchObject({ map: 'bike' });
    expect(suggestedMapChoice('mountainBike').overlays).toContain('mtbRoutes');
    expect(suggestedMapChoice(mapSportOf(SPORT_TYPE.BACKCOUNTRY_SKI)).map).toBe(
      'winter',
    );
    expect(mapSportOf(SPORT_TYPE.SWIMMING)).toBe('other');
    expect(mapSportOf(undefined)).toBe('other');
  });

  it("prefers the athlete's own choice, also one without overlays", () => {
    const settings = readMapSettings({
      hiking: { map: 'official', overlays: [] },
    });
    expect(mapChoiceFor(settings, 'hiking')).toEqual({
      map: 'official',
      overlays: [],
    });
    expect(mapChoiceFor(settings, 'running').map).toBe('summer');
  });

  it('refuses unknown maps, and reads what it cannot as nothing chosen', () => {
    const unknown = { hiking: { map: 'moon', overlays: [] } };
    expect(mapSettingsSchema.safeParse(unknown).success).toBe(false);
    expect(readMapSettings(unknown)).toEqual({});
    expect(readMapSettings(null)).toEqual({});
  });

  it('shows only one of the two that colour the slopes', () => {
    expect(toggleOverlay(['slope', 'huts'], 'avalanche')).toEqual([
      'huts',
      'avalanche',
    ]);
    expect(toggleOverlay(['avalanche'], 'slope')).toEqual(['slope']);
    expect(toggleOverlay(['avalanche', 'huts'], 'avalanche')).toEqual(['huts']);
    expect(toggleOverlay(['slope'], 'huts')).toEqual(['slope', 'huts']);
  });
});
