import { MaplibreGL } from '@maplibre/maplibre-gl-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import mlcontour from 'maplibre-contour';
import maplibregl, {
  type GeoJSONSource,
  type RasterTileSource,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import type { AppMapOverlay } from '@openathlete/shared';

import type { AvalancheSlopes } from './avalanche-report';
import { avalancheTiles } from './avalanche-tile-url';
import { forgetSlopes, keepSlopes, loadAvalancheTile } from './avalanche-tiles';
import {
  OVERLAY_LAYERS,
  type OwnMap,
  type OwnMapWords,
  TERRAIN,
  ownMapStyle,
} from './own-map-style';
import { SKI_ZOOM, SkiRuns, rangeReader } from './ski-runs';
import skiRunsUrl from './ski-runs.bin?url';
import { loadSlopeTile } from './slope-tiles';

// This module comes with MapLibre: import it only once a map is drawn
const terrain = new mlcontour.DemSource({
  url: TERRAIN,
  encoding: 'terrarium',
  maxzoom: 13,
  worker: true,
});
terrain.setupMaplibre(maplibregl);
maplibregl.addProtocol('slope', loadSlopeTile);
maplibregl.addProtocol('avalanche', loadAvalancheTile);

const skiRuns = new SkiRuns(rangeReader(skiRunsUrl));
const SKI_OVERLAYS: AppMapOverlay[] = ['pistes', 'nordic', 'skiTours'];

const RETRY_MS = 20_000;

export interface OwnMapLayer {
  setOverlays: (overlays: readonly AppMapOverlay[]) => void;
  /** What the bulletins warn of now */
  setAvalanche: (slopes: AvalancheSlopes) => void;
  remove: () => void;
}

/** Draws one of the app's own maps under what Leaflet shows. Throws without WebGL. */
export function addOwnMap(
  map: LeafletMap,
  kind: OwnMap,
  overlays: readonly AppMapOverlay[],
  words: OwnMapWords,
  /** Whether the avalanche slopes in sight could be drawn */
  onAvalanche: (isDrawn: boolean) => void,
): OwnMapLayer {
  const contourTiles = terrain.contourProtocolUrl({
    thresholds:
      kind === 'bike' ? { 11: [50, 250] } : { 11: [50, 250], 13: [20, 100] },
    elevationKey: 'ele',
    levelKey: 'level',
    contourLayer: 'contours',
  });
  let shown = overlays;
  const layer = new MaplibreGL({
    style: ownMapStyle(kind, overlays, words, contourTiles),
    // Leaflet shows the credits
    attributionControl: false,
    interactive: false,
  });
  layer.addTo(map);
  const gl = layer.getMaplibreMap();

  let removed = false;
  const drawSkiRuns = async () => {
    if (
      kind !== 'winter' ||
      gl.getZoom() < SKI_ZOOM ||
      !SKI_OVERLAYS.some((overlay) => shown.includes(overlay))
    )
      return;
    const bounds = gl.getBounds();
    const features = await skiRuns
      .within({
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      })
      // Without them the map is still one; the next move tries again
      .catch(() => null);
    if (!features || removed) return;
    const source = gl.getSource<GeoJSONSource>('ski');
    source?.setData({ type: 'FeatureCollection', features });
  };
  // Without its tiles a steep slope looks as if nothing was known against it
  gl.on('error', (event) => {
    if (!('sourceId' in event) || event.sourceId !== 'avalanche') return;
    onAvalanche(false);
    // MapLibre does not ask again for a tile that failed
    retry ??= setTimeout(() => {
      retry = undefined;
      if (slopes) drawSlopes(slopes);
    }, RETRY_MS);
  });
  let slopes: AvalancheSlopes | null = null;
  let slopesKey = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const drawSlopes = (next: AvalancheSlopes) => {
    forgetSlopes(slopesKey);
    const key = keepSlopes(next.parts);
    slopes = next;
    slopesKey = key;
    const apply = () => {
      if (removed || slopesKey !== key) return;
      onAvalanche(true);
      gl.getSource<RasterTileSource>('avalanche')?.setTiles([
        avalancheTiles(key),
      ]);
    };
    if (gl.getSource('avalanche')) apply();
    else gl.once('styledata', apply);
  };

  const onMove = () => void drawSkiRuns();
  gl.on('load', onMove);
  map.on('moveend', onMove);

  return {
    setOverlays(next) {
      shown = next;
      const apply = () => {
        if (removed) return;
        for (const [overlay, ids] of Object.entries(OVERLAY_LAYERS))
          for (const id of ids)
            if (gl.getLayer(id))
              gl.setLayoutProperty(
                id,
                'visibility',
                shown.includes(overlay as AppMapOverlay) ? 'visible' : 'none',
              );
        void drawSkiRuns();
      };
      if (gl.getLayer('ground')) apply();
      else gl.once('styledata', apply);
    },
    setAvalanche(next) {
      if (slopes?.signature !== next.signature) drawSlopes(next);
    },
    remove() {
      removed = true;
      clearTimeout(retry);
      forgetSlopes(slopesKey);
      map.off('moveend', onMove);
      layer.remove();
    },
  };
}
