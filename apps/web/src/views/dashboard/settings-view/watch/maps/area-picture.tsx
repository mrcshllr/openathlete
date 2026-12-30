import { MapBounds } from '@openathlete/shared';

import { centerOf } from './area-bounds';

/** A single tile that shows about the whole area, for a list */
export function AreaPicture({ bounds }: { bounds: MapBounds }) {
  const [latitude, longitude] = centerOf(bounds);
  const zoom = Math.min(
    13,
    Math.max(6, Math.floor(Math.log2(360 / (bounds[2] - bounds[0])))),
  );
  const count = 2 ** zoom;
  const radians = (latitude * Math.PI) / 180;
  const x = Math.floor(((longitude + 180) / 360) * count);
  const y = Math.floor(
    ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * count,
  );
  return (
    <img
      src={`https://a.tile.opentopomap.org/${zoom}/${x}/${y}.png`}
      alt=""
      loading="lazy"
      className="size-14 rounded-xl border bg-muted object-cover"
    />
  );
}
