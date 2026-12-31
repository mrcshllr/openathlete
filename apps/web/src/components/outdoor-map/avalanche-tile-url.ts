/** From here on the slopes are drawn, as MapLibre counts: Leaflet's is one more */
export const AVALANCHE_ZOOM = 11;
/** Closer up the hatching only gets wider */
export const AVALANCHE_MAX_ZOOM = 16;

/** The tiles of what was kept under a key (avalanche-tiles.ts) */
export const avalancheTiles = (key: number) => `avalanche://${key}/{z}/{x}/{y}`;
