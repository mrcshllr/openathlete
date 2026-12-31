import { MaplibreGL } from '@maplibre/maplibre-gl-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import mlcontour from 'maplibre-contour';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import type { AppMapOverlay } from '@openathlete/shared';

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

const skiRuns = new SkiRuns(rangeReader(skiRunsUrl));
const SKI_OVERLAYS: AppMapOverlay[] = ['pistes', 'nordic', 'skiTours'];

export interface OwnMapLayer {
  setOverlays: (overlays: readonly AppMapOverlay[]) => void;
  remove: () => void;
}

/** Draws one of the app's own maps under what Leaflet shows. Throws without WebGL. */
export function addOwnMap(
  map: LeafletMap,
  kind: OwnMap,
  overlays: readonly AppMapOverlay[],
  words: OwnMapWords,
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
    remove() {
      removed = true;
      map.off('moveend', onMove);
      layer.remove();
    },
  };
}
