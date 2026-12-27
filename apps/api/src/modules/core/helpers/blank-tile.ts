import { inflateSync } from 'node:zlib';

/** An empty tile is a few hundred bytes; a drawn one this small is water */
const MAX_BLANK_BYTES = 1500;
const SIGNATURE = '89504e470d0a1a0a';

/**
 * Whether a tile is see-through all over, as the official maps answer
 * outside their country. A lake is one colour too and just as small, so the
 * transparency is read, not guessed from the size.
 */
export function isBlankTile(png: Buffer): boolean {
  if (png.length > MAX_BLANK_BYTES) return false;
  if (png.subarray(0, 8).toString('hex') !== SIGNATURE) return false;
  try {
    return isTransparent(png);
  } catch {
    // Not a picture this can read: kept, the watch can still show it
    return false;
  }
}

function isTransparent(png: Buffer): boolean {
  let width = 0;
  let colour = 0;
  let alphas: Buffer | null = null;
  const data: Buffer[] = [];
  for (let at = 8; at + 8 <= png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      colour = body[9];
      // Only 8 bits a channel and no interlacing: what the sources send
      if (body[8] !== 8 || body[12] !== 0) return false;
    } else if (type === 'tRNS') alphas = body;
    else if (type === 'IDAT') data.push(body);
    at += length + 12;
  }
  // By palette, or with a channel of their own; the others have no alpha
  const channels = { 3: 1, 4: 2, 6: 4 }[colour];
  if (!channels || (colour === 3 && !alphas)) return false;

  const raw = inflateSync(Buffer.concat(data));
  const line = width * channels;
  let above = Buffer.alloc(line);
  for (let start = 0; start + line < raw.length; start += line + 1) {
    const filter = raw[start];
    const row = Buffer.from(raw.subarray(start + 1, start + 1 + line));
    for (let i = 0; i < line; i++) {
      const left = i >= channels ? row[i - channels] : 0;
      const corner = i >= channels ? above[i - channels] : 0;
      row[i] += predict(filter, left, above[i], corner);
    }
    for (let i = channels - 1; i < line; i += channels) {
      const alpha = colour === 3 ? (alphas![row[i]] ?? 255) : row[i];
      if (alpha !== 0) return false;
    }
    above = row;
  }
  return true;
}

/** The filters of a PNG's lines, undone */
function predict(filter: number, a: number, b: number, c: number): number {
  switch (filter) {
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return (a + b) >> 1;
    case 4: {
      const p = a + b - c;
      const [pa, pb, pc] = [p - a, p - b, p - c].map(Math.abs);
      if (pa <= pb && pa <= pc) return a;
      return pb <= pc ? b : c;
    }
    default:
      return 0;
  }
}
