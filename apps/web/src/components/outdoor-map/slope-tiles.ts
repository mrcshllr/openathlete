/** As the watch and swisstopo's map colour them, from these degrees on */
export const SLOPE_CLASSES: {
  from: number;
  color: [number, number, number];
}[] = [
  { from: 30, color: [0xf7, 0xe2, 0x1e] },
  { from: 35, color: [0xf6, 0x8a, 0x1e] },
  { from: 40, color: [0xde, 0x14, 0x50] },
  { from: 45, color: [0xb2, 0x6e, 0xbe] },
  { from: 50, color: [0x46, 0x46, 0x4e] },
];

const EQUATOR = 40_075_016;
/** Over several pixels, else the map turns grainy */
const REACH = 3;

/**
 * Colours a square tile of heights (Terrarium: metres in red, green and blue)
 * by its slope; what is flatter stays transparent.
 */
export function slopePixels(
  input: Uint8ClampedArray,
  size: number,
  zoom: number,
  y: number,
): Uint8ClampedArray<ArrayBuffer> {
  const output = new Uint8ClampedArray(size * size * 4);
  const heights = new Float32Array(size * size);
  for (let i = 0; i < heights.length; i++)
    heights[i] = input[i * 4] * 256 + input[i * 4 + 1] + input[i * 4 + 2] / 256;
  const latitude = Math.atan(
    Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** zoom)),
  );
  const metres = (EQUATOR * Math.cos(latitude)) / 2 ** zoom / size;
  const limits = SLOPE_CLASSES.map(({ from, color }) => ({
    limit: Math.tan((from * Math.PI) / 180) ** 2,
    color,
  })).reverse();
  for (let j = 0; j < size; j++) {
    const top = Math.max(0, j - REACH);
    const bottom = Math.min(size - 1, j + REACH);
    for (let i = 0; i < size; i++) {
      const left = Math.max(0, i - REACH);
      const right = Math.min(size - 1, i + REACH);
      const dx =
        (heights[j * size + right] - heights[j * size + left]) /
        (right - left) /
        metres;
      const dy =
        (heights[bottom * size + i] - heights[top * size + i]) /
        (bottom - top) /
        metres;
      const steep = dx * dx + dy * dy;
      const slope = limits.find(({ limit }) => steep >= limit);
      if (slope) output.set([...slope.color, 255], (j * size + i) * 4);
    }
  }
  return output;
}

/** The bytes of a tile of heights, as slopePixels reads them */
export async function readHeightTile(
  source: string,
  signal?: AbortSignal,
): Promise<{ input: Uint8ClampedArray; size: number }> {
  const response = await fetch(source, { signal });
  if (!response.ok) throw new Error(`Heights: ${response.status}`);
  const image = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const size = image.width;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No canvas');
  context.drawImage(image, 0, 0);
  return { input: context.getImageData(0, 0, size, size).data, size };
}

/** Pixels as a file, which is what MapLibre takes a tile as */
export async function encodeTile(
  pixels: Uint8ClampedArray<ArrayBuffer>,
  size: number,
): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas');
  context.putImageData(new ImageData(pixels, size), 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
  if (!blob) throw new Error('No tile');
  return blob.arrayBuffer();
}

/** `slope://host/z/x/y.webp`: the tile of heights at https, coloured */
export async function loadSlopeTile(
  { url }: { url: string },
  { signal }: AbortController,
): Promise<{ data: ArrayBuffer }> {
  const source = url.replace('slope://', 'https://');
  const [zoom, , y] = source.split('/').slice(-3).map(parseFloat);
  const { input, size } = await readHeightTile(source, signal);
  return { data: await encodeTile(slopePixels(input, size, zoom, y), size) };
}
