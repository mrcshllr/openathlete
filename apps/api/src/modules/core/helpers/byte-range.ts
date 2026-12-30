/**
 * The bytes a Range header asks for, both ends included. Null for the whole
 * file: without the header, or for several ranges, which nobody here sends.
 */
export function byteRange(
  header: string | undefined,
  size: number,
): { from: number; to: number } | 'outside' | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const [first, last] = [match[1], match[2]].map((text) =>
    text ? Number(text) : null,
  );
  // `-500`: the last 500 bytes
  const from = first ?? Math.max(0, size - last!);
  const to = first === null ? size - 1 : Math.min(last ?? size - 1, size - 1);
  if (first !== null && last !== null && last < first) return null;
  return from >= size || to < from ? 'outside' : { from, to };
}
