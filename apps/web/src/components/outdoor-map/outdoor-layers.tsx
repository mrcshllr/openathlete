import { m } from '@/paraglide/messages';
import { getLocale } from '@/paraglide/runtime';
import { useEffect, useRef, useState } from 'react';
import { TileLayer, useMap, useMapEvents } from 'react-leaflet';

import {
  type AppMapOverlay,
  type MapChoice,
  OVERLAYS_OF_MAP,
} from '@openathlete/shared';

import { type MapRegion, loadRegions, regionOf } from './map-regions';
import type { OwnMapLayer } from './own-map-layer';
import { type OwnMap, isOwnMap } from './own-map-style';
import {
  OFFICIAL_MAPS,
  OWN_MAP_ATTRIBUTION,
  ROUTE_TILES,
  STREETS,
  TOPO,
  type TileMap,
} from './tile-maps';

const MAX_ZOOM = 19;

/**
 * The chosen map and the signposted routes on it, inside a Leaflet map. What
 * is drawn along the track itself is left to that map.
 */
export function OutdoorLayers({
  choice,
  track,
}: {
  choice: MapChoice;
  /** Decides whose official map it is; without one the middle of the map does */
  track?: number[][];
}) {
  // Without WebGL the paths are still on OpenTopoMap
  const [failed, setFailed] = useState(false);
  const { map } = choice;
  const routes = OVERLAYS_OF_MAP[map].flatMap((overlay) => {
    const tiles = choice.overlays.includes(overlay) && ROUTE_TILES[overlay];
    return tiles ? [{ overlay, tiles }] : [];
  });
  return (
    <>
      {isOwnMap(map) && !failed ? (
        <OwnMapTiles
          key={map}
          kind={map}
          overlays={choice.overlays}
          onFail={() => setFailed(true)}
        />
      ) : map === 'official' ? (
        <OfficialTiles track={track} />
      ) : (
        <Tiles tiles={map === 'streets' ? STREETS : TOPO} zIndex={1} />
      )}
      {routes.map(({ overlay, tiles }) => (
        <Tiles key={overlay} tiles={tiles} zIndex={3} />
      ))}
    </>
  );
}

function Tiles({ tiles, zIndex }: { tiles: TileMap; zIndex: number }) {
  return tiles.urls.map((url, index) => (
    <TileLayer
      // A new layer per map: Leaflet does not swap a layer's options
      key={url}
      url={url}
      subdomains={tiles.subdomains ?? 'abc'}
      attribution={tiles.attribution}
      maxNativeZoom={tiles.maxNativeZoom}
      maxZoom={MAX_ZOOM}
      zIndex={zIndex + index}
    />
  ));
}

function OfficialTiles({ track }: { track?: number[][] }) {
  const map = useMap();
  // Undefined until it is known, so that no other map is loaded before
  const [region, setRegion] = useState<MapRegion | null>();
  const [moves, setMoves] = useState(0);
  useMapEvents({
    moveend: () => {
      if (!track) setMoves((count) => count + 1);
    },
  });
  useEffect(() => {
    let current = true;
    const { lat, lng } = map.getCenter();
    const points = track?.filter(
      (point) => Number.isFinite(point[0]) && Number.isFinite(point[1]),
    ) as [number, number][] | undefined;
    loadRegions()
      .then((regions) => regionOf(regions, points ?? [[lat, lng]]))
      .catch(() => null)
      .then((found) => {
        if (current) setRegion(found);
      });
    return () => {
      current = false;
    };
  }, [map, track, moves]);
  if (region === undefined) return null;
  return <Tiles tiles={region ? OFFICIAL_MAPS[region] : TOPO} zIndex={1} />;
}

function OwnMapTiles({
  kind,
  overlays,
  onFail,
}: {
  kind: OwnMap;
  overlays: AppMapOverlay[];
  onFail: () => void;
}) {
  const map = useMap();
  const layer = useRef<OwnMapLayer | null>(null);
  const latest = useRef({ overlays, onFail });
  latest.current = { overlays, onFail };

  useEffect(() => {
    let current = true;
    const attribution =
      kind === 'bike'
        ? OWN_MAP_ATTRIBUTION.base
        : `${OWN_MAP_ATTRIBUTION.base}, ${OWN_MAP_ATTRIBUTION[kind]}`;
    map.attributionControl?.addAttribution(attribution);
    import('./own-map-layer')
      .then(({ addOwnMap }) => {
        if (!current) return;
        layer.current = addOwnMap(map, kind, latest.current.overlays, {
          language: getLocale().slice(0, 2),
          cafe: m.map_word_cafe(),
          bikeShop: m.map_word_bike_shop(),
          bakery: m.map_word_bakery(),
          water: m.map_word_water(),
          hut: m.map_word_hut(),
        });
      })
      .catch((error: unknown) => {
        console.error('The map cannot be drawn', error);
        if (current) latest.current.onFail();
      });
    return () => {
      current = false;
      map.attributionControl?.removeAttribution(attribution);
      layer.current?.remove();
      layer.current = null;
    };
  }, [map, kind]);

  useEffect(() => {
    layer.current?.setOverlays(overlays);
  }, [overlays]);
  return null;
}
