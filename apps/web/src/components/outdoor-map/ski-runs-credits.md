# ski-runs.bin

The world's pistes, cross-country tracks and ski routes under the winter map.
Source: OpenSkiData (https://openskidata.org), © OpenStreetMap contributors,
ODbL. Only lines: a piste mapped as an area alone is missing.

All numbers are little endian:

- `SKI1`, then the number of tiles (4 bytes)
- for each tile of zoom 9: x, y (2 bytes each), start and length (4 bytes each)
- for each run, in the tile of its middle: 1 byte (bits 0-1: 0 piste, 1
  cross-country, 2 ski route; from bit 2 on the difficulty: 0 unknown, 1 blue,
  2 red, 3 black, 4 freeride), the number of points, then for each point the
  distance to the one before in longitude and latitude, in 1/100000 degree,
  zigzag coded with 7 bits a byte.

`region-outlines.json` holds the outlines of the regions with an official map,
simplified to about 400 m, © OpenStreetMap contributors, ODbL. Each string is a
ring of `longitude,latitude` pairs.
